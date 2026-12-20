import { createHash } from "node:crypto";
import { Sandbox } from "e2b";
import { getDeveloperDatabase } from "../../../_lib/database";

type ApiRequest = {
  method?: string;
  url?: string;
  headers: {
    accept?: string;
    range?: string;
    "content-type"?: string;
    authorization?: string;
    origin?: string;
  };
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
};
type ApiResponse = {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  end(data?: string | Uint8Array): void;
};

function queryString(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function readPreviewBody(response: Response, maxBytes: number): Promise<Buffer | null> {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, total);
}

function rewritePreviewText(
  text: string,
  contentType: string,
  prefix: string,
) {
  let output = text;

  if (contentType.includes("text/html")) {
    output = output.replace(
      /((?:src|href|action|poster|data-src)\s*=\s*["'])\/(?!\/)/gi,
      `$1${prefix}`,
    );
    output = output.replace(
      /<head(\s[^>]*)?>/i,
      (match) => `${match}<base href="${prefix}">`,
    );
  } else if (contentType.includes("text/css")) {
    output = output.replace(
      /(url\(\s*["']?)\/(?!\/)/gi,
      `$1${prefix}`,
    );
  } else if (
    contentType.includes("javascript") ||
    contentType.includes("ecmascript")
  ) {
    output = output.replace(
      /(["'`])\/(?!\/)/g,
      `$1${prefix}`,
    );
  }

  return output;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Vary", "Origin");
  const requestOrigin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  if (requestOrigin === "https://dev.karacterhub.xyz") {
    res.setHeader("Access-Control-Allow-Origin", requestOrigin);
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Range");
    res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
  }

  const method = req.method?.toUpperCase();
  const allowedMethods = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
  if (!method || !allowedMethods.has(method)) {
    res.setHeader("Allow", "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS");
    return res.status(405).end("Method not allowed.");
  }

  const rawRoute = queryString(req.query?.resource);
  const parts = Array.isArray(req.query?.resource)
    ? req.query?.resource as string[]
    : typeof rawRoute === "string" ? rawRoute.split("/") : [];

  const [sessionId, rawPort, ticket, ...resourceParts] = parts;
  const port = Number(rawPort);
  if (
    !sessionId ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId) ||
    !Number.isInteger(port) || port < 3000 || port > 9999 ||
    !ticket || ticket.length > 128 ||
    resourceParts.some(part => part === "." || part === ".." || part.includes("\\") || part.includes("\0"))
  ) {
    return res.status(400).end("Invalid preview route.");
  }

  let sql: ReturnType<typeof getDeveloperDatabase>;
  try {
    sql = getDeveloperDatabase();
  } catch {
    return res.status(503).end("Developer storage is not configured.");
  }

  const tokenHash = createHash("sha256").update(ticket).digest("hex");
  let sandboxId: string | undefined;
  try {
    const rows = await sql`
      SELECT ss.provider_sandbox_id
      FROM developer_platform.preview_tickets AS pt
      INNER JOIN developer_platform.sandbox_sessions AS ss
        ON ss.id = pt.sandbox_session_id
      WHERE pt.sandbox_session_id = ${sessionId}::uuid
        AND pt.port = ${port}
        AND pt.token_hash = ${tokenHash}
        AND pt.expires_at > now()
        AND pt.revoked_at IS NULL
        AND ss.status = 'running'
        AND ss.expires_at > now()
      LIMIT 1
    `;
    const row = Array.isArray(rows) ? rows[0] as { provider_sandbox_id: string } | undefined : undefined;
    sandboxId = row?.provider_sandbox_id;
  } catch {
    return res.status(503).end("Preview storage is not ready.");
  }
  if (!sandboxId) return res.status(401).end("Preview ticket expired or invalid.");

  try {
    const sandbox = await Sandbox.connect(sandboxId);
    if (!sandbox.trafficAccessToken) {
      return res.status(503).end("Private sandbox traffic is unavailable.");
    }

    const host = sandbox.getHost(port);
    const upstreamUrl = new URL(`https://${host}`);
    const resourcePath = resourceParts.length
      ? `/${resourceParts.map(segment => encodeURIComponent(segment)).join("/")}`
      : "/";
    upstreamUrl.pathname = resourcePath;

    if (req.url) {
      const incoming = new URL(req.url, "https://developer.invalid");
      upstreamUrl.search = incoming.search;
    }

    if (method === "OPTIONS") {
      if (requestOrigin !== "https://dev.karacterhub.xyz") return res.status(403).end("Origin not allowed.");
      res.setHeader("Access-Control-Max-Age", "600");
      return res.status(204).end();
    }

    let requestBody: string | undefined;
    if (["POST", "PUT", "PATCH", "DELETE"].includes(method) && req.body !== undefined) {
      if (typeof req.body === "string") {
        requestBody = req.body;
      } else if (req.body instanceof Uint8Array || req.body instanceof ArrayBuffer) {
        return res.status(415).end("Binary preview request bodies are not supported.");
      } else {
        const serialized = JSON.stringify(req.body);
        if (typeof serialized !== "string") {
          return res.status(400).end("Preview request body could not be serialized.");
        }
        requestBody = serialized;
      }
      if (Buffer.byteLength(requestBody, "utf8") > 2 * 1024 * 1024) {
        return res.status(413).end("Preview request body exceeds 2 MB.");
      }
    }

    const upstream = await fetch(upstreamUrl, {
      method,
      redirect: "manual",
      headers: {
        "e2b-traffic-access-token": sandbox.trafficAccessToken,
        accept: req.headers.accept || "*/*",
        "accept-encoding": "identity",
        ...(req.headers["content-type"] ? { "content-type": req.headers["content-type"] } : {}),
        ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
        ...(req.headers.range ? { range: req.headers.range } : {}),
      },
      ...(requestBody ? { body: requestBody } : {}),
    });

    const contentLength = Number(upstream.headers.get("content-length") || "0");
    const maxBytes = 4 * 1024 * 1_024;
    if (contentLength > maxBytes) return res.status(413).end("Preview response exceeds 4 MB.");

    const contentType = upstream.headers.get("content-type") || "application/octet-stream";
    res.setHeader("Content-Type", contentType);
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    if (upstream.headers.get("content-range")) res.setHeader("Content-Range", upstream.headers.get("content-range")!);
    if (upstream.headers.get("accept-ranges")) res.setHeader("Accept-Ranges", upstream.headers.get("accept-ranges")!);
    if (upstream.headers.get("content-length")) res.setHeader("Content-Length", upstream.headers.get("content-length")!);

    const prefix = `/api/dev/sandboxes/preview/${sessionId}/${port}/${ticket}/`;
    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get("location");
      if (location) {
        const resolved = new URL(location, upstreamUrl);
        if (resolved.hostname === host) {
          const routePath = resolved.pathname.replace(/^\//, "");
          res.setHeader("Location", `${prefix}${routePath}${resolved.search}`);
        } else {
          res.setHeader("Location", location);
        }
      }
      return res.status(upstream.status).end();
    }

    if (req.method === "HEAD" || upstream.status === 204 || upstream.status === 304) {
      return res.status(upstream.status).end();
    }

    const buffer = await readPreviewBody(upstream, maxBytes);
    if (!buffer) return res.status(413).end("Preview response exceeds 4 MB.");

    let responseBody: Buffer = buffer;
    if (
      contentType.includes("text/html") ||
      contentType.includes("text/css") ||
      contentType.includes("javascript") ||
      contentType.includes("ecmascript")
    ) {
      const rewritten = rewritePreviewText(buffer.toString("utf8"), contentType, prefix);
      responseBody = Buffer.from(rewritten, "utf8");
      if (contentType.includes("text/html")) {
        res.setHeader(
          "Content-Security-Policy",
          "sandbox allow-scripts allow-forms allow-downloads; default-src 'self' https: data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:; style-src 'self' 'unsafe-inline' https:; img-src 'self' https: data: blob:; connect-src 'self' https: wss: data: blob:; font-src 'self' https: data:; frame-ancestors 'self'",
        );
      }
    }

    return res.status(upstream.status).end(responseBody);
  } catch {
    return res.status(502).end("The app preview could not be reached. Confirm that your server is running on this port.");
  }
}

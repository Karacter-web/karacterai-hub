import { createServer } from "node:http";
import { Sandbox } from "e2b";
import { createHash } from "node:crypto";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import { getDeveloperDatabase } from "../../../_lib/database";

const server = createServer((_request, response) => {
  response.writeHead(426, {
    "Cache-Control": "no-store",
    "Content-Type": "text/plain; charset=utf-8",
    "Upgrade": "websocket",
  });
  response.end("WebSocket upgrade required.");
});

const webSocketServer = new WebSocketServer({
  noServer: true,
  maxPayload: 1024 * 1024,
  perMessageDeflate: false,
});

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_PENDING_BYTES = 1024 * 1024;

function rawDataLength(data: RawData) {
  if (Buffer.isBuffer(data)) return data.length;
  if (data instanceof ArrayBuffer) return data.byteLength;
  if (Array.isArray(data)) return data.reduce((total, chunk) => total + chunk.length, 0);
  return data.size;
}

function validCloseCode(code: number) {
  return code >= 1000 && code <= 4999 && ![1004, 1005, 1006, 1015].includes(code)
    ? code
    : 1000;
}

function reject(socket: Duplex, status: number, message: string) {
  if (socket.destroyed) return;
  socket.write(`HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

async function resolveSandbox(sessionId: string, port: number, ticket: string) {
  const sql = getDeveloperDatabase();
  const tokenHash = createHash("sha256").update(ticket).digest("hex");
  const rows = await sql`
    SELECT ss.provider_sandbox_id
    FROM developer_platform.preview_tickets AS pt
    INNER JOIN developer_platform.sandbox_sessions AS ss
      ON ss.id = pt.sandbox_session_id
    WHERE pt.sandbox_session_id = ${sessionId}::uuid
      AND pt.port = ${port}
      AND pt.token_hash = ${tokenHash}
      AND pt.expires_at > now()
      AND ss.status = 'running'
      AND ss.expires_at > now()
    LIMIT 1
  `;
  return Array.isArray(rows)
    ? (rows[0] as { provider_sandbox_id?: string } | undefined)?.provider_sandbox_id
    : undefined;
}

server.on("upgrade", (request, socket, head) => {
  void (async () => {
    const url = new URL(request.url ?? "/", "https://preview.invalid");
    const parts = url.pathname.split("/").filter(Boolean);
    if (
      parts.length !== 7 ||
      parts[0] !== "api" ||
      parts[1] !== "dev" ||
      parts[2] !== "sandboxes" ||
      parts[3] !== "preview-ws"
    ) {
      reject(socket, 404, "Not Found");
      return;
    }

    const sessionId = parts[4];
    const port = Number(parts[5]);
    const ticket = parts[6];
    if (
      !SESSION_ID.test(sessionId) ||
      !Number.isInteger(port) ||
      port < 3000 ||
      port > 9999 ||
      ticket.length < 32 ||
      ticket.length > 128
    ) {
      reject(socket, 400, "Bad Request");
      return;
    }

    const origin = request.headers.origin;
    const requestHost = request.headers.host;
    if (
      typeof origin === "string" &&
      origin !== "null" &&
      origin !== `https://${requestHost}`
    ) {
      reject(socket, 403, "Forbidden");
      return;
    }

    let sandboxId: string | undefined;
    try {
      sandboxId = await resolveSandbox(sessionId, port, ticket);
    } catch {
      reject(socket, 503, "Service Unavailable");
      return;
    }
    if (!sandboxId) {
      reject(socket, 401, "Unauthorized");
      return;
    }

    let sandbox: Sandbox;
    try {
      sandbox = await Sandbox.connect(sandboxId);
    } catch {
      reject(socket, 502, "Bad Gateway");
      return;
    }
    if (!sandbox.trafficAccessToken) {
      reject(socket, 503, "Service Unavailable");
      return;
    }

    const host = sandbox.getHost(port);
    const upstreamUrl = new URL(`wss://${host}${url.pathname}${url.search}`);
    const protocols = request.headers["sec-websocket-protocol"]
      ?.split(",")
      .map((protocol) => protocol.trim())
      .filter(Boolean);

    const downstream = webSocketServer;
    downstream.handleUpgrade(request, socket, head, (client) => {
      const upstream = new WebSocket(upstreamUrl, protocols?.length ? protocols : undefined, {
        headers: {
          "e2b-traffic-access-token": sandbox.trafficAccessToken!,
        },
        handshakeTimeout: 10_000,
        maxPayload: 1024 * 1024,
        perMessageDeflate: false,
      });

      const pending: Array<{ data: RawData; binary: boolean }> = [];
      let pendingBytes = 0;
      let closed = false;

      const closeBoth = (code = 1011, reason = "Preview connection closed") => {
        if (closed) return;
        closed = true;
        if (client.readyState === WebSocket.OPEN || client.readyState === WebSocket.CONNECTING) {
          client.close(code, reason.slice(0, 100));
        }
        if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
          upstream.close(code, reason.slice(0, 100));
        }
      };

      client.on("message", (data, isBinary) => {
        if (upstream.readyState === WebSocket.OPEN) {
          upstream.send(data, { binary: isBinary });
          return;
        }
        pendingBytes += rawDataLength(data);
        if (pendingBytes > MAX_PENDING_BYTES) {
          closeBoth(1009, "Preview message queue exceeded its limit");
          return;
        }
        pending.push({ data, binary: isBinary });
      });

      upstream.on("open", () => {
        for (const message of pending) {
          if (upstream.readyState !== WebSocket.OPEN) break;
          upstream.send(message.data, { binary: message.binary });
        }
        pending.length = 0;
        pendingBytes = 0;
      });

      upstream.on("message", (data, isBinary) => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(data, { binary: isBinary });
        }
      });

      client.on("close", () => closeBoth(1000, "Browser disconnected"));
      upstream.on("close", (code, reason) => {
        if (client.readyState === WebSocket.OPEN) {
          client.close(validCloseCode(code), reason.toString().slice(0, 100));
        }
      });
      client.on("error", () => closeBoth());
      upstream.on("error", () => closeBoth(1011, "Sandbox WebSocket unavailable"));
    });
  })().catch(() => reject(socket, 500, "Internal Server Error"));
});

export default server;

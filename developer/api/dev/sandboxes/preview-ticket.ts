import { createHash, randomBytes } from "node:crypto";
import { authenticateDeveloper } from "../../_lib/neon-auth";
import {
  DatabaseNotConfiguredError,
  getDeveloperDatabase,
} from "../../_lib/database";

type ApiRequest = {
  method?: string;
  headers: { authorization?: string | string[] };
  body?: unknown;
};
type ApiResponse = {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(body: unknown): void;
};

function parseInput(body: unknown): { sessionId: string; port: number } | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;
  if (typeof input.sessionId !== "string" || typeof input.port !== "number") return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.sessionId)) return null;
  if (!Number.isInteger(input.port) || input.port < 3000 || input.port > 9999) return null;
  return { sessionId: input.sessionId, port: input.port };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vary", "Authorization");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const auth = await authenticateDeveloper(req.headers.authorization);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  const input = parseInput(req.body);
  if (!input) return res.status(400).json({ error: "A valid sandbox session ID and preview port (3000–9999) are required." });

  let sql: ReturnType<typeof getDeveloperDatabase>;
  try {
    sql = getDeveloperDatabase();
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return res.status(503).json({ error: "Developer storage is not configured.", code: "DATABASE_NOT_CONFIGURED" });
    }
    return res.status(500).json({ error: "Unable to initialize developer storage." });
  }

  try {
    const rows = await sql`
      SELECT ss.id, ss.expires_at
      FROM developer_platform.sandbox_sessions AS ss
      INNER JOIN developer_platform.projects AS p ON p.id = ss.project_id
      INNER JOIN developer_platform.workspace_members AS wm ON wm.workspace_id = p.workspace_id
      WHERE ss.id = ${input.sessionId}::uuid
        AND ss.owner_user_id = ${auth.user.id}::uuid
        AND wm.user_id = ${auth.user.id}::uuid
        AND wm.membership_role IN ('owner', 'editor', 'viewer')
        AND ss.status = 'running'
        AND ss.expires_at > now()
      LIMIT 1
    `;
    const session = Array.isArray(rows) ? rows[0] as { id: string; expires_at: string } | undefined : undefined;
    if (!session) return res.status(404).json({ error: "Sandbox session not found or access denied." });

    const ticket = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(ticket).digest("hex");
    const sandboxExpiresAt = new Date(session.expires_at).getTime();
    const expiresAt = new Date(Math.min(Date.now() + 20 * 60 * 1_000, sandboxExpiresAt));

    await sql`
      INSERT INTO developer_platform.preview_tickets (
        sandbox_session_id, user_id, port, token_hash, expires_at
      )
      VALUES (
        ${input.sessionId}::uuid, ${auth.user.id}::uuid,
        ${input.port}, ${tokenHash}, ${expiresAt.toISOString()}::timestamptz
      )
    `;

    const previewUrl = `/api/dev/sandboxes/preview/${input.sessionId}/${input.port}/${ticket}/`;
    const previewWsPath = `/api/dev/sandboxes/preview-ws/${input.sessionId}/${input.port}/${ticket}`;
    return res.status(201).json({ previewUrl, previewWsPath, expiresAt: expiresAt.toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/relation .* does not exist|schema .* does not exist/i.test(message)) {
      return res.status(503).json({ error: "Developer storage has not been initialized.", code: "DATABASE_SCHEMA_NOT_READY" });
    }
    return res.status(500).json({ error: "A preview ticket could not be issued." });
  }
}

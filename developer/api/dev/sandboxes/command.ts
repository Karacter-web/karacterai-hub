import { Sandbox } from "e2b";
import { authenticateDeveloper } from "../../_lib/neon-auth";
import {
  DatabaseNotConfiguredError,
  getDeveloperDatabase,
} from "../../_lib/database";
import {
  COMMAND_TIMEOUT_MS,
  MAX_COMMAND_LENGTH,
} from "../../_lib/e2b";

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

function readInput(body: unknown): { sessionId: string; command: string } | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;
  if (typeof input.sessionId !== "string" || typeof input.command !== "string") return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.sessionId)) return null;
  const command = input.command.trim();
  if (!command || command.length > MAX_COMMAND_LENGTH) return null;
  return { sessionId: input.sessionId, command };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vary", "Authorization");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const auth = await authenticateDeveloper(req.headers.authorization);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  const input = readInput(req.body);
  if (!input) return res.status(400).json({ error: "A valid sandbox session ID and command are required (maximum 4,000 characters)." });

  let sql: ReturnType<typeof getDeveloperDatabase>;
  try {
    sql = getDeveloperDatabase();
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return res.status(503).json({ error: "Developer storage is not configured.", code: "DATABASE_NOT_CONFIGURED" });
    }
    return res.status(500).json({ error: "Unable to initialize developer storage." });
  }

  let session: { provider_sandbox_id: string; project_id: string; workspace_id: string } | undefined;
  try {
    const rows = await sql`
      SELECT ss.provider_sandbox_id, ss.project_id, p.workspace_id
      FROM developer_platform.sandbox_sessions AS ss
      INNER JOIN developer_platform.projects AS p ON p.id = ss.project_id
      INNER JOIN developer_platform.workspace_members AS wm ON wm.workspace_id = p.workspace_id
      WHERE ss.id = ${input.sessionId}::uuid
        AND ss.owner_user_id = ${auth.user.id}::uuid
        AND wm.user_id = ${auth.user.id}::uuid
        AND wm.membership_role IN ('owner', 'editor')
        AND ss.status = 'running'
        AND ss.expires_at > now()
      LIMIT 1
    `;
    session = Array.isArray(rows) ? rows[0] as typeof session : undefined;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/relation .* does not exist|schema .* does not exist/i.test(message)) {
      return res.status(503).json({ error: "Developer storage has not been initialized.", code: "DATABASE_SCHEMA_NOT_READY" });
    }
    return res.status(500).json({ error: "Unable to validate sandbox access." });
  }
  if (!session?.provider_sandbox_id) return res.status(404).json({ error: "Sandbox session not found, expired or access denied." });

  try {
    const sandbox = await Sandbox.connect(session.provider_sandbox_id);
    const outputLimit = 16 * 1_024;
    let stdout = "";
    let stderr = "";
    let clipped = false;

    const appendOutput = (current: string, chunk: string) => {
      const remaining = outputLimit - current.length;
      if (chunk.length > remaining) clipped = true;
      return current + chunk.slice(0, Math.max(0, remaining));
    };

    const result = await sandbox.commands.run(input.command, {
      cwd: "/workspace",
      timeoutMs: COMMAND_TIMEOUT_MS,
      retainOutput: false,
      onStdout: (chunk) => { stdout = appendOutput(stdout, chunk); },
      onStderr: (chunk) => { stderr = appendOutput(stderr, chunk); },
    });

    await sql`
      INSERT INTO developer_platform.activity_events (
        workspace_id, project_id, actor_user_id, event_type,
        resource_type, resource_id, metadata
      )
      VALUES (
        ${session.workspace_id}::uuid, ${session.project_id}::uuid,
        ${auth.user.id}::uuid, 'sandbox.command.completed',
        'sandbox_session', ${input.sessionId},
        ${JSON.stringify({ exitCode: result.exitCode, outputTruncated: clipped })}::jsonb
      )
    `;

    return res.status(200).json({
      exitCode: result.exitCode,
      stdout: stdout.slice(0, outputLimit),
      stderr: stderr.slice(0, outputLimit),
      outputTruncated: clipped,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/timeout/i.test(message)) {
      return res.status(504).json({ error: "The command exceeded the 30-second execution limit." });
    }
    return res.status(502).json({ error: "Sandbox command execution failed." });
  }
}

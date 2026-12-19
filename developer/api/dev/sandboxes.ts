import { Sandbox } from "e2b";
import {
  authenticateDeveloper,
} from "../_lib/neon-auth";
import {
  DatabaseNotConfiguredError,
  getDeveloperDatabase,
} from "../_lib/database";
import {
  createWorkspaceSandbox,
  SandboxNotConfiguredError,
  SANDBOX_TIMEOUT_MS,
} from "../_lib/e2b";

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

function readProjectId(body: unknown): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const value = (body as Record<string, unknown>).projectId;
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
      ? value
      : null;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vary", "Authorization");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST" && req.method !== "DELETE") {
    res.setHeader("Allow", "POST, DELETE");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const auth = await authenticateDeveloper(req.headers.authorization);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  let sql: ReturnType<typeof getDeveloperDatabase>;
  try {
    sql = getDeveloperDatabase();
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return res.status(503).json({
        error: "Developer storage is not configured yet.",
        code: "DATABASE_NOT_CONFIGURED",
      });
    }
    return res.status(500).json({ error: "Unable to initialize developer storage." });
  }

  if (req.method === "DELETE") {
    const sessionId =
      req.body && typeof req.body === "object" && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>).sessionId
        : undefined;
    if (
      typeof sessionId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
    ) return res.status(400).json({ error: "A valid sandbox session ID is required." });

    try {
      const rows = await sql`
        SELECT ss.provider_sandbox_id
        FROM developer_platform.sandbox_sessions AS ss
        INNER JOIN developer_platform.projects AS p ON p.id = ss.project_id
        INNER JOIN developer_platform.workspace_members AS wm ON wm.workspace_id = p.workspace_id
        WHERE ss.id = ${sessionId}::uuid
          AND ss.owner_user_id = ${auth.user.id}::uuid
          AND wm.user_id = ${auth.user.id}::uuid
          AND wm.membership_role IN ('owner', 'editor')
          AND ss.status IN ('running', 'paused', 'provisioning')
        LIMIT 1
      `;
      const session = Array.isArray(rows) ? rows[0] as { provider_sandbox_id: string } | undefined : undefined;
      if (!session?.provider_sandbox_id) {
        return res.status(404).json({ error: "Sandbox session not found or access denied." });
      }

      await Sandbox.connect(session.provider_sandbox_id).then((sandbox) => sandbox.kill());
      await sql`
        UPDATE developer_platform.sandbox_sessions
        SET status = 'stopped', stopped_at = now(), updated_at = now()
        WHERE id = ${sessionId}::uuid
          AND owner_user_id = ${auth.user.id}::uuid
      `;
      await sql`
        INSERT INTO developer_platform.activity_events (
          workspace_id, project_id, actor_user_id, event_type,
          resource_type, resource_id
        )
        SELECT
          p.workspace_id, ss.project_id, ${auth.user.id}::uuid,
          'sandbox.stopped', 'sandbox_session', ss.id
        FROM developer_platform.sandbox_sessions AS ss
        INNER JOIN developer_platform.projects AS p ON p.id = ss.project_id
        WHERE ss.id = ${sessionId}::uuid
      `.catch(() => undefined);
      return res.status(200).json({ stopped: true });
    } catch {
      return res.status(502).json({ error: "The sandbox could not be stopped." });
    }
  }

  const projectId = readProjectId(req.body);
  if (!projectId) return res.status(400).json({ error: "A valid project ID is required." });

  let project: { id: string; workspace_id: string } | undefined;
  try {
    const rows = await sql`
      SELECT p.id, p.workspace_id
      FROM developer_platform.projects AS p
      INNER JOIN developer_platform.workspace_members AS wm
        ON wm.workspace_id = p.workspace_id
      WHERE p.id = ${projectId}::uuid
        AND wm.user_id = ${auth.user.id}::uuid
        AND wm.membership_role IN ('owner', 'editor')
      LIMIT 1
    `;
    project = Array.isArray(rows) ? rows[0] as typeof project : undefined;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/relation .* does not exist|schema .* does not exist/i.test(message)) {
      return res.status(503).json({
        error: "Developer storage has not been initialized.",
        code: "DATABASE_SCHEMA_NOT_READY",
      });
    }
    return res.status(500).json({ error: "Unable to validate project access." });
  }

  if (!project) return res.status(404).json({ error: "Project not found or access denied." });

  try {
    await sql`
      UPDATE developer_platform.sandbox_sessions
      SET status = 'expired', updated_at = now()
      WHERE owner_user_id = ${auth.user.id}::uuid
        AND status = 'running'
        AND expires_at <= now()
    `;

    const existingRows = await sql`
      SELECT id, status, started_at, expires_at
      FROM developer_platform.sandbox_sessions
      WHERE project_id = ${project.id}::uuid
        AND owner_user_id = ${auth.user.id}::uuid
        AND status = 'running'
        AND expires_at > now()
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const existing = Array.isArray(existingRows)
      ? existingRows[0] as { id: string; status: string; started_at: string; expires_at: string } | undefined
      : undefined;
    if (existing) {
      return res.status(200).json({ session: existing, reused: true });
    }

    const activeRows = await sql`
      SELECT count(*)::integer AS active_count
      FROM developer_platform.sandbox_sessions
      WHERE owner_user_id = ${auth.user.id}::uuid
        AND status = 'running'
        AND expires_at > now()
    `;
    const activeCount = Array.isArray(activeRows)
      ? Number((activeRows[0] as { active_count?: number } | undefined)?.active_count ?? 0)
      : 0;
    if (activeCount >= 2) {
      return res.status(429).json({
        error: "You already have two active development sandboxes. Stop one before starting another.",
        code: "SANDBOX_CONCURRENCY_LIMIT",
      });
    }
  } catch {
    return res.status(500).json({ error: "Unable to check your active sandbox sessions." });
  }

  let sandbox: Awaited<ReturnType<typeof createWorkspaceSandbox>>;
  try {
    sandbox = await createWorkspaceSandbox({
      ownerUserId: auth.user.id,
      workspaceId: project.workspace_id,
      projectId: project.id,
    });
  } catch (error) {
    if (error instanceof SandboxNotConfiguredError) {
      return res.status(503).json({
        error: "E2B is not configured. Set the server-side E2B_API_KEY and E2B_TEMPLATE_ID.",
        code: "E2B_NOT_CONFIGURED",
      });
    }
    return res.status(502).json({ error: "The isolated development sandbox could not be started." });
  }

  try {
    const expiresAt = new Date(Date.now() + SANDBOX_TIMEOUT_MS);
    const rows = await sql`
      INSERT INTO developer_platform.sandbox_sessions (
        project_id, owner_user_id, provider, provider_sandbox_id,
        status, started_at, expires_at
      )
      VALUES (
        ${project.id}::uuid, ${auth.user.id}::uuid, 'e2b',
        ${sandbox.sandboxId}, 'running', now(), ${expiresAt.toISOString()}::timestamptz
      )
      RETURNING id, status, started_at, expires_at
    `;
    const session = Array.isArray(rows)
      ? rows[0] as { id: string; status: string; started_at: string; expires_at: string } | undefined
      : undefined;
    if (!session) throw new Error("Sandbox session record was not created.");

    await sql`
      INSERT INTO developer_platform.activity_events (
        workspace_id, project_id, actor_user_id, event_type, resource_type, resource_id
      )
      VALUES (
        ${project.workspace_id}::uuid, ${project.id}::uuid,
        ${auth.user.id}::uuid, 'sandbox.started', 'sandbox_session', ${session.id}
      )
    `.catch(() => undefined);

    return res.status(201).json({ session });
  } catch {
    await sandbox.kill().catch(() => undefined);
    return res.status(500).json({ error: "The sandbox session could not be recorded." });
  }
}

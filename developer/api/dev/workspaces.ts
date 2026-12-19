import { randomUUID } from "node:crypto";
import {
  authenticateDeveloper,
} from "../_lib/neon-auth";
import {
  DatabaseNotConfiguredError,
  getDeveloperDatabase,
} from "../_lib/database";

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

function setPrivateHeaders(res: ApiResponse) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vary", "Authorization");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
}

function parseWorkspaceName(body: unknown): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const value = (body as Record<string, unknown>).name;
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= 120 ? name : null;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  setPrivateHeaders(res);
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const auth = await authenticateDeveloper(req.headers.authorization);
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  let sql: ReturnType<typeof getDeveloperDatabase>;
  try {
    sql = getDeveloperDatabase();
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return res.status(503).json({
        error: "Developer workspace storage is not configured yet.",
        code: "DATABASE_NOT_CONFIGURED",
      });
    }
    return res.status(500).json({ error: "Unable to initialize developer storage." });
  }

  try {
    if (req.method === "GET") {
      const rows = await sql`
        SELECT
          w.id,
          w.name,
          w.slug,
          w.description,
          w.created_at,
          w.updated_at,
          wm.membership_role
        FROM developer_platform.workspace_members AS wm
        INNER JOIN developer_platform.workspaces AS w
          ON w.id = wm.workspace_id
        WHERE wm.user_id = ${auth.user.id}::uuid
        ORDER BY w.updated_at DESC
        LIMIT 100
      `;
      return res.status(200).json({ workspaces: rows });
    }

    const name = parseWorkspaceName(req.body);
    if (!name) {
      return res.status(400).json({
        error: "Workspace name must contain between 1 and 120 characters.",
      });
    }

    const slugBase = name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 72) || "workspace";
    const slug = `${slugBase}-${randomUUID().slice(0, 8)}`;

    const rows = await sql`
      WITH created AS (
        INSERT INTO developer_platform.workspaces (
          owner_user_id, name, slug
        )
        VALUES (${auth.user.id}::uuid, ${name}, ${slug})
        RETURNING id, name, slug, description, created_at, updated_at
      ),
      membership AS (
        INSERT INTO developer_platform.workspace_members (
          workspace_id, user_id, membership_role
        )
        SELECT id, ${auth.user.id}::uuid, 'owner'
        FROM created
        RETURNING workspace_id
      )
      SELECT
        created.id,
        created.name,
        created.slug,
        created.description,
        created.created_at,
        created.updated_at,
        'owner'::text AS membership_role
      FROM created
      INNER JOIN membership ON membership.workspace_id = created.id
    `;

    const workspace = Array.isArray(rows)
      ? rows[0] as { id: string; name: string; slug: string; description: string | null; created_at: string; updated_at: string; membership_role: string } | undefined
      : undefined;
    if (!workspace) {
      return res.status(500).json({ error: "The workspace could not be created." });
    }

    await sql`
      INSERT INTO developer_platform.activity_events (
        workspace_id, actor_user_id, event_type, resource_type, resource_id
      )
      VALUES (
        ${workspace.id}::uuid, ${auth.user.id}::uuid,
        'workspace.created', 'workspace', ${workspace.id}
      )
    `.catch(() => undefined);

    return res.status(201).json({ workspace });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/relation .* does not exist|schema .* does not exist/i.test(message)) {
      return res.status(503).json({
        error: "Developer workspace storage has not been initialized.",
        code: "DATABASE_SCHEMA_NOT_READY",
      });
    }
    return res.status(500).json({ error: "The workspace request could not be completed." });
  }
}

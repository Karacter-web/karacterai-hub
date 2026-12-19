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

function readBody(body: unknown): { workspaceId: string; name: string } | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;
  if (typeof input.workspaceId !== "string") return null;
  if (typeof input.name !== "string") return null;
  const name = input.name.trim();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.workspaceId) ||
    name.length < 1 ||
    name.length > 120
  ) return null;
  return { workspaceId: input.workspaceId, name };
}

function slugify(value: string) {
  return value.toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72) || "project";
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vary", "Authorization");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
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
        error: "Developer workspace storage is not configured yet.",
        code: "DATABASE_NOT_CONFIGURED",
      });
    }
    return res.status(500).json({ error: "Unable to initialize developer storage." });
  }

  try {
    if (req.method === "GET") {
      const rows = await sql`
        SELECT p.id, p.workspace_id, p.name, p.slug, p.repository_url,
          p.default_branch, p.created_at, p.updated_at
        FROM developer_platform.projects AS p
        INNER JOIN developer_platform.workspace_members AS wm
          ON wm.workspace_id = p.workspace_id
        WHERE wm.user_id = ${auth.user.id}::uuid
        ORDER BY p.updated_at DESC
        LIMIT 100
      `;
      return res.status(200).json({ projects: rows });
    }

    const input = readBody(req.body);
    if (!input) {
      return res.status(400).json({ error: "A valid workspace ID and project name are required." });
    }

    const suffix = crypto.randomUUID().slice(0, 8);
    const slug = `${slugify(input.name)}-${suffix}`;
    const rows = await sql`
      INSERT INTO developer_platform.projects (
        workspace_id, created_by_user_id, name, slug
      )
      SELECT
        w.id, ${auth.user.id}::uuid, ${input.name}, ${slug}
      FROM developer_platform.workspaces AS w
      INNER JOIN developer_platform.workspace_members AS wm
        ON wm.workspace_id = w.id
      WHERE w.id = ${input.workspaceId}::uuid
        AND wm.user_id = ${auth.user.id}::uuid
        AND wm.membership_role IN ('owner', 'editor')
      RETURNING id, workspace_id, name, slug, repository_url,
        default_branch, created_at, updated_at
    `;

    const project = Array.isArray(rows)
      ? rows[0] as { id: string; workspace_id: string; name: string; slug: string; repository_url: string | null; default_branch: string; created_at: string; updated_at: string } | undefined
      : undefined;
    if (!project) {
      return res.status(404).json({
        error: "Workspace not found or you do not have permission to create projects.",
      });
    }

    await sql`
      INSERT INTO developer_platform.activity_events (
        workspace_id, project_id, actor_user_id, event_type, resource_type, resource_id
      )
      VALUES (
        ${input.workspaceId}::uuid, ${project.id}::uuid,
        ${auth.user.id}::uuid, 'project.created', 'project', ${project.id}
      )
    `.catch(() => undefined);

    return res.status(201).json({ project });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/relation .* does not exist|schema .* does not exist/i.test(message)) {
      return res.status(503).json({
        error: "Developer workspace storage has not been initialized.",
        code: "DATABASE_SCHEMA_NOT_READY",
      });
    }
    return res.status(500).json({ error: "The project request could not be completed." });
  }
}

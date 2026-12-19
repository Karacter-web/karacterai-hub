import { authenticateDeveloper } from "../_lib/neon-auth";
import {
  DatabaseNotConfiguredError,
  getDeveloperDatabase,
} from "../_lib/database";

type ApiRequest = {
  method?: string;
  headers: { authorization?: string | string[] };
};
type ApiResponse = {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(body: unknown): void;
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vary", "Authorization");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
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
        error: "Developer storage is not configured.",
        code: "DATABASE_NOT_CONFIGURED",
      });
    }
    return res.status(500).json({ error: "Unable to initialize developer storage." });
  }

  try {
    const events = await sql`
      SELECT
        ae.id,
        ae.event_type,
        ae.resource_type,
        ae.resource_id,
        ae.metadata,
        ae.created_at,
        w.name AS workspace_name,
        p.name AS project_name
      FROM developer_platform.activity_events AS ae
      LEFT JOIN developer_platform.workspaces AS w
        ON w.id = ae.workspace_id
      LEFT JOIN developer_platform.projects AS p
        ON p.id = ae.project_id
      WHERE
        ae.actor_user_id = ${auth.user.id}::uuid
        OR EXISTS (
          SELECT 1
          FROM developer_platform.workspace_members AS wm
          WHERE wm.workspace_id = ae.workspace_id
            AND wm.user_id = ${auth.user.id}::uuid
        )
      ORDER BY ae.created_at DESC
      LIMIT 100
    `;
    return res.status(200).json({ events });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/relation .* does not exist|schema .* does not exist/i.test(message)) {
      return res.status(503).json({
        error: "Developer activity storage has not been initialized.",
        code: "DATABASE_SCHEMA_NOT_READY",
      });
    }
    return res.status(500).json({ error: "The activity feed could not be loaded." });
  }
}

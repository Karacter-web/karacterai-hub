import { Sandbox } from "e2b";
import { authenticateDeveloper } from "../../_lib/neon-auth";
import {
  DatabaseNotConfiguredError,
  getDeveloperDatabase,
} from "../../_lib/database";
import {
  MAX_FILE_BYTES,
  resolveWorkspaceFilePath,
  workspaceDirectoryPath,
} from "../../_lib/e2b";

type ApiRequest = {
  method?: string;
  headers: { authorization?: string | string[] };
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
};
type ApiResponse = {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(body: unknown): void;
};

function queryString(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
function bodyInput(body: unknown): Record<string, unknown> | null {
  return body && typeof body === "object" && !Array.isArray(body)
    ? body as Record<string, unknown>
    : null;
}

class UnsafeWorkspacePathError extends Error {
  constructor() {
    super("Workspace paths cannot traverse symbolic links or non-directory parents.");
    this.name = "UnsafeWorkspacePathError";
  }
}

async function assertNoSymlinkTraversal(
  sandbox: Sandbox,
  absolutePath: string,
  allowMissing: boolean,
) {
  const parts = absolutePath === "/workspace"
    ? []
    : absolutePath.slice("/workspace/".length).split("/");
  let current = "/workspace";

  const root = await sandbox.files.getInfo(current);
  if (root.type !== "dir" || root.symlinkTarget) throw new UnsafeWorkspacePathError();

  for (let i = 0; i < parts.length; i++) {
    current = `${current}/${parts[i]}`;
    let info;
    try {
      info = await sandbox.files.getInfo(current);
    } catch (error) {
      if (allowMissing && /not found|404/i.test(error instanceof Error ? error.message : "")) {
        break;
      }
      throw error;
    }

    if (info.type === "symlink" || info.symlinkTarget) {
      throw new UnsafeWorkspacePathError();
    }
    if (i < parts.length - 1 && info.type !== "dir") {
      throw new UnsafeWorkspacePathError();
    }
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vary", "Authorization");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET" && req.method !== "PUT") {
    res.setHeader("Allow", "GET, PUT");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const auth = await authenticateDeveloper(req.headers.authorization);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  const body = bodyInput(req.body);
  const sessionId = req.method === "GET"
    ? queryString(req.query?.sessionId)
    : body?.sessionId;
  const pathValue = req.method === "GET"
    ? queryString(req.query?.path)
    : body?.path;

  if (
    typeof sessionId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
  ) return res.status(400).json({ error: "A valid sandbox session ID is required." });

  const action = req.method === "GET" ? queryString(req.query?.action) ?? "read" : "write";
  const filePath = action === "list"
    ? workspaceDirectoryPath(pathValue)
    : resolveWorkspaceFilePath(pathValue);
  if (!filePath) return res.status(400).json({ error: "The requested workspace path is invalid." });

  let content: string | undefined;
  if (req.method === "PUT") {
    if (typeof body?.content !== "string") {
      return res.status(400).json({ error: "File content must be a UTF-8 string." });
    }
    if (Buffer.byteLength(body.content, "utf8") > MAX_FILE_BYTES) {
      return res.status(413).json({ error: "File content exceeds the 256 KB limit." });
    }
    content = body.content;
  }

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
      WHERE ss.id = ${sessionId}::uuid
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
    await assertNoSymlinkTraversal(sandbox, filePath, req.method === "PUT");
    if (action === "list") {
      if (req.method !== "GET") return res.status(400).json({ error: "Invalid file operation." });
      const entries = await sandbox.files.list(filePath, { depth: 3 });
      return res.status(200).json({
        entries: entries.map((entry) => ({
          path: entry.path,
          name: entry.name,
          type: entry.type,
          size: entry.size,
          modifiedTime: entry.modifiedTime?.toISOString(),
        })),
      });
    }

    if (req.method === "GET") {
      const info = await sandbox.files.getInfo(filePath);
      if (info.size > MAX_FILE_BYTES) {
        return res.status(413).json({ error: "File exceeds the 256 KB read limit." });
      }
      const text = await sandbox.files.read(filePath);
      return res.status(200).json({ path: pathValue, content: text });
    }

    const parent = filePath.slice(0, filePath.lastIndexOf("/")) || "/workspace";
    await sandbox.files.makeDir(parent);
    await sandbox.files.write(filePath, content ?? "");
    await sql`
      INSERT INTO developer_platform.activity_events (
        workspace_id, project_id, actor_user_id, event_type,
        resource_type, resource_id
      )
      VALUES (
        ${session.workspace_id}::uuid, ${session.project_id}::uuid,
        ${auth.user.id}::uuid, 'sandbox.file.updated',
        'sandbox_session', ${sessionId}
      )
    `;
    return res.status(200).json({ saved: true, path: pathValue });
  } catch (error) {
    if (error instanceof UnsafeWorkspacePathError) {
      return res.status(400).json({ error: error.message });
    }
    const message = error instanceof Error ? error.message : "";
    if (/not found/i.test(message)) return res.status(404).json({ error: "Workspace file not found." });
    return res.status(502).json({ error: "Sandbox file operation failed." });
  }
}

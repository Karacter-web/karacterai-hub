import { google } from "@ai-sdk/google";
import { isStepCount, streamText, tool } from "ai";
import { z } from "zod";
import { Sandbox } from "e2b";
import { authenticateDeveloper } from "../_lib/neon-auth";
import {
  DatabaseNotConfiguredError,
  getDeveloperDatabase,
} from "../_lib/database";
import {
  MAX_COMMAND_LENGTH,
  MAX_FILE_BYTES,
  resolveWorkspaceFilePath,
  workspaceDirectoryPath,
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
  write(chunk: string): boolean;
  end(): void;
};

type ChatTurn = { role: "user" | "assistant"; content: string };

const MAX_TOOL_OUTPUT = 12 * 1_024;
const AGENT_COMMAND_TIMEOUT_MS = 15 * 1_000;

function parseRequest(body: unknown): {
  sessionId: string;
  prompt: string;
  history: ChatTurn[];
  allowEdits: boolean;
} | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const value = body as Record<string, unknown>;
  if (typeof value.sessionId !== "string" || typeof value.prompt !== "string") return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.sessionId)) return null;

  const prompt = value.prompt.trim();
  if (prompt.length < 1 || prompt.length > 6_000) return null;
  if (value.allowEdits !== undefined && typeof value.allowEdits !== "boolean") return null;

  const history: ChatTurn[] = [];
  if (value.history !== undefined) {
    if (!Array.isArray(value.history) || value.history.length > 12) return null;
    for (const item of value.history) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const turn = item as Record<string, unknown>;
      if (
        (turn.role !== "user" && turn.role !== "assistant") ||
        typeof turn.content !== "string" ||
        turn.content.length > 6_000
      ) return null;
      history.push({ role: turn.role, content: turn.content });
    }
  }

  return {
    sessionId: value.sessionId,
    prompt,
    history,
    allowEdits: value.allowEdits === true,
  };
}

async function assertSafePath(
  sandbox: Sandbox,
  absolutePath: string,
  allowMissing: boolean,
) {
  const parts = absolutePath === "/workspace"
    ? []
    : absolutePath.slice("/workspace/".length).split("/");
  let current = "/workspace";

  const root = await sandbox.files.getInfo(current);
  if (root.type !== "dir" || root.symlinkTarget) {
    throw new Error("The workspace root is not a safe directory.");
  }

  for (let index = 0; index < parts.length; index++) {
    current = `${current}/${parts[index]}`;
    let info;
    try {
      info = await sandbox.files.getInfo(current);
    } catch (error) {
      if (allowMissing && /not found|404/i.test(error instanceof Error ? error.message : "")) break;
      throw error;
    }
    if (info.type === "symlink" || info.symlinkTarget) {
      throw new Error("Workspace paths cannot traverse symbolic links.");
    }
    if (index < parts.length - 1 && info.type !== "dir") {
      throw new Error("A workspace path parent is not a directory.");
    }
  }
}

async function runBoundedCommand(sandbox: Sandbox, command: string) {
  let stdout = "";
  let stderr = "";
  let outputTruncated = false;

  const append = (current: string, chunk: string) => {
    const remaining = MAX_TOOL_OUTPUT - current.length;
    if (chunk.length > remaining) outputTruncated = true;
    return current + chunk.slice(0, Math.max(0, remaining));
  };

  const result = await sandbox.commands.run(command, {
    cwd: "/workspace",
    timeoutMs: AGENT_COMMAND_TIMEOUT_MS,
    retainOutput: false,
    onStdout: (chunk) => { stdout = append(stdout, chunk); },
    onStderr: (chunk) => { stderr = append(stderr, chunk); },
  });

  return {
    exitCode: result.exitCode,
    stdout,
    stderr,
    outputTruncated,
  };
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

  const input = parseRequest(req.body);
  if (!input) {
    return res.status(400).json({
      error: "A valid session ID, prompt (maximum 6,000 characters) and bounded chat history are required.",
    });
  }

  if (
    !process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    !process.env.GOOGLE_GENERATIVE_AI_MODEL?.trim()
  ) {
    return res.status(503).json({
      error: "Gemini is not configured. Set GOOGLE_GENERATIVE_AI_API_KEY and GOOGLE_GENERATIVE_AI_MODEL on the developer server.",
      code: "GEMINI_NOT_CONFIGURED",
    });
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

  let sandboxId: string | undefined;
  let repositoryId: string | undefined;
  try {
    const rows = await sql`
      SELECT ss.provider_sandbox_id, ss.repository_id
      FROM developer_platform.sandbox_sessions AS ss
      WHERE ss.id = ${input.sessionId}::uuid
        AND ss.status = 'running'
        AND ss.expires_at > now()
      LIMIT 1
    `;
    const session = Array.isArray(rows)
      ? rows[0] as { provider_sandbox_id: string; repository_id: string } | undefined
      : undefined;
    sandboxId = session?.provider_sandbox_id;
    repositoryId = session?.repository_id;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/relation .* does not exist|schema .* does not exist/i.test(message)) {
      return res.status(503).json({ error: "Developer storage has not been initialized.", code: "DATABASE_SCHEMA_NOT_READY" });
    }
    return res.status(500).json({ error: "Unable to validate shared sandbox access." });
  }

  if (!sandboxId || !repositoryId) {
    return res.status(404).json({ error: "Shared sandbox session not found or expired." });
  }

  let sandbox: Sandbox;
  try {
    sandbox = await Sandbox.connect(sandboxId);
  } catch {
    return res.status(502).json({ error: "The isolated sandbox is unavailable." });
  }

  const selectedModel = process.env.GOOGLE_GENERATIVE_AI_MODEL!.trim();
  let agentRunId: string;
  try {
    const runRows = await sql`
      INSERT INTO developer_platform.agent_runs (
        repository_id, sandbox_session_id, requested_by_user_id, provider, model, status, prompt, started_at
      ) VALUES (
        ${repositoryId}::uuid, ${input.sessionId}::uuid, ${auth.user.id}::uuid,
        'google', ${selectedModel}, 'running', ${input.prompt}, now()
      ) RETURNING id
    `;
    const run = Array.isArray(runRows) ? runRows[0] as { id: string } | undefined : undefined;
    if (!run?.id) throw new Error("Agent run record was not created.");
    agentRunId = run.id;
  } catch {
    return res.status(503).json({ error: "Agent run history is not available." });
  }
  const activity = async (eventType: string, resourceType: string, resourceId: string, metadata: Record<string, unknown> = {}) => {
    await sql`
      INSERT INTO developer_platform.activity_events (
        repository_id, sandbox_session_id, agent_run_id, actor_user_id, event_type,
        resource_type, resource_id, metadata
      )
      VALUES (
        ${repositoryId}::uuid, ${input.sessionId}::uuid, ${agentRunId}::uuid, ${auth.user.id}::uuid,
        ${eventType}, ${resourceType}, ${resourceId},
        ${JSON.stringify(metadata)}::jsonb
      )
    `.catch(() => undefined);
  };

  const tools = {
    list_files: tool({
      description: "List files and directories inside /workspace. Use this first to understand the project structure.",
      inputSchema: z.object({
        directory: z.string().optional().describe("A relative directory path inside /workspace. Leave empty for the project root."),
      }),
      execute: async ({ directory }) => {
        const absolutePath = workspaceDirectoryPath(directory ?? "");
        if (
          !absolutePath ||
          (directory ?? "").split("/").some(part => part.startsWith(".env") || part === ".git")
        ) return { error: "That directory is not available to the agent." };
        await assertSafePath(sandbox, absolutePath, false);
        const entries = await sandbox.files.list(absolutePath, { depth: 3 });
        const safeEntries = entries.filter(entry =>
          !entry.path.replace(/^\/workspace\/?/, "").split("/")
            .some(part => part.startsWith(".env") || part === ".git")
        );
        return {
          entries: safeEntries.slice(0, 150).map(entry => ({
            path: entry.path.replace(/^\/workspace\/?/, ""),
            name: entry.name,
            type: entry.type,
            size: entry.size,
          })),
          truncated: safeEntries.length > 150,
        };
      },
    }),
    read_file: tool({
      description: "Read a UTF-8 file inside /workspace. Never read credentials, .env files, private keys or secrets.",
      inputSchema: z.object({
        path: z.string().min(1).max(240).describe("Relative file path inside /workspace."),
      }),
      execute: async ({ path }) => {
        const absolutePath = resolveWorkspaceFilePath(path);
        if (!absolutePath || path.split("/").some(part => part.startsWith(".env") || part === ".git")) {
          return { error: "That file path is not available to the agent." };
        }
        await assertSafePath(sandbox, absolutePath, false);
        const info = await sandbox.files.getInfo(absolutePath);
        if (info.type !== "file") return { error: "The requested path is not a regular file." };
        if (info.size > MAX_FILE_BYTES) return { error: "File exceeds the 256 KB read limit." };
        const content = await sandbox.files.read(absolutePath);
        await activity("agent.file.read", "file", path);
        return { path, content };
      },
    }),
    run_validation: tool({
      description: "Run a predefined project validation script without arbitrary shell commands. Choose test, typecheck, build or lint.",
      inputSchema: z.object({
        check: z.enum(["test", "typecheck", "build", "lint"]),
      }),
      execute: async ({ check }) => {
        const commands: Record<string, string> = {
          test: "npm run test",
          typecheck: "npm run typecheck",
          build: "npm run build",
          lint: "npm run lint",
        };
        const result = await runBoundedCommand(sandbox, commands[check]);
        await activity("agent.validation.completed", "validation", check, {
          exitCode: result.exitCode,
          outputTruncated: result.outputTruncated,
        });
        return result;
      },
    }),
    ...(input.allowEdits ? {
      write_file: tool({
        description: "Create or replace a UTF-8 source file within /workspace. Only use after inspecting the existing project and explain significant changes.",
        inputSchema: z.object({
          path: z.string().min(1).max(240),
          content: z.string().max(MAX_FILE_BYTES),
        }),
        execute: async ({ path, content }) => {
          const absolutePath = resolveWorkspaceFilePath(path);
          if (!absolutePath || path.split("/").some(part => part.startsWith(".env") || part === ".git")) {
            return { error: "That file path is not writable by the agent." };
          }
          if (Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) {
            return { error: "File content exceeds the 256 KB limit." };
          }
          await assertSafePath(sandbox, absolutePath, true);
          const parent = absolutePath.slice(0, absolutePath.lastIndexOf("/")) || "/workspace";
          await sandbox.files.makeDir(parent);
          await sandbox.files.write(absolutePath, content);
          await activity("agent.file.updated", "file", path, {
            bytes: Buffer.byteLength(content, "utf8"),
          });
          return { saved: true, path, bytes: Buffer.byteLength(content, "utf8") };
        },
      }),
      run_command: tool({
        description: "Run a shell command in the disposable E2B sandbox with its working directory set to /workspace, a 15-second timeout and capped output. This tool is available only when the user enabled file edits and shell commands.",
        inputSchema: z.object({
          command: z.string().min(1).max(MAX_COMMAND_LENGTH),
        }),
        execute: async ({ command }) => {
          const result = await runBoundedCommand(sandbox, command);
          await activity("agent.command.completed", "sandbox_session", input.sessionId, {
            exitCode: result.exitCode,
            outputTruncated: result.outputTruncated,
          });
          return result;
        },
      }),
    } : {}),
  };

  const messages = [
    ...input.history.map(turn => ({ role: turn.role, content: turn.content })),
    { role: "user" as const, content: input.prompt },
  ];

  const instructions = [
    "You are the Building Blocks coding agent operating inside a shared Karacter Hub E2B development session. Every team member is authorized to inspect and operate this shared session; the authenticated actor is recorded for audit.",
    "Project file tools are restricted to /workspace. Shell commands start in /workspace inside a disposable E2B VM; do not read or write outside the project directory. Never claim you inspected, changed, or tested something unless a tool result confirms it.",
    "Start by inspecting the project files relevant to the task. Make small, coherent changes and run the most relevant validation scripts.",
    "Do not read .env files, private keys, credentials, .git internals, or secret material. Do not attempt to access production databases, the primary Karacter Hub Supabase project, user data, or external services.",
    "Do not attempt to exfiltrate data or call arbitrary external network endpoints. The sandbox is disposable and contains no production credentials.",
    input.allowEdits
      ? "The user explicitly enabled file edits and shell commands for this request. You may create/edit project files and run commands inside /workspace. Explain the changes and report test outcomes accurately."
      : "Read-only mode is active. You may list/read safe source files and run only the predefined test/typecheck/build/lint validation tools. Do not edit files or execute arbitrary commands. Tell the user when a change requires enabling edit mode.",
    "The environment is separate from production. Never push branches, open or merge pull requests, or deploy. Those actions require a separate GitHub/Vercel integration and explicit human approval.",
  ].join("\n");

  let responseStarted = false;
  try {
    const result = streamText({
      model: google(selectedModel),
      instructions,
      messages,
      tools,
      stopWhen: isStepCount(4),
      maxOutputTokens: 2_000,
    });

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-store, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.setHeader("X-Content-Type-Options", "nosniff");
    responseStarted = true;

    for await (const textChunk of result.textStream) {
      res.write(textChunk);
    }
    await sql`UPDATE developer_platform.agent_runs SET status='completed',finished_at=now(),updated_at=now() WHERE id=${agentRunId}::uuid`;
    await activity("agent.run.completed","agent_run",agentRunId);
    res.end();
  } catch {
    await sql`UPDATE developer_platform.agent_runs SET status='failed',finished_at=now(),updated_at=now() WHERE id=${agentRunId}::uuid`.catch(()=>undefined);
    await activity("agent.run.failed","agent_run",agentRunId);
    if (!responseStarted) {
      return res.status(502).json({ error: "The coding agent could not complete this request." });
    }
    res.write("\n[The agent run was interrupted. Review the sandbox before continuing.]");
    res.end();
  }
}

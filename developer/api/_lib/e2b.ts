import { Sandbox } from "e2b";

export const SANDBOX_TIMEOUT_MS = 20 * 60 * 1_000;
export const COMMAND_TIMEOUT_MS = 30 * 1_000;
export const MAX_COMMAND_LENGTH = 4_000;
export const MAX_FILE_BYTES = 256 * 1_024;

export class SandboxNotConfiguredError extends Error {
  constructor() {
    super("E2B sandbox execution is not configured.");
    this.name = "SandboxNotConfiguredError";
  }
}

export function getE2BTemplateId(): string {
  const apiKey = process.env.E2B_API_KEY?.trim();
  const templateId = process.env.E2B_TEMPLATE_ID?.trim();
  if (!apiKey || !templateId) throw new SandboxNotConfiguredError();
  return templateId;
}

export async function createWorkspaceSandbox(input: {
  ownerUserId: string;
  workspaceId: string;
  projectId: string;
}) {
  const templateId = getE2BTemplateId();
  const allowInternetAccess = process.env.E2B_ALLOW_INTERNET_ACCESS === "true";
  const sandbox = await Sandbox.create(templateId, {
    timeoutMs: SANDBOX_TIMEOUT_MS,
    allowInternetAccess,
    metadata: {
      application: "building-blocks",
      ownerUserId: input.ownerUserId,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
    },
  });

  try {
    await sandbox.files.makeDir("/workspace");
    await sandbox.files.write(
      "/workspace/README.md",
      "# Building Blocks project\n\nYour files run inside an isolated E2B sandbox.\n",
    );
    await sandbox.files.write(
      "/workspace/index.ts",
      'function hello() {\n  return "Hello from Building Blocks";\n}\n\nconsole.log(hello());\n',
    );
    await sandbox.files.write(
      "/workspace/package.json",
      JSON.stringify({ name: "building-blocks-project", private: true, type: "module", scripts: { start: "node index.ts" } }, null, 2) + "\n",
    );
    return sandbox;
  } catch (error) {
    await sandbox.kill().catch(() => undefined);
    throw error;
  }
}

export function resolveWorkspaceFilePath(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 240) {
    return null;
  }
  if (value.startsWith("/") || value.includes("\\") || value.includes("\0")) {
    return null;
  }

  const segments = value.split("/");
  if (segments.some((segment) =>
    segment.length === 0 || segment === "." || segment === ".."
  )) return null;

  return `/workspace/${segments.join("/")}`;
}

export function workspaceDirectoryPath(value: unknown): string | null {
  if (value === "" || value === undefined) return "/workspace";
  return resolveWorkspaceFilePath(value);
}

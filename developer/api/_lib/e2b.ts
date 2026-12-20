import { Sandbox } from "e2b";
import { getInstallationTokenForClone } from "./github";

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
  actorUserId: string;
  repositoryFullName: string;
}) {
  const templateId = getE2BTemplateId();
  const allowInternetAccess = process.env.E2B_ALLOW_INTERNET_ACCESS === "true";
  const [owner, name] = input.repositoryFullName.split("/");
  if (!owner || !name || owner.toLowerCase() !== "karacter-web") {
    throw new Error("Only Karacter-web repositories can be opened.");
  }
  const token = await getInstallationTokenForClone();
  const sandbox = await Sandbox.create(templateId, {
    timeoutMs: SANDBOX_TIMEOUT_MS,
    allowInternetAccess,
    metadata: {
      application: "building-blocks",
      repository: input.repositoryFullName,
      createdByUserId: input.actorUserId,
    },
  });

  try {
    const clone = await sandbox.commands.run(
      `git -c http.extraheader="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$GITHUB_TOKEN" | base64 -w0)" clone --depth 1 https://github.com/${owner}/${name}.git /workspace && git -C /workspace remote set-url origin https://github.com/${owner}/${name}.git && git -C /workspace status --short --branch`,
      { timeoutMs: 120_000, retainOutput: false, envs: { GITHUB_TOKEN: token } },
    );
    if (clone.exitCode !== 0) {
      throw new Error("The selected GitHub repository could not be cloned into E2B.");
    }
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

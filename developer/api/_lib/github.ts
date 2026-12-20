import { SignJWT, importPKCS8 } from "jose";

export type GitHubRepository = {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  default_branch: string;
  private: boolean;
  description: string | null;
  archived: boolean;
};

export class GitHubIntegrationNotConfiguredError extends Error {
  constructor() {
    super("The platform GitHub App is not configured.");
    this.name = "GitHubIntegrationNotConfiguredError";
  }
}

async function installationToken(): Promise<string> {
  const appId = process.env.GITHUB_APP_ID?.trim();
  const installationId = process.env.GITHUB_INSTALLATION_ID?.trim();
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!appId || !installationId || !privateKey) throw new GitHubIntegrationNotConfiguredError();

  const key = await importPKCS8(privateKey, "RS256");
  const now = Math.floor(Date.now() / 1000);
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(appId)
    .setIssuedAt(now - 30)
    .setExpirationTime(now + 8 * 60)
    .sign(key);

  const response = await fetch(`https://api.github.com/app/installations/${encodeURIComponent(installationId)}/access_tokens`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${jwt}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });
  if (!response.ok) throw new Error("The platform GitHub App could not issue an installation token.");
  const payload = await response.json() as { token?: string };
  if (!payload.token) throw new Error("GitHub did not return an installation token.");
  return payload.token;
}

export async function listPlatformRepositories(): Promise<GitHubRepository[]> {
  const token = await installationToken();
  const result: GitHubRepository[] = [];
  for (let page = 1; page <= 10; page++) {
    const response = await fetch(`https://api.github.com/installation/repositories?per_page=100&page=${page}`, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
    if (!response.ok) throw new Error("The installed GitHub App could not list its repositories.");
    const payload = await response.json() as { repositories?: GitHubRepository[]; total_count?: number };
    const pageItems = payload.repositories ?? [];
    result.push(...pageItems);
    if (pageItems.length < 100 || result.length >= (payload.total_count ?? 0)) break;
  }
  return result.filter(repository =>
    repository.owner.login.toLowerCase() === "karacter-web" &&
    !repository.archived
  );
}

export async function getPlatformRepositoryCloneUrl(fullName: string): Promise<string> {
  const token = await installationToken();
  const response = await fetch(`https://api.github.com/repos/${fullName.split("/").map(encodeURIComponent).join("/")}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!response.ok) throw new Error("The selected repository is not available to the platform GitHub App.");
  const repository = await response.json() as GitHubRepository;
  if (repository.owner.login.toLowerCase() !== "karacter-web" || repository.archived) {
    throw new Error("Only active Karacter-web repositories are allowed.");
  }
  return repository.full_name;
}

export async function getInstallationTokenForClone(): Promise<string> {
  return installationToken();
}

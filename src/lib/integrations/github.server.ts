import { createClient } from "@supabase/supabase-js";

type GithubTokenPayload = {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  scope?: string;
};

export type GithubConnection = {
  connected: boolean;
  provider?: "github";
  account_id?: string;
  login?: string;
  avatar_url?: string | null;
  scopes?: string[];
  connected_at?: string;
  token_expires_at?: string | null;
  status?: "connected" | "revoked";
};

export type GithubRepository = {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  description: string | null;
  archived: boolean;
  default_branch: string;
  owner: { login: string };
};

const apiHeaders = (token: string) => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${token}`,
  "X-GitHub-Api-Version": "2022-11-28",
});

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

export function githubAppConfig() {
  return {
    appId: requiredEnv("GITHUB_APP_ID"),
    clientId: requiredEnv("GITHUB_CLIENT_ID"),
    clientSecret: requiredEnv("GITHUB_CLIENT_SECRET"),
  };
}

function serviceClient() {
  const url = requiredEnv("SUPABASE_URL");
  const key = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export async function getGithubConnection(userId: string): Promise<GithubConnection> {
  const { data, error } = await serviceClient().rpc("integration_get_github_connection", { p_user_id: userId });
  if (error) throw new Error("GitHub connection metadata could not be read.");
  return (data ?? { connected: false }) as GithubConnection;
}

async function getTokenPayload(userId: string): Promise<GithubTokenPayload> {
  const { data, error } = await serviceClient().rpc("integration_get_github_token", { p_user_id: userId });
  if (error || typeof data !== "string") throw new Error("The GitHub connection token is unavailable. Reconnect GitHub.");
  try {
    const payload = JSON.parse(data) as GithubTokenPayload;
    if (!payload.access_token) throw new Error("missing token");
    return payload;
  } catch {
    throw new Error("The stored GitHub connection is invalid. Reconnect GitHub.");
  }
}

async function saveTokenPayload(
  userId: string,
  connection: GithubConnection,
  payload: GithubTokenPayload,
  expiresAt: string | null,
  refreshExpiresAt: string | null,
) {
  if (!connection.account_id || !connection.login) throw new Error("GitHub connection metadata is incomplete.");
  const { error } = await serviceClient().rpc("integration_store_github_connection", {
    p_user_id: userId,
    p_account_id: connection.account_id,
    p_login: connection.login,
    p_avatar_url: connection.avatar_url ?? null,
    p_scopes: connection.scopes ?? [],
    p_token_payload: payload,
    p_token_expires_at: expiresAt,
    p_refresh_token_expires_at: refreshExpiresAt,
  });
  if (error) throw new Error("The refreshed GitHub connection could not be saved.");
}

async function refreshGithubToken(
  userId: string,
  connection: GithubConnection,
  payload: GithubTokenPayload,
): Promise<GithubTokenPayload> {
  if (!payload.refresh_token) throw new Error("The GitHub access token expired. Reconnect GitHub.");
  const { clientId, clientSecret } = githubAppConfig();
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: payload.refresh_token,
    }),
  });
  const result = await response.json() as GithubTokenPayload & {
    error?: string;
    expires_in?: number;
    refresh_token_expires_in?: number;
  };
  if (!response.ok || result.error || !result.access_token) {
    throw new Error("GitHub could not refresh this connection. Reconnect GitHub.");
  }
  const now = Date.now();
  const expiresAt = typeof result.expires_in === "number" ? new Date(now + result.expires_in * 1000).toISOString() : null;
  const refreshExpiresAt = typeof result.refresh_token_expires_in === "number"
    ? new Date(now + result.refresh_token_expires_in * 1000).toISOString()
    : null;
  await saveTokenPayload(userId, connection, result, expiresAt, refreshExpiresAt);
  return result;
}

export async function getGithubAccessToken(userId: string): Promise<string> {
  const connection = await getGithubConnection(userId);
  if (!connection.connected) throw new Error("Connect your GitHub account before accessing repositories.");
  let payload = await getTokenPayload(userId);
  const expiresAt = connection.token_expires_at ? Date.parse(connection.token_expires_at) : Number.NaN;
  if (Number.isFinite(expiresAt) && expiresAt <= Date.now() + 5 * 60_000) {
    payload = await refreshGithubToken(userId, connection, payload);
  }
  return payload.access_token;
}

async function githubGet<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, { headers: apiHeaders(token) });
  if (!response.ok) {
    if (response.status === 401) throw new Error("GitHub authorization expired or was revoked. Reconnect GitHub.");
    throw new Error("GitHub could not return the requested repository data.");
  }
  return await response.json() as T;
}

export async function listGithubRepositories(userId: string): Promise<GithubRepository[]> {
  const token = await getGithubAccessToken(userId);
  const installations = await githubGet<{ installations: Array<{ id: number }> }>(
    "https://api.github.com/user/installations?per_page=100",
    token,
  );
  const repositories: GithubRepository[] = [];
  for (const installation of installations.installations ?? []) {
    for (let page = 1; page <= 10; page++) {
      const result = await githubGet<{ repositories: GithubRepository[]; total_count: number }>(
        `https://api.github.com/user/installations/${installation.id}/repositories?per_page=100&page=${page}`,
        token,
      );
      const items = result.repositories ?? [];
      repositories.push(...items);
      if (items.length < 100 || repositories.length >= (result.total_count ?? 0)) break;
    }
  }
  const unique = new Map<number, GithubRepository>();
  for (const repository of repositories) {
    if (!repository.archived) unique.set(repository.id, repository);
  }
  return [...unique.values()].sort((a, b) => a.full_name.localeCompare(b.full_name));
}

export async function storeGithubConnection(args: {
  userId: string;
  accountId: string;
  login: string;
  avatarUrl: string | null;
  scopes: string[];
  token: GithubTokenPayload;
  expiresAt: string | null;
  refreshExpiresAt: string | null;
}) {
  const { error } = await serviceClient().rpc("integration_store_github_connection", {
    p_user_id: args.userId,
    p_account_id: args.accountId,
    p_login: args.login,
    p_avatar_url: args.avatarUrl,
    p_scopes: args.scopes,
    p_token_payload: args.token,
    p_token_expires_at: args.expiresAt,
    p_refresh_token_expires_at: args.refreshExpiresAt,
  });
  if (error) throw new Error("The GitHub connection could not be stored securely.");
}

export async function deleteGithubConnection(userId: string): Promise<void> {
  const { error } = await serviceClient().rpc("integration_delete_github_connection", { p_user_id: userId });
  if (error) throw new Error("The GitHub connection could not be removed.");
}

export async function listGithubGrants(userId: string) {
  const { data, error } = await serviceClient().rpc("integration_list_github_grants", { p_user_id: userId });
  if (error) throw new Error("GitHub repository permissions could not be loaded.");
  return Array.isArray(data) ? data as Array<{
    repository_id: number; repository_full_name: string; capabilities: string[]; enabled: boolean;
  }> : [];
}

export async function saveGithubGrants(userId: string, grants: Array<{
  repository_id: number; repository_full_name: string; capabilities: string[]; enabled: boolean;
}>) {
  const { error } = await serviceClient().rpc("integration_save_github_grants", {
    p_user_id: userId,
    p_grants: grants,
  });
  if (error) throw new Error("GitHub repository permissions could not be saved.");
}

export async function revokeGithubAuthorization(token: string): Promise<boolean> {
  const { clientId, clientSecret } = githubAppConfig();
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await fetch(`https://api.github.com/applications/${encodeURIComponent(clientId)}/grant`, {
    method: "DELETE",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Basic ${credentials}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ access_token: token }),
  });
  return response.ok || response.status === 404;
}

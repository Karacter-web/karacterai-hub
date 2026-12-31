import { createClient } from "@supabase/supabase-js";
import { getProviderAdapter, type ManagedProvider, type ProviderAccount, type ProviderResource } from "@/lib/integrations/provider-adapters.server";

export type ExternalProvider = "openai" | "vercel" | "supabase" | ManagedProvider;
export type ProviderConnection = {
  connected: boolean;
  provider: ExternalProvider;
  credential_type?: "oauth2" | "api_key";
  account_id?: string | null;
  login?: string | null;
  avatar_url?: string | null;
  scopes?: string[];
  connected_at?: string;
  token_expires_at?: string | null;
  status?: "connected" | "revoked";
  metadata?: Record<string, unknown>;
};

type TokenPayload = {
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  scope?: string;
  expires_in?: number;
};

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

function serviceClient() {
  return createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export function providerOAuthConfig(provider: "vercel" | "supabase") {
  if (provider === "vercel") {
    return {
      clientId: requiredEnv("VERCEL_OAUTH_CLIENT_ID"),
      clientSecret: requiredEnv("VERCEL_OAUTH_CLIENT_SECRET"),
      authorizeUrl: "https://vercel.com/oauth/authorize",
      tokenUrl: "https://api.vercel.com/login/oauth/token",
      callbackUrl: "https://karacterhub.xyz/api/integrations/vercel/callback",
    };
  }
  return {
    clientId: requiredEnv("SUPABASE_OAUTH_CLIENT_ID"),
    clientSecret: requiredEnv("SUPABASE_OAUTH_CLIENT_SECRET"),
    authorizeUrl: "https://api.supabase.com/v1/oauth/authorize",
    tokenUrl: "https://api.supabase.com/v1/oauth/token",
    callbackUrl: "https://karacterhub.xyz/api/integrations/supabase/callback",
  };
}

export async function getProviderConnection(userId: string, provider: ExternalProvider): Promise<ProviderConnection> {
  const { data, error } = await serviceClient().rpc("integration_get_provider_connection", {
    p_user_id: userId,
    p_provider: provider,
  });
  if (error) throw new Error("Provider connection metadata could not be read.");
  return (data ?? { connected: false, provider }) as ProviderConnection;
}

async function getSecretPayload(userId: string, provider: ExternalProvider): Promise<TokenPayload & { api_key?: string }> {
  const { data, error } = await serviceClient().rpc("integration_get_provider_secret", {
    p_user_id: userId,
    p_provider: provider,
  });
  if (error || typeof data !== "string") throw new Error("The provider credential is unavailable. Reconnect the provider.");
  try {
    return JSON.parse(data) as TokenPayload & { api_key?: string };
  } catch {
    throw new Error("The stored provider credential is invalid. Reconnect the provider.");
  }
}

export async function storeProviderConnection(args: {
  userId: string;
  provider: ExternalProvider;
  credentialType: "oauth2" | "api_key";
  externalAccountId?: string | null;
  externalLogin?: string | null;
  avatarUrl?: string | null;
  scopes?: string[];
  secretPayload: TokenPayload & { api_key?: string };
  expiresAt?: string | null;
  refreshExpiresAt?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const { error } = await serviceClient().rpc("integration_store_provider_connection", {
    p_user_id: args.userId,
    p_provider: args.provider,
    p_credential_type: args.credentialType,
    p_external_account_id: args.externalAccountId ?? null,
    p_external_login: args.externalLogin ?? null,
    p_avatar_url: args.avatarUrl ?? null,
    p_scopes: args.scopes ?? [],
    p_secret_payload: args.secretPayload,
    p_token_expires_at: args.expiresAt ?? null,
    p_refresh_token_expires_at: args.refreshExpiresAt ?? null,
    p_metadata: args.metadata ?? {},
  });
  if (error) throw new Error("The provider credential could not be stored securely.");
}

export async function deleteProviderConnection(userId: string, provider: ExternalProvider): Promise<void> {
  const { error } = await serviceClient().rpc("integration_delete_provider_connection", {
    p_user_id: userId,
    p_provider: provider,
  });
  if (error) throw new Error("The provider connection could not be removed.");
}

async function refreshOAuthToken(
  userId: string,
  provider: "vercel" | "supabase",
  connection: ProviderConnection,
  current: TokenPayload,
): Promise<TokenPayload> {
  if (!current.refresh_token) throw new Error("The provider access token expired. Reconnect the provider.");
  const config = providerOAuthConfig(provider);
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: current.refresh_token,
    client_id: config.clientId,
  });
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };
  if (provider === "vercel") {
    body.set("client_secret", config.clientSecret);
  } else {
    headers["Authorization"] = `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`;
  }
  const response = await fetch(config.tokenUrl, { method: "POST", headers, body });
  const next = await response.json() as TokenPayload & { error?: string };
  if (!response.ok || next.error || !next.access_token) {
    throw new Error("The provider could not refresh this connection. Reconnect the provider.");
  }
  const expiresAt = typeof next.expires_in === "number"
    ? new Date(Date.now() + next.expires_in * 1000).toISOString()
    : null;
  await storeProviderConnection({
    userId,
    provider,
    credentialType: "oauth2",
    externalAccountId: connection.account_id ?? null,
    externalLogin: connection.login ?? null,
    avatarUrl: connection.avatar_url ?? null,
    scopes: (next.scope ?? current.scope ?? "").split(/[ ,]+/).filter(Boolean),
    secretPayload: next,
    expiresAt,
    metadata: connection.metadata ?? {},
  });
  return next;
}

export async function getProviderAccessToken(userId: string, provider: "vercel" | "supabase"): Promise<string> {
  const connection = await getProviderConnection(userId, provider);
  if (!connection.connected) throw new Error(`Connect your ${provider} account before using it.`);
  let payload = await getSecretPayload(userId, provider);
  const expiresAt = connection.token_expires_at ? Date.parse(connection.token_expires_at) : Number.NaN;
  if (Number.isFinite(expiresAt) && expiresAt <= Date.now() + 5 * 60_000) {
    payload = await refreshOAuthToken(userId, provider, connection, payload);
  }
  if (!payload.access_token) throw new Error("The provider access token is missing. Reconnect the provider.");
  return payload.access_token;
}

export async function validateAndStoreOpenAIKey(userId: string, apiKey: string): Promise<void> {
  const key = apiKey.trim();
  if (!key || key.length > 512 || /[\r\n]/.test(key)) {
    throw new Error("Enter a valid OpenAI API key.");
  }
  const response = await fetch("https://api.openai.com/v1/models", {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("OpenAI rejected this API key. Check it and try again.");
    if (response.status === 403) throw new Error("This OpenAI API key does not have permission to list models.");
    throw new Error("OpenAI could not validate this key right now. Try again later.");
  }
  await storeProviderConnection({
    userId,
    provider: "openai",
    credentialType: "api_key",
    externalAccountId: null,
    externalLogin: "OpenAI API key",
    scopes: ["models:read"],
    secretPayload: { api_key: key },
    metadata: { label: "OpenAI API key", validation: "models_endpoint" },
  });
}

export async function revokeProviderToken(provider: ExternalProvider, payload: TokenPayload & { api_key?: string }): Promise<boolean> {
  if (provider === "vercel" && payload.access_token) {
    const config = providerOAuthConfig("vercel");
    const body = new URLSearchParams({ token: payload.access_token, client_id: config.clientId });
    const response = await fetch("https://api.vercel.com/login/oauth/token/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    return response.ok || response.status === 404;
  }
  // OpenAI keys and Supabase OAuth grants are removed locally here. The user
  // must also revoke them in the provider dashboard when provider-side
  // revocation is not exposed by the relevant credential type.
  return false;
}

export async function revokeProviderConnection(userId: string, provider: ExternalProvider): Promise<boolean> {
  const connection = await getProviderConnection(userId, provider);
  let providerRevoked = false;
  if (connection.connected) {
    try {
      providerRevoked = await revokeProviderToken(provider, await getSecretPayload(userId, provider));
    } catch {
      providerRevoked = false;
    }
  }
  await deleteProviderConnection(userId, provider);
  return providerRevoked;
}

export async function validateAndStoreManagedProviderKey(
  userId: string,
  provider: ManagedProvider,
  apiKey: string,
): Promise<{ account: ProviderAccount; resources: ProviderResource[] }> {
  const key = apiKey.trim();
  if (!key || key.length > 1024 || /[\\r\\n]/.test(key)) {
    throw new Error(`Enter a valid ${provider} API key.`);
  }
  const adapter = getProviderAdapter(provider);
  const account = await adapter.validateCredentials(key);
  const resources = await adapter.listResources(key);
  await storeProviderConnection({
    userId,
    provider,
    credentialType: "api_key",
    externalAccountId: account.id,
    externalLogin: account.displayName,
    scopes: [],
    secretPayload: { api_key: key },
    metadata: { account: account.metadata, resource_count: resources.length },
  });
  return { account, resources };
}

export async function getManagedProviderApiKey(
  userId: string,
  provider: ManagedProvider,
): Promise<string> {
  const payload = await getSecretPayload(userId, provider);
  if (!payload.api_key) throw new Error(`The ${provider} API key is missing. Reconnect the provider.`);
  return payload.api_key;
}

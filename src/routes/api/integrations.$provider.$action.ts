import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";

import { authenticateRequest } from "@/lib/supabase-auth.server";
import {
  deleteProviderConnection,
  getProviderConnection,
  providerOAuthConfig,
  revokeProviderConnection,
  storeProviderConnection,
  validateAndStoreOpenAIKey,
  validateAndStoreManagedProviderKey,
} from "@/lib/integrations/providers.server";
import {
  executeProviderCapability,
  listManagedProviderResources,
  saveProviderGrants,
} from "@/lib/integrations/provider-gateway.server";
import { isManagedProvider, type ManagedProvider } from "@/lib/integrations/provider-adapters.server";

type OAuthProvider = "vercel" | "supabase";
type Provider = OAuthProvider | "openai" | ManagedProvider;
type OAuthState = { nonce: string; verifier: string; userId: string; issuedAt: number };

const CANONICAL_ORIGIN = "https://karacterhub.xyz";
const COOKIE_PREFIX = "kh_provider_oauth_";

function providerFromRequest(request: Request): string {
  return new URL(request.url).pathname.split("/").filter(Boolean).at(-2) ?? "";
}
function actionFromRequest(request: Request): string {
  return new URL(request.url).pathname.split("/").filter(Boolean).at(-1) ?? "";
}
function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0", Pragma: "no-cache" },
  });
}
function cookieValue(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=") || null;
  }
  return null;
}
function cookieHeader(provider: OAuthProvider, value: string, maxAge: number) {
  return `${COOKIE_PREFIX}${provider}=${value}; Path=/api/integrations/${provider}; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
function signState(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("base64url");
}
function createStateCookie(state: OAuthState, secret: string): string {
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  return `${payload}.${signState(payload, secret)}`;
}
function readStateCookie(value: string | null, secret: string): OAuthState | null {
  if (!value) return null;
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;
  const expected = signState(payload, secret);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as OAuthState;
    if (typeof parsed.nonce !== "string" || typeof parsed.verifier !== "string" ||
      typeof parsed.userId !== "string" || typeof parsed.issuedAt !== "number") return null;
    if (Date.now() - parsed.issuedAt > 10 * 60_000 || parsed.issuedAt > Date.now() + 30_000) return null;
    return parsed;
  } catch {
    return null;
  }
}
function callbackRedirect(request: Request, provider: OAuthProvider, status?: string): Response {
  const target = new URL("/integrations", CANONICAL_ORIGIN);
  if (status) target.searchParams.set(`${provider}_${status}`, "1");
  return new Response(null, {
    status: 303,
    headers: {
      Location: target.toString(),
      "Set-Cookie": cookieHeader(provider, "", 0),
      "Cache-Control": "no-store",
    },
  });
}
function isOAuthProvider(value: string): value is OAuthProvider {
  return value === "vercel" || value === "supabase";
}
function tokenExpiry(seconds: unknown): string | null {
  return typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0
    ? new Date(Date.now() + seconds * 1000).toISOString()
    : null;
}

async function startOAuth(request: Request, provider: OAuthProvider): Promise<Response> {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return auth.response;
  if (new URL(request.url).origin !== CANONICAL_ORIGIN) {
    return json({ error: "Connect providers from https://karacterhub.xyz." }, 409);
  }
  try {
    const config = providerOAuthConfig(provider);
    const nonce = randomBytes(32).toString("hex");
    const verifier = randomBytes(48).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const state: OAuthState = { nonce, verifier, userId: auth.user.id, issuedAt: Date.now() };
    const authorize = new URL(config.authorizeUrl);
    authorize.searchParams.set("client_id", config.clientId);
    authorize.searchParams.set("redirect_uri", config.callbackUrl);
    authorize.searchParams.set("response_type", "code");
    authorize.searchParams.set("state", nonce);
    authorize.searchParams.set("code_challenge", challenge);
    authorize.searchParams.set("code_challenge_method", "S256");
    if (provider === "vercel") {
      authorize.searchParams.set("scope", "openid email profile offline_access");
    }
    return new Response(null, {
      status: 302,
      headers: {
        Location: authorize.toString(),
        "Set-Cookie": cookieHeader(provider, createStateCookie(state, config.clientSecret), 600),
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return json({ error: `${provider} OAuth credentials are not configured on the server.` }, 503);
  }
}

async function completeOAuth(request: Request, provider: OAuthProvider): Promise<Response> {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return callbackRedirect(request, provider, "session_expired");
  const url = new URL(request.url);
  let config: ReturnType<typeof providerOAuthConfig>;
  try {
    config = providerOAuthConfig(provider);
  } catch {
    return callbackRedirect(request, provider, "configuration_error");
  }
  const state = readStateCookie(cookieValue(request, `${COOKIE_PREFIX}${provider}`), config.clientSecret);
  if (!state || state.userId !== auth.user.id || state.nonce !== url.searchParams.get("state")) {
    return callbackRedirect(request, provider, "state_error");
  }
  if (url.searchParams.has("error")) return callbackRedirect(request, provider, "denied");
  const code = url.searchParams.get("code");
  if (!code) return callbackRedirect(request, provider, "missing_code");

  try {
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: config.callbackUrl,
      client_id: config.clientId,
      code_verifier: state.verifier,
    });
    const headers: Record<string, string> = {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    };
    if (provider === "vercel") {
      body.set("client_secret", config.clientSecret);
    } else {
      headers["Authorization"] = `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`;
    }
    const tokenResponse = await fetch(config.tokenUrl, { method: "POST", headers, body });
    const tokens = await tokenResponse.json() as {
      access_token?: string; refresh_token?: string; token_type?: string;
      scope?: string; expires_in?: number; refresh_token_expires_in?: number; error?: string;
    };
    if (!tokenResponse.ok || tokens.error || !tokens.access_token) {
      return callbackRedirect(request, provider, "token_exchange_error");
    }

    let accountId: string | null = null;
    let login: string | null = null;
    let avatarUrl: string | null = null;
    let metadata: Record<string, unknown> = {};
    if (provider === "vercel") {
      const profileResponse = await fetch("https://api.vercel.com/login/oauth/userinfo", {
        headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: "application/json" },
      });
      if (!profileResponse.ok) return callbackRedirect(request, provider, "profile_error");
      const profile = await profileResponse.json() as {
        sub?: string; name?: string; email?: string; picture?: string;
      };
      accountId = profile.sub ?? null;
      login = profile.name ?? profile.email ?? "Vercel account";
      avatarUrl = profile.picture ?? null;
    } else {
      const organizationsResponse = await fetch("https://api.supabase.com/v1/organizations", {
        headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: "application/json" },
      });
      if (!organizationsResponse.ok) return callbackRedirect(request, provider, "profile_error");
      const organizations = await organizationsResponse.json() as Array<{ id?: string; name?: string; slug?: string }>;
      accountId = "supabase-management-account";
      login = "Supabase account";
      metadata = {
        organization_count: Array.isArray(organizations) ? organizations.length : 0,
        organizations: Array.isArray(organizations)
          ? organizations.filter((org) => org.id && org.name).map((org) => ({ id: org.id, name: org.name, slug: org.slug }))
          : [],
      };
    }

    await storeProviderConnection({
      userId: auth.user.id,
      provider,
      credentialType: "oauth2",
      externalAccountId: accountId,
      externalLogin: login,
      avatarUrl,
      scopes: (tokens.scope ?? "").split(/[ ,]+/).filter(Boolean),
      secretPayload: tokens,
      expiresAt: tokenExpiry(tokens.expires_in),
      refreshExpiresAt: tokenExpiry(tokens.refresh_token_expires_in),
      metadata,
    });
    return callbackRedirect(request, provider, "connected");
  } catch {
    return callbackRedirect(request, provider, "connection_error");
  }
}

export const Route = createFileRoute("/api/integrations/$provider/$action")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const providerName = providerFromRequest(request);
        const action = actionFromRequest(request);
        if (!["openai", "vercel", "supabase", "apify", "firecrawl", "clerk", "resend"].includes(providerName)) return json({ error: "Unknown provider." }, 404);
        const provider = providerName as Provider;
        if (action === "status") {
          const auth = await authenticateRequest(request);
          if (!auth.ok) return auth.response;
          try {
            return json({ connection: await getProviderConnection(auth.user.id, provider) });
          } catch {
            return json({ error: "Provider connection status could not be loaded." }, 503);
          }
        }
        if (isManagedProvider(provider) && action === "resources") {
          const auth = await authenticateRequest(request);
          if (!auth.ok) return auth.response;
          try {
            return json({ resources: await listManagedProviderResources(auth.user.id, provider) });
          } catch (error) {
            return json({ error: error instanceof Error ? error.message : "Provider resources could not be loaded." }, 400);
          }
        }
        if (isOAuthProvider(provider) && action === "connect") return startOAuth(request, provider);
        if (isOAuthProvider(provider) && action === "callback") return completeOAuth(request, provider);
        return json({ error: "Not found." }, 404);
      },
      POST: async ({ request }) => {
        const providerName = providerFromRequest(request);
        const action = actionFromRequest(request);
        const auth = await authenticateRequest(request);
        if (!auth.ok) return auth.response;
        if (action === "key" && providerName === "openai") {
          try {
            const body = await request.json() as { apiKey?: unknown };
            if (typeof body.apiKey !== "string") return json({ error: "An OpenAI API key is required." }, 400);
            await validateAndStoreOpenAIKey(auth.user.id, body.apiKey);
            return json({ saved: true, connection: await getProviderConnection(auth.user.id, "openai") });
          } catch (error) {
            return json({ error: error instanceof Error ? error.message : "OpenAI key could not be saved." }, 400);
          }
        }
        if (action === "key" && isManagedProvider(providerName)) {
          try {
            const body = await request.json() as { apiKey?: unknown };
            if (typeof body.apiKey !== "string") return json({ error: `A ${providerName} API key is required.` }, 400);
            const validated = await validateAndStoreManagedProviderKey(auth.user.id, providerName, body.apiKey);
            return json({
              saved: true,
              account: validated.account,
              resources: validated.resources,
              connection: await getProviderConnection(auth.user.id, providerName),
            });
          } catch (error) {
            return json({ error: error instanceof Error ? error.message : `${providerName} key could not be saved.` }, 400);
          }
        }
        if (action === "grants" && isManagedProvider(providerName)) {
          try {
            const body = await request.json() as { grants?: unknown };
            if (!Array.isArray(body.grants)) return json({ error: "A list of provider grants is required." }, 400);
            const grants = body.grants as Array<{ resource_id: string; enabled: boolean; capabilities: string[] }>;
            const count = await saveProviderGrants(auth.user.id, providerName, grants);
            return json({ saved: true, enabledResources: count });
          } catch (error) {
            return json({ error: error instanceof Error ? error.message : "Provider permissions could not be saved." }, 400);
          }
        }
        if (action === "execute" && isManagedProvider(providerName)) {
          try {
            const body = await request.json() as {
              resourceId?: unknown; capability?: unknown; input?: unknown; confirmed?: unknown;
            };
            if (typeof body.resourceId !== "string" || typeof body.capability !== "string" ||
              typeof body.input !== "object" || body.input === null || Array.isArray(body.input)) {
              return json({ error: "A resource, capability and JSON object input are required." }, 400);
            }
            const result = await executeProviderCapability(auth.user.id, {
              provider: providerName,
              resourceId: body.resourceId,
              capability: body.capability,
              input: body.input as Record<string, unknown>,
              confirmed: body.confirmed === true,
            });
            return json({ executed: true, result });
          } catch (error) {
            return json({ error: error instanceof Error ? error.message : "Provider action failed." }, 400);
          }
        }
        return json({ error: "Not found." }, 404);
      },
      DELETE: async ({ request }) => {
        const providerName = providerFromRequest(request);
        if (!["openai", "vercel", "supabase", "apify", "firecrawl", "clerk", "resend"].includes(providerName) || actionFromRequest(request) !== "disconnect") {
          return json({ error: "Not found." }, 404);
        }
        const auth = await authenticateRequest(request);
        if (!auth.ok) return auth.response;
        try {
          const provider = providerName as Provider;
          const providerRevoked = await revokeProviderConnection(auth.user.id, provider);
          return json({ disconnected: true, providerRevoked });
        } catch {
          return json({ error: "The provider could not be disconnected. Try again." }, 503);
        }
      },
    },
  },
});

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";

import { authenticateRequest } from "@/lib/supabase-auth.server";
import {
  githubAppConfig,
  listGithubGrants,
  listGithubRepositories,
  saveGithubGrants,
  storeGithubConnection,
} from "@/lib/integrations/github.server";

const STATE_COOKIE = "kh_github_oauth_state";
const CANONICAL_ORIGIN = "https://karacterhub.xyz";
const CAPABILITIES = new Set([
  "read_metadata", "read_contents", "write_contents", "read_pull_requests",
  "write_pull_requests", "read_issues", "write_issues", "read_actions",
]);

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
  const cookie = request.headers.get("cookie") ?? "";
  for (const part of cookie.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=") || null;
  }
  return null;
}

function signedStateCookie(state: string, userId: string, secret: string): string {
  const payload = Buffer.from(JSON.stringify({ state, userId, issuedAt: Date.now() })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function stateMatches(cookie: string | null, actual: string | null, userId: string, secret: string): boolean {
  if (!cookie || !actual) return false;
  const [payload, signature] = cookie.split(".");
  if (!payload || !signature) return false;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      state?: string; userId?: string; issuedAt?: number;
    };
    return parsed.state === actual && parsed.userId === userId &&
      typeof parsed.issuedAt === "number" &&
      Date.now() - parsed.issuedAt <= 10 * 60_000 &&
      parsed.issuedAt <= Date.now() + 30_000;
  } catch {
    return false;
  }
}

function callbackRedirect(request: Request, error?: string): Response {
  const url = new URL("/integrations", request.url);
  if (error) url.searchParams.set("github_error", error);
  return new Response(null, {
    status: 303,
    headers: {
      Location: url.toString(),
      "Set-Cookie": `${STATE_COOKIE}=; Path=/api/github; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
      "Cache-Control": "no-store",
    },
  });
}

async function connectGithub(request: Request): Promise<Response> {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return auth.response;
  if (new URL(request.url).origin !== CANONICAL_ORIGIN) {
    return json({ error: "Connect GitHub from https://karacterhub.xyz." }, 409);
  }
  let config: ReturnType<typeof githubAppConfig>;
  try {
    config = githubAppConfig();
  } catch {
    return json({ error: "GitHub App credentials are not configured on the server." }, 503);
  }
  const state = randomBytes(32).toString("hex");
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", config.clientId);
  authorize.searchParams.set("redirect_uri", "https://karacterhub.xyz/api/github/callback");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("allow_signup", "true");
  return new Response(null, {
    status: 302,
    headers: {
      Location: authorize.toString(),
      "Set-Cookie": `${STATE_COOKIE}=${signedStateCookie(state, auth.user.id, config.clientSecret)}; Path=/api/github; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
      "Cache-Control": "no-store",
    },
  });
}

async function completeGithubCallback(request: Request): Promise<Response> {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return callbackRedirect(request, "session_expired");
  const url = new URL(request.url);
  let config: ReturnType<typeof githubAppConfig>;
  try {
    config = githubAppConfig();
  } catch {
    return callbackRedirect(request, "configuration_error");
  }
  if (!stateMatches(cookieValue(request, STATE_COOKIE), url.searchParams.get("state"), auth.user.id, config.clientSecret)) {
    return callbackRedirect(request, "state_mismatch");
  }
  if (url.searchParams.get("error")) return callbackRedirect(request, "authorization_denied");
  const code = url.searchParams.get("code");
  if (!code) return callbackRedirect(request, "missing_code");

  try {
    const { clientId, clientSecret } = config;
    const exchange = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: "https://karacterhub.xyz/api/github/callback",
      }),
    });
    const token = await exchange.json() as {
      access_token?: string; refresh_token?: string; token_type?: string; scope?: string;
      expires_in?: number; refresh_token_expires_in?: number; error?: string;
    };
    if (!exchange.ok || token.error || !token.access_token) {
      return callbackRedirect(request, "token_exchange_failed");
    }

    const profileResponse = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token.access_token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
    if (!profileResponse.ok) return callbackRedirect(request, "profile_verification_failed");
    const profile = await profileResponse.json() as { id?: number; login?: string; avatar_url?: string | null };
    if (typeof profile.id !== "number" || !profile.login) {
      return callbackRedirect(request, "profile_verification_failed");
    }

    const now = Date.now();
    await storeGithubConnection({
      userId: auth.user.id,
      accountId: String(profile.id),
      login: profile.login,
      avatarUrl: profile.avatar_url ?? null,
      scopes: (token.scope ?? "").split(/[ ,]+/).filter(Boolean),
      token: {
        access_token: token.access_token,
        ...(token.refresh_token ? { refresh_token: token.refresh_token } : {}),
        ...(token.token_type ? { token_type: token.token_type } : {}),
        ...(token.scope ? { scope: token.scope } : {}),
      },
      expiresAt: typeof token.expires_in === "number"
        ? new Date(now + token.expires_in * 1000).toISOString() : null,
      refreshExpiresAt: typeof token.refresh_token_expires_in === "number"
        ? new Date(now + token.refresh_token_expires_in * 1000).toISOString() : null,
    });
    return callbackRedirect(request);
  } catch {
    return callbackRedirect(request, "connection_failed");
  }
}

async function readRepositories(request: Request): Promise<Response> {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const [repositories, grants] = await Promise.all([
      listGithubRepositories(auth.user.id),
      listGithubGrants(auth.user.id),
    ]);
    const grantMap = new Map(grants.map((grant) => [grant.repository_id, grant]));
    return json({
      repositories: repositories.map((repository) => ({
        id: repository.id, name: repository.name, full_name: repository.full_name,
        private: repository.private, description: repository.description,
        default_branch: repository.default_branch,
        enabled: grantMap.get(repository.id)?.enabled ?? false,
        capabilities: grantMap.get(repository.id)?.capabilities ?? [],
      })),
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "GitHub repositories could not be loaded." }, 503);
  }
}

async function updateRepositoryGrants(request: Request): Promise<Response> {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json() as { grants?: unknown };
    if (!Array.isArray(body.grants) || body.grants.length > 500) {
      return json({ error: "A valid repository permission list is required." }, 400);
    }
    const repositories = await listGithubRepositories(auth.user.id);
    const byId = new Map(repositories.map((repository) => [repository.id, repository]));
    const grants = [];
    for (const item of body.grants) {
      if (typeof item !== "object" || item === null) return json({ error: "Invalid repository permission entry." }, 400);
      const value = item as Record<string, unknown>;
      const id = value["repository_id"];
      const fullName = value["repository_full_name"];
      const enabled = value["enabled"];
      const capabilities = value["capabilities"];
      if (typeof id !== "number" || typeof fullName !== "string" || typeof enabled !== "boolean" ||
        !Array.isArray(capabilities) || capabilities.some((capability) => typeof capability !== "string" || !CAPABILITIES.has(capability))) {
        return json({ error: "Invalid repository permission entry." }, 400);
      }
      const repository = byId.get(id);
      if (!repository || repository.full_name !== fullName) {
        return json({ error: "A selected repository is not accessible through this GitHub connection." }, 403);
      }
      grants.push({
        repository_id: repository.id,
        repository_full_name: repository.full_name,
        enabled,
        capabilities: [...new Set(capabilities as string[])],
      });
    }
    await saveGithubGrants(auth.user.id, grants);
    return json({ saved: true, count: grants.filter((grant) => grant.enabled).length });
  } catch {
    return json({ error: "Repository permissions could not be saved." }, 503);
  }
}

export const Route = createFileRoute("/api/github/$action")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const action = actionFromRequest(request);
        if (action === "connect") return connectGithub(request);
        if (action === "callback") return completeGithubCallback(request);
        if (action === "repositories") return readRepositories(request);
        return json({ error: "Not found." }, 404);
      },
      POST: async ({ request }) => {
        if (actionFromRequest(request) !== "repositories") return json({ error: "Not found." }, 404);
        if (request.headers.get("origin") !== new URL(request.url).origin) {
          return json({ error: "This request did not pass origin validation." }, 403);
        }
        return updateRepositoryGrants(request);
      },
    },
  },
});

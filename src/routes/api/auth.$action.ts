import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";

import {
  authCallbackDestination,
  clearOAuthCookies,
  clearServerManagedCookies,
  createOAuthStateCookie,
  createPasswordAuthClient,
  createPkceAuthClient,
  createServerManagedSession,
  getServerManagedAuthentication,
  revokeServerManagedSession,
  validateOAuthState,
} from "@/lib/auth-session.server";
import type { KaracterDatabase } from "@/lib/karacter-database";

function actionFromRequest(request: Request): string {
  return new URL(request.url).pathname.split("/").filter(Boolean).at(-1) ?? "";
}

function originIsValid(request: Request): boolean {
  const origin = request.headers.get("origin");
  return !!origin && origin === new URL(request.url).origin &&
    request.headers.get("sec-fetch-site") !== "cross-site";
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const raw = await request.text();
    if (raw.length > 16_000) return null;
    const value: unknown = JSON.parse(raw);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function json(
  body: unknown,
  status = 200,
  cookies: string[] = [],
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, max-age=0",
    Pragma: "no-cache",
  });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(JSON.stringify(body), { status, headers });
}

function redirect(path: string, request: Request, cookies: string[] = []): Response {
  const headers = new Headers({
    Location: new URL(path, request.url).toString(),
    "Cache-Control": "no-store",
  });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

function authErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("captcha")) return "The security check could not be verified. Refresh it and try again.";
  if (message.includes("invalid login credentials")) return "The email or password is incorrect.";
  if (message.includes("email not confirmed")) return "Confirm your email address before signing in.";
  if (message.includes("already registered")) return "An account already exists for this email address.";
  return "Authentication could not be completed. Check your details and try again.";
}

function createUserClient(accessToken: string) {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("The external Supabase project is not configured.");
  return createClient<KaracterDatabase>(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export const Route = createFileRoute("/api/auth/$action")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const action = actionFromRequest(request);

        if (action === "session") {
          const authentication = await getServerManagedAuthentication(request);
          if (!authentication.ok) {
            if (authentication.status === 401) return json({ authenticated: false });
            return json({ error: authentication.message }, authentication.status);
          }

          const { data: isAdmin, error } = await authentication.supabase.rpc("is_admin");
          if (error) return json({ error: "Your account role could not be verified." }, 503);

          const metadata = authentication.user.user_metadata ?? {};
          const displayName = [metadata["display_name"], metadata["full_name"], metadata["name"]]
            .find((value): value is string => typeof value === "string" && value.trim().length > 0)
            ?.trim();

          return json({
            authenticated: true,
            user: {
              id: authentication.user.id,
              email: authentication.user.email ?? "",
              displayName: displayName ?? authentication.user.email?.split("@")[0] ?? "Karacter user",
            },
            isAdmin: isAdmin === true,
          });
        }

        if (action === "callback") {
          const clearCookies = clearOAuthCookies(request);
          if (!validateOAuthState(request)) {
            return redirect("/auth?error=oauth_state_invalid", request, clearCookies);
          }

          const code = new URL(request.url).searchParams.get("code");
          if (!code) return redirect("/auth?error=oauth_callback_invalid", request, clearCookies);

          const { client } = createPkceAuthClient(request);
          const { data, error } = await client.auth.exchangeCodeForSession(code);
          if (error || !data.session) {
            return redirect("/auth?error=oauth_exchange_failed", request, clearCookies);
          }

          try {
            const sessionCookies = await createServerManagedSession(data.session, request);
            const roleClient = createUserClient(data.session.access_token);
            const { data: isAdmin, error: roleError } = await roleClient.rpc("is_admin");
            if (roleError) {
              return redirect("/auth?error=role_check_failed", request, [
                ...sessionCookies,
                ...clearCookies,
              ]);
            }
            const flow = new URL(request.url).searchParams.get("flow") ?? "oauth";
            return redirect(authCallbackDestination(flow, isAdmin === true), request, [
              ...sessionCookies,
              ...clearCookies,
            ]);
          } catch {
            return redirect("/auth?error=session_creation_failed", request, clearCookies);
          }
        }

        return json({ error: "Not found." }, 404);
      },

      POST: async ({ request }) => {
        if (!originIsValid(request)) {
          return json({ error: "This request did not pass origin validation." }, 403);
        }

        const action = actionFromRequest(request);
        if (action === "sign-out") {
          const authentication = await getServerManagedAuthentication(request);
          if (!authentication.ok && authentication.status !== 401) {
            return json({ error: authentication.message }, authentication.status);
          }

          try {
            // Revoke by opaque cookie hash even when the access token itself has expired.
            await revokeServerManagedSession(request);
          } catch {
            // Do not claim sign-out succeeded while the server-side session may remain active.
            return json({ error: "Your session could not be revoked. Please retry sign out." }, 503);
          }

          return json({ signedOut: true }, 200, clearServerManagedCookies(request));
        }

        const body = await readBody(request);
        if (!body) return json({ error: "A valid request body is required." }, 400);

        if (action === "sign-in") {
          const email = body["email"];
          const password = body["password"];
          const captchaToken = body["captchaToken"];
          if (
            typeof email !== "string" || !email.includes("@") ||
            typeof password !== "string" || password.length === 0 ||
            typeof captchaToken !== "string" || captchaToken.length === 0
          ) return json({ error: "Enter your email and password and complete the security check." }, 400);

          const authClient = createPasswordAuthClient();
          const { data, error } = await authClient.auth.signInWithPassword({
            email: email.trim(),
            password,
            options: { captchaToken },
          });
          if (error || !data.session) return json({ error: authErrorMessage(error) }, 401);

          try {
            const cookies = await createServerManagedSession(data.session, request);
            return json({ authenticated: true }, 200, cookies);
          } catch {
            return json({ error: "The server could not establish a secure sign-in session." }, 503);
          }
        }

        if (action === "sign-up") {
          const email = body["email"];
          const password = body["password"];
          const displayName = body["displayName"];
          const language = body["language"];
          const captchaToken = body["captchaToken"];
          if (
            typeof email !== "string" || !email.includes("@") ||
            typeof password !== "string" || password.length < 8 ||
            typeof displayName !== "string" || displayName.trim().length === 0 ||
            typeof language !== "string" ||
            typeof captchaToken !== "string" || captchaToken.length === 0
          ) return json({ error: "Complete all required fields and the security check." }, 400);

          const state = randomState();
          const redirectTo = new URL("/api/auth/callback", request.url);
          redirectTo.searchParams.set("state", state);
          redirectTo.searchParams.set("flow", "signup");
          const emailFlowTtl = 24 * 60 * 60;
          const { client, cookieHeaders } = createPkceAuthClient(request, emailFlowTtl);
          const { data, error } = await client.auth.signUp({
            email: email.trim(),
            password,
            options: {
              data: { display_name: displayName.trim(), preferred_language: language },
              emailRedirectTo: redirectTo.toString(),
              captchaToken,
            },
          });
          if (error) return json({ error: authErrorMessage(error) }, 400, clearOAuthCookies(request));

          if (data.session) {
            try {
              const sessionCookies = await createServerManagedSession(data.session, request);
              return json({ authenticated: true }, 200, [
                ...sessionCookies,
                ...clearOAuthCookies(request),
              ]);
            } catch {
              return json({ error: "The server could not establish a secure sign-in session." }, 503);
            }
          }

          return json(
            { authenticated: false, requiresEmailConfirmation: true },
            200,
            [createOAuthStateCookie(request, state, emailFlowTtl), ...cookieHeaders(request)],
          );
        }

        if (action === "oauth") {
          const provider = body["provider"];
          if (provider !== "google" && provider !== "github") {
            return json({ error: "This sign-in provider is not supported." }, 400);
          }

          const state = randomState();
          const redirectTo = new URL("/api/auth/callback", request.url);
          redirectTo.searchParams.set("state", state);
          const { client, cookieHeaders } = createPkceAuthClient(request);
          const { data, error } = await client.auth.signInWithOAuth({
            provider,
            options: { redirectTo: redirectTo.toString(), skipBrowserRedirect: true },
          });
          if (error || !data.url) return json({ error: authErrorMessage(error) }, 400, clearOAuthCookies(request));

          return json(
            { url: data.url },
            200,
            [createOAuthStateCookie(request, state), ...cookieHeaders(request)],
          );
        }

        if (action === "recovery") {
          const email = body["email"];
          const captchaToken = body["captchaToken"];
          if (
            typeof email !== "string" || !email.includes("@") ||
            typeof captchaToken !== "string" || captchaToken.length === 0
          ) return json({ error: "Enter your email and complete the security check." }, 400);

          const state = randomState();
          const redirectTo = new URL("/api/auth/callback", request.url);
          redirectTo.searchParams.set("state", state);
          redirectTo.searchParams.set("flow", "recovery");
          const emailFlowTtl = 24 * 60 * 60;
          const { client, cookieHeaders } = createPkceAuthClient(request, emailFlowTtl);
          const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: redirectTo.toString(),
            captchaToken,
          });
          if (error) return json({ error: authErrorMessage(error) }, 400, clearOAuthCookies(request));

          return json(
            { sent: true },
            200,
            [createOAuthStateCookie(request, state, emailFlowTtl), ...cookieHeaders(request)],
          );
        }

        if (action === "password") {
          const authentication = await getServerManagedAuthentication(request);
          if (!authentication.ok) return json({ error: authentication.message }, authentication.status);
          const password = body["password"];
          if (typeof password !== "string" || password.length < 8) {
            return json({ error: "Choose a password with at least eight characters." }, 400);
          }
          const { error: sessionError } = await authentication.supabase.auth.setSession({
            access_token: authentication.sessionTokens.accessToken,
            refresh_token: authentication.sessionTokens.refreshToken,
          });
          if (sessionError) return json({ error: "Your sign-in session could not be restored." }, 401);
          const { error } = await authentication.supabase.auth.updateUser({ password });
          if (error) return json({ error: authErrorMessage(error) }, 400);
          return json({ updated: true });
        }

        return json({ error: "Not found." }, 404);
      },
    },
  },
});

function randomState(): string {
  return globalThis.crypto.randomUUID().replaceAll("-", "") + globalThis.crypto.randomUUID().replaceAll("-", "");
}

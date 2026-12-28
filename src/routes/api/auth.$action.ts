import type { User } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";

import { createSupabaseServerClient } from "@/lib/supabase/server";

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

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
    },
  });
}

function redirect(path: string, request: Request): Response {
  return new Response(null, {
    status: 303,
    headers: {
      Location: new URL(path, request.url).toString(),
      "Cache-Control": "no-store",
    },
  });
}

function authErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("captcha")) return "The security check could not be verified. Refresh it and try again.";
  if (message.includes("invalid login credentials")) return "The email or password is incorrect.";
  if (message.includes("email not confirmed")) return "Confirm your email address before signing in.";
  if (message.includes("already registered")) return "An account already exists for this email address.";
  return "Authentication could not be completed. Check your details and try again.";
}

function isTransientAuthError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("status" in error)) return false;
  const status = error.status;
  return typeof status === "number" && (status === 0 || status === 429 || status >= 500);
}

function displayName(user: { user_metadata?: Record<string, unknown>; email?: string }) {
  const metadata = user.user_metadata ?? {};
  const name = [metadata["display_name"], metadata["full_name"], metadata["name"]]
    .find((value): value is string => typeof value === "string" && value.trim().length > 0)
    ?.trim();
  return name ?? user.email?.split("@")[0] ?? "Karacter user";
}

export const Route = createFileRoute("/api/auth/$action")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const action = actionFromRequest(request);
        const supabase = createSupabaseServerClient();

        if (action === "session") {
          let user: User | null = null;
          try {
            const result = await supabase.auth.getUser();
            if (result.error) {
              return isTransientAuthError(result.error)
                ? json({ error: "The account service is temporarily unavailable." }, 503)
                : json({ authenticated: false });
            }
            user = result.data.user;
          } catch {
            return json({ error: "The account service is temporarily unavailable." }, 503);
          }
          if (!user) return json({ authenticated: false });

          // Role lookup is scoped to the verified user's own row by the
          // existing user_roles RLS policy. Any lookup error fails closed.
          const { data: moderatorRole, error: roleError } = await supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", user.id)
            .eq("role", "moderator")
            .maybeSingle();

          if (roleError) {
            console.error("[Supabase] Building Blocks role lookup failed.", roleError);
            return json({ error: "Your account permissions could not be verified." }, 503);
          }

          return json({
            authenticated: true,
            isModerator: moderatorRole?.role === "moderator",
            user: {
              id: user.id,
              email: user.email ?? "",
              displayName: displayName(user),
            },
          });
        }

        if (action === "callback") {
          const code = new URL(request.url).searchParams.get("code");
          if (!code) return redirect("/auth?error=oauth_callback_invalid", request);

          const { data, error } = await supabase.auth.exchangeCodeForSession(code);
          if (error || !data.user) return redirect("/auth?error=oauth_exchange_failed", request);

          const flow = new URL(request.url).searchParams.get("flow") ?? "oauth";
          if (flow === "recovery") return redirect("/auth?type=recovery", request);
          if (flow === "signup") return redirect("/auth?verified=true", request);
          // Return through the general auth route so its verified session
          // lookup can choose the correct post-auth destination by role.
          return redirect("/auth", request);
        }

        return json({ error: "Not found." }, 404);
      },

      POST: async ({ request }) => {
        if (!originIsValid(request)) {
          return json({ error: "This request did not pass origin validation." }, 403);
        }

        const action = actionFromRequest(request);
        const supabase = createSupabaseServerClient();

        if (action === "sign-out") {
          const { error } = await supabase.auth.signOut();
          if (error) return json({ error: "Your session could not be ended. Please retry." }, 503);
          return json({ signedOut: true });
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

          const { data, error } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
            options: { captchaToken },
          });
          if (error || !data.user) return json({ error: authErrorMessage(error) }, 401);
          return json({ authenticated: true });
        }

        if (action === "sign-up") {
          const email = body["email"];
          const password = body["password"];
          const name = body["displayName"];
          const language = body["language"];
          const captchaToken = body["captchaToken"];
          if (
            typeof email !== "string" || !email.includes("@") ||
            typeof password !== "string" || password.length < 8 ||
            typeof name !== "string" || name.trim().length === 0 ||
            typeof language !== "string" ||
            typeof captchaToken !== "string" || captchaToken.length === 0
          ) return json({ error: "Complete all required fields and the security check." }, 400);

          const callback = new URL("/api/auth/callback", request.url);
          callback.searchParams.set("flow", "signup");
          const { data, error } = await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
              data: { display_name: name.trim(), preferred_language: language },
              emailRedirectTo: callback.toString(),
              captchaToken,
            },
          });
          if (error) return json({ error: authErrorMessage(error) }, 400);
          return json({
            authenticated: !!data.session,
            requiresEmailConfirmation: !data.session,
          });
        }

        if (action === "oauth") {
          const provider = body["provider"];
          if (provider !== "google" && provider !== "github") {
            return json({ error: "This sign-in provider is not supported." }, 400);
          }

          const callback = new URL("/api/auth/callback", request.url);
          const { data, error } = await supabase.auth.signInWithOAuth({
            provider,
            options: { redirectTo: callback.toString(), skipBrowserRedirect: true },
          });
          if (error || !data.url) return json({ error: authErrorMessage(error) }, 400);
          return json({ url: data.url });
        }

        if (action === "recovery") {
          const email = body["email"];
          const captchaToken = body["captchaToken"];
          if (
            typeof email !== "string" || !email.includes("@") ||
            typeof captchaToken !== "string" || captchaToken.length === 0
          ) return json({ error: "Enter your email and complete the security check." }, 400);

          const callback = new URL("/api/auth/callback", request.url);
          callback.searchParams.set("flow", "recovery");
          const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: callback.toString(),
            captchaToken,
          });
          if (error) return json({ error: authErrorMessage(error) }, 400);
          return json({ sent: true });
        }

        if (action === "password") {
          const password = body["password"];
          if (typeof password !== "string" || password.length < 8) {
            return json({ error: "Choose a password with at least eight characters." }, 400);
          }
          const { data: { user }, error: authError } = await supabase.auth.getUser();
          if (authError || !user) return json({ error: "Your password reset session has expired." }, 401);
          const { error } = await supabase.auth.updateUser({ password });
          if (error) return json({ error: authErrorMessage(error) }, 400);
          return json({ updated: true });
        }

        return json({ error: "Not found." }, 404);
      },
    },
  },
});

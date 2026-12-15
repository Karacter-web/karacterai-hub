import type { SupabaseClient, User } from "@supabase/supabase-js";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { KaracterDatabase } from "@/lib/karacter-database";

type AuthenticatedRequest = {
  ok: true;
  supabase: SupabaseClient<KaracterDatabase>;
  user: User;
};

type AuthenticationFailure = {
  ok: false;
  response: Response;
};

function jsonFailure(status: number, message: string): AuthenticationFailure {
  return {
    ok: false,
    response: Response.json(
      { error: message },
      { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache" } },
    ),
  };
}

function isTransientAuthError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("status" in error)) return false;
  const status = error.status;
  return typeof status === "number" && (status === 0 || status === 429 || status >= 500);
}

function isSameOriginMutation(request: Request): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase())) return true;
  const origin = request.headers.get("origin");
  return !!origin && origin === new URL(request.url).origin &&
    request.headers.get("sec-fetch-site") !== "cross-site";
}

/**
 * Authenticates API requests with the native Supabase SSR cookie session.
 * Never accepts bearer tokens supplied by browser JavaScript. User queries
 * execute with the publishable key and the request's JWT, remaining subject to RLS.
 */
export async function authenticateRequest(
  request: Request,
): Promise<AuthenticatedRequest | AuthenticationFailure> {
  if (!isSameOriginMutation(request)) {
    return jsonFailure(403, "This request did not pass origin validation.");
  }

  try {
    const supabase = createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();

    if (error) {
      return jsonFailure(
        isTransientAuthError(error) ? 503 : 401,
        isTransientAuthError(error)
          ? "The account service is temporarily unavailable."
          : "Sign in to use Karacter Hub.",
      );
    }
    if (!user) return jsonFailure(401, "Sign in to use Karacter Hub.");

    return { ok: true, supabase, user };
  } catch (error) {
    console.error("[Supabase] Request authentication failed.", error);
    return jsonFailure(503, "The account service is temporarily unavailable.");
  }
}

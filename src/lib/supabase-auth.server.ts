import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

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

function createSupabaseFetch(publishableKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    if (
      (publishableKey.startsWith("sb_publishable_") || publishableKey.startsWith("sb_secret_")) &&
      headers.get("Authorization") === `Bearer ${publishableKey}`
    ) {
      headers.delete("Authorization");
    }

    headers.set("apikey", publishableKey);
    return fetch(input, { ...init, headers });
  };
}

function jsonFailure(status: number, message: string): AuthenticationFailure {
  return {
    ok: false,
    response: Response.json(
      { error: message },
      { status, headers: { "Cache-Control": "no-store" } },
    ),
  };
}

export async function authenticateRequest(
  request: Request,
): Promise<AuthenticatedRequest | AuthenticationFailure> {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return jsonFailure(401, "Sign in to use Karacter AI.");
  }

  const accessToken = authorization.slice("Bearer ".length).trim();
  if (!accessToken) {
    return jsonFailure(401, "Sign in to use Karacter AI.");
  }

  const supabaseUrl = process.env["SUPABASE_URL"];
  const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!supabaseUrl || !publishableKey) {
    return jsonFailure(503, "The connected account service is not configured on this deployment.");
  }

  const supabase = createClient<KaracterDatabase>(supabaseUrl, publishableKey, {
    global: {
      fetch: createSupabaseFetch(publishableKey),
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user) {
    return jsonFailure(401, "Your sign-in expired. Sign in again to continue.");
  }

  return { ok: true, supabase, user: data.user };
}
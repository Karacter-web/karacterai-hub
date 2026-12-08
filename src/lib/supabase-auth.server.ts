import type { SupabaseClient, User } from "@supabase/supabase-js";

import { getServerManagedAuthentication } from "@/lib/auth-session.server";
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

/**
 * All application API routes authenticate through the opaque BFF session cookie.
 * Supabase tokens are decrypted server-side and never accepted from Authorization headers.
 */
export async function authenticateRequest(
  request: Request,
): Promise<AuthenticatedRequest | AuthenticationFailure> {
  const authentication = await getServerManagedAuthentication(request);
  if (!authentication.ok) {
    return jsonFailure(authentication.status, authentication.message);
  }
  return {
    ok: true,
    supabase: authentication.supabase,
    user: authentication.user,
  };
}

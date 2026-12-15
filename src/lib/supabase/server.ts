import { createServerClient } from "@supabase/ssr";
import {
  getCookies,
  setCookie,
  setResponseHeader,
} from "@tanstack/react-start/server";

import type { KaracterDatabase } from "@/lib/karacter-database";

function getSupabaseServerConfig(): { url: string; publishableKey: string } {
  const url = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
  const publishableKey =
    process.env["SUPABASE_PUBLISHABLE_KEY"] ??
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];

  if (!url || !publishableKey) {
    const missing = [
      ...(!url ? ["SUPABASE_URL"] : []),
      ...(!publishableKey ? ["SUPABASE_PUBLISHABLE_KEY"] : []),
    ];
    throw new Error(
      `Missing Supabase server configuration: ${missing.join(", ")}. Configure the external Supabase project URL and publishable key.`,
    );
  }

  return { url, publishableKey };
}

/**
 * Creates a request-scoped Supabase client using the native SSR cookie session.
 *
 * This function must only be called from a TanStack Start server request context.
 * Cookie reads and writes are delegated to TanStack's request/response cookie
 * utilities so Supabase can persist PKCE state, sign-in, sign-out and token
 * refreshes through standard Set-Cookie headers.
 *
 * Use the publishable key only. Never use the Supabase secret/service-role key
 * for user-scoped requests; normal queries must remain subject to RLS.
 */
export function createSupabaseServerClient() {
  const { url, publishableKey } = getSupabaseServerConfig();

  return createServerClient<KaracterDatabase>(url, publishableKey, {
    cookies: {
      getAll() {
        return Object.entries(getCookies()).map(([name, value]) => ({
          name,
          value,
        }));
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value, options } of cookiesToSet) {
          setCookie(name, value, options);
        }

        for (const [name, value] of Object.entries(headers)) {
          setResponseHeader(name, value);
        }
      },
    },
  });
}

/**
 * Returns true when this request carries a Supabase SSR auth cookie.
 * Supabase may chunk large cookie values, so chunk suffixes are accepted.
 */
export function hasSupabaseAuthCookie(): boolean {
  return Object.keys(getCookies()).some((name) =>
    /^sb-.+-auth-token(?:\.\d+)?$/.test(name),
  );
}

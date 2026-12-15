import { createBrowserClient } from "@supabase/ssr";

import type { KaracterDatabase } from "@/lib/karacter-database";

function getSupabaseBrowserConfig(): { url: string; publishableKey: string } {
  const url = import.meta.env["VITE_SUPABASE_URL"];
  const publishableKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];

  if (!url || !publishableKey) {
    const missing = [
      ...(!url ? ["VITE_SUPABASE_URL"] : []),
      ...(!publishableKey ? ["VITE_SUPABASE_PUBLISHABLE_KEY"] : []),
    ];
    throw new Error(
      `Missing Supabase browser configuration: ${missing.join(", ")}. Configure the external Supabase project URL and publishable key.`,
    );
  }

  return { url, publishableKey };
}

let browserClient: ReturnType<typeof createBrowserClient<KaracterDatabase>> | undefined;

/**
 * Returns the singleton browser Supabase client.
 *
 * The SSR package stores the authenticated session in secure, chunkable
 * browser cookies that are also readable by the server client. Only the
 * publishable key is permitted here; never expose a secret/service-role key.
 */
export function getSupabaseBrowserClient() {
  if (!browserClient) {
    const { url, publishableKey } = getSupabaseBrowserConfig();
    browserClient = createBrowserClient<KaracterDatabase>(url, publishableKey);
  }

  return browserClient;
}

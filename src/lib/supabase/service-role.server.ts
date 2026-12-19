// Trusted server-only Supabase client. Never import this module into browser code.
// Uses a privileged secret/service-role key and bypasses RLS.
// Restrict this client to server-owned operations such as rate-limit RPCs and voice lifecycle writes.
// Normal user data queries must use the per-request user-scoped SSR client.
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith('sb_publishable_') || value.startsWith('sb_secret_');
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    // New Supabase API keys are opaque strings, not bearer JWTs.
    if (isNewSupabaseApiKey(supabaseKey) && headers.get('Authorization') === `Bearer ${supabaseKey}`) {
      headers.delete('Authorization');
    }

    headers.set('apikey', supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

function createSupabaseServiceRoleClient() {
  const SUPABASE_URL = process.env['SUPABASE_URL'];
  const SUPABASE_SERVER_KEY = process.env['SUPABASE_SECRET_KEY'] || process.env['SUPABASE_SERVICE_ROLE_KEY'];

  if (!SUPABASE_URL || !SUPABASE_SERVER_KEY) {
    const missing = [
      ...(!SUPABASE_URL ? ['SUPABASE_URL'] : []),
      ...(!SUPABASE_SERVER_KEY ? ['SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY'] : []),
    ];
    const message = `Missing Supabase environment variable(s): ${missing.join(', ')}. Configure this app with its external Supabase project URL and server credentials.`;
    console.error(`[Supabase] ${message}`);
    throw new Error(message);
  }

  return createClient<Database>(SUPABASE_URL, SUPABASE_SERVER_KEY, {
    global: {
      fetch: createSupabaseFetch(SUPABASE_SERVER_KEY),
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    }
  });
}

let _supabaseServiceRole: ReturnType<typeof createSupabaseServiceRoleClient> | undefined;

// Privileged server-only client. It bypasses RLS and must never enter browser bundles.
// Dynamically import it only inside trusted server handlers.
export const supabaseServiceRole = new Proxy({} as ReturnType<typeof createSupabaseServiceRoleClient>, {
  get(_, prop, receiver) {
    if (!_supabaseServiceRole) _supabaseServiceRole = createSupabaseServiceRoleClient();
    return Reflect.get(_supabaseServiceRole, prop, receiver);
  },
});

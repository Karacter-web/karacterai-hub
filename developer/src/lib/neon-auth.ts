import { createClient } from "@neondatabase/neon-js";
import { BetterAuthReactAdapter } from "@neondatabase/neon-js/auth/react/adapters";

const authUrl = import.meta.env.VITE_NEON_AUTH_URL?.trim();

export const neonAuth = authUrl
  ? (createClient({ auth: { adapter: BetterAuthReactAdapter(), url: authUrl } }) as any)
  : null;

export const isNeonAuthConfigured = Boolean(authUrl);

export async function readNeonSession(): Promise<any | null> {
  if (!neonAuth) return null;
  const result = await neonAuth.auth.getSession();
  return result?.data ?? result?.session ?? result ?? null;
}

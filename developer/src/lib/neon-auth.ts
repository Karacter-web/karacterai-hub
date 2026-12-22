import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";

const authUrl = import.meta.env.VITE_NEON_AUTH_URL?.trim();

export const neonAuth = authUrl
  ? (createAuthClient(authUrl, { adapter: BetterAuthReactAdapter() }) as any)
  : null;

export const isNeonAuthConfigured = Boolean(authUrl);

export async function readNeonSession(): Promise<any | null> {
  if (!neonAuth) return null;
  const result = await neonAuth.getSession();
  if (result?.error) {
    throw new Error(result.error.message ?? "Neon Auth could not read the current session.");
  }
  return result?.data ?? result?.session ?? result ?? null;
}

export async function readNeonAccessToken(): Promise<string | null> {
  if (!neonAuth) return null;
  const token = await neonAuth.getJWTToken?.();
  return typeof token === "string" && token.length > 0 ? token : null;
}

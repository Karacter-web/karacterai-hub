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
  return result?.data ?? result?.session ?? result ?? null;
}

export async function readNeonAccessToken(): Promise<string | null> {
  if (!neonAuth) return null;

  // Managed Neon Auth exposes JWT retrieval through token(), which returns
  // the JWT in result.data.token. getJWTToken() is not part of the current
  // public SDK contract and can silently leave every protected API call
  // without a bearer token.
  const result = await neonAuth.token();
  if (result?.error) {
    throw new Error(result.error.message ?? "Unable to retrieve the sign-in token.");
  }

  const token = result?.data?.token;
  return typeof token === "string" && token.length > 0 ? token : null;
}

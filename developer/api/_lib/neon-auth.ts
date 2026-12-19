import { createRemoteJWKSet, errors as joseErrors, jwtVerify } from "jose";

type HeaderValue = string | string[] | undefined;

type AuthResult =
  | { ok: true; user: { id: string } }
  | { ok: false; status: 401 | 403 | 503; error: string };

type AuthConfig = {
  issuer: string;
  jwksUrl: URL;
  allowedUserIds: Set<string>;
  allowAnyAuthenticatedUser: boolean;
};

let cachedJwksUrl: string | undefined;
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

function readConfig(): AuthConfig | null {
  const baseUrl = process.env.NEON_AUTH_BASE_URL?.trim();
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL?.trim();
  const allowedUserIds = new Set(
    (process.env.KARACTERHUB_DEVELOPER_USER_IDS ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );

  const allowAnyAuthenticatedUser = process.env.KARACTERHUB_DEVELOPER_ACCESS_MODE === "authenticated";
  if (!baseUrl || !jwksUrl || (allowedUserIds.size === 0 && !allowAnyAuthenticatedUser)) return null;

  try {
    const issuerUrl = new URL(baseUrl);
    const keysUrl = new URL(jwksUrl);
    if (issuerUrl.protocol !== "https:" || keysUrl.protocol !== "https:") return null;

    return {
      issuer: issuerUrl.toString().replace(/\/$/, ""),
      jwksUrl: keysUrl,
      allowedUserIds,
      allowAnyAuthenticatedUser,
    };
  } catch {
    return null;
  }
}

function getJwks(url: URL) {
  const href = url.toString();
  if (!cachedJwks || cachedJwksUrl !== href) {
    cachedJwks = createRemoteJWKSet(url, {
      timeoutDuration: 5_000,
      cooldownDuration: 30_000,
      cacheMaxAge: 600_000,
    });
    cachedJwksUrl = href;
  }
  return cachedJwks;
}

/**
 * Verifies a Neon Managed Auth JWT and checks the resulting user ID against
 * the server-side developer allowlist. This helper is intended for every
 * private developer-platform API route.
 */
export async function authenticateDeveloper(
  authorization: HeaderValue,
): Promise<AuthResult> {
  const header = Array.isArray(authorization) ? authorization[0] : authorization;
  const match = typeof header === "string" ? /^Bearer\s+(.+)$/i.exec(header) : null;
  if (!match) return { ok: false, status: 401, error: "Authentication required." };

  const config = readConfig();
  if (!config) {
    return {
      ok: false,
      status: 503,
      error: "Developer authentication is not configured.",
    };
  }

  try {
    const { payload } = await jwtVerify(match[1], getJwks(config.jwksUrl), {
      issuer: config.issuer,
      algorithms: ["EdDSA"],
      clockTolerance: 5,
    });

    if (
      typeof payload.sub !== "string" ||
      payload.sub.length === 0 ||
      typeof payload.exp !== "number" ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return { ok: false, status: 401, error: "The sign-in session is invalid or expired." };
    }

    if (!config.allowAnyAuthenticatedUser && !config.allowedUserIds.has(payload.sub)) {
      return { ok: false, status: 403, error: "This identity is not authorized for the developer platform." };
    }

    return { ok: true, user: { id: payload.sub } };
  } catch (error) {
    if (
      error instanceof joseErrors.JWKSTimeout ||
      error instanceof joseErrors.JWKSInvalid
    ) {
      return {
        ok: false,
        status: 503,
        error: "The authentication service is temporarily unavailable.",
      };
    }

    return { ok: false, status: 401, error: "The sign-in session could not be verified." };
  }
}

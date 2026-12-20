import { createRemoteJWKSet, errors as joseErrors, jwtVerify } from "jose";
import { DatabaseNotConfiguredError, getDeveloperDatabase } from "./database";

type HeaderValue = string | string[] | undefined;

type AuthResult =
  | { ok: true; user: { id: string } }
  | { ok: false; status: 401 | 403 | 503; error: string };

type AuthConfig = {
  issuer: string;
  jwksUrl: URL;
};

let cachedJwksUrl: string | undefined;
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

function readConfig(): AuthConfig | null {
  const baseUrl = process.env.NEON_AUTH_BASE_URL?.trim();
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL?.trim();
  if (!baseUrl || !jwksUrl) return null;

  try {
    const issuerUrl = new URL(baseUrl);
    const keysUrl = new URL(jwksUrl);
    if (issuerUrl.protocol !== "https:" || keysUrl.protocol !== "https:") return null;

    return {
      issuer: issuerUrl.toString().replace(/\/$/, ""),
      jwksUrl: keysUrl,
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
 * Verifies a Neon Managed Auth JWT using the configured issuer and JWKS.
 * Resource-level authorization is enforced separately by workspace membership
 * and ownership checks in each private API handler.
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


    // The Neon Auth user directory is the internal team-member registry.
    // A signed JWT for a deleted, unverified or banned account is not sufficient.
    let sql: ReturnType<typeof getDeveloperDatabase>;
    try {
      sql = getDeveloperDatabase();
      const members = await sql`
        SELECT u.id
        FROM neon_auth."user" AS u
        WHERE u.id = ${payload.sub}::uuid
          AND u."emailVerified" = true
          AND COALESCE(u.banned, false) = false
          AND (u."banExpires" IS NULL OR u."banExpires" <= now())
          AND (
            (
              EXISTS (
                SELECT 1 FROM neon_auth.account AS credential_account
                WHERE credential_account."userId" = u.id
                  AND credential_account."providerId" = 'credential'
              )
              AND NOT EXISTS (
                SELECT 1 FROM neon_auth.account AS other_github_account
                WHERE other_github_account."userId" = u.id
                  AND other_github_account."providerId" = 'github'
                  AND other_github_account."accountId" <> '202744330'
              )
            )
            OR EXISTS (
              SELECT 1 FROM neon_auth.account AS github_account
              WHERE github_account."userId" = u.id
                AND github_account."providerId" = 'github'
                AND github_account."accountId" = '202744330'
                AND lower(u.email) = 'karacterbhad@gmail.com'
            )
          )
        LIMIT 1
      `;
      if (!Array.isArray(members) || members.length === 0) {
        return {
          ok: false,
          status: 403,
          error: "This account is not an active, verified Karacter Hub team account.",
        };
      }
    } catch (error) {
      if (error instanceof DatabaseNotConfiguredError) {
        return {
          ok: false,
          status: 503,
          error: "The internal team directory is not configured.",
        };
      }
      return {
        ok: false,
        status: 503,
        error: "The internal team directory could not be checked.",
      };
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

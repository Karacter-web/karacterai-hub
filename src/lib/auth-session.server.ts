import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { createClient, type Session, type SupabaseClient, type User } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { KaracterDatabase } from "@/lib/karacter-database";

const SESSION_COOKIE = "karacterhub_session";
const CSRF_COOKIE = "karacterhub_csrf";
const OAUTH_STATE_COOKIE = "karacterhub_oauth_state";
const PKCE_COOKIE = "karacterhub_oauth_pkce";
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const ACCESS_TOKEN_REFRESH_WINDOW_SECONDS = 60;
const SESSION_TABLE = "karacterhub_auth_sessions";

type SessionTokenBundle = {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: number;
};

type SessionRow = {
  session_hash: string;
  user_id: string;
  session_ciphertext: string;
  session_iv: string;
  session_tag: string;
  csrf_hash: string;
  access_token_expires_at: string;
  expires_at: string;
  last_seen_at: string;
  revoked_at: string | null;
};

type SessionStore = SupabaseClient<any>;
const sessionStore = supabaseAdmin as unknown as SessionStore;

export type ServerManagedAuthentication =
  | {
      ok: true;
      user: User;
      supabase: SupabaseClient<KaracterDatabase>;
      sessionHash: string;
      sessionTokens: SessionTokenBundle;
    }
  | {
      ok: false;
      status: 401 | 403 | 503;
      message: string;
    };

function getSupabaseConfig() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("The external Supabase project is not configured on this server.");
  return { url, key };
}

function getEncryptionKey(): Buffer {
  const encoded = process.env["KARACTERHUB_SESSION_ENCRYPTION_KEY"];
  if (!encoded) throw new Error("The BFF session encryption key is not configured.");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("The BFF session encryption key must decode to exactly 32 bytes.");
  return key;
}

export function hashSessionIdentifier(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function encryptSessionTokens(
  payload: SessionTokenBundle,
  key: Buffer,
): { ciphertext: string; iv: string; tag: string } {
  if (key.length !== 32) throw new Error("AES-256-GCM requires a 32-byte key.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptSessionTokens(
  encrypted: { ciphertext: string; iv: string; tag: string },
  key: Buffer,
): SessionTokenBundle {
  if (key.length !== 32) throw new Error("AES-256-GCM requires a 32-byte key.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(encrypted.iv, "base64"));
  decipher.setAuthTag(Buffer.from(encrypted.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(encrypted.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
  const parsed: unknown = JSON.parse(plaintext);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("accessToken" in parsed) ||
    typeof parsed.accessToken !== "string" ||
    !("refreshToken" in parsed) ||
    typeof parsed.refreshToken !== "string" ||
    !("accessTokenExpiresAt" in parsed) ||
    typeof parsed.accessTokenExpiresAt !== "number"
  ) {
    throw new Error("The encrypted BFF session payload is invalid.");
  }
  return parsed as SessionTokenBundle;
}

export function readRequestCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) {
      try {
        return decodeURIComponent(part.slice(separator + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isSecureRequest(request: Request): boolean {
  return new URL(request.url).protocol === "https:";
}

function cookieHeader(
  request: Request,
  name: string,
  value: string,
  options: { httpOnly: boolean; sameSite: "Lax" | "Strict"; path?: string; maxAge: number },
): string {
  const secure = isSecureRequest(request) ? "; Secure" : "";
  const httpOnly = options.httpOnly ? "; HttpOnly" : "";
  return `${name}=${encodeURIComponent(value)}; Path=${options.path ?? "/"}; SameSite=${options.sameSite}; Max-Age=${options.maxAge}${httpOnly}${secure}`;
}

export function clearServerManagedCookies(request: Request): string[] {
  return [
    cookieHeader(request, SESSION_COOKIE, "", { httpOnly: true, sameSite: "Lax", maxAge: 0 }),
    cookieHeader(request, CSRF_COOKIE, "", { httpOnly: false, sameSite: "Strict", maxAge: 0 }),
  ];
}

export function clearOAuthCookies(request: Request): string[] {
  return [
    cookieHeader(request, OAUTH_STATE_COOKIE, "", { httpOnly: true, sameSite: "Lax", path: "/api/auth/callback", maxAge: 0 }),
    cookieHeader(request, PKCE_COOKIE, "", { httpOnly: true, sameSite: "Lax", path: "/api/auth/callback", maxAge: 0 }),
  ];
}

export function createOAuthStateCookie(request: Request, state: string, maxAge = 600): string {
  return cookieHeader(request, OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/api/auth/callback",
    maxAge,
  });
}

function sessionPayloadFromSupabase(session: Session): SessionTokenBundle {
  const expiresAt = session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in;
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    accessTokenExpiresAt: expiresAt,
  };
}

export async function createServerManagedSession(
  session: Session,
  request: Request,
): Promise<string[]> {
  const sessionIdentifier = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(32).toString("base64url");
  const sessionHash = hashSessionIdentifier(sessionIdentifier);
  const csrfHash = hashSessionIdentifier(csrfToken);
  const tokenBundle = sessionPayloadFromSupabase(session);
  const encrypted = encryptSessionTokens(tokenBundle, getEncryptionKey());
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  const userAgent = request.headers.get("user-agent") ?? "";
  const userAgentHash = userAgent ? hashSessionIdentifier(userAgent) : null;

  const { error } = await sessionStore.from(SESSION_TABLE).insert({
    session_hash: sessionHash,
    user_id: session.user.id,
    session_ciphertext: encrypted.ciphertext,
    session_iv: encrypted.iv,
    session_tag: encrypted.tag,
    csrf_hash: csrfHash,
    access_token_expires_at: new Date(tokenBundle.accessTokenExpiresAt * 1000).toISOString(),
    expires_at: expiresAt,
    user_agent_hash: userAgentHash,
  });
  if (error) {
    throw new Error("The server could not create a secure sign-in session.");
  }

  return [
    cookieHeader(request, SESSION_COOKIE, sessionIdentifier, {
      httpOnly: true,
      sameSite: "Lax",
      maxAge: SESSION_TTL_SECONDS,
    }),
    cookieHeader(request, CSRF_COOKIE, csrfToken, {
      httpOnly: false,
      sameSite: "Strict",
      maxAge: SESSION_TTL_SECONDS,
    }),
  ];
}

function safeStringEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

function isSameOriginMutation(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return false;
  return request.headers.get("sec-fetch-site") !== "cross-site";
}

async function readSessionRow(sessionHash: string): Promise<SessionRow | null> {
  const { data, error } = await sessionStore
    .from(SESSION_TABLE)
    .select("session_hash,user_id,session_ciphertext,session_iv,session_tag,csrf_hash,access_token_expires_at,expires_at,last_seen_at,revoked_at")
    .eq("session_hash", sessionHash)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error("The server could not read the sign-in session.");
  return data as SessionRow | null;
}

async function revokeSessionHash(sessionHash: string): Promise<void> {
  const { error } = await sessionStore
    .from(SESSION_TABLE)
    .update({ revoked_at: new Date().toISOString(), refresh_lock_until: null, refresh_lock_id: null })
    .eq("session_hash", sessionHash)
    .is("revoked_at", null);
  if (error) {
    throw new Error("The server could not revoke the sign-in session.");
  }
}

class InvalidSessionCredentialsError extends Error {
  constructor() {
    super("The Supabase session credentials are no longer valid.");
    this.name = "InvalidSessionCredentialsError";
  }
}

export function isDefinitiveRefreshFailure(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const status = "status" in error ? error.status : undefined;
  const code = "code" in error && typeof error.code === "string" ? error.code : "";
  return status === 401 || status === 403 ||
    (status === 400 && ["refresh_token_not_found", "refresh_token_already_used", "invalid_grant"].includes(code));
}

export function isDefinitiveUserFailure(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const status = "status" in error ? error.status : undefined;
  const code = "code" in error && typeof error.code === "string" ? error.code : "";
  return status === 401 || ["bad_jwt", "session_not_found", "user_not_found"].includes(code);
}

async function refreshSessionBundle(
  sessionHash: string,
  current: SessionTokenBundle,
): Promise<SessionTokenBundle> {
  const { data: lockId, error: claimError } = await sessionStore.rpc(
    "karacterhub_claim_auth_session_refresh",
    { p_session_hash: sessionHash, p_lock_seconds: 30 },
  );
  if (claimError) throw new Error("The server could not coordinate session refresh.");

  if (typeof lockId !== "string" || !lockId) {
    // Another request owns the refresh lock. Wait for its rotated token, but never
    // invalidate a session just because the concurrent refresh is taking longer.
    for (let attempt = 0; attempt < 20; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const latest = await readSessionRow(sessionHash);
      if (!latest) throw new InvalidSessionCredentialsError();
      const bundle = decryptSessionTokens({
        ciphertext: latest.session_ciphertext,
        iv: latest.session_iv,
        tag: latest.session_tag,
      }, getEncryptionKey());
      if (bundle.accessTokenExpiresAt > Math.floor(Date.now() / 1000) + 10) return bundle;
    }
    if (current.accessTokenExpiresAt > Math.floor(Date.now() / 1000) + 5) return current;
    throw new Error("A concurrent session refresh is still in progress.");
  }

  try {
    const { url, key } = getSupabaseConfig();
    const authClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await authClient.auth.refreshSession({
      refresh_token: current.refreshToken,
    });
    if (error) {
      if (isDefinitiveRefreshFailure(error)) {
        await revokeSessionHash(sessionHash);
        throw new InvalidSessionCredentialsError();
      }
      throw new Error("Supabase could not refresh the session temporarily.");
    }
    if (!data.session) {
      await revokeSessionHash(sessionHash);
      throw new InvalidSessionCredentialsError();
    }

    const nextBundle = sessionPayloadFromSupabase(data.session);
    const encrypted = encryptSessionTokens(nextBundle, getEncryptionKey());
    const { data: updatedRow, error: updateError } = await sessionStore
      .from(SESSION_TABLE)
      .update({
        session_ciphertext: encrypted.ciphertext,
        session_iv: encrypted.iv,
        session_tag: encrypted.tag,
        access_token_expires_at: new Date(nextBundle.accessTokenExpiresAt * 1000).toISOString(),
        refresh_lock_until: null,
        refresh_lock_id: null,
        last_seen_at: new Date().toISOString(),
      })
      .eq("session_hash", sessionHash)
      .eq("refresh_lock_id", lockId)
      .is("revoked_at", null)
      .select("session_hash")
      .maybeSingle();
    if (updateError) throw new Error("The server could not persist refreshed session tokens.");
    if (!updatedRow) {
      // The lease may have expired and another request may have completed the
      // refresh. Never let a stale worker overwrite that request's rotated tokens.
      const latest = await readSessionRow(sessionHash);
      if (!latest) throw new InvalidSessionCredentialsError();
      const latestBundle = decryptSessionTokens({
        ciphertext: latest.session_ciphertext,
        iv: latest.session_iv,
        tag: latest.session_tag,
      }, getEncryptionKey());
      if (latestBundle.accessTokenExpiresAt > Math.floor(Date.now() / 1000) + 10) {
        return latestBundle;
      }
      throw new Error("The session refresh lease was lost before tokens could be persisted.");
    }
    return nextBundle;
  } finally {
    await sessionStore.rpc("karacterhub_release_auth_session_refresh", {
      p_session_hash: sessionHash,
      p_lock_id: lockId,
    });
  }
}

export async function getServerManagedAuthentication(
  request: Request,
): Promise<ServerManagedAuthentication> {
  const unsafeMethod = !["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase());
  if (unsafeMethod && !isSameOriginMutation(request)) {
    return { ok: false, status: 403, message: "This request did not pass origin validation." };
  }

  const sessionIdentifier = readRequestCookie(request, SESSION_COOKIE);
  if (!sessionIdentifier) {
    return { ok: false, status: 401, message: "Sign in to use Karacter Hub." };
  }

  const sessionHash = hashSessionIdentifier(sessionIdentifier);
  let row: SessionRow | null;
  try {
    row = await readSessionRow(sessionHash);
  } catch {
    return { ok: false, status: 503, message: "The account session service is temporarily unavailable." };
  }
  if (!row) return { ok: false, status: 401, message: "Your sign-in has expired. Sign in again." };

  if (unsafeMethod) {
    const csrfCookie = readRequestCookie(request, CSRF_COOKIE);
    const csrfHeader = request.headers.get("x-karacter-csrf");
    if (
      !csrfCookie ||
      !csrfHeader ||
      !safeStringEqual(csrfCookie, csrfHeader) ||
      !safeStringEqual(hashSessionIdentifier(csrfCookie), row.csrf_hash)
    ) {
      return { ok: false, status: 403, message: "This request did not pass CSRF validation." };
    }
  }

  let encryptionKey: Buffer;
  try {
    encryptionKey = getEncryptionKey();
  } catch {
    return { ok: false, status: 503, message: "The account session service is not configured correctly." };
  }

  let tokenBundle: SessionTokenBundle;
  try {
    tokenBundle = decryptSessionTokens({
      ciphertext: row.session_ciphertext,
      iv: row.session_iv,
      tag: row.session_tag,
    }, encryptionKey);
  } catch {
    try {
      await revokeSessionHash(sessionHash);
    } catch {
      return { ok: false, status: 503, message: "The account session service is temporarily unavailable." };
    }
    return { ok: false, status: 401, message: "Your sign-in session is no longer valid. Sign in again." };
  }

  if (tokenBundle.accessTokenExpiresAt <= Math.floor(Date.now() / 1000) + ACCESS_TOKEN_REFRESH_WINDOW_SECONDS) {
    try {
      tokenBundle = await refreshSessionBundle(sessionHash, tokenBundle);
    } catch (error) {
      if (error instanceof InvalidSessionCredentialsError) {
        return { ok: false, status: 401, message: "Your sign-in expired. Sign in again to continue." };
      }
      return { ok: false, status: 503, message: "Your sign-in could not be refreshed right now. Try again." };
    }
  }

  try {
    const { url, key } = getSupabaseConfig();
    const userClient = createClient<KaracterDatabase>(url, key, {
      global: { headers: { Authorization: `Bearer ${tokenBundle.accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await userClient.auth.getUser(tokenBundle.accessToken);
    if (error || !data.user) {
      if (error && !isDefinitiveUserFailure(error)) {
        return { ok: false, status: 503, message: "The account service is temporarily unavailable." };
      }
      await revokeSessionHash(sessionHash);
      return { ok: false, status: 401, message: "Your sign-in expired. Sign in again to continue." };
    }

    if (Date.now() - new Date(row.last_seen_at).getTime() > 60_000) {
      await sessionStore.from(SESSION_TABLE)
        .update({ last_seen_at: new Date().toISOString() })
        .eq("session_hash", sessionHash)
        .is("revoked_at", null);
    }

    return { ok: true, user: data.user, supabase: userClient, sessionHash, sessionTokens: tokenBundle };
  } catch {
    return { ok: false, status: 503, message: "The account service is temporarily unavailable." };
  }
}

export async function revokeServerManagedSession(request: Request): Promise<void> {
  const sessionIdentifier = readRequestCookie(request, SESSION_COOKIE);
  if (!sessionIdentifier) return;
  await revokeSessionHash(hashSessionIdentifier(sessionIdentifier));
}

export function createPkceAuthClient(request: Request, verifierMaxAge = 600) {
  const { url, key } = getSupabaseConfig();
  const existingVerifier = readRequestCookie(request, PKCE_COOKIE);
  let nextVerifier: string | null = null;
  let clearVerifier = false;
  const memory = new Map<string, string>();

  const storage = {
    getItem: async (storageKey: string) => {
      if (storageKey.endsWith("-code-verifier")) return nextVerifier ?? existingVerifier;
      return memory.get(storageKey) ?? null;
    },
    setItem: async (storageKey: string, value: string) => {
      if (storageKey.endsWith("-code-verifier")) nextVerifier = value;
      else memory.set(storageKey, value);
    },
    removeItem: async (storageKey: string) => {
      if (storageKey.endsWith("-code-verifier")) clearVerifier = true;
      else memory.delete(storageKey);
    },
  };

  const client = createClient(url, key, {
    auth: {
      flowType: "pkce",
      storage,
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const cookieHeaders = (responseRequest: Request): string[] => {
    if (clearVerifier) {
      return [cookieHeader(responseRequest, PKCE_COOKIE, "", {
        httpOnly: true,
        sameSite: "Lax",
        path: "/api/auth/callback",
        maxAge: 0,
      })];
    }
    if (nextVerifier) {
      return [cookieHeader(responseRequest, PKCE_COOKIE, nextVerifier, {
        httpOnly: true,
        sameSite: "Lax",
        path: "/api/auth/callback",
        maxAge: verifierMaxAge,
      })];
    }
    return [];
  };

  return { client, cookieHeaders };
}

export function createPasswordAuthClient() {
  const { url, key } = getSupabaseConfig();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function validateOAuthState(request: Request): boolean {
  const queryState = new URL(request.url).searchParams.get("state");
  const cookieState = readRequestCookie(request, OAUTH_STATE_COOKIE);
  return !!queryState && !!cookieState && safeStringEqual(queryState, cookieState);
}

export function authCallbackDestination(flow: string, isAdmin: boolean): string {
  if (flow === "recovery") return "/auth?type=recovery";
  if (flow === "signup") return "/auth?verified=true";
  return isAdmin ? "/admin" : "/chat";
}

export function authStateCookieName(): string {
  return OAUTH_STATE_COOKIE;
}

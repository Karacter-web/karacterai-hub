import { describe, expect, it } from "vitest";

import {
  decryptSessionTokens,
  encryptSessionTokens,
  hashSessionIdentifier,
  readRequestCookie,
  getServerManagedAuthentication,
  isDefinitiveRefreshFailure,
  isDefinitiveUserFailure,
} from "@/lib/auth-session.server";

describe("server-managed authentication primitives", () => {
  it("encrypts and decrypts token bundles with AES-256-GCM", () => {
    const key = Buffer.alloc(32, 7);
    const payload = {
      accessToken: "supabase-access-token",
      refreshToken: "supabase-refresh-token",
      accessTokenExpiresAt: 1_800_000_000,
    };

    const encrypted = encryptSessionTokens(payload, key);
    expect(encrypted.ciphertext).not.toContain(payload.accessToken);
    expect(encrypted.ciphertext).not.toContain(payload.refreshToken);
    expect(decryptSessionTokens(encrypted, key)).toEqual(payload);
  });

  it("rejects tampered ciphertext and a different encryption key", () => {
    const key = Buffer.alloc(32, 7);
    const encrypted = encryptSessionTokens({
      accessToken: "access",
      refreshToken: "refresh",
      accessTokenExpiresAt: 1_800_000_000,
    }, key);

    expect(() => decryptSessionTokens(
      { ...encrypted, ciphertext: Buffer.from("tampered").toString("base64") },
      key,
    )).toThrow();
    expect(() => decryptSessionTokens(encrypted, Buffer.alloc(32, 8))).toThrow();
  });

  it("stores only a one-way hash of the opaque session identifier", () => {
    const identifier = "random-opaque-session-cookie-value";
    const hash = hashSessionIdentifier(identifier);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain(identifier);
    expect(hashSessionIdentifier(identifier)).toBe(hash);
  });

  it("reads a named cookie and safely rejects malformed cookie encoding", () => {
    const request = new Request("https://karacterhub.xyz/api/auth/session", {
      headers: { Cookie: "other=value; karacterhub_session=opaque%2Dvalue" },
    });
    expect(readRequestCookie(request, "karacterhub_session")).toBe("opaque-value");

    const malformed = new Request("https://karacterhub.xyz/api/auth/session", {
      headers: { Cookie: "karacterhub_session=%E0%A4%A" },
    });
    expect(readRequestCookie(malformed, "karacterhub_session")).toBeNull();
  });
  it("distinguishes invalid session credentials from temporary provider failures", () => {
    expect(isDefinitiveRefreshFailure({ status: 400, code: "refresh_token_not_found" })).toBe(true);
    expect(isDefinitiveRefreshFailure({ status: 401 })).toBe(true);
    expect(isDefinitiveRefreshFailure({ status: 503, code: "server_error" })).toBe(false);
    expect(isDefinitiveRefreshFailure({ status: 400, code: "unexpected_error" })).toBe(false);

    expect(isDefinitiveUserFailure({ status: 401 })).toBe(true);
    expect(isDefinitiveUserFailure({ status: 503, code: "server_error" })).toBe(false);
  });

  it("rejects browser bearer tokens when no opaque session cookie is present", async () => {
    const request = new Request("https://karacterhub.xyz/api/chat/thread", {
      method: "GET",
      headers: { Authorization: "Bearer browser-held-supabase-token" },
    });
    await expect(getServerManagedAuthentication(request)).resolves.toMatchObject({
      ok: false,
      status: 401,
    });
  });

  it("rejects cross-origin mutations before reading any session", async () => {
    const request = new Request("https://karacterhub.xyz/api/workspace", {
      method: "POST",
      headers: { Origin: "https://attacker.example" },
    });
    await expect(getServerManagedAuthentication(request)).resolves.toMatchObject({
      ok: false,
      status: 403,
    });
  });

});

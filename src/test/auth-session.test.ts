import { describe, expect, it } from "vitest";

import {
  decryptSessionTokens,
  encryptSessionTokens,
  hashSessionIdentifier,
  readRequestCookie,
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
});

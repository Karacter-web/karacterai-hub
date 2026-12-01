import { afterEach, describe, expect, it, vi } from "vitest";

import { authenticateRequest } from "@/lib/supabase-auth.server";

describe("server request authentication", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("rejects requests without a bearer token", async () => {
    const result = await authenticateRequest(
      new Request("https://karacterhub.xyz/api/chat/thread"),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });

  it("reports missing Supabase configuration without attempting authentication", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");

    const result = await authenticateRequest(
      new Request("https://karacterhub.xyz/api/chat/thread", {
        headers: { Authorization: "Bearer token" },
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(503);
  });

  it("rejects an expired token returned by Supabase", async () => {
    vi.stubEnv("SUPABASE_URL", "https://auth-test.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ code: "session_not_found", message: "Invalid JWT" }, { status: 401 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await authenticateRequest(
      new Request("https://karacterhub.xyz/api/chat/thread", {
        headers: { Authorization: "Bearer expired-token" },
      }),
    );

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });
});

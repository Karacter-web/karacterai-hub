import { afterEach, describe, expect, it, vi } from "vitest";

const { getUser, supabase } = vi.hoisted(() => {
  const getUser = vi.fn();
  const supabase = { auth: { getUser } };
  return { getUser, supabase };
});

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: () => supabase,
}));

import { authenticateRequest } from "@/lib/supabase-auth.server";

describe("native Supabase SSR request authentication", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("rejects browser bearer tokens when no valid Supabase cookie session exists", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new Error("missing session") });

    const result = await authenticateRequest(
      new Request("https://karacterhub.xyz/api/chat/thread", {
        headers: { Authorization: "Bearer browser-held-token" },
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });

  it("rejects cross-origin mutations before checking the session", async () => {
    const result = await authenticateRequest(
      new Request("https://karacterhub.xyz/api/workspace", {
        method: "POST",
        headers: { Origin: "https://attacker.example" },
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(getUser).not.toHaveBeenCalled();
  });

  it("returns the request-scoped Supabase client and verified user", async () => {
    const user = { id: "user-123", email: "person@example.com" };
    getUser.mockResolvedValue({ data: { user }, error: null });

    const result = await authenticateRequest(
      new Request("https://karacterhub.xyz/api/workspace"),
    );

    expect(result).toEqual({ ok: true, supabase, user });
  });

  it("fails closed when Supabase authentication is unavailable", async () => {
    getUser.mockRejectedValue(new Error("network unavailable"));

    const result = await authenticateRequest(
      new Request("https://karacterhub.xyz/api/workspace"),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(503);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

const { authenticateRequest, maybeSingle, query, supabase, devs } = vi.hoisted(() => {
  const maybeSingle = vi.fn();
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle,
  };
  const devs = { schemaName: "devs" };
  const supabase = {
    from: vi.fn(() => query),
    schema: vi.fn(() => devs),
  };
  const authenticateRequest = vi.fn();
  return { authenticateRequest, maybeSingle, query, supabase, devs };
});

vi.mock("@/lib/supabase-auth.server", () => ({ authenticateRequest }));

import { authenticateModeratorRequest } from "@/lib/building-blocks-auth.server";

const user = { id: "moderator-user", email: "moderator@example.com", user_metadata: {} };

describe("Building Blocks moderator authorization", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns the original authentication failure without querying roles", async () => {
    const response = Response.json({ error: "Sign in required." }, { status: 401 });
    authenticateRequest.mockResolvedValue({ ok: false, response });

    const result = await authenticateModeratorRequest(new Request("https://karacterhub.xyz/api/building-blocks/tasks"));

    expect(result).toEqual({ ok: false, response });
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("denies an authenticated user without the moderator role", async () => {
    authenticateRequest.mockResolvedValue({ ok: true, user, supabase });
    maybeSingle.mockResolvedValue({ data: null, error: null });

    const result = await authenticateModeratorRequest(new Request("https://karacterhub.xyz/api/building-blocks/tasks"));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(supabase.from).toHaveBeenCalledWith("user_roles");
    expect(query.eq).toHaveBeenNthCalledWith(1, "user_id", user.id);
    expect(query.eq).toHaveBeenNthCalledWith(2, "role", "moderator");
  });

  it("fails closed when moderator role verification errors", async () => {
    authenticateRequest.mockResolvedValue({ ok: true, user, supabase });
    maybeSingle.mockResolvedValue({ data: null, error: new Error("database unavailable") });

    const result = await authenticateModeratorRequest(new Request("https://karacterhub.xyz/api/building-blocks/tasks"));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(503);
  });

  it("returns the request-scoped Supabase client only for a moderator", async () => {
    authenticateRequest.mockResolvedValue({ ok: true, user, supabase });
    maybeSingle.mockResolvedValue({ data: { user_id: user.id }, error: null });

    const result = await authenticateModeratorRequest(new Request("https://karacterhub.xyz/api/building-blocks/tasks"));

    expect(result).toEqual({ ok: true, user, supabase, devs });
    expect(supabase.schema).toHaveBeenCalledWith("devs");
  });
});

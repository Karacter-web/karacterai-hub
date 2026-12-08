import { afterEach, describe, expect, it, vi } from "vitest";

import { authenticateRequest } from "@/lib/supabase-auth.server";

describe("server request authentication", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects browser bearer tokens when no opaque BFF cookie is present", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await authenticateRequest(
      new Request("https://karacterhub.xyz/api/chat/thread", {
        headers: { Authorization: "Bearer browser-held-supabase-token" },
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects cross-origin mutations before attempting session lookup", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await authenticateRequest(
      new Request("https://karacterhub.xyz/api/workspace", {
        method: "POST",
        headers: { Origin: "https://attacker.example" },
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

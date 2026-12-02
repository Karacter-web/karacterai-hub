import type { SupabaseClient, User } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { KaracterDatabase } from "@/lib/karacter-database";
import { verifyConnectIntegration } from "@/lib/connect-verification.server";

const user = { id: "user-id" } as User;
const supabase = {
  from: vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        limit: vi.fn().mockResolvedValue({ error: null }),
      })),
    })),
  })),
} as unknown as SupabaseClient<KaracterDatabase>;

describe("Connect live verification", () => {
  beforeEach(() => {
    vi.stubEnv("N8N_BASE_URL", "");
    vi.stubEnv("N8N_API_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("verifies Supabase through an authenticated, user-scoped query", async () => {
    const result = await verifyConnectIntegration("supabase-database", supabase, user);

    expect(result.status).toBe("verified");
    expect(supabase.from).toHaveBeenCalledWith("profiles");
  });

  it("verifies n8n using a server-side API key without returning it", async () => {
    const apiKey = "n8n-secret-test-value";
    vi.stubEnv("N8N_BASE_URL", "https://n8n.example/");
    vi.stubEnv("N8N_API_KEY", apiKey);
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await verifyConnectIntegration("n8n", supabase, user);

    expect(result.status).toBe("verified");
    expect(fetchMock).toHaveBeenCalledWith(
      new URL("https://n8n.example/api/v1/workflows?limit=1"),
      expect.objectContaining({
        headers: expect.objectContaining({ "X-N8N-API-KEY": apiKey }),
        cache: "no-store",
      }),
    );
    expect(JSON.stringify(result)).not.toContain(apiKey);
  });

  it("reports missing n8n settings without attempting a request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await verifyConnectIntegration("n8n", supabase, user);

    expect(result.status).toBe("not_configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not expose provider response bodies or credentials on rejection", async () => {
    const apiKey = "n8n-secret-test-value";
    vi.stubEnv("N8N_BASE_URL", "https://n8n.example");
    vi.stubEnv("N8N_API_KEY", apiKey);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("secret response content", { status: 401 })));

    const result = await verifyConnectIntegration("n8n", supabase, user);

    expect(result.status).toBe("failed");
    expect(result.message).toContain("rejected");
    expect(JSON.stringify(result)).not.toContain(apiKey);
    expect(JSON.stringify(result)).not.toContain("secret response content");
  });
});

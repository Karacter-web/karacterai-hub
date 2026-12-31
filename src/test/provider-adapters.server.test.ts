import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getProviderAdapter } from "@/lib/integrations/provider-adapters.server";

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("user-owned provider adapters", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("validates an Apify token and lists only account-owned Actors", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ data: { id: "user_123", username: "owner", email: "owner@example.com" } }))
      .mockResolvedValueOnce(jsonResponse({ data: { items: [{ id: "actor_123", username: "owner", name: "crawler" }] } }));

    const adapter = getProviderAdapter("apify");
    const account = await adapter.validateCredentials("apify_test_token");
    const resources = await adapter.listResources("apify_test_token");

    expect(account.id).toBe("user_123");
    expect(resources).toEqual([
      { id: "actor_123", name: "owner/crawler", capabilities: ["actors:read", "actors:run"] },
    ]);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.apify.com/v2/users/me");
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("Authorization")).toBe("Bearer apify_test_token");
  });

  it("maps Firecrawl team access to its supported capabilities", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ data: { remainingCredits: 200, planCredits: 500 } }))
      .mockResolvedValueOnce(jsonResponse({ data: { remainingCredits: 200, planCredits: 500 } }));

    const resources = await getProviderAdapter("firecrawl").listResources("fc_test_key");
    expect(resources).toHaveLength(1);
    expect(resources[0]?.id).toBe("team");
    expect(resources[0]?.capabilities).toEqual(["scrape:run", "crawl:run", "search:run", "map:run"]);
  });

  it("keeps Clerk capabilities read-only", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ id: "ins_123", name: "Production" }))
      .mockResolvedValueOnce(jsonResponse({ id: "ins_123", name: "Production" }));

    const adapter = getProviderAdapter("clerk");
    const account = await adapter.validateCredentials("sk_test_clerk");
    const resources = await adapter.listResources("sk_test_clerk");

    expect(account.id).toBe("ins_123");
    expect(resources[0]?.capabilities).toEqual(["instance:read", "users:read", "organizations:read"]);
    expect(resources[0]?.capabilities.some((capability) => capability.includes("write"))).toBe(false);
  });

  it("does not offer Resend sending for unverified domains", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      data: [{ id: "domain_123", name: "example.com", status: "pending" }],
    }));

    const resources = await getProviderAdapter("resend").listResources("re_test_key");
    expect(resources[0]?.capabilities).toEqual(["domains:read"]);
  });

  it("requires confirmation and a verified sender domain before Resend sends", async () => {
    const adapter = getProviderAdapter("resend");
    await expect(adapter.execute("re_test_key", {
      provider: "resend",
      resourceId: "domain_123",
      capability: "emails:send",
      input: { from: "team@example.com", to: "person@example.net", subject: "Hello", text: "Test" },
      confirmed: false,
    })).rejects.toThrow("explicit user confirmation");

    fetchMock.mockResolvedValueOnce(jsonResponse({ id: "domain_123", name: "example.com", status: "verified" }))
      .mockResolvedValueOnce(jsonResponse({ id: "email_123" }));

    const result = await adapter.execute("re_test_key", {
      provider: "resend",
      resourceId: "domain_123",
      capability: "emails:send",
      input: { from: "team@example.com", to: "person@example.net", subject: "Hello", text: "Test" },
      confirmed: true,
    });

    expect(result).toEqual({ id: "email_123" });
    expect(fetchMock.mock.calls[1]?.[0]).toBe("https://api.resend.com/emails");
  });
});

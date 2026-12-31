import { afterEach, describe, expect, it, vi } from "vitest";

import { planProviderTask } from "@/lib/assistant-task-planner.server";

function plannerResponse(value: unknown): Response {
  return new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }],
  }), { status: 200, headers: { "Content-Type": "application/json" } });
}

describe("permission-scoped assistant task planner", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("accepts only a capability and resource present in the approved allow-list", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(plannerResponse({
      action: {
        provider: "firecrawl",
        resourceId: "team",
        capability: "search:run",
        input: { query: "official documentation" },
      },
      message: "I will search using your approved Firecrawl connection.",
    }));
    vi.stubGlobal("fetch", fetchMock);

    const plan = await planProviderTask(
      "Search the web with Firecrawl for official documentation.",
      [{ provider: "firecrawl", resourceId: "team", resourceName: "Firecrawl team", capabilities: ["search:run"] }],
      new AbortController().signal,
    );

    expect(plan.action).toEqual({
      provider: "firecrawl",
      resourceId: "team",
      capability: "search:run",
      input: { query: "official documentation" },
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("generateContent");
  });

  it("rejects a provider capability that the user has not granted", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(plannerResponse({
      action: {
        provider: "firecrawl",
        resourceId: "team",
        capability: "crawl:run",
        input: { url: "https://example.com" },
      },
      message: "I will crawl the site.",
    })));

    await expect(planProviderTask(
      "Crawl https://example.com with Firecrawl.",
      [{ provider: "firecrawl", resourceId: "team", resourceName: "Firecrawl team", capabilities: ["search:run"] }],
      new AbortController().signal,
    )).rejects.toThrow("not approved");
  });

  it("returns a clarification response without an action when the plan is incomplete", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(plannerResponse({
      action: null,
      message: "Which website should I scrape?",
    })));

    await expect(planProviderTask(
      "Scrape a website with Firecrawl.",
      [{ provider: "firecrawl", resourceId: "team", resourceName: "Firecrawl team", capabilities: ["scrape:run"] }],
      new AbortController().signal,
    )).resolves.toEqual({ action: null, message: "Which website should I scrape?" });
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

import { streamKaracterGemini } from "@/lib/karacter-gemini.server";

describe("direct Gemini primary stream", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("streams text from Gemini without exposing the API key to the caller", async () => {
    vi.stubEnv("GEMINI_API_KEY", "server-only-test-key");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        [
          'data: {"candidates":[{"content":{"parts":[{"text":"Hello"}]}}]}',
          "",
          'data: {"candidates":[{"content":{"parts":[{"text":" there"}]}}]}',
          "",
        ].join("\n"),
        { headers: { "Content-Type": "text/event-stream" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const chunks: string[] = [];
    for await (const chunk of streamKaracterGemini(
      "You are Karacter AI.",
      [{ role: "user", content: "Say hello." }],
      new AbortController().signal,
    )) {
      chunks.push(chunk);
    }

    expect(chunks.join("")).toBe("Hello there");
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/models/gemini-3.8-flash:streamGenerateContent?alt=sse");
    expect(new Headers(init.headers).get("x-goog-api-key")).toBe("server-only-test-key");
    expect(String(init.body)).toContain('"role":"user"');
    expect(String(init.body)).toContain('"systemInstruction"');
    expect(String(init.body)).toContain('"thinkingLevel":"LOW"');
    expect(String(init.body)).not.toContain('"temperature"');
  });

  it("fails closed when the server-side Gemini key is missing", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      (async () => {
        for await (const _chunk of streamKaracterGemini(
          "system",
          [{ role: "user", content: "hello" }],
          new AbortController().signal,
        )) {
          // Consume the stream.
        }
      })(),
    ).rejects.toThrow("GEMINI_API_KEY is not configured.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

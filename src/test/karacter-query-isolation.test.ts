import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { karacterFetch } = vi.hoisted(() => ({
  karacterFetch: vi.fn(),
}));

vi.mock("@/lib/karacter-fetch", () => ({ karacterFetch }));

import {
  conversationsQueryOptions,
  profileQueryOptions,
  threadQueryOptions,
} from "@/lib/karacter-queries";

function jsonResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
  } as Response;
}

describe("BFF-backed workspace queries", () => {
  beforeEach(() => {
    karacterFetch.mockReset();
    karacterFetch.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("resource=profile")) {
        return jsonResponse({ profile: { user_id: "account-a", display_name: "Account A", preferred_language: "en", avatar_url: null } });
      }
      if (url.includes("resource=conversations")) return jsonResponse({ conversations: [] });
      if (url.includes("resource=thread")) {
        return jsonResponse({
          conversation: {
            id: "22222222-2222-4222-8222-222222222222",
            title: "Test conversation",
            user_id: "account-b",
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
          },
          messages: [
            {
              id: "valid-message",
              role: "user",
              parts: [{ type: "text", text: "hello" }],
            },
            { role: "user", parts: [{ type: "image", url: "untrusted" }] },
          ],
        });
      }
      return jsonResponse({});
    });
  });

  it("uses the authenticated server context rather than trusting a client-supplied user id", async () => {
    const queryClient = new QueryClient();
    await Promise.all([
      queryClient.fetchQuery(profileQueryOptions("account-a")),
      queryClient.fetchQuery(conversationsQueryOptions("account-a")),
    ]);

    expect(karacterFetch).toHaveBeenCalledWith("/api/workspace?resource=profile");
    expect(karacterFetch).toHaveBeenCalledWith("/api/workspace?resource=conversations");
    expect(karacterFetch.mock.calls.flat().join(" ")).not.toContain("account-a");
  });

  it("loads a thread through the BFF and rejects malformed stored messages", async () => {
    const threadId = "22222222-2222-4222-8222-222222222222";
    const queryClient = new QueryClient();
    const result = await queryClient.fetchQuery(threadQueryOptions("account-b", threadId));

    expect(result.messages).toHaveLength(1);
    expect(karacterFetch).toHaveBeenCalledWith(
      `/api/workspace?resource=thread&id=${threadId}`,
    );
  });

  it("does not request the server for a malformed thread identifier", async () => {
    const queryClient = new QueryClient();
    const result = await queryClient.fetchQuery(
      threadQueryOptions("account-a", "not-a-valid-thread-id"),
    );
    expect(result).toEqual({ conversation: null, messages: [] });
    expect(karacterFetch).not.toHaveBeenCalled();
  });
});

import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { fromMock, queryState } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  queryState: {
    conversations: [] as unknown[],
    messages: [] as unknown[],
    conversation: null as unknown,
    profile: null as unknown,
    calls: [] as Array<{ table: string; filters: Array<[string, unknown]> }>,
  },
}));

vi.mock("@/integrations/supabase/karacter-client", () => ({
  karacterSupabase: { from: fromMock },
}));

import {
  conversationsQueryOptions,
  profileQueryOptions,
  threadQueryOptions,
} from "@/lib/karacter-queries";

describe("account-scoped Supabase queries", () => {
  beforeEach(() => {
    queryState.conversations = [];
    queryState.messages = [];
    queryState.conversation = null;
    queryState.profile = null;
    queryState.calls = [];
    fromMock.mockImplementation((table: string) => {
      const call = { table, filters: [] as Array<[string, unknown]> };
      queryState.calls.push(call);

      const builder = {
        select: vi.fn(() => builder),
        eq: vi.fn((column: string, value: unknown) => {
          call.filters.push([column, value]);
          return builder;
        }),
        order: vi.fn(async () => ({
          data: table === "messages" ? queryState.messages : queryState.conversations,
          error: null,
        })),
        maybeSingle: vi.fn(async () => ({
          data: table === "profiles" ? queryState.profile : queryState.conversation,
          error: null,
        })),
      };

      return builder;
    });
  });

  it("scopes profile and conversation list lookups to the signed-in user", async () => {
    const queryClient = new QueryClient();

    await Promise.all([
      queryClient.fetchQuery(profileQueryOptions("account-a")),
      queryClient.fetchQuery(conversationsQueryOptions("account-a")),
    ]);

    expect(queryState.calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "profiles",
          filters: [["user_id", "account-a"]],
        }),
        expect.objectContaining({
          table: "conversations",
          filters: [["user_id", "account-a"]],
        }),
      ]),
    );
  });

  it("scopes both conversation and message lookups to the account", async () => {
    const threadId = "22222222-2222-4222-8222-222222222222";
    queryState.conversation = {
      id: threadId,
      title: "Test conversation",
      user_id: "account-b",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };
    queryState.messages = [
      {
        payload: {
          id: "valid-message",
          role: "user",
          parts: [{ type: "text", text: "hello" }],
        },
      },
      { payload: { role: "user", parts: [{ type: "image", url: "untrusted" }] } },
    ];

    const queryClient = new QueryClient();
    const result = await queryClient.fetchQuery(threadQueryOptions("account-b", threadId));

    expect(result.messages).toHaveLength(1);
    expect(queryState.calls).toEqual([
      expect.objectContaining({
        table: "conversations",
        filters: [
          ["id", threadId],
          ["user_id", "account-b"],
        ],
      }),
      expect.objectContaining({
        table: "messages",
        filters: [
          ["conversation_id", threadId],
          ["user_id", "account-b"],
        ],
      }),
    ]);
  });

  it("treats a malformed thread identifier with no matching row as unavailable", async () => {
    const queryClient = new QueryClient();

    const result = await queryClient.fetchQuery(
      threadQueryOptions("account-a", "not-a-valid-thread-id"),
    );

    expect(result).toEqual({ conversation: null, messages: [] });
    expect(queryState.calls).toEqual([]);
  });
});

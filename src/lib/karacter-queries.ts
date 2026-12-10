import { queryOptions } from "@tanstack/react-query";
import type { UIMessage } from "ai";
import { z } from "zod";

import { karacterFetch } from "@/lib/karacter-fetch";
import { parseStoredMessage } from "@/lib/stored-message";

type WorkspaceProfile = {
  user_id: string;
  display_name: string;
  preferred_language: string;
  avatar_url: string | null;
} | null;

type ConversationSummary = {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

async function readWorkspace<T>(url: string): Promise<T> {
  const response = await karacterFetch(url);
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof payload === "object" && payload !== null && "error" in payload &&
      typeof payload.error === "string" ? payload.error : "Workspace data could not be loaded.";
    throw new Error(message);
  }
  return payload as T;
}

export function profileQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ["karacter-profile", userId],
    queryFn: async () => {
      const result = await readWorkspace<{ profile: WorkspaceProfile }>("/api/workspace?resource=profile");
      return result.profile;
    },
  });
}

export function conversationsQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ["karacter-conversations", userId],
    queryFn: async () => {
      const result = await readWorkspace<{ conversations: ConversationSummary[] }>(
        "/api/workspace?resource=conversations",
      );
      return result.conversations;
    },
  });
}

export function threadQueryOptions(userId: string, threadId: string) {
  return queryOptions({
    queryKey: ["karacter-thread", userId, threadId],
    queryFn: async () => {
      if (!z.string().uuid().safeParse(threadId).success) {
        return { conversation: null, messages: [] as UIMessage[] };
      }

      const result = await readWorkspace<{
        conversation: ConversationSummary | null;
        messages: unknown[];
      }>(`/api/workspace?resource=thread&id=${encodeURIComponent(threadId)}`);

      const messages = result.messages.flatMap((payload) => {
        const message = parseStoredMessage(payload);
        return message ? [message] : [];
      });
      return { conversation: result.conversation, messages };
    },
  });
}

import { queryOptions } from "@tanstack/react-query";
import type { UIMessage } from "ai";
import { z } from "zod";

import { karacterSupabase } from "@/integrations/supabase/karacter-client";
import type { Json } from "@/lib/karacter-database";

const storedMessageSchema = z.object({
  id: z.string().min(1),
  role: z.enum(["user", "assistant"]),
  parts: z.array(
    z.object({
      type: z.literal("text"),
      text: z.string(),
    }),
  ),
});

function parseStoredMessage(payload: Json): UIMessage | null {
  const parsed = storedMessageSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

export function profileQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ["karacter-profile", userId],
    queryFn: async () => {
      const { data, error } = await karacterSupabase
        .from("profiles")
        .select("user_id, display_name, preferred_language, avatar_url")
        .eq("user_id", userId)
        .maybeSingle();

      if (error) {
        throw new Error("Karacter profile data could not be loaded.");
      }

      return data;
    },
  });
}

export function conversationsQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ["karacter-conversations", userId],
    queryFn: async () => {
      const { data, error } = await karacterSupabase
        .from("conversations")
        .select("id, user_id, title, created_at, updated_at")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false });

      if (error) {
        throw new Error("Your conversation list could not be loaded.");
      }

      return data;
    },
  });
}

export function threadQueryOptions(userId: string, threadId: string) {
  return queryOptions({
    queryKey: ["karacter-thread", userId, threadId],
    queryFn: async () => {
      const { data: conversation, error: conversationError } = await karacterSupabase
        .from("conversations")
        .select("id, user_id, title, created_at, updated_at")
        .eq("id", threadId)
        .eq("user_id", userId)
        .maybeSingle();

      if (conversationError) {
        throw new Error("This conversation could not be loaded.");
      }

      if (!conversation) {
        return { conversation: null, messages: [] as UIMessage[] };
      }

      const { data, error } = await karacterSupabase
        .from("messages")
        .select("payload")
        .eq("conversation_id", threadId)
        .eq("user_id", userId)
        .order("created_at", { ascending: true });

      if (error) {
        throw new Error("Messages in this conversation could not be loaded.");
      }

      const messages = data.flatMap((row) => {
        const message = parseStoredMessage(row.payload);
        return message ? [message] : [];
      });

      return { conversation, messages };
    },
  });
}
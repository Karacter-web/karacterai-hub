import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { authenticateRequest } from "@/lib/supabase-auth.server";
import { isLanguageCode } from "@/lib/languages";

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" },
  });
}

const MAX_WORKSPACE_BODY_BYTES = 16_384;

async function readLimitedJson(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413 }> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_WORKSPACE_BODY_BYTES) {
    return { ok: false, status: 413 };
  }

  const reader = request.body?.getReader();
  if (!reader) return { ok: false, status: 400 };

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_WORKSPACE_BODY_BYTES) {
      await reader.cancel();
      return { ok: false, status: 413 };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { ok: false, status: 400 };
  }
}

export const Route = createFileRoute("/api/workspace")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authentication = await authenticateRequest(request);
        if (!authentication.ok) return authentication.response;
        const url = new URL(request.url);
        const resource = url.searchParams.get("resource");
        const { supabase, user } = authentication;

        if (resource === "profile") {
          const { data, error } = await supabase
            .from("profiles")
            .select("user_id, display_name, preferred_language, avatar_url")
            .eq("user_id", user.id)
            .maybeSingle();
          if (error) return json({ error: "Your profile could not be loaded." }, 500);
          return json({ profile: data });
        }

        if (resource === "conversations") {
          const { data, error } = await supabase
            .from("conversations")
            .select("id, user_id, title, created_at, updated_at")
            .eq("user_id", user.id)
            .order("updated_at", { ascending: false });
          if (error) return json({ error: "Your conversation list could not be loaded." }, 500);
          return json({ conversations: data });
        }

        if (resource === "thread") {
          const parsedThreadId = z.string().uuid().safeParse(url.searchParams.get("id"));
          if (!parsedThreadId.success) {
            return json({ error: "The conversation identifier is invalid." }, 400);
          }
          const threadId = parsedThreadId.data;
          const { data: conversation, error: conversationError } = await supabase
            .from("conversations")
            .select("id, user_id, title, created_at, updated_at")
            .eq("id", threadId)
            .eq("user_id", user.id)
            .maybeSingle();
          if (conversationError) return json({ error: "This conversation could not be loaded." }, 500);
          if (!conversation) return json({ conversation: null, messages: [] });
          const { data: messages, error: messagesError } = await supabase
            .from("messages")
            .select("payload")
            .eq("conversation_id", threadId)
            .eq("user_id", user.id)
            .order("created_at", { ascending: true });
          if (messagesError) return json({ error: "Messages in this conversation could not be loaded." }, 500);
          return json({ conversation, messages: messages.map((row) => row.payload) });
        }

        return json({ error: "Unknown workspace resource." }, 404);
      },

      POST: async ({ request }) => {
        const authentication = await authenticateRequest(request);
        if (!authentication.ok) return authentication.response;
        const parsedBody = await readLimitedJson(request);
        if (!parsedBody.ok) {
          return json(
            { error: parsedBody.status === 413 ? "The workspace request is too large." : "A valid workspace action is required." },
            parsedBody.status,
          );
        }
        const body = parsedBody.value;
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json({ error: "A valid workspace action is required." }, 400);
        }
        const action = "action" in body ? body.action : undefined;
        const { supabase, user } = authentication;

        if (action === "create-conversation") {
          const { data, error } = await supabase
            .from("conversations")
            .insert({ user_id: user.id, title: "New conversation" })
            .select("id")
            .single();
          if (error || !data) return json({ error: "A new conversation could not be opened." }, 500);
          return json({ id: data.id }, 201);
        }

        if (action === "update-language") {
          const language = "language" in body ? body.language : undefined;
          if (typeof language !== "string" || !isLanguageCode(language)) {
            return json({ error: "Choose a supported assistant language." }, 400);
          }
          const { error } = await supabase
            .from("profiles")
            .upsert({ user_id: user.id, preferred_language: language }, { onConflict: "user_id" });
          if (error) return json({ error: "Your language preference could not be saved." }, 500);
          return json({ updated: true });
        }

        return json({ error: "Unknown workspace action." }, 404);
      },

      DELETE: async ({ request }) => {
        const authentication = await authenticateRequest(request);
        if (!authentication.ok) return authentication.response;
        const url = new URL(request.url);
        if (url.searchParams.get("resource") !== "conversation") {
          return json({ error: "Unknown workspace resource." }, 404);
        }
        const parsedThreadId = z.string().uuid().safeParse(url.searchParams.get("id"));
        if (!parsedThreadId.success) {
          return json({ error: "The conversation identifier is invalid." }, 400);
        }
        const threadId = parsedThreadId.data;
        const { error } = await authentication.supabase
          .from("conversations")
          .delete()
          .eq("id", threadId)
          .eq("user_id", authentication.user.id);
        if (error) return json({ error: "This conversation could not be deleted." }, 500);
        return json({ deleted: true });
      },
    },
  },
});

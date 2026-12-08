import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { defineWebSocketHandler } from "nitro";

import { buildAssistantPrompt } from "@/lib/assistant-prompt.server";
import { isLanguageCode, type LanguageCode } from "@/lib/languages";
import { streamKaracterGemini } from "@/lib/karacter-gemini.server";
import {
  enforceVoiceTurnLimit,
  releaseVoiceSessionLease,
  renewVoiceSessionLease,
  RateLimitExceededError,
} from "@/lib/ai-rate-limit.server";

type TranscriptEntry = { role: "user" | "agent"; content: string };
type UpstreamMessage =
  | { type: "init"; conversation_id: string }
  | { type: "user_transcript"; event_id: number; user_transcript: TranscriptEntry[] }
  | { type: "ping" }
  | { type: "close" }
  | { type: "error"; message?: string };

const ISSUER = "https://api.elevenlabs.io/convai/speech-engine";
const SUBJECT = "convai_speech_engine_upstream";

function verifyAuthorization(request: Request): boolean {
  const apiKey = process.env["ELEVENLABS_API_KEY"]?.trim();
  const token = request.headers.get("x-elevenlabs-speech-engine-authorization");
  if (!apiKey || !token) return false;

  const [encodedHeader, encodedPayload, signature, extra] = token.split(".");
  if (!encodedHeader || !encodedPayload || !signature || extra) return false;

  try {
    const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8")) as {
      alg?: string;
    };
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as {
      iss?: string;
      sub?: string;
      exp?: number;
    };
    if (
      header.alg !== "HS256" ||
      payload.iss !== ISSUER ||
      payload.sub !== SUBJECT ||
      typeof payload.exp !== "number" ||
      payload.exp + 60 < Math.floor(Date.now() / 1000)
    ) return false;

    const secret = createHash("sha256").update(apiKey).digest();
    const expected = createHmac("sha256", secret)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest();
    const actual = Buffer.from(signature, "base64url");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function send(peer: { send: (data: string) => void }, payload: Record<string, unknown>) {
  peer.send(JSON.stringify(payload));
}

function isTranscript(value: unknown): value is TranscriptEntry[] {
  return Array.isArray(value) && value.length <= 80 && value.every((entry) =>
    !!entry &&
    typeof entry === "object" &&
    ((entry as TranscriptEntry).role === "user" || (entry as TranscriptEntry).role === "agent") &&
    typeof (entry as TranscriptEntry).content === "string" &&
    (entry as TranscriptEntry).content.length <= 12000
  );
}

export default defineWebSocketHandler({
  upgrade(request) {
    if (!verifyAuthorization(request)) {
      return new Response("Unauthorized", { status: 401 });
    }
  },
  async open(peer) {
    peer.context.conversationId = null;
    peer.context.abortController = null;
    peer.context.lastEventId = -1;
    peer.context.cleanClose = false;
    peer.context.rateLimitUserId = null;
    peer.context.rateLimitSessionId = null;
  },
  async message(peer, message) {
    let incoming: UpstreamMessage;
    try {
      incoming = JSON.parse(message.text()) as UpstreamMessage;
    } catch {
      peer.close(1007, "Invalid message");
      return;
    }

    if (incoming.type === "ping") {
      send(peer, { type: "pong" });
      return;
    }
    if (incoming.type === "close") {
      peer.context.cleanClose = true;
      const controller = peer.context.abortController as AbortController | null;
      controller?.abort();
      const conversationId = peer.context.conversationId as string | null;
      if (conversationId) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: closingSession } = await supabaseAdmin.from("voice_sessions")
          .select("id, user_id")
          .contains("metadata", { elevenlabs_conversation_id: conversationId })
          .in("status", ["created", "active"])
          .maybeSingle();
        await supabaseAdmin.from("voice_sessions")
          .update({ status: "completed", ended_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .contains("metadata", { elevenlabs_conversation_id: conversationId })
          .in("status", ["created", "active"]);
        if (closingSession) {
          try {
            await releaseVoiceSessionLease(closingSession.user_id, closingSession.id);
          } catch (releaseError) {
            console.error("[voice] Could not release the rate-limit session lease.", releaseError);
          }
        }
      }
      return;
    }
    if (incoming.type === "error") {
      console.error("[voice] ElevenLabs upstream protocol error", incoming.message ?? "unknown");
      return;
    }
    if (incoming.type === "init") {
      if (typeof incoming.conversation_id !== "string" || !incoming.conversation_id.startsWith("conv_")) {
        peer.close(1008, "Invalid conversation");
        return;
      }
      peer.context.conversationId = incoming.conversation_id;
      return;
    }
    if (incoming.type !== "user_transcript") return;

    const conversationId = peer.context.conversationId as string | null;
    if (
      !conversationId ||
      !Number.isSafeInteger(incoming.event_id) ||
      incoming.event_id <= (peer.context.lastEventId as number) ||
      !isTranscript(incoming.user_transcript)
    ) {
      peer.close(1008, "Invalid conversation event");
      return;
    }

    const previous = peer.context.abortController as AbortController | null;
    previous?.abort();
    const controller = new AbortController();
    peer.context.abortController = controller;
    peer.context.lastEventId = incoming.event_id;

    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: sessions, error: sessionError } = await supabaseAdmin
        .from("voice_sessions")
        .select("id, user_id, conversation_id, status")
        .contains("metadata", { elevenlabs_conversation_id: conversationId })
        .in("status", ["created", "active"])
        .limit(1);

      if (sessionError || !sessions?.[0]) {
        console.error("[voice] No Karacter session matches the ElevenLabs conversation.");
        peer.close(1008, "Session unavailable");
        return;
      }

      const voiceSession = sessions[0];
      peer.context.rateLimitUserId = voiceSession.user_id;
      peer.context.rateLimitSessionId = voiceSession.id;

      // The upstream is a privileged server runtime. Re-check the owner's role
      // here instead of trusting that a browser-side route already enforced it.
      const { data: adminRole, error: adminRoleError } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("user_id", voiceSession.user_id)
        .eq("role", "admin")
        .maybeSingle();

      if (adminRoleError) {
        console.error("[voice] Could not verify assistant access for the session owner.");
        peer.close(1011, "Assistant authorization unavailable");
        return;
      }

      // Match public.is_admin()'s sovereign-primary-admin invariant as well
      // as the user_roles table check; service-role queries have no auth.uid().
      const isSovereignAdmin = voiceSession.user_id === "4e6f2c54-eff3-445c-9739-5e3a240fece1";
      if (adminRole || isSovereignAdmin) {
        await supabaseAdmin
          .from("voice_sessions")
          .update({
            status: "interrupted",
            ended_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", voiceSession.id)
          .eq("user_id", voiceSession.user_id);
        try {
          await releaseVoiceSessionLease(voiceSession.user_id, voiceSession.id);
        } catch (releaseError) {
          console.error("[voice] Could not release the administrator voice lease.", releaseError);
        }
        peer.close(1008, "Administrator access to the assistant is restricted");
        return;
      }

      const { data: conversation, error: conversationError } = await supabaseAdmin
        .from("conversations")
        .select("id")
        .eq("id", voiceSession.conversation_id)
        .eq("user_id", voiceSession.user_id)
        .maybeSingle();
      if (conversationError || !conversation) {
        peer.close(1008, "Conversation unavailable");
        return;
      }

      const transcript = incoming.user_transcript;
      const latestUser = [...transcript].reverse().find((entry) => entry.role === "user");
      if (!latestUser?.content.trim()) return;

      try {
        const leaseValid = await renewVoiceSessionLease(voiceSession.user_id, voiceSession.id);
        if (!leaseValid) {
          peer.close(1008, "Voice session lease expired");
          return;
        }
        await enforceVoiceTurnLimit(voiceSession.user_id);
      } catch (error) {
        if (error instanceof RateLimitExceededError) {
          send(peer, { type: "error", message: error.message });
          peer.close(1013, "Voice rate limit exceeded");
          return;
        }
        console.error("[voice] Voice rate-limit enforcement failed.", error);
        peer.close(1011, "Voice rate-limit service unavailable");
        return;
      }

      const { data: savedMessages, error: historyError } = await supabaseAdmin
        .from("messages")
        .select("role, payload")
        .eq("conversation_id", voiceSession.conversation_id)
        .eq("user_id", voiceSession.user_id)
        .order("created_at", { ascending: false })
        .limit(29);
      if (historyError) throw new Error("Could not load the saved conversation history.");

      const history = (savedMessages ?? [])
        .reverse()
        .flatMap((row) => {
          if (row.role !== "user" && row.role !== "assistant") return [];
          const payload = row.payload;
          if (!payload || typeof payload !== "object" || !("parts" in payload) || !Array.isArray(payload.parts)) return [];
          const content = payload.parts
            .flatMap((part: unknown) =>
              part && typeof part === "object" && "type" in part && part.type === "text" && "text" in part && typeof part.text === "string"
                ? [part.text]
                : [],
            )
            .join("")
            .trim();
          return content ? [{ role: row.role, content }] : [];
        })
        .slice(-29);

      history.push({ role: "user" as const, content: latestUser.content.trim() });

      const { data: profile, error: profileError } = await supabaseAdmin
        .from("profiles")
        .select("preferred_language")
        .eq("user_id", voiceSession.user_id)
        .maybeSingle();
      if (profileError) throw new Error("Could not load user language preference.");

      const preferredLanguage = profile?.preferred_language;
      const language: LanguageCode =
        preferredLanguage && isLanguageCode(preferredLanguage) ? preferredLanguage : "en";

      if (voiceSession.status === "created") {
        await supabaseAdmin
          .from("voice_sessions")
          .update({ status: "active", started_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq("id", voiceSession.id)
          .eq("user_id", voiceSession.user_id);
      }

      const userMessageId = crypto.randomUUID();
      const userMessage = {
        id: userMessageId,
        role: "user" as const,
        parts: [{ type: "text" as const, text: latestUser.content.trim() }],
      };
      const { error: userSaveError } = await supabaseAdmin.from("messages").insert({
        conversation_id: voiceSession.conversation_id,
        user_id: voiceSession.user_id,
        ui_message_id: userMessageId,
        role: "user",
        payload: userMessage,
      });
      if (userSaveError) throw new Error("Could not save the voice transcript.");

      let assistantText = "";
      for await (const delta of streamKaracterGemini(
        buildAssistantPrompt(language, "chat"),
        history,
        controller.signal,
      )) {
        if (controller.signal.aborted) return;
        assistantText += delta;
        send(peer, {
          type: "agent_response",
          event_id: incoming.event_id,
          content: delta,
          is_final: false,
        });
      }

      if (controller.signal.aborted || !assistantText.trim()) return;

      const assistantMessageId = crypto.randomUUID();
      const assistantMessage = {
        id: assistantMessageId,
        role: "assistant" as const,
        parts: [{ type: "text" as const, text: assistantText }],
      };
      const { error: assistantSaveError } = await supabaseAdmin.from("messages").insert({
        conversation_id: voiceSession.conversation_id,
        user_id: voiceSession.user_id,
        ui_message_id: assistantMessageId,
        role: "assistant",
        payload: assistantMessage,
      });
      if (assistantSaveError) throw new Error("Could not save the voice reply.");

      send(peer, {
        type: "agent_response",
        event_id: incoming.event_id,
        content: "",
        is_final: true,
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error("[voice] Speech Engine turn failed.", error);
      send(peer, {
        type: "agent_response",
        event_id: incoming.event_id,
        content: "I couldn't complete that response. Please try again.",
        is_final: true,
      });
    }
  },
  close(peer) {
    const controller = peer.context.abortController as AbortController | null;
    controller?.abort();
    const userId = peer.context.rateLimitUserId as string | null;
    const sessionId = peer.context.rateLimitSessionId as string | null;
    if (userId && sessionId) {
      void releaseVoiceSessionLease(userId, sessionId).catch((releaseError) => {
        console.error("[voice] Could not release the rate-limit session lease.", releaseError);
      });
    }
  },
  error(peer, error) {
    console.error("[voice] Speech Engine WebSocket error.", error);
    const controller = peer.context.abortController as AbortController | null;
    controller?.abort();
  },
});

import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { authenticateRequest } from "@/lib/supabase-auth.server";
import { assertGlobalAssistantAccess } from "@/lib/global-assistant-access.server";
import {
  acquireVoiceSessionLease,
  enforceVoiceSessionStartLimit,
  releaseVoiceSessionLease,
  RateLimitExceededError,
} from "@/lib/ai-rate-limit.server";

const POLICY_VERSION = "voice-v1";
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({ action: z.literal("accept") }),
  z.object({ action: z.literal("revoke") }),
  z.object({ action: z.literal("start"), conversationId: z.string().uuid() }),
  z.object({ action: z.literal("end"), sessionId: z.string().uuid() }),
]);

function failure(status: number, message: string) {
  return Response.json({ error: message }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/voice/session")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authentication = await authenticateRequest(request);
        if (!authentication.ok) return authentication.response;

        const body = requestSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return failure(400, "The voice session request is invalid.");

        const { user, supabase } = authentication;
        const db = supabase as unknown as SupabaseClient<Database>;

        if (body.data.action === "status") {
          const { data: latest, error } = await db
            .from("voice_consent_events")
            .select("event_type, policy_version")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (error) return failure(500, "Your voice consent could not be checked.");
          return Response.json({ accepted: latest?.event_type === "accepted" && latest.policy_version === POLICY_VERSION }, {
            headers: { "Cache-Control": "no-store" },
          });
        }

        if (body.data.action === "accept" || body.data.action === "revoke") {
          const eventType = body.data.action === "accept" ? "accepted" : "revoked";
          const { data: event, error } = await db
            .from("voice_consent_events")
            .insert({
              user_id: user.id,
              policy_version: POLICY_VERSION,
              event_type: eventType,
            })
            .select("id, event_type, created_at")
            .single();

          if (error || !event) return failure(500, "Your voice consent preference could not be saved.");

          if (eventType === "revoked") {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            await supabaseAdmin
              .from("voice_sessions")
              .update({ status: "interrupted", ended_at: new Date().toISOString(), updated_at: new Date().toISOString() })
              .eq("user_id", user.id)
              .in("status", ["created", "active"]);
          }

          return Response.json({ consent: event }, { headers: { "Cache-Control": "no-store" } });
        }

        if (body.data.action === "end") {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error } = await supabaseAdmin
            .from("voice_sessions")
            .update({ status: "completed", ended_at: new Date().toISOString(), updated_at: new Date().toISOString() })
            .eq("id", body.data.sessionId)
            .eq("user_id", user.id)
            .in("status", ["created", "active"]);

          if (error) return failure(500, "The voice session could not be closed.");
          try {
            await releaseVoiceSessionLease(user.id, body.data.sessionId);
          } catch (releaseError) {
            console.error("[voice] Could not release the rate-limit session lease.", releaseError);
          }
          return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
        }

        // All authenticated accounts, including administrators, may use global
        // Gemini. Fail closed if the account-role service cannot be verified.
        const assistantAccess = await assertGlobalAssistantAccess(
          () => supabase.rpc("is_admin"),
        );
        if (!assistantAccess.allowed) {
          return failure(assistantAccess.status, assistantAccess.message);
        }

        const apiKey = process.env["ELEVENLABS_API_KEY"]?.trim();
        const engineId = process.env["ELEVENLABS_SPEECH_ENGINE_ID"]?.trim();
        if (!apiKey || !engineId) {
          return failure(503, "Live voice is not fully configured yet. Contact the Karacter Hub administrator.");
        }

        const { data: conversation, error: conversationError } = await db
          .from("conversations")
          .select("id")
          .eq("id", body.data.conversationId)
          .eq("user_id", user.id)
          .maybeSingle();

        if (conversationError || !conversation) {
          return failure(404, "This conversation is not available.");
        }

        const { data: latestConsent, error: consentError } = await db
          .from("voice_consent_events")
          .select("id, event_type, policy_version")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (consentError) return failure(500, "Your voice consent could not be checked.");
        if (
          !latestConsent ||
          latestConsent.event_type !== "accepted" ||
          latestConsent.policy_version !== POLICY_VERSION
        ) {
          return failure(403, "Review and accept the voice privacy notice before starting.");
        }

        const sessionId = crypto.randomUUID();
        let leaseAcquired = false;
        const releaseLease = async () => {
          if (!leaseAcquired) return;
          try {
            await releaseVoiceSessionLease(user.id, sessionId);
          } catch (releaseError) {
            console.error("[voice] Could not release the rate-limit session lease.", releaseError);
          }
          leaseAcquired = false;
        };

        try {
          await enforceVoiceSessionStartLimit(user.id);
          leaseAcquired = await acquireVoiceSessionLease(user.id, sessionId);
          if (!leaseAcquired) {
            return failure(409, "You already have an active voice session. End it before starting another.");
          }
        } catch (error) {
          if (error instanceof RateLimitExceededError) {
            return new Response(JSON.stringify({ error: error.message }), {
              status: 429,
              headers: {
                "Content-Type": "application/json",
                "Cache-Control": "no-store",
                "Retry-After": String(Math.max(1, error.retryAfterSeconds)),
              },
            });
          }
          console.error("[voice] Rate-limit enforcement failed.", error);
          return failure(503, "Live voice is temporarily unavailable. Please try again.");
        }

        const tokenUrl = new URL("https://api.elevenlabs.io/v1/convai/conversation/token");
        tokenUrl.searchParams.set("agent_id", engineId);

        const tokenResponse = await fetch(tokenUrl, {
          headers: { "xi-api-key": apiKey },
          cache: "no-store",
        });
        if (!tokenResponse.ok) {
          console.error("[voice] ElevenLabs token request failed.", tokenResponse.status);
          await releaseLease();
          return failure(502, "The voice provider could not start a session. Please try again.");
        }

        const tokenPayload = await tokenResponse.json().catch(() => null) as
          | { token?: unknown; conversation_id?: unknown }
          | null;
        if (
          typeof tokenPayload?.token !== "string" ||
          typeof tokenPayload.conversation_id !== "string" ||
          !tokenPayload.conversation_id.startsWith("conv_")
        ) {
          await releaseLease();
          return failure(502, "The voice provider returned an invalid session.");
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: session, error: sessionError } = await supabaseAdmin
          .from("voice_sessions")
          .insert({
            id: sessionId,
            user_id: user.id,
            conversation_id: conversation.id,
            consent_event_id: latestConsent.id,
            provider: "elevenlabs",
            status: "created",
            metadata: { elevenlabs_conversation_id: tokenPayload.conversation_id },
          })
          .select("id")
          .single();

        if (sessionError || !session) {
          console.error("[voice] Could not create the owned voice session.", sessionError);
          await releaseLease();
          return failure(500, "Your voice session could not be saved.");
        }

        return Response.json(
          { token: tokenPayload.token, sessionId: session.id },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});

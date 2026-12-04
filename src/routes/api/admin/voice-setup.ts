import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { authenticateRequest } from "@/lib/supabase-auth.server";

const schema = z.object({ action: z.literal("provision") });

function failure(status: number, message: string) {
  return Response.json({ error: message }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/admin/voice-setup")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authentication = await authenticateRequest(request);
        if (!authentication.ok) return authentication.response;

        const parsed = schema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return failure(400, "The voice setup request is invalid.");

        const { data: isAdmin, error: adminError } = await authentication.supabase.rpc("is_admin");
        if (adminError || !isAdmin) return failure(403, "Administrator access is required.");

        const apiKey = process.env["ELEVENLABS_API_KEY"]?.trim();
        if (!apiKey) return failure(503, "ELEVENLABS_API_KEY is not configured.");

        const headers = {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
        };
        const wsUrl = "wss://karacterhub.xyz/api/voice-upstream";
        const engineName = "Karacter Hub Voice";
        const config = {
          speech_engine: { ws_url: wsUrl },
          privacy: {
            record_voice: false,
            retention_days: 0,
            delete_audio: true,
            delete_transcript_and_pii: true,
          },
          conversation: { max_duration_seconds: 270, client_events: ["audio", "interruption", "agent_response", "user_transcript"] },
          auth: { enable_auth: true },
          language: "en",
        };

        try {
          const listUrl = new URL("https://api.elevenlabs.io/v1/speech-engine");
          listUrl.searchParams.set("search", engineName);
          listUrl.searchParams.set("page_size", "100");
          const listResponse = await fetch(listUrl, { headers: { "xi-api-key": apiKey }, cache: "no-store" });
          if (!listResponse.ok) {
            console.error("[voice] Could not inspect existing Speech Engines.", listResponse.status);
            return failure(502, "The voice provider could not be checked. Please try again.");
          }

          const list = await listResponse.json() as {
            speech_engines?: Array<{ name?: string; speech_engine_id?: string }>;
          };
          const existing = list.speech_engines?.find((engine) => engine.name === engineName);
          let result: { speech_engine_id?: string } | null = null;
          let created = false;

          if (existing?.speech_engine_id) {
            const updateResponse = await fetch(
              `https://api.elevenlabs.io/v1/speech-engine/${encodeURIComponent(existing.speech_engine_id)}`,
              { method: "PATCH", headers, body: JSON.stringify(config), cache: "no-store" },
            );
            if (!updateResponse.ok) {
              console.error("[voice] Existing Speech Engine could not be updated.", updateResponse.status);
              return failure(502, "The existing voice engine could not be configured.");
            }
            result = await updateResponse.json() as { speech_engine_id?: string };
          } else {
            const createResponse = await fetch("https://api.elevenlabs.io/v1/speech-engine", {
              method: "POST",
              headers,
              body: JSON.stringify({ name: engineName, ...config }),
              cache: "no-store",
            });
            if (!createResponse.ok) {
              console.error("[voice] Speech Engine creation failed.", createResponse.status);
              return failure(502, "The voice engine could not be created.");
            }
            result = await createResponse.json() as { speech_engine_id?: string };
            created = true;
          }

          if (!result?.speech_engine_id) return failure(502, "The voice provider returned an invalid engine.");
          return Response.json(
            {
              engineId: result.speech_engine_id,
              created,
              upstreamUrl: wsUrl,
              nextStep: "Add this engine ID to Vercel as ELEVENLABS_SPEECH_ENGINE_ID for Production. Configure Preview only if ELEVENLABS_API_KEY is also present there.",
            },
            { headers: { "Cache-Control": "no-store" } },
          );
        } catch (error) {
          console.error("[voice] Speech Engine provisioning failed.", error);
          return failure(502, "The voice engine could not be configured. Please try again.");
        }
      },
    },
  },
});

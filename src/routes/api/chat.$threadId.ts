import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { authenticateRequest } from "@/lib/supabase-auth.server";
import { enforceTextRequestLimits, maybeCleanupRateLimitData, RateLimitExceededError } from "@/lib/ai-rate-limit.server";
import { buildAssistantPrompt } from "@/lib/assistant-prompt.server";
import { detectAssistantTaskIntent } from "@/lib/assistant-intent.server";
import { planProviderTask } from "@/lib/assistant-task-planner.server";
import {
  executeProviderCapability,
  listManagedProviderResources,
} from "@/lib/integrations/provider-gateway.server";
import type { ManagedProvider } from "@/lib/integrations/provider-adapters.server";
import { streamKaracterGemini } from "@/lib/karacter-gemini.server";
import { isLanguageCode, type LanguageCode } from "@/lib/languages";
import { getMessageText, parseStoredMessage, titleFromMessage } from "@/lib/stored-message";

const requestSchema = z.object({
  messageId: z.string().uuid(),
  text: z.string().trim().min(1).max(8000),
});

const encoder = new TextEncoder();
const maxRequestBytes = 16_384;

function jsonError(status: number, message: string): Response {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

async function readLimitedBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return "";

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxRequestBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

export const Route = createFileRoute("/api/chat/$threadId")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const authentication = await authenticateRequest(request);
        if (!authentication.ok) return authentication.response;

        if (!z.string().uuid().safeParse(params.threadId).success) {
          return jsonError(404, "This conversation is not available.");
        }

        // Availability is controlled by the server-side GEMINI_API_KEY. Do not
        // hard-code Production-only host checks: Preview deployments may be used
        // for validation when their environment is explicitly configured.
        if (!process.env["GEMINI_API_KEY"]?.trim()) {
          return jsonError(503, "Karacter AI is not configured on this deployment.");
        }

        const rawBody = await readLimitedBody(request);
        if (rawBody === null) {
          return jsonError(413, "Your message is too long.");
        }

        let body: unknown;
        try {
          body = JSON.parse(rawBody);
        } catch {
          return jsonError(400, "The message request was not valid JSON.");
        }

        const parsedBody = requestSchema.safeParse(body);
        if (!parsedBody.success) {
          return jsonError(400, "Enter a message of up to 8,000 characters.");
        }

        const { supabase, user } = authentication;
        const text = parsedBody.data.text;
        const userMessageId = parsedBody.data.messageId;
        const userMessage = {
          id: userMessageId,
          role: "user" as const,
          parts: [{ type: "text" as const, text }],
        };

        // These reads are independent. Run them concurrently so casual chat
        // does not pay three sequential database round trips before streaming.
        const [conversationResult, profileResult] = await Promise.all([
          supabase
            .from("conversations")
            .select("id, title")
            .eq("id", params.threadId)
            .eq("user_id", user.id)
            .maybeSingle(),
          supabase
            .from("profiles")
            .select("preferred_language")
            .eq("user_id", user.id)
            .maybeSingle(),
        ]);

        const { data: conversation, error: conversationError } = conversationResult;
        if (conversationError) return jsonError(500, "This conversation could not be opened.");
        if (!conversation) return jsonError(404, "This conversation is not available.");

        const { data: profile, error: profileError } = profileResult;
        if (profileError) return jsonError(500, "Your assistant preferences could not be loaded.");

        const preferredLanguage = profile?.preferred_language;
        const language: LanguageCode =
          preferredLanguage && isLanguageCode(preferredLanguage) ? preferredLanguage : "en";

        const { data: existingMessage, error: existingMessageError } = await supabase
          .from("messages")
          .select("role, payload")
          .eq("conversation_id", conversation.id)
          .eq("user_id", user.id)
          .eq("ui_message_id", userMessageId)
          .maybeSingle();

        if (existingMessageError) {
          return jsonError(500, "Your message could not be checked for a previous retry.");
        }

        if (existingMessage) {
          const previousMessage = parseStoredMessage(existingMessage.payload);
          if (
            existingMessage.role !== "user" ||
            !previousMessage ||
            getMessageText(previousMessage) !== text
          ) {
            return jsonError(409, "This message could not be retried safely.");
          }
        }

        // Every actual generation attempt is charged, including an explicit retry
        // using an already-persisted message ID. This prevents replay bypasses.
        try {
          await enforceTextRequestLimits(user.id);
          void maybeCleanupRateLimitData();
        } catch (error) {
          if (error instanceof RateLimitExceededError) {
            return Response.json(
              { error: error.message },
              {
                status: 429,
                headers: {
                  "Cache-Control": "no-store",
                  "Retry-After": String(Math.max(1, error.retryAfterSeconds)),
                },
              },
            );
          }
          console.error("[ai-rate-limit] Text request enforcement failed.", error);
          return jsonError(503, "Karacter AI is temporarily unavailable. Please try again.");
        }

        if (!existingMessage) {
          const { error: insertError } = await supabase.from("messages").insert({
            conversation_id: conversation.id,
            user_id: user.id,
            ui_message_id: userMessageId,
            role: "user",
            payload: userMessage,
          });

          if (insertError) {
            return jsonError(500, "Your message could not be saved.");
          }
        }

        let conversationTitle = conversation.title;
        if (conversation.title === "New conversation") {
          conversationTitle = titleFromMessage(text);
          const { error: titleError } = await supabase
            .from("conversations")
            .update({ title: conversationTitle })
            .eq("id", conversation.id)
            .eq("user_id", user.id);
          if (titleError) {
            return jsonError(
              500,
              "Your message was saved, but its conversation title could not be updated.",
            );
          }
        }

        const { data: storedRows, error: historyError } = await supabase
          .from("messages")
          .select("payload")
          .eq("conversation_id", conversation.id)
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(40);

        if (historyError) {
          return jsonError(500, "Conversation history could not be loaded.");
        }

        const history = storedRows
          .reverse()
          .flatMap((row) => {
            const message = parseStoredMessage(row.payload);
            if (!message || (message.role !== "user" && message.role !== "assistant")) return [];
            const content = getMessageText(message);
            return content ? [{ role: message.role, content }] : [];
          })
          .slice(-30);

        const intent = detectAssistantTaskIntent(text);
        const systemInstruction = buildAssistantPrompt(language, "chat");

        const responseBody = new ReadableStream<Uint8Array>({
          start(controller) {
            const emit = (event: Record<string, unknown>) => {
              controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
            };

            void (async () => {
              let assistantText = "";
              try {
                if (intent.kind === "task" && (intent.category === "automation" || intent.category === "email")) {
                  emit({ type: "activity", stage: "checking", label: "Checking connected providers and your approved capabilities." });
                  const providerNames: ManagedProvider[] = intent.category === "email"
                    ? ["resend"]
                    : ["apify", "firecrawl", "clerk"];
                  const resources = (await Promise.all(providerNames.map(async (provider) => {
                    try {
                      const items = await listManagedProviderResources(user.id, provider);
                      return items.filter((item) => item.enabled && item.grantedCapabilities.length > 0)
                        .map((item) => ({
                          provider,
                          resourceId: item.id,
                          resourceName: item.name,
                          capabilities: item.grantedCapabilities,
                        }));
                    } catch {
                      return [];
                    }
                  }))).flat();
                  if (resources.length === 0) {
                    assistantText = "I can handle that task through a connected provider, but no matching provider resource and approved capability are currently available. Connect the relevant provider and enable the required resource permissions in Integrations, then try again.";
                    emit({ type: "activity", stage: "blocked", label: "No connected provider resource has an approved capability for this task." });
                  } else {
                    emit({ type: "activity", stage: "planning", label: "Preparing a task plan using only your approved provider capabilities." });
                    const plan = await planProviderTask(text, resources, request.signal);
                    if (!plan.action) {
                      assistantText = plan.message;
                      emit({ type: "activity", stage: "needs-input", label: "The request needs clarification or does not match an approved provider capability. No external action was run." });
                    } else {
                      emit({ type: "activity", stage: "executing", label: `Running approved ${plan.action.provider} capability: ${plan.action.capability}.` });
                      const result = await executeProviderCapability(user.id, {
                        provider: plan.action.provider,
                        resourceId: plan.action.resourceId,
                        capability: plan.action.capability,
                        input: plan.action.input,
                        confirmed: intent.category === "email",
                      });
                      const serialized = JSON.stringify(result);
                      assistantText = `Task completed using ${plan.action.provider} (${plan.action.capability}).\n\n${plan.message}\n\nResult:\n\n\`\`\`json\n${serialized.slice(0, 12000)}\n\`\`\``;
                      emit({ type: "activity", stage: "completed", label: "The provider accepted the action and the result was returned." });
                    }
                  }
                } else if (intent.kind === "task" && intent.category === "file") {
                  if (/\\b(markdown|\\.md)\\b/i.test(text)) {
                    emit({ type: "activity", stage: "preparing", label: "Preparing a Markdown export of this conversation." });
                    const markdown = [
                      "# Karacter Hub conversation",
                      "",
                      ...history.flatMap((message) => [
                        `## ${message.role === "assistant" ? "Karacter" : "You"}`,
                        "",
                        message.content,
                        "",
                      ]),
                    ].join("\\n");
                    emit({
                      type: "download",
                      filename: "karacter-hub-conversation.md",
                      mimeType: "text/markdown;charset=utf-8",
                      content: markdown,
                    });
                    assistantText = "Your Markdown export is ready. The file download has been started.";
                    emit({ type: "activity", stage: "completed", label: "Markdown export prepared and sent to your browser." });
                  } else {
                    assistantText = "I can export this conversation as Markdown now. PDF export is not enabled yet.";
                    emit({ type: "activity", stage: "unavailable", label: "PDF file generation is not enabled in this build." });
                  }
                } else if (intent.kind === "task") {
                  assistantText = intent.category === "schedule"
                    ? "Reminders and calendar scheduling are not connected to this chat yet, so I have not created anything."
                    : "A persistent task-list service is not connected to this chat yet, so I have not saved a task.";
                  emit({ type: "activity", stage: "unavailable", label: "No connected task executor is available for this task category." });
                } else {
                  for await (const delta of streamKaracterGemini(
                    systemInstruction,
                    history,
                    request.signal,
                  )) {
                    assistantText += delta;
                    emit({ type: "delta", text: delta });
                  }
                }

                if (!assistantText.trim()) {
                  emit({
                    type: "error",
                    message: "Karacter AI could not produce a reply. Please try again.",
                  });
                  return;
                }

                const assistantMessageId = crypto.randomUUID();
                const assistantMessage = {
                  id: assistantMessageId,
                  role: "assistant" as const,
                  parts: [{ type: "text" as const, text: assistantText }],
                };
                const { error: saveError } = await supabase.from("messages").insert({
                  conversation_id: conversation.id,
                  user_id: user.id,
                  ui_message_id: assistantMessageId,
                  role: "assistant",
                  payload: assistantMessage,
                });

                if (saveError) {
                  console.error("Karacter AI reply could not be persisted.", saveError);
                  emit({
                    type: "error",
                    message: "The reply could not be saved. Please try again.",
                  });
                  return;
                }

                emit({
                  type: "done",
                  message: assistantMessage,
                  title: conversationTitle,
                });
              } catch (error) {
                console.error("Karacter AI stream failed.", error);
                emit({
                  type: "error",
                  message: "Karacter AI could not finish the reply. Please try again.",
                });
              } finally {
                controller.close();
              }
            })();
          },
        });

        return new Response(responseBody, {
          headers: {
            "Cache-Control": "no-store",
            "Content-Type": "application/x-ndjson; charset=utf-8",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});

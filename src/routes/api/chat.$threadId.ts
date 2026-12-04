import { streamChatCompletion } from "@lovable.dev/ai-gateway";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { authenticateRequest } from "@/lib/supabase-auth.server";
import { buildAssistantPrompt } from "@/lib/assistant-prompt.server";
import { streamKaracterGeminiFallback } from "@/lib/karacter-gemini-fallback.server";
import { KARACTER_CHAT_MODEL } from "@/lib/karacter-ai-models";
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

        const hostname = new URL(request.url).hostname.toLowerCase();
        const productionFallbackHost = [
          "karacterhub.xyz",
          "www.karacterhub.xyz",
          "karacter-hub.vercel.app",
        ].includes(hostname);
        const hasGeminiFallback =
          productionFallbackHost && Boolean(process.env["GEMINI_API_KEY"]?.trim());
        const lovableApiKey = process.env["LOVABLE_API_KEY"]?.trim();

        if (!lovableApiKey && !hasGeminiFallback) {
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
        const { data: conversation, error: conversationError } = await supabase
          .from("conversations")
          .select("id, title")
          .eq("id", params.threadId)
          .eq("user_id", user.id)
          .maybeSingle();

        if (conversationError) {
          return jsonError(500, "This conversation could not be opened.");
        }
        if (!conversation) {
          return jsonError(404, "This conversation is not available.");
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("preferred_language")
          .eq("user_id", user.id)
          .maybeSingle();

        if (profileError) {
          return jsonError(500, "Your assistant preferences could not be loaded.");
        }

        const preferredLanguage = profile?.preferred_language;
        const language: LanguageCode =
          preferredLanguage && isLanguageCode(preferredLanguage) ? preferredLanguage : "en";
        const text = parsedBody.data.text;
        const userMessageId = parsedBody.data.messageId;
        const userMessage = {
          id: userMessageId,
          role: "user" as const,
          parts: [{ type: "text" as const, text }],
        };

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
        } else {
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
            if (!message) return [];
            const content = getMessageText(message);
            return content ? [{ role: message.role, content }] : [];
          })
          .slice(-30);

        const systemInstruction = buildAssistantPrompt(language, "chat");
        let gatewayStream: Awaited<ReturnType<typeof streamChatCompletion>> | null = null;

        if (lovableApiKey) {
          try {
            gatewayStream = await streamChatCompletion(
              {
                model: KARACTER_CHAT_MODEL,
                messages: [
                  { role: "system", content: systemInstruction },
                  ...history,
                ],
              },
              { signal: request.signal },
            );
          } catch (error) {
            console.error("Karacter AI primary gateway could not start.", error);
          }
        }

        if (!gatewayStream && !hasGeminiFallback) {
          return jsonError(502, "Karacter AI could not start a reply. Please try again.");
        }

        const responseBody = new ReadableStream<Uint8Array>({
          start(controller) {
            const emit = (event: Record<string, unknown>) => {
              controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
            };

            void (async () => {
              let assistantText = "";
              try {
                if (gatewayStream) {
                  try {
                    for await (const event of gatewayStream) {
                      const delta = event.choices[0]?.delta.content;
                      if (delta) {
                        assistantText += delta;
                        emit({ type: "delta", text: delta });
                      }
                    }
                  } catch (primaryError) {
                    if (!hasGeminiFallback || request.signal.aborted) throw primaryError;
                    console.warn("Karacter AI primary gateway stream failed; switching to Gemini fallback.");
                    if (assistantText.length > 0) emit({ type: "reset" });
                    assistantText = "";
                  }
                }

                if (!assistantText.trim() && hasGeminiFallback) {
                  if (gatewayStream) {
                    console.warn("Karacter AI primary gateway returned no usable text; switching to Gemini fallback.");
                  } else {
                    console.info("Karacter AI using direct Gemini fallback because the primary gateway is unavailable.");
                  }
                  for await (const delta of streamKaracterGeminiFallback(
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

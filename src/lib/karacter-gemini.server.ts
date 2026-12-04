import { KARACTER_CHAT_MODEL } from "@/lib/karacter-ai-models";

type GeminiMessage = {
  role: "user" | "assistant";
  content: string;
};

function extractText(record: string): string[] {
  const data = record
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .join("\n");

  if (!data || data === "[DONE]") return [];

  let payload: unknown;
  try {
    payload = JSON.parse(data);
  } catch {
    return [];
  }

  if (!payload || typeof payload !== "object" || !("candidates" in payload)) return [];
  const candidates = payload.candidates;
  if (!Array.isArray(candidates)) return [];

  const parts = candidates[0]?.content?.parts;
  if (!Array.isArray(parts)) return [];

  return parts.flatMap((part: unknown) =>
    part && typeof part === "object" && "text" in part && typeof part.text === "string"
      ? [part.text]
      : [],
  );
}

/**
 * Streams Karacter AI's primary Gemini API response. This server-only module
 * reads the API key exclusively from the server environment.
 */
export async function* streamKaracterGemini(
  systemInstruction: string,
  messages: GeminiMessage[],
  signal: AbortSignal,
): AsyncGenerator<string> {
  const apiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured.");

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${KARACTER_CHAT_MODEL}:streamGenerateContent?alt=sse`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: messages.map((message) => ({
          role: message.role === "assistant" ? "model" : "user",
          parts: [{ text: message.content }],
        })),
        generationConfig: {
          maxOutputTokens: 4096,
          thinkingConfig: { thinkingLevel: "LOW" },
        },
      }),
      cache: "no-store",
      signal,
    },
  );

  if (!response.ok) {
    // Do not include the provider response body: it may contain request or account details.
    throw new Error(`Gemini API returned HTTP ${response.status}.`);
  }
  if (!response.body) throw new Error("Gemini API did not return a response stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });

      let separator = /\r?\n\r?\n/.exec(buffer);
      while (separator?.index !== undefined) {
        const record = buffer.slice(0, separator.index).replace(/\r/g, "");
        buffer = buffer.slice(separator.index + separator[0].length);
        for (const text of extractText(record)) yield text;
        separator = /\r?\n\r?\n/.exec(buffer);
      }

      if (done) break;
    }

    if (buffer.trim()) {
      for (const text of extractText(buffer.replace(/\r/g, ""))) yield text;
    }
  } finally {
    reader.releaseLock();
  }
}

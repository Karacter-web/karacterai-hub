import type { UIMessage } from "ai";
import { z } from "zod";

export const storedMessageSchema = z.object({
  id: z.string().min(1),
  role: z.enum(["user", "assistant"]),
  parts: z.array(
    z.object({
      type: z.literal("text"),
      text: z.string(),
    }),
  ),
});

export function parseStoredMessage(payload: unknown): UIMessage | null {
  const parsed = storedMessageSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

export function getMessageText(message: UIMessage): string {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
}

export function titleFromMessage(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > 60 ? `${normalized.slice(0, 57).trimEnd()}...` : normalized;
}

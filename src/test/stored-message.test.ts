import { describe, expect, it } from "vitest";

import { parseStoredMessage, titleFromMessage } from "@/lib/stored-message";

describe("stored chat messages", () => {
  it("uses a readable, bounded conversation title from the first prompt", () => {
    expect(titleFromMessage("  Help me plan\n a trip  ")).toBe("Help me plan a trip");
    expect(titleFromMessage("a".repeat(80))).toBe(`${"a".repeat(57)}...`);
  });

  it("ignores persisted message payloads that do not match the chat format", () => {
    expect(
      parseStoredMessage({ role: "user", parts: [{ type: "image", url: "/image" }] }),
    ).toBeNull();
    expect(
      parseStoredMessage({
        id: "message-1",
        role: "assistant",
        parts: [{ type: "text", text: "Hello" }],
      }),
    ).toEqual({
      id: "message-1",
      role: "assistant",
      parts: [{ type: "text", text: "Hello" }],
    });
  });
});

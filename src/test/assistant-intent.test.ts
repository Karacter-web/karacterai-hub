import { describe, expect, it } from "vitest";

import { detectAssistantTaskIntent } from "@/lib/assistant-intent.server";

describe("assistant intent routing", () => {
  it("keeps greetings and ordinary questions in direct chat", () => {
    expect(detectAssistantTaskIntent("Hi, how are you?")).toEqual({ kind: "chat" });
    expect(detectAssistantTaskIntent("Explain OAuth scopes to me.")).toEqual({ kind: "chat" });
    expect(detectAssistantTaskIntent("Help me write a reminder message.")).toEqual({ kind: "chat" });
  });

  it("recognizes explicit scheduling and reminder actions", () => {
    expect(detectAssistantTaskIntent("Remind me tomorrow to call the supplier.")).toMatchObject({
      kind: "task",
      category: "schedule",
    });
  });

  it("recognizes explicit file export and task-list actions", () => {
    expect(detectAssistantTaskIntent("Please save this as a PDF.")).toMatchObject({
      kind: "task",
      category: "file",
    });
    expect(detectAssistantTaskIntent("Document my to-dos for this week.")).toMatchObject({
      kind: "task",
      category: "task-list",
    });
  });

  it("recognizes external email and provider execution requests", () => {
    expect(detectAssistantTaskIntent("Send an email to the client.")).toMatchObject({
      kind: "task",
      category: "email",
    });
    expect(detectAssistantTaskIntent("Run this Actor for me.")).toMatchObject({
      kind: "task",
      category: "automation",
    });
  });
});

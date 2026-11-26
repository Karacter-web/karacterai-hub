export const ASSISTANT_TASKS = [
  { id: "chat", label: "Ask Karacter" },
  { id: "summarize", label: "Summarize" },
  { id: "translate", label: "Translate" },
  { id: "write", label: "Write" },
  { id: "ocr", label: "Read an image" },
] as const;

export type AssistantTask = (typeof ASSISTANT_TASKS)[number]["id"];
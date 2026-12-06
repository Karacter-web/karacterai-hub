let pendingChatDraft: string | null = null;

export function setPendingChatDraft(value: string): void {
  pendingChatDraft = value;
}

export function takePendingChatDraft(): string {
  const value = pendingChatDraft ?? "";
  pendingChatDraft = null;
  return value;
}

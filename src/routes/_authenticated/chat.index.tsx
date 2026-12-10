import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { karacterFetch } from "@/lib/karacter-fetch";
import { conversationsQueryOptions } from "@/lib/karacter-queries";
import { setPendingChatDraft } from "@/lib/pending-chat-draft";

export const Route = createFileRoute("/_authenticated/chat/")({
  head: () => ({
    meta: [
      { title: "Your conversations | Karacter Hub" },
      { name: "description", content: "Your private Karacter Hub conversations." },
      { property: "og:title", content: "Your conversations | Karacter Hub" },
      { property: "og:description", content: "Your private Karacter Hub conversations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ChatIndex,
});

function ChatIndex() {
  const { userId, displayName } = Route.useRouteContext();
  const firstName = displayName.trim().split(/\s+/)[0] || "there";
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const createConversation = useMutation({
    mutationFn: async () => {
      const response = await karacterFetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create-conversation" }),
      });
      const result = await response.json().catch(() => null) as { id?: string; error?: string } | null;
      if (!response.ok || !result?.id) {
        throw new Error(result?.error ?? "A new conversation could not be opened. Please try again.");
      }
      return result.id;
    },
    onSuccess: async (threadId) => {
      setPendingChatDraft(draft.trim());
      await queryClient.invalidateQueries({
        queryKey: conversationsQueryOptions(userId).queryKey,
      });
      await navigate({ to: "/chat/$threadId", params: { threadId } });
    },
    onError: (caught) => {
      setError(caught instanceof Error ? caught.message : "A new conversation could not be opened.");
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim() || createConversation.isPending) return;
    setError("");
    createConversation.mutate();
  }

  return (
    <main className="workspace-welcome">
      <section className="workspace-welcome__content" aria-labelledby="workspace-welcome-title">
        <span className="workspace-welcome__mark" aria-hidden="true">K</span>
        <p className="workspace-eyebrow">YOUR PRIVATE SPACE</p>
        <h1 id="workspace-welcome-title">What’s on your mind, {firstName}?</h1>
        <p className="workspace-welcome__description">
          Bring a question, a thought, or something you want to understand.
        </p>
        <form className="conversation-composer" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="new-conversation-message">Your message</label>
          <textarea
            id="new-conversation-message"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Ask Karacter anything..."
            maxLength={8000}
            rows={3}
          />
          {error && <p className="conversation-error" role="alert">{error}</p>}
          <div className="conversation-composer__footer">
            <span className="text-xs text-muted-foreground">Enter to send · Shift + Enter for a new line</span>
            <Button type="submit" disabled={!draft.trim() || createConversation.isPending}>
              {createConversation.isPending ? "Opening…" : "Start conversation"}
            </Button>
          </div>
        </form>
        <div className="workspace-language-strip" aria-label="Available languages">
          <span>English</span><span>Nigerian Pidgin</span><span>Igbo</span><span>Yoruba</span><span>Hausa</span>
        </div>
      </section>
    </main>
  );
}

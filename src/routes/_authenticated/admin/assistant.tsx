import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Bot, LoaderCircle, Plus, Send, Sparkles, UserRound } from "lucide-react";

import { AdminPageHeading } from "@/components/karacter/admin/admin-shared";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";

type ChatMessage = {
  role: "user" | "assistant";
  text: string;
};

const starterPrompts = [
  "Help me plan the next development milestones for Karacter Hub.",
  "Explain a technical issue in clear, practical terms.",
  "Review an architecture decision and identify risks.",
];

export const Route = createFileRoute("/_authenticated/admin/assistant")({
  head: () => ({
    meta: [
      { title: "Admin AI Assistant | Karacter Hub" },
      {
        name: "description",
        content: "A private administrative assistant workspace for Karacter Hub.",
      },
    ],
  }),
  component: AdminAssistantPage,
});

function AdminAssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages, isSending]);

  async function sendMessage(event?: FormEvent<HTMLFormElement>, promptOverride?: string) {
    event?.preventDefault();
    const text = (promptOverride ?? draft).trim();
    if (!text || isSending) return;

    const nextMessages: ChatMessage[] = [...messages, { role: "user", text }];
    setMessages(nextMessages);
    setDraft("");
    setErrorMessage("");
    setIsSending(true);

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session?.access_token) {
        throw new Error("Your admin session has expired. Sign in again.");
      }

      const apiMessages = nextMessages.slice(-20);
      while (apiMessages.length > 0 && apiMessages[0]?.role !== "user") apiMessages.shift();
      while (
        apiMessages.reduce((total, message) => total + message.text.length, 0) > 32_000 &&
        apiMessages.length > 1
      ) {
        apiMessages.shift();
        while (apiMessages.length > 0 && apiMessages[0]?.role !== "user") apiMessages.shift();
      }

      const response = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({ messages: apiMessages }),
      });

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          typeof payload === "object" && payload !== null && "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : "The admin assistant could not respond.";
        throw new Error(message);
      }

      if (
        typeof payload !== "object" ||
        payload === null ||
        !("text" in payload) ||
        typeof payload.text !== "string" ||
        !payload.text.trim()
      ) {
        throw new Error("The assistant returned an empty response. Please try again.");
      }

      setMessages((current) => [...current, { role: "assistant", text: payload.text }]);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The assistant could not respond.");
    } finally {
      setIsSending(false);
      textareaRef.current?.focus();
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void sendMessage(undefined);
    }
  }

  function startNewConversation() {
    if (isSending) return;
    setMessages([]);
    setDraft("");
    setErrorMessage("");
    textareaRef.current?.focus();
  }

  return (
    <div className="admin-page">
      <AdminPageHeading
        eyebrow="ADMIN WORKSPACE"
        title="AI Assistant"
        description="A dedicated assistant for planning, technical analysis, and administrative work."
        action={(
          <Button
            variant="outline"
            className="admin-heading-action"
            onClick={startNewConversation}
            disabled={isSending || messages.length === 0}
          >
            <Plus className="mr-2 size-4" aria-hidden="true" />
            New chat
          </Button>
        )}
      />

      <section className="overflow-hidden rounded-xl border bg-card" aria-label="Admin AI conversation">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Bot className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold">Karacter Admin AI</p>
              <p className="text-xs text-muted-foreground">Gemini · Direct API</p>
            </div>
          </div>
          <span className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground">
            Admin-only
          </span>
        </div>

        <div
          ref={scrollContainerRef}
          className="h-[min(58vh,620px)] min-h-[320px] space-y-5 overflow-y-auto px-4 py-5 sm:px-6"
          aria-live="polite"
          aria-relevant="additions"
        >
          {messages.length === 0 ? (
            <div className="mx-auto flex min-h-[280px] max-w-xl flex-col items-center justify-center text-center">
              <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-muted">
                <Sparkles className="size-6 text-muted-foreground" aria-hidden="true" />
              </span>
              <h2 className="text-lg font-semibold">What are we working on?</h2>
              <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                Use this separate admin assistant to think through product, engineering, and
                operational decisions.
              </p>
              <div className="mt-6 grid w-full gap-2 text-left sm:grid-cols-3">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="rounded-lg border px-3 py-3 text-sm leading-5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => void sendMessage(undefined, prompt)}
                    disabled={isSending}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={message.role === "user" ? "flex justify-end" : "flex justify-start"}
              >
                <div
                  className={
                    message.role === "user"
                      ? "flex max-w-[88%] items-start gap-3 sm:max-w-[80%]"
                      : "flex max-w-[94%] items-start gap-3 sm:max-w-[88%]"
                  }
                >
                  {message.role === "assistant" && (
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Bot className="size-4" aria-hidden="true" />
                    </span>
                  )}
                  <div
                    className={
                      message.role === "user"
                        ? "rounded-2xl rounded-br-md bg-primary px-4 py-3 text-sm leading-6 text-primary-foreground"
                        : "min-w-0 whitespace-pre-wrap break-words pt-1 text-sm leading-7 text-card-foreground"
                    }
                  >
                    {message.text}
                  </div>
                  {message.role === "user" && (
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <UserRound className="size-4" aria-hidden="true" />
                    </span>
                  )}
                </div>
              </div>
            ))
          )}

          {isSending && (
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Bot className="size-4" aria-hidden="true" />
              </span>
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Karacter Admin AI is thinking…
            </div>
          )}

          {errorMessage && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">
              {errorMessage}
            </p>
          )}
        </div>

        <form onSubmit={(event) => void sendMessage(event)} className="border-t p-3 sm:p-4">
          <label className="sr-only" htmlFor="admin-assistant-prompt">Message Karacter Admin AI</label>
          <div className="rounded-xl border bg-background p-2 focus-within:ring-1 focus-within:ring-ring">
            <Textarea
              ref={textareaRef}
              id="admin-assistant-prompt"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about product, engineering, or operations…"
              rows={3}
              maxLength={8000}
              disabled={isSending}
              className="min-h-[76px] resize-y border-0 bg-transparent shadow-none focus-visible:ring-0"
            />
            <div className="flex items-center justify-between gap-3 px-1 pt-2">
              <span className="text-xs text-muted-foreground">Ctrl/⌘ + Enter to send</span>
              <Button type="submit" size="sm" disabled={isSending || !draft.trim()}>
                {isSending ? (
                  <LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="mr-2 size-4" aria-hidden="true" />
                )}
                Send
              </Button>
            </div>
          </div>
          <p className="mt-2 text-center text-xs text-muted-foreground">
            Messages are sent to Google Gemini for generation. This admin chat is not stored in the Karacter database.
          </p>
        </form>
      </section>
    </div>
  );
}

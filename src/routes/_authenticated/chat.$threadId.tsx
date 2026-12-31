import { useSuspenseQuery } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import type { UIMessage } from "ai";
import { AlertTriangle, LoaderCircle, Send, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { AssistantComposerTools } from "@/components/karacter/assistant-composer-tools";
import { VoiceConversation } from "@/components/karacter/voice-conversation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { formatMessageWithAttachments, useAssistantComposer } from "@/hooks/use-assistant-composer";
import { karacterFetch } from "@/lib/karacter-fetch";
import { threadQueryOptions } from "@/lib/karacter-queries";
import { parseStoredMessage } from "@/lib/stored-message";
import { takePendingChatDraft } from "@/lib/pending-chat-draft";

export const Route = createFileRoute("/_authenticated/chat/$threadId")({
  head: () => ({
    meta: [
      { title: "Conversation | Karacter Hub" },
      { name: "description", content: "A private Karacter Hub conversation." },
      { property: "og:title", content: "Conversation | Karacter Hub" },
      { property: "og:description", content: "A private Karacter Hub conversation." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  loader: async ({ context, params }) => {
    const thread = await context.queryClient.ensureQueryData(
      threadQueryOptions(context.userId, params.threadId),
    );

    if (!thread.conversation) {
      throw notFound();
    }
  },
  component: ConversationRoute,
  errorComponent: ({ error }) => (
    <main className="workspace-error" role="alert">
      <h1>This conversation could not be opened</h1>
      <p>{error instanceof Error ? error.message : "Please try again."}</p>
      <Link to="/chat">Back to conversations</Link>
    </main>
  ),
  notFoundComponent: () => (
    <main className="workspace-error" role="status">
      <h1>This conversation is not available</h1>
      <p>It may have been removed or belong to another account.</p>
      <Link to="/chat">Back to conversations</Link>
    </main>
  ),
});

function ConversationRoute() {
  const { threadId } = Route.useParams();
  const { userId } = Route.useRouteContext();
  const { data } = useSuspenseQuery(threadQueryOptions(userId, threadId));
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<UIMessage[]>(data.messages);
  const [draft, setDraft] = useState(() => takePendingChatDraft());
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [activityEvents, setActivityEvents] = useState<Array<{ stage: string; label: string }>>([]);
  const [deleteError, setDeleteError] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pendingMessage, setPendingMessage] = useState<{ text: string; id: string } | null>(null);
  const transcriptRef = useRef<HTMLElement>(null);
  const composer = useAssistantComposer();

  useEffect(() => {
    setMessages(data.messages);
  }, [data.messages, threadId]);

  useEffect(() => {
    const transcript = transcriptRef.current;
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
  }, [messages, sending]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let text: string;
    try {
      text = formatMessageWithAttachments(draft, composer.attachments).trim();
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "The attached text is too long.");
      return;
    }
    if (!text || sending) return;

    setSending(true);
    setSendError("");
    setActivityEvents([]);
    const messageId = pendingMessage?.text === text ? pendingMessage.id : crypto.randomUUID();
    setPendingMessage({ text, id: messageId });
    const userMessage: UIMessage = {
      id: messageId,
      role: "user",
      parts: [{ type: "text", text }],
    };
    const assistantId = crypto.randomUUID();
    setMessages((current) => [
      ...current.filter((message) => message.id !== messageId),
      userMessage,
      { id: assistantId, role: "assistant", parts: [{ type: "text", text: "" }] },
    ]);

    try {
      const response = await karacterFetch(`/api/chat/${encodeURIComponent(threadId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, messageId }),
      });

      if (!response.ok) {
        const failure = (await response.json().catch(() => null)) as { error?: unknown } | null;
        throw new Error(
          typeof failure?.error === "string" ? failure.error : "Your message could not be sent.",
        );
      }

      if (!response.body) throw new Error("The assistant stream was unavailable.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assistantText = "";
      let completed = false;

      const handleLine = (line: string) => {
        if (!line.trim()) return;
        const event: unknown = JSON.parse(line);
        if (!event || typeof event !== "object" || !("type" in event)) {
          throw new Error("Karacter AI returned an invalid response.");
        }

        if (
          event.type === "activity" &&
          "stage" in event && typeof event.stage === "string" &&
          "label" in event && typeof event.label === "string"
        ) {
          const stage = event.stage;
          const label = event.label;
          setActivityEvents((current) => [...current, { stage, label }]);
          return;
        }

        if (
          event.type === "download" &&
          "filename" in event && typeof event.filename === "string" &&
          "mimeType" in event && typeof event.mimeType === "string" &&
          "content" in event && typeof event.content === "string"
        ) {
          const blob = new Blob([event.content], { type: event.mimeType });
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = event.filename.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 120);
          document.body.append(anchor);
          anchor.click();
          anchor.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          setActivityEvents((current) => [...current, {
            stage: "download",
            label: `Started download: ${anchor.download}`,
          }]);
          return;
        }

        if (event.type === "reset") {
          assistantText = "";
          setMessages((current) =>
            current.map((message) =>
              message.id === assistantId
                ? { ...message, parts: [{ type: "text", text: "" }] }
                : message,
            ),
          );
          return;
        }

        if (event.type === "delta" && "text" in event && typeof event.text === "string") {
          assistantText += event.text;
          setMessages((current) =>
            current.map((message) =>
              message.id === assistantId
                ? { ...message, parts: [{ type: "text", text: assistantText }] }
                : message,
            ),
          );
          return;
        }

        if (event.type === "error" && "message" in event && typeof event.message === "string") {
          throw new Error(event.message);
        }

        if (event.type === "done" && "message" in event) {
          const assistantMessage = parseStoredMessage(event.message);
          if (!assistantMessage || assistantMessage.role !== "assistant") {
            throw new Error("Karacter AI returned an invalid reply.");
          }
          setMessages((current) =>
            current.map((message) => (message.id === assistantId ? assistantMessage : message)),
          );
          completed = true;
          // The server sends "done" only after persisting the assistant message.
          // Stop the visible thinking state now; query refreshes must not hold the composer open.
          setSending(false);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) handleLine(line);
        if (done) break;
      }
      if (buffer.trim()) handleLine(buffer);
      if (!completed) throw new Error("Karacter AI ended the reply unexpectedly.");

      setDraft("");
      composer.clearAttachments();
      setPendingMessage(null);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: threadQueryOptions(userId, threadId).queryKey }),
        queryClient.invalidateQueries({ queryKey: ["karacter-conversations", userId] }),
      ]).catch((error) => {
        console.warn("Conversation views could not be refreshed after the reply.", error);
      });
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Your message could not be sent.");
      setMessages((current) =>
        current.filter(
          (message) =>
            message.id !== assistantId ||
            message.parts.some((part) => part.type === "text" && part.text.length > 0),
        ),
      );
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: threadQueryOptions(userId, threadId).queryKey }),
        queryClient.invalidateQueries({ queryKey: ["karacter-conversations", userId] }),
      ]).catch((refreshError) => {
        console.warn("Conversation views could not be refreshed after a failed reply.", refreshError);
      });
    } finally {
      setSending(false);
    }
  }

  async function handleDelete() {
    setDeleteError("");
    const response = await karacterFetch(
      `/api/workspace?resource=conversation&id=${encodeURIComponent(threadId)}`,
      { method: "DELETE" },
    );
    const result = await response.json().catch(() => null) as { error?: string } | null;
    if (!response.ok) {
      setDeleteError(result?.error ?? "This conversation could not be deleted. Please try again.");
      return;
    }

    setDeleteOpen(false);
    await queryClient.invalidateQueries({ queryKey: ["karacter-conversations", userId] });
    await navigate({ to: "/chat" });
  }

  return (
    <main className="conversation-view">
      <header className="conversation-header">
        <div>
          <p className="workspace-eyebrow">SAVED CONVERSATION</p>
          <h1>{data.conversation?.title ?? "Conversation"}</h1>
        </div>
        <div className="conversation-header__actions">
          <span className="conversation-private-label">PRIVATE</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Delete conversation"
            onClick={() => setDeleteOpen(true)}
            disabled={sending}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </header>
      <section
        ref={transcriptRef}
        className="conversation-transcript"
        aria-label="Conversation messages"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="conversation-empty">
            <span className="conversation-empty__mark" aria-hidden="true">
              K
            </span>
            <h2>Your conversation is ready</h2>
            <p>Send a message to get started.</p>
          </div>
        ) : (
          messages.map((message) => (
            <Message key={message.id} from={message.role}>
              <MessageContent>
                <MessageResponse isAnimating={sending && message.role === "assistant"}>
                  {message.parts
                    .filter((part) => part.type === "text")
                    .map((part) => part.text)
                    .join("") || (sending && message.role === "assistant" ? "Thinking…" : "")}
                </MessageResponse>
              </MessageContent>
            </Message>
          ))
        )}
      </section>
      {activityEvents.length > 0 && (
        <details className="mx-4 mb-3 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
          <summary className="cursor-pointer select-none font-medium">
            Activity monitor · {activityEvents.length} updates
          </summary>
          <ol className="mt-3 space-y-2 text-muted-foreground">
            {activityEvents.map((activity, index) => (
              <li key={`${activity.stage}-${index}`} className="flex items-start gap-2">
                <span className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full bg-current" aria-hidden="true" />
                <span>{activity.label}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
      {sendError && (
        <p className="conversation-error" role="alert">
          <AlertTriangle aria-hidden="true" />
          {sendError}
        </p>
      )}
      {deleteError && (
        <p className="conversation-error" role="alert">
          <AlertTriangle aria-hidden="true" />
          {deleteError}
        </p>
      )}
      <form className="conversation-composer" onSubmit={(event) => void handleSubmit(event)}>
        <label className="sr-only" htmlFor="conversation-message">
          Your message
        </label>
        <textarea
          id="conversation-message"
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
          rows={2}
          disabled={sending}
        />
        <div className="conversation-composer__footer">
          <VoiceConversation
            conversationId={threadId}
            onConversationUpdate={() => {
              void Promise.all([
                queryClient.invalidateQueries({ queryKey: threadQueryOptions(userId, threadId).queryKey }),
                queryClient.invalidateQueries({ queryKey: ["karacter-conversations", userId] }),
              ]);
            }}
          />
          <AssistantComposerTools
            attachments={composer.attachments}
            attachmentError={composer.attachmentError}
            disabled={sending}
            fileInputRef={composer.fileInputRef}
            onFilesSelected={(files) => void composer.addFiles(files)}
            onRemoveAttachment={composer.removeAttachment}
          />
          <Button type="submit" disabled={sending || (!draft.trim() && composer.attachments.length === 0)} aria-label="Send message">
            {sending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
            <span>{sending ? "Thinking..." : "Send"}</span>
          </Button>
        </div>
      </form>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes the conversation and its messages.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep conversation</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";

import { threadQueryOptions } from "@/lib/karacter-queries";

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

  return (
    <main className="conversation-view">
      <header className="conversation-header">
        <div>
          <p className="workspace-eyebrow">SAVED CONVERSATION</p>
          <h1>{data.conversation?.title ?? "Conversation"}</h1>
        </div>
        <span className="conversation-private-label">PRIVATE</span>
      </header>
      <section className="conversation-empty" aria-live="polite">
        <span className="conversation-empty__mark" aria-hidden="true">K</span>
        <h2>Your conversation is ready</h2>
        <p>Messages will appear here.</p>
      </section>
    </main>
  );
}
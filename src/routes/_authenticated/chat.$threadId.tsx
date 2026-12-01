import { createFileRoute, Link } from "@tanstack/react-router";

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
  component: ConversationRoute,
});

function ConversationRoute() {
  const { threadId } = Route.useParams();
  return (
    <main className="workspace-empty">
      <header className="workspace-topbar page-width">
        <span className="wordmark"><span className="wordmark__symbol" aria-hidden="true">K</span><span className="wordmark__name">Karacter Hub</span></span>
        <Link className="home-nav__signin" to="/chat">All conversations</Link>
      </header>
      <section className="workspace-empty__content">
        <p className="home-kicker"><span aria-hidden="true" /> CONVERSATION</p>
        <h1>Opening your conversation</h1>
        <p className="workspace-thread-id">{threadId}</p>
      </section>
    </main>
  );
}
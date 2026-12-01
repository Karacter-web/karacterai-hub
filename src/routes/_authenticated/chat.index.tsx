import { createFileRoute } from "@tanstack/react-router";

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
  const { displayName } = Route.useRouteContext();
  const firstName = displayName.trim().split(/\s+/)[0] || "there";

  return (
    <main className="workspace-welcome">
      <section className="workspace-welcome__content" aria-labelledby="workspace-welcome-title">
        <span className="workspace-welcome__mark" aria-hidden="true">K</span>
        <p className="workspace-eyebrow">YOUR PRIVATE SPACE</p>
        <h1 id="workspace-welcome-title">What’s on your mind, {firstName}?</h1>
        <p className="workspace-welcome__description">
          Bring a question, a thought, or something you want to understand.
        </p>
        <div className="workspace-language-strip" aria-label="Available languages">
          <span>English</span><span>Nigerian Pidgin</span><span>Igbo</span><span>Yoruba</span><span>Hausa</span>
        </div>
      </section>
    </main>
  );
}
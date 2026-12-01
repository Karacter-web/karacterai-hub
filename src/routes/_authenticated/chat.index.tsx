import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { karacterSupabase } from "@/integrations/supabase/karacter-client";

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
  const { userId } = Route.useRouteContext();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function createConversation() {
    setBusy(true);
    setError("");
    const { data, error: createError } = await karacterSupabase
      .from("conversations")
      .insert({ user_id: userId, title: "New conversation" })
      .select("id")
      .single();

    if (createError) {
      setError("Your Supabase conversation tables are not ready yet. Complete the setup steps before starting a chat.");
      setBusy(false);
      return;
    }

    await navigate({ to: "/chat/$threadId", params: { threadId: data.id } });
    setBusy(false);
  }

  return (
    <main className="workspace-empty">
      <header className="workspace-topbar page-width">
        <Link className="home-nav__brand" to="/" aria-label="Karacter Hub home">
          <span className="wordmark"><span className="wordmark__symbol" aria-hidden="true">K</span><span className="wordmark__name">Karacter Hub</span></span>
        </Link>
        <span className="workspace-topbar__status">YOUR PRIVATE SPACE</span>
      </header>
      <section className="workspace-empty__content">
        <p className="home-kicker"><span aria-hidden="true" /> KARACTER AI</p>
        <h1>What’s on your mind?</h1>
        <p>Bring a question, a thought, or something you want to understand.</p>
        {error && <p className="form-message form-message--error" role="alert">{error}</p>}
        <Button size="lg" onClick={() => void createConversation()} disabled={busy}>
          {busy ? "Opening a conversation…" : "Start a conversation"}<ArrowUpRight aria-hidden="true" />
        </Button>
      </section>
    </main>
  );
}
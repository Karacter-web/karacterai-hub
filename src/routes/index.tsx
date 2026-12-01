import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Karacter Hub | Karacter AI" },
      {
        name: "description",
        content:
          "Meet Karacter AI, a conversational assistant shaped around the language you choose.",
      },
      { property: "og:title", content: "Karacter Hub | Karacter AI" },
      {
        property: "og:description",
        content:
          "Meet Karacter AI, a conversational assistant shaped around the language you choose.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Wordmark() {
  return (
    <span className="wordmark">
      <span className="wordmark__symbol" aria-hidden="true">
        K
      </span>
      <span className="wordmark__name">Karacter Hub</span>
    </span>
  );
}

function Index() {
  return (
    <main className="home-page">
      <section className="home-hero" aria-labelledby="home-title">
        <img
          className="home-hero__image"
          src="/images/karacter-hero.webp"
          alt="A woman in a Lagos workspace using her laptop and phone."
        />
        <header className="home-nav page-width">
          <Link className="home-nav__brand" to="/" aria-label="Karacter Hub home">
            <Wordmark />
          </Link>
          <nav className="home-nav__actions" aria-label="Account">
            <Link className="home-nav__signin" to="/auth">
              Sign in
            </Link>
            <Button asChild size="sm" variant="default">
              <Link to="/auth">
                Start a conversation <ArrowUpRight aria-hidden="true" />
              </Link>
            </Button>
          </nav>
        </header>

        <div className="home-hero__copy page-width">
          <p className="home-kicker">
            <span aria-hidden="true" /> YOUR VOICE, YOUR WAY
          </p>
          <h1 id="home-title">
            Karacter <span>AI</span>
          </h1>
          <p className="home-hero__lead">
            A thoughtful place for your questions, ideas, and everyday work — in the language that
            feels like yours.
          </p>
          <div className="home-hero__buttons">
            <Button asChild size="lg" variant="default">
              <Link to="/auth">
                Get started <ArrowUpRight aria-hidden="true" />
              </Link>
            </Button>
            <Link className="home-hero__secondary" to="/auth">
              I already have an account <ArrowDownRight aria-hidden="true" />
            </Link>
          </div>
          <p className="home-languages">English · Nigerian Pidgin · Igbo · Yoruba · Hausa</p>
        </div>
      </section>

      <section className="home-note page-width" aria-label="Karacter Hub">
        <p className="home-note__eyebrow">A PLACE TO THINK OUT LOUD</p>
        <p className="home-note__copy">
          Start with a thought.
          <br />
          Stay in your own words.
        </p>
        <Button asChild variant="outline" size="icon" aria-label="Open Karacter Hub">
          <Link to="/auth">
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </Button>
      </section>
    </main>
  );
}

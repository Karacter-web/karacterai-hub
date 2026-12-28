import { createFileRoute, redirect } from "@tanstack/react-router";

import { karacterFetch } from "@/lib/karacter-fetch";

type SessionResponse = {
  authenticated?: boolean;
  isModerator?: boolean;
  error?: string;
};

export const Route = createFileRoute("/building-blocks/dashboard")({
  ssr: false,
  beforeLoad: async () => {
    const response = await karacterFetch("/api/auth/session");
    const session = await response.json().catch(() => null) as SessionResponse | null;

    if (!response.ok || !session?.authenticated) {
      throw redirect({ to: "/auth" });
    }

    if (!session.isModerator) {
      throw redirect({ to: "/chat" });
    }
  },
  head: () => ({
    meta: [
      { title: "Building Blocks | Karacter Hub" },
      { name: "description", content: "Karacter Hub internal developer workspace." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: BuildingBlocksDashboard,
});

function BuildingBlocksDashboard() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 py-16 text-foreground">
      <section className="w-full max-w-3xl space-y-4">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Karacter Hub / Building Blocks
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">Developer dashboard</h1>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          Your moderator access has been verified. The Building Blocks workspace is being
          consolidated into Karacter Hub. No developer database tables or tools are enabled yet.
        </p>
      </section>
    </main>
  );
}

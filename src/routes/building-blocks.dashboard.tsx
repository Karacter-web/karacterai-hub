import { createFileRoute, redirect } from "@tanstack/react-router";

import { karacterFetch } from "@/lib/karacter-fetch";

type AccessResponse = {
  authorized?: boolean;
};

export const Route = createFileRoute("/building-blocks/dashboard")({
  ssr: false,
  beforeLoad: async () => {
    const response = await karacterFetch("/api/building-blocks/access");

    if (response.status === 401) {
      throw redirect({ to: "/auth" });
    }

    if (!response.ok) {
      throw redirect({ to: "/chat" });
    }

    const access = await response.json().catch(() => null) as AccessResponse | null;
    if (!access?.authorized) {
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

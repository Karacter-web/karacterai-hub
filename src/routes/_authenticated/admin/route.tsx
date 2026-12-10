import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { AdminShell } from "@/components/karacter/admin/admin-shell";
import { karacterFetch } from "@/lib/karacter-fetch";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async () => {
    const response = await karacterFetch("/api/auth/session");
    const session = await response.json().catch(() => null) as
      | { authenticated?: boolean; isAdmin?: boolean }
      | null;
    if (!response.ok || !session?.authenticated) throw redirect({ to: "/auth" });
    if (session.isAdmin !== true) throw redirect({ to: "/chat" });
  },
  head: () => ({
    meta: [
      { title: "Karacter Hub administration" },
      { name: "description", content: "Restricted administration workspace for Karacter Hub." },
      { property: "og:title", content: "Karacter Hub administration" },
      { property: "og:description", content: "Restricted administration workspace for Karacter Hub." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminLayout,
});

function AdminLayout() {
  const { displayName, email } = Route.useRouteContext();
  return (
    <AdminShell displayName={displayName} email={email}>
      <Outlet />
    </AdminShell>
  );
}

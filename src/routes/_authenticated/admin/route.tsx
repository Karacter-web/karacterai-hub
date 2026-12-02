import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { AdminShell } from "@/components/karacter/admin/admin-shell";
import { supabase } from "@/integrations/supabase/client";
import { isAdminAccessGranted } from "@/lib/admin-data";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async () => {
    const { data, error } = await supabase.rpc("is_admin");
    if (!isAdminAccessGranted(data, error)) {
      throw redirect({ to: "/chat" });
    }
  },
  head: () => ({
    meta: [
      { title: "Karacter Hub administration" },
      {
        name: "description",
        content: "Restricted administration workspace for Karacter Hub.",
      },
      { property: "og:title", content: "Karacter Hub administration" },
      {
        property: "og:description",
        content: "Restricted administration workspace for Karacter Hub.",
      },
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
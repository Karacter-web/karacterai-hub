import { Outlet, createFileRoute, redirect, useRouterState } from "@tanstack/react-router";

import { WorkspaceShell } from "@/components/karacter/workspace-shell";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      throw redirect({ to: "/auth" });
    }

    // Admin routes have their own stricter guard. Do not send admins through
    // the global-user chat route tree.
    if (!location.pathname.startsWith("/admin")) {
      const { data: isAdmin, error: roleError } = await supabase.rpc("is_admin");
      if (roleError) {
        throw new Error("Your account role could not be verified. Please try again.");
      }
      if (isAdmin === true) {
        throw redirect({ to: "/admin" });
      }
    }

    const metadata = data.user.user_metadata;
    const metadataName = [metadata["display_name"], metadata["full_name"], metadata["name"]]
      .find((value): value is string => typeof value === "string" && value.trim().length > 0)
      ?.trim();

    return {
      userId: data.user.id,
      email: data.user.email ?? "",
      displayName: metadataName ?? data.user.email?.split("@")[0] ?? "Karacter user",
    };
  },
  component: AuthenticatedWorkspace,
  errorComponent: ({ error }) => (
    <main className="workspace-error" role="alert">
      <h1>Your account could not be opened</h1>
      <p>{error instanceof Error ? error.message : "Please try again."}</p>
    </main>
  ),
  notFoundComponent: () => (
    <main className="workspace-error" role="status">
      <h1>This page is not available</h1>
    </main>
  ),
});

function AuthenticatedWorkspace() {
  const { userId, email, displayName } = Route.useRouteContext();
  const pathname = useRouterState({ select: (router) => router.location.pathname });

  if (pathname.startsWith("/admin")) {
    return <Outlet />;
  }

  return (
    <WorkspaceShell userId={userId} email={email} displayName={displayName}>
      <Outlet />
    </WorkspaceShell>
  );
}

import { Outlet, createFileRoute, redirect, useRouterState } from "@tanstack/react-router";

import { WorkspaceShell } from "@/components/karacter/workspace-shell";
import { karacterFetch } from "@/lib/karacter-fetch";

type SessionResponse = {
  authenticated?: boolean;
  isAdmin?: boolean;
  user?: { id: string; email: string; displayName: string };
  error?: string;
};

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const response = await karacterFetch("/api/auth/session");
    const session = await response.json().catch(() => null) as SessionResponse | null;
    if (!response.ok || !session?.authenticated || !session.user) {
      throw redirect({ to: "/auth" });
    }

    const isAdminRoute = location.pathname.startsWith("/admin");
    // Administrators retain their Admin workspace but may also use the same
    // global chat workspace as every other authenticated account.
    if (session.isAdmin !== true && isAdminRoute) throw redirect({ to: "/chat" });

    return {
      userId: session.user.id,
      email: session.user.email,
      displayName: session.user.displayName,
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

  if (pathname.startsWith("/admin")) return <Outlet />;

  return (
    <WorkspaceShell userId={userId} email={email} displayName={displayName}>
      <Outlet />
    </WorkspaceShell>
  );
}

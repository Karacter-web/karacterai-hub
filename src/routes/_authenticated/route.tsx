import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { WorkspaceShell } from "@/components/karacter/workspace-shell";
import { karacterFetch } from "@/lib/karacter-fetch";

type SessionResponse = {
  authenticated?: boolean;
  user?: { id: string; email: string; displayName: string };
  error?: string;
};

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const response = await karacterFetch("/api/auth/session");
    const session = await response.json().catch(() => null) as SessionResponse | null;
    if (!response.ok || !session?.authenticated || !session.user) {
      throw redirect({ to: "/auth" });
    }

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
  return (
    <WorkspaceShell userId={userId} email={email} displayName={displayName}>
      <Outlet />
    </WorkspaceShell>
  );
}

import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Bot,
  ClipboardList,
  KeyRound,
  LayoutDashboard,
  Languages,
  LogOut,
  Menu,
  Plug,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/karacter/theme-preference";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { karacterFetch } from "@/lib/karacter-fetch";

type AdminShellProps = {
  children: ReactNode;
  displayName: string;
  email: string;
};

type AdminNavigationProps = {
  displayName: string;
  email: string;
  onNavigate: () => void;
};

const navigationItems = [
  { label: "Overview", to: "/admin", icon: LayoutDashboard },
  { label: "Users", to: "/admin/users", icon: Users },
  { label: "Languages", to: "/admin/languages", icon: Languages },
  { label: "Audit log", to: "/admin/audit", icon: ClipboardList },
  { label: "Connect", to: "/admin/connect", icon: Plug },
  { label: "Secrets", to: "/admin/secrets", icon: KeyRound },
] as const;

export function AdminShell({ children, displayName, email }: AdminShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = () => setDrawerOpen(false);

  return (
    <div className="admin-frame">
      <aside className="admin-sidebar" aria-label="Karacter Hub administration">
        <AdminNavigation displayName={displayName} email={email} onNavigate={closeDrawer} />
      </aside>

      <div className="admin-main">
        <header className="admin-mobilebar">
          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Open admin menu">
                <Menu aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="admin-mobile-sheet">
              <SheetHeader className="sr-only">
                <SheetTitle>Karacter Hub administration</SheetTitle>
                <SheetDescription>Administration pages and account controls.</SheetDescription>
              </SheetHeader>
              <AdminNavigation displayName={displayName} email={email} onNavigate={closeDrawer} />
            </SheetContent>
          </Sheet>
          <Link className="admin-mobile-brand" to="/admin" onClick={closeDrawer}>
            <img className="wordmark__symbol" src="/logo.png" alt="" />
            <span>Karacter Admin</span>
          </Link>
          <span className="admin-mobile-mark" aria-hidden="true">ADMIN</span>
        </header>

        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}

function AdminNavigation({ displayName, email, onNavigate }: AdminNavigationProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [signOutError, setSignOutError] = useState("");

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;

    const channel = new BroadcastChannel("karacter-auth");
    channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type !== "signed-out") return;
      void queryClient.cancelQueries().finally(() => {
        queryClient.clear();
        onNavigate();
        void navigate({ to: "/auth", replace: true });
      });
    };

    return () => channel.close();
  }, [navigate, onNavigate, queryClient]);
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError("");
    await queryClient.cancelQueries();
    queryClient.clear();

    try {
      const response = await karacterFetch("/api/auth/sign-out", { method: "POST" });
      if (!response.ok) throw new Error("Sign out failed.");
      if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel("karacter-auth");
        channel.postMessage({ type: "signed-out" });
        channel.close();
      }
      onNavigate();
      await navigate({ to: "/auth", replace: true });
    } catch {
      setSignOutError("We couldn't sign you out. Please try again.");
      setSigningOut(false);
    }
  }

  return (
    <div className="admin-navigation">
      <div className="admin-brand-block">
        <Link className="admin-brand" to="/admin" onClick={onNavigate}>
          <img className="wordmark__symbol" src="/logo.png" alt="" />
          <span>Karacter Hub</span>
        </Link>
        <span className="admin-brand-caption">PLATFORM CONTROL</span>
      </div>

      <div className="admin-nav-label">ADMINISTRATION</div>
      <nav className="admin-nav-list" aria-label="Admin pages">
        {navigationItems.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="admin-nav-link"
            activeProps={{ className: "admin-nav-link is-active" }}
            onClick={onNavigate}
          >
            <item.icon aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>

      <div className="admin-sidebar-bottom">
        <ThemeToggle />
        <Link className="admin-workspace-link" to="/" onClick={onNavigate}>
          <ArrowLeft aria-hidden="true" />
          <span>View public site</span>
        </Link>
        <div className="admin-profile">
          <span className="admin-avatar" aria-hidden="true">
            {(displayName.trim().charAt(0) || email.trim().charAt(0) || "K").toUpperCase()}
          </span>
          <span className="admin-profile-copy">
            <strong>{displayName}</strong>
            <span>{email || "Karacter Hub account"}</span>
          </span>
        </div>
        {signOutError && <p className="admin-action-error" role="alert">{signOutError}</p>}
        <Button
          className="admin-signout"
          variant="ghost"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
        >
          <LogOut aria-hidden="true" />
          {signingOut ? "Signing out…" : "Sign out"}
        </Button>
        <span className="admin-security-note"><ShieldCheck aria-hidden="true" /> Restricted access</span>
      </div>
    </div>
  );
}
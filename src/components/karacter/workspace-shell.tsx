import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Github, Languages, LogOut, Menu, MessageSquare, Plus, Settings } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { karacterFetch } from "@/lib/karacter-fetch";
import {
  conversationsQueryOptions,
  profileQueryOptions,
} from "@/lib/karacter-queries";
import { isLanguageCode, SUPPORTED_LANGUAGES } from "@/lib/languages";

type WorkspaceShellProps = {
  children: ReactNode;
  userId: string;
  displayName: string;
  email: string;
};

type WorkspaceNavigationProps = WorkspaceShellProps & {
  onNavigate?: () => void;
};

export function WorkspaceShell(props: WorkspaceShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = useRouterState({ select: (router) => router.location.pathname });
  const isDashboard = pathname === "/dashboard";

  return (
    <div className={`workspace-frame ${isDashboard ? "workspace-frame--dashboard" : ""}`}>
      <aside className="workspace-sidebar" aria-label="Karacter Hub workspace">
        <WorkspaceNavigation {...props} />
      </aside>

      <div className="workspace-main">
        <header className="workspace-mobilebar">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Open conversation menu">
                <Menu aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="workspace-mobile-sheet">
              <SheetHeader className="sr-only">
                <SheetTitle>Karacter Hub menu</SheetTitle>
                <SheetDescription>Conversations, language, and account controls.</SheetDescription>
              </SheetHeader>
              <WorkspaceNavigation {...props} onNavigate={() => setMobileOpen(false)} />
            </SheetContent>
          </Sheet>
          <Link className="workspace-mobile-brand" to="/chat" aria-label="Karacter Hub conversations">
            <img className="wordmark__symbol" src="/logo.png" alt="" />
            <span>Karacter Hub</span>
          </Link>
          <span className="workspace-mobile-status" aria-hidden="true">PRIVATE</span>
        </header>

        <div className="workspace-content">{props.children}</div>
      </div>
    </div>
  );
}

function WorkspaceNavigation({
  userId,
  displayName,
  email,
  onNavigate,
}: WorkspaceNavigationProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (router) => router.location.pathname });
  const isSettingsPage = pathname.startsWith("/settings");
  const { data: conversations = [] } = useQuery({ ...conversationsQueryOptions(userId), retry: 1, enabled: !isSettingsPage });
  const { data: profile } = useQuery({ ...profileQueryOptions(userId), retry: 1, enabled: !isSettingsPage });

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;

    const channel = new BroadcastChannel("karacter-auth");
    channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type !== "signed-out") return;
      void queryClient.cancelQueries().finally(() => {
        queryClient.clear();
        onNavigate?.();
        void navigate({ to: "/auth", replace: true });
      });
    };

    return () => channel.close();
  }, [navigate, onNavigate, queryClient]);
  const [languageError, setLanguageError] = useState("");
  const [accountError, setAccountError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  const createConversation = useMutation({
    mutationFn: async () => {
      const response = await karacterFetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create-conversation" }),
      });
      const result = await response.json().catch(() => null) as { id?: string; error?: string } | null;
      if (!response.ok || !result?.id) {
        throw new Error(result?.error ?? "A new conversation could not be opened.");
      }
      return result.id;
    },
    onSuccess: async (threadId) => {
      await queryClient.invalidateQueries({ queryKey: conversationsQueryOptions(userId).queryKey });
      onNavigate?.();
      await navigate({ to: "/chat/$threadId", params: { threadId } });
    },
  });

  const updateLanguage = useMutation({
    mutationFn: async (language: string) => {
      const response = await karacterFetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update-language", language }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(result?.error ?? "Your language preference could not be saved.");
      }
    },
    onSuccess: async () => {
      setLanguageError("");
      await queryClient.invalidateQueries({ queryKey: profileQueryOptions(userId).queryKey });
    },
    onError: (error) => {
      setLanguageError(error instanceof Error ? error.message : "Your language preference could not be saved.");
    },
  });

  async function handleSignOut() {
    setSigningOut(true);
    setAccountError("");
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
      onNavigate?.();
      await navigate({ to: "/auth", replace: true });
    } catch {
      setAccountError("We couldn't sign you out. Please try again.");
      setSigningOut(false);
    }
  }

  const name = profile?.display_name.trim() || displayName;
  const preferredLanguage = profile?.preferred_language;
  const language = preferredLanguage && isLanguageCode(preferredLanguage) ? preferredLanguage : "en";

  return (
    <div className="workspace-navigation">
      <div className="workspace-brand-row">
        <Link className="workspace-brand" to="/chat" aria-label="Karacter Hub workspace" onClick={onNavigate}>
          <img className="wordmark__symbol" src="/logo.png" alt="" />
          <span className="wordmark__name">Karacter Hub</span>
        </Link>
        <span className="workspace-brand-caption">KARACTER AI</span>
      </div>

      <Button
        className="workspace-new-chat"
        onClick={() => createConversation.mutate()}
        disabled={createConversation.isPending}
      >
        <Plus aria-hidden="true" />
        {createConversation.isPending ? "Opening…" : "New conversation"}
      </Button>
      {createConversation.error && (
        <p className="workspace-action-error" role="alert">{createConversation.error.message}</p>
      )}


      <div className="workspace-section-label">RECENT</div>
      <nav className="workspace-conversation-list" aria-label="Recent conversations">
        {conversations.length === 0 ? (
          <p className="workspace-list-empty">Your conversations will appear here.</p>
        ) : (
          conversations.map((conversation) => (
            <Link
              key={conversation.id}
              to="/chat/$threadId"
              params={{ threadId: conversation.id }}
              className="workspace-conversation-link"
              activeProps={{ className: "workspace-conversation-link is-active" }}
              onClick={onNavigate}
            >
              <MessageSquare aria-hidden="true" />
              <span className="workspace-conversation-title">{conversation.title}</span>
              <time dateTime={conversation.updated_at}>
                {new Date(conversation.updated_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
              </time>
            </Link>
          ))
        )}
      </nav>

      <div className="workspace-sidebar-bottom">
        <div className="workspace-language-label">
          <Languages aria-hidden="true" />
          <span>Assistant language</span>
        </div>
        <Select
          value={language}
          onValueChange={(value) => {
            if (isLanguageCode(value)) updateLanguage.mutate(value);
          }}
          disabled={updateLanguage.isPending}
        >
          <SelectTrigger className="workspace-language-select" aria-label="Assistant language">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SUPPORTED_LANGUAGES.map((item) => (
              <SelectItem key={item.code} value={item.code}>{item.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {languageError && <p className="workspace-action-error" role="alert">{languageError}</p>}

        <Link
          to="/integrations"
          className={`workspace-profile-link ${pathname.startsWith("/integrations") ? "is-active" : ""}`}
          onClick={onNavigate}
          aria-label="Open integrations"
        >
          <div className="workspace-profile">
            <span className="workspace-avatar" aria-hidden="true"><Github className="h-4 w-4" /></span>
            <span className="workspace-profile-copy">
              <strong>Integrations</strong>
              <span>Connected services and access</span>
            </span>
          </div>
        </Link>

        <ThemeToggle />

        <Link
          to="/settings"
          className="workspace-profile-link"
          onClick={onNavigate}
          aria-label="Open account settings"
        >
          <div className="workspace-profile">
            <span className="workspace-avatar" aria-hidden="true">
              {(name.trim().charAt(0) || email.trim().charAt(0) || "K").toUpperCase()}
            </span>
            <span className="workspace-profile-copy">
              <strong>{name}</strong>
              <span>{email || "Karacter Hub account"}</span>
            </span>
            <Settings className="workspace-profile-settings" aria-hidden="true" />
          </div>
        </Link>
        {accountError && <p className="workspace-action-error" role="alert">{accountError}</p>}
        <Button className="workspace-signout" variant="ghost" onClick={() => void handleSignOut()} disabled={signingOut}>
          <LogOut aria-hidden="true" />
          {signingOut ? "Signing out…" : "Sign out"}
        </Button>
      </div>
    </div>
  );
}
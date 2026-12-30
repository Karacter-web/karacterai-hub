import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Github, Link2, LockKeyhole, RefreshCw, ShieldCheck, Unplug } from "lucide-react";
import { ProviderConnections } from "@/components/integrations/provider-connections";

type Connection = {
  connected: boolean;
  login?: string;
  avatar_url?: string | null;
  connected_at?: string;
};
type Repository = {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  description: string | null;
  default_branch: string;
  enabled: boolean;
  capabilities: string[];
};

const capabilityOptions = [
  { id: "read_metadata", label: "Repository metadata" },
  { id: "read_contents", label: "Read files and contents" },
  { id: "write_contents", label: "Write files and contents" },
  { id: "read_pull_requests", label: "Read pull requests" },
  { id: "write_pull_requests", label: "Create and update pull requests" },
  { id: "read_issues", label: "Read issues" },
  { id: "write_issues", label: "Create and update issues" },
  { id: "read_actions", label: "Read workflow runs" },
];

export const Route = createFileRoute("/_authenticated/integrations")({
  head: () => ({
    meta: [
      { title: "Integrations | Karacter Hub" },
      { name: "description", content: "Connect external accounts and control which capabilities Karacter may use." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: IntegrationsPage,
});

function IntegrationsPage() {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/github", { cache: "no-store" });
      const result = await response.json() as { connection?: Connection; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Integration status could not be loaded.");
      setConnection(result.connection ?? { connected: false });
      if (result.connection?.connected) {
        const repoResponse = await fetch("/api/github/repositories", { cache: "no-store" });
        const repoResult = await repoResponse.json() as { repositories?: Repository[]; error?: string };
        if (!repoResponse.ok) throw new Error(repoResult.error ?? "GitHub repositories could not be loaded.");
        setRepositories(repoResult.repositories ?? []);
      } else {
        setRepositories([]);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Integration status could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function toggleRepository(repositoryId: number) {
    setRepositories((current) => current.map((repository) => repository.id === repositoryId
      ? { ...repository, enabled: !repository.enabled }
      : repository));
  }

  function toggleCapability(repositoryId: number, capability: string) {
    setRepositories((current) => current.map((repository) => {
      if (repository.id !== repositoryId) return repository;
      const hasCapability = repository.capabilities.includes(capability);
      return {
        ...repository,
        capabilities: hasCapability
          ? repository.capabilities.filter((item) => item !== capability)
          : [...repository.capabilities, capability],
      };
    }));
  }

  async function savePermissions() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/github/repositories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grants: repositories.map((repository) => ({
            repository_id: repository.id,
            repository_full_name: repository.full_name,
            enabled: repository.enabled,
            capabilities: repository.capabilities,
          })),
        }),
      });
      const result = await response.json() as { saved?: boolean; error?: string; count?: number };
      if (!response.ok) throw new Error(result.error ?? "Permissions could not be saved.");
      setNotice(`Saved permissions for ${result.count ?? 0} repositories.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Permissions could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function disconnect() {
    if (!window.confirm("Disconnect GitHub and remove the stored authorization from Karacter Hub?")) return;
    setDisconnecting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/github", { method: "DELETE" });
      const result = await response.json() as { disconnected?: boolean; providerRevoked?: boolean; error?: string };
      if (!response.ok) throw new Error(result.error ?? "GitHub could not be disconnected.");
      setConnection({ connected: false });
      setRepositories([]);
      setNotice(result.providerRevoked
        ? "GitHub has been disconnected and its authorization revoked."
        : "The local connection was removed. GitHub authorization revocation could not be confirmed.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "GitHub could not be disconnected.");
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
      <header>
        <p className="text-xs font-semibold tracking-[.2em] text-emerald-700 dark:text-emerald-400">ACCOUNT CONTROL</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Integrations</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Connect services you own, verify access, and explicitly choose which capabilities may be made available to Karacter tools.
        </p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">{notice}</p>}

      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl border border-border bg-muted p-3"><Github className="h-6 w-6" /></div>
            <div>
              <h2 className="text-lg font-semibold">GitHub</h2>
              <p className="mt-1 text-sm text-muted-foreground">User-owned authorization through the Karacter Hub GitHub App.</p>
              {connection?.connected && <p className="mt-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">Connected as @{connection.login}</p>}
            </div>
          </div>
          {loading ? (
            <span className="text-sm text-muted-foreground">Checking connection…</span>
          ) : connection?.connected ? (
            <button onClick={() => void disconnect()} disabled={disconnecting} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50">
              <Unplug className="h-4 w-4" /> {disconnecting ? "Disconnecting…" : "Disconnect"}
            </button>
          ) : (
            <a href="/api/github/connect" className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 dark:bg-emerald-700 dark:hover:bg-emerald-600">
              <Github className="h-4 w-4" /> Connect GitHub
            </a>
          )}
        </div>
        <div className="mt-5 grid gap-3 border-t border-border pt-5 sm:grid-cols-3">
          <div className="flex items-start gap-2"><LockKeyhole className="mt-0.5 h-4 w-4 text-muted-foreground" /><p className="text-xs leading-5 text-muted-foreground">Access tokens are stored encrypted in Supabase Vault and never sent to the browser or model.</p></div>
          <div className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 text-muted-foreground" /><p className="text-xs leading-5 text-muted-foreground">Repository access is verified against your GitHub App installations.</p></div>
          <div className="flex items-start gap-2"><Link2 className="mt-0.5 h-4 w-4 text-muted-foreground" /><p className="text-xs leading-5 text-muted-foreground">A connection alone does not grant an agent permission to perform actions.</p></div>
        </div>
      </section>

      {connection?.connected && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Repository access and capabilities</h2>
              <p className="mt-1 text-sm text-muted-foreground">Enable repositories and select the exact capabilities that may be considered for tool access.</p>
            </div>
            <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
          </div>
          {repositories.length === 0 ? (
            <p className="mt-5 rounded-xl bg-muted p-4 text-sm text-muted-foreground">
              No repositories are available to this GitHub App installation. Install the app on the GitHub account or organization that owns the repositories, then refresh.
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {repositories.map((repository) => (
                <article key={repository.id} className="rounded-xl border border-border p-4">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input type="checkbox" checked={repository.enabled} onChange={() => toggleRepository(repository.id)} className="mt-1 h-4 w-4 accent-emerald-700" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">{repository.full_name}<span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-normal text-muted-foreground">{repository.private ? "Private" : "Public"}</span></span>
                      <span className="mt-1 block text-xs text-muted-foreground">{repository.description || `Default branch: ${repository.default_branch}`}</span>
                    </span>
                  </label>
                  {repository.enabled && (
                    <div className="mt-4 grid gap-2 border-t border-border pt-3 sm:grid-cols-2">
                      {capabilityOptions.map((capability) => (
                        <label key={capability.id} className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                          <input type="checkbox" checked={repository.capabilities.includes(capability.id)} onChange={() => toggleCapability(repository.id, capability.id)} className="h-3.5 w-3.5 accent-emerald-700" />
                          {capability.label}
                        </label>
                      ))}
                    </div>
                  )}
                </article>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">{repositories.filter((repository) => repository.enabled).length} repositories enabled</p>
                <button onClick={() => void savePermissions()} disabled={saving} className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{saving ? "Saving…" : "Save permissions"}</button>
              </div>
            </div>
          )}
        </section>
      )}

      <ProviderConnections />

      <p className="text-xs leading-5 text-muted-foreground">
        Saved capability grants are permission records, not an active agent connection. Karacter will only be able to use a capability after a corresponding server-side tool is implemented and independently checks the user's grant.
      </p>
    </main>
  );
}

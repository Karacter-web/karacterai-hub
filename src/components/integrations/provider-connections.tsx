import { useCallback, useEffect, useState } from "react";
import { Bot, Cloud, Database, Loader2, LockKeyhole, Unplug } from "lucide-react";

type Provider = "openai" | "vercel" | "supabase";
type Connection = {
  connected: boolean;
  login?: string | null;
  connected_at?: string;
  credential_type?: "oauth2" | "api_key";
};

const providers: Array<{
  id: Provider;
  name: string;
  description: string;
  icon: typeof Bot;
  auth: "api_key" | "oauth2";
}> = [
  { id: "openai", name: "OpenAI", description: "Use your own OpenAI API project and billing.", icon: Bot, auth: "api_key" },
  { id: "vercel", name: "Vercel", description: "Connect your Vercel identity through OAuth.", icon: Cloud, auth: "oauth2" },
  { id: "supabase", name: "Supabase", description: "Connect your Supabase account and organization access through OAuth.", icon: Database, auth: "oauth2" },
];

export function ProviderConnections() {
  const [connections, setConnections] = useState<Partial<Record<Provider, Connection>>>({});
  const [apiKey, setApiKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(false);
  const [disconnecting, setDisconnecting] = useState<Provider | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const entries = await Promise.all(providers.map(async ({ id }) => {
        const response = await fetch(`/api/integrations/${id}/status`, { cache: "no-store" });
        const result = await response.json() as { connection?: Connection; error?: string };
        if (!response.ok) throw new Error(result.error ?? `${id} status could not be loaded.`);
        return [id, result.connection ?? { connected: false }] as const;
      }));
      setConnections(Object.fromEntries(entries));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Provider connections could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function saveOpenAIKey() {
    setSavingKey(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/integrations/openai/key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "OpenAI API key could not be saved.");
      setApiKey("");
      setNotice("OpenAI API key validated and stored securely.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "OpenAI API key could not be saved.");
    } finally {
      setSavingKey(false);
    }
  }

  async function disconnect(provider: Provider) {
    if (!window.confirm(`Disconnect ${provider} from this Karacter Hub account?`)) return;
    setDisconnecting(provider);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/integrations/${provider}/disconnect`, { method: "DELETE" });
      const result = await response.json() as { error?: string; providerRevoked?: boolean };
      if (!response.ok) throw new Error(result.error ?? `${provider} could not be disconnected.`);
      setNotice(result.providerRevoked
        ? `${provider} disconnected and provider authorization revoked.`
        : `${provider} disconnected locally. Check the provider dashboard to revoke any remaining authorization or API key.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : `${provider} could not be disconnected.`);
    } finally {
      setDisconnecting(null);
    }
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Developer and AI providers</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Each connection belongs to your Karacter Hub account. Provider credentials remain server-side and are never returned to your browser.
        </p>
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-border bg-muted p-3 text-sm">{notice}</p>}
      <div className="grid gap-4">
        {providers.map((provider) => {
          const Icon = provider.icon;
          const connection = connections[provider.id];
          return (
            <article key={provider.id} className="rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="rounded-xl border border-border bg-muted p-3"><Icon className="h-5 w-5" /></div>
                  <div className="min-w-0">
                    <h3 className="font-semibold">{provider.name}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">{provider.description}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {loading ? "Checking connection…" : connection?.connected
                        ? `Connected · ${connection.login ?? (provider.auth === "api_key" ? "API key" : "External account")}`
                        : "Not connected"}
                    </p>
                  </div>
                </div>
                {connection?.connected ? (
                  <button onClick={() => void disconnect(provider.id)} disabled={disconnecting === provider.id}
                    className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50">
                    {disconnecting === provider.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unplug className="h-4 w-4" />}
                    Disconnect
                  </button>
                ) : provider.auth === "oauth2" ? (
                  <a href={`/api/integrations/${provider.id}/connect`}
                    className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 dark:bg-emerald-700 dark:hover:bg-emerald-600">
                    Connect {provider.name}
                  </a>
                ) : null}
              </div>
              {provider.id === "openai" && !connection?.connected && (
                <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row">
                  <input
                    type="password"
                    autoComplete="off"
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder="Paste your OpenAI API key"
                    aria-label="OpenAI API key"
                    className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                  />
                  <button onClick={() => void saveOpenAIKey()} disabled={savingKey || !apiKey.trim()}
                    className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50 dark:bg-emerald-700 dark:hover:bg-emerald-600">
                    {savingKey ? "Validating…" : "Validate and connect"}
                  </button>
                </div>
              )}
              {provider.id === "openai" && (
                <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                  <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  OpenAI uses a user-provided API key, not general-purpose OAuth. The key is checked server-side and stored in Supabase Vault.
                </p>
              )}
            </article>
          );
        })}
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        A connected account does not automatically authorize AI agents to act. Provider-specific tools and resource permissions must separately enforce the user's approved capabilities.
      </p>
    </section>
  );
}

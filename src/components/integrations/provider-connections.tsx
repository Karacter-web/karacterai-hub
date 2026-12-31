import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, ShieldCheck, Unplug } from "lucide-react";

type Provider = "openai" | "vercel" | "supabase" | "apify" | "firecrawl" | "clerk" | "resend";
type ManagedProvider = "apify" | "firecrawl" | "clerk" | "resend";
type Connection = {
  connected: boolean;
  login?: string | null;
  connected_at?: string;
  credential_type?: "oauth2" | "api_key";
};
type Resource = {
  id: string;
  name: string;
  capabilities: string[];
  enabled: boolean;
  grantedCapabilities: string[];
};

const providers: Array<{
  id: Provider;
  name: string;
  description: string;
  auth: "api_key" | "oauth2";
  credentialLabel?: string;
  placeholder?: string;
  note?: string;
  logo: string;
}> = [
  { id: "openai", name: "OpenAI", description: "Use your own OpenAI API project and billing.", auth: "api_key", credentialLabel: "API key", placeholder: "Paste your OpenAI API key", note: "OpenAI API keys are project credentials, not general-purpose OAuth scopes. Karacter Hub applies its own server-side capability controls.", logo: "https://openai.com/favicon.ico" },
  { id: "vercel", name: "Vercel", description: "Connect your Vercel identity through OAuth.", auth: "oauth2", logo: "/brand-logos/vercel.svg" },
  { id: "supabase", name: "Supabase", description: "Connect your Supabase account and organization access through OAuth.", auth: "oauth2", logo: "/brand-logos/supabase.svg" },
  { id: "apify", name: "Apify", description: "Discover your Actors and approve which ones may be run through Karacter Hub.", auth: "api_key", credentialLabel: "API token", placeholder: "Paste your Apify API token", logo: "https://apify.com/img/brand/apify-logo.svg?download=1" },
  { id: "firecrawl", name: "Firecrawl", description: "Connect your Firecrawl team for web search, scraping, crawling and URL mapping.", auth: "api_key", credentialLabel: "API key", placeholder: "Paste your Firecrawl API key", logo: "https://firecrawl.dev/logo.svg" },
  { id: "clerk", name: "Clerk", description: "Connect a Clerk instance for approved instance, user and organization reads.", auth: "api_key", credentialLabel: "Secret key", placeholder: "Paste your Clerk Secret key", note: "Clerk secret keys are instance-scoped. Use a restricted key where possible and grant only the read capabilities required.", logo: "/brand-logos/clerk.svg" },
  { id: "resend", name: "Resend", description: "Connect email domains and control domain reads and email sending.", auth: "api_key", credentialLabel: "API key", placeholder: "Paste your Resend API key", note: "Current account/domain discovery requires a Full Access key. Resend Sending Access keys cannot read domains; OAuth or a safe send-only validation flow is a separate follow-up.", logo: "/brand-logos/resend.svg" },
];

const managedProviders: ManagedProvider[] = ["apify", "firecrawl", "clerk", "resend"];
const capabilityLabels: Record<string, string> = {
  "actors:read": "Read Actors",
  "actors:run": "Run this Actor",
  "scrape:run": "Scrape URLs",
  "crawl:run": "Crawl websites",
  "search:run": "Search the web",
  "map:run": "Map website URLs",
  "instance:read": "Read instance settings",
  "users:read": "Read users",
  "organizations:read": "Read organizations",
  "domains:read": "Read sending domains",
  "emails:send": "Send emails",
};

function isManagedProvider(provider: Provider): provider is ManagedProvider {
  return managedProviders.includes(provider as ManagedProvider);
}

export function ProviderConnections() {
  const [connections, setConnections] = useState<Partial<Record<Provider, Connection>>>({});
  const [resources, setResources] = useState<Partial<Record<ManagedProvider, Resource[]>>>({});
  const [apiKeys, setApiKeys] = useState<Partial<Record<Provider, string>>>({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<Provider | null>(null);
  const [savingGrants, setSavingGrants] = useState<ManagedProvider | null>(null);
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
      const nextConnections = Object.fromEntries(entries) as Partial<Record<Provider, Connection>>;
      setConnections(nextConnections);

      const managedEntries = await Promise.all(managedProviders.map(async (id) => {
        if (!nextConnections[id]?.connected) return [id, []] as const;
        const response = await fetch(`/api/integrations/${id}/resources`, { cache: "no-store" });
        const result = await response.json() as { resources?: Resource[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? `${id} resources could not be loaded.`);
        return [id, result.resources ?? []] as const;
      }));
      setResources(Object.fromEntries(managedEntries) as Partial<Record<ManagedProvider, Resource[]>>);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Provider connections could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function connectWithKey(provider: Provider) {
    const apiKey = apiKeys[provider]?.trim() ?? "";
    if (!apiKey) return;
    setSavingKey(provider);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/integrations/${provider}/key`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? `${provider} credential could not be validated.`);
      setApiKeys((current) => ({ ...current, [provider]: "" }));
      setNotice(`${provider} credential validated and stored securely.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : `${provider} credential could not be saved.`);
    } finally {
      setSavingKey(null);
    }
  }

  function toggleResource(provider: ManagedProvider, resourceId: string, enabled: boolean) {
    setResources((current) => ({
      ...current,
      [provider]: (current[provider] ?? []).map((resource) => resource.id === resourceId
        ? { ...resource, enabled, grantedCapabilities: enabled ? resource.grantedCapabilities : [] }
        : resource),
    }));
  }

  function toggleCapability(provider: ManagedProvider, resourceId: string, capability: string, enabled: boolean) {
    setResources((current) => ({
      ...current,
      [provider]: (current[provider] ?? []).map((resource) => {
        if (resource.id !== resourceId) return resource;
        const capabilities = enabled
          ? [...new Set([...resource.grantedCapabilities, capability])]
          : resource.grantedCapabilities.filter((item) => item !== capability);
        return { ...resource, enabled: enabled || resource.enabled, grantedCapabilities: capabilities };
      }),
    }));
  }

  async function savePermissions(provider: ManagedProvider) {
    setSavingGrants(provider);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/integrations/${provider}/grants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grants: (resources[provider] ?? []).map((resource) => ({
            resource_id: resource.id,
            enabled: resource.enabled,
            capabilities: resource.grantedCapabilities,
          })),
        }),
      });
      const result = await response.json() as { error?: string; enabledResources?: number };
      if (!response.ok) throw new Error(result.error ?? "Provider permissions could not be saved.");
      setNotice(`Saved ${result.enabledResources ?? 0} approved ${provider} resource(s).`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Provider permissions could not be saved.");
    } finally {
      setSavingGrants(null);
    }
  }

  async function disconnect(provider: Provider) {
    if (!window.confirm(`Disconnect ${provider} from this Karacter Hub account and remove its stored credential?`)) return;
    setDisconnecting(provider);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/integrations/${provider}/disconnect`, { method: "DELETE" });
      const result = await response.json() as { error?: string; providerRevoked?: boolean };
      if (!response.ok) throw new Error(result.error ?? `${provider} could not be disconnected.`);
      setNotice(result.providerRevoked
        ? `${provider} disconnected and provider authorization revoked.`
        : `${provider} disconnected locally. Revoke any remaining API key or authorization in the provider dashboard.`);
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
        <h2 className="text-xl font-semibold">External provider connections</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Each connection belongs to your Karacter Hub account. Credentials stay server-side in Supabase Vault. Provider permissions and Karacter Hub resource grants are separate controls.
        </p>
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-border bg-muted p-3 text-sm">{notice}</p>}
      <div className="grid gap-4">
        {providers.map((provider) => {
          const connection = connections[provider.id];
          const managedProvider = isManagedProvider(provider.id) ? provider.id : null;
          const providerResources = managedProvider ? resources[managedProvider] ?? [] : [];
          return (
            <article key={provider.id} className="rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-white p-2"><img src={provider.logo} alt={`${provider.name} logo`} loading="lazy" decoding="async" className="h-full w-full object-contain" /></div>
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

              {provider.auth === "api_key" && !connection?.connected && (
                <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row">
                  <input
                    type="password"
                    autoComplete="off"
                    value={apiKeys[provider.id] ?? ""}
                    onChange={(event) => setApiKeys((current) => ({ ...current, [provider.id]: event.target.value }))}
                    placeholder={provider.placeholder}
                    aria-label={`${provider.name} ${provider.credentialLabel}`}
                    className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                  />
                  <button onClick={() => void connectWithKey(provider.id)} disabled={savingKey === provider.id || !(apiKeys[provider.id] ?? "").trim()}
                    className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50 dark:bg-emerald-700 dark:hover:bg-emerald-600">
                    {savingKey === provider.id ? "Validating…" : "Validate and connect"}
                  </button>
                </div>
              )}

              {provider.note && <p className="mt-3 text-xs leading-5 text-muted-foreground">{provider.note}</p>}

              {connection?.connected && managedProvider && (
                <div className="mt-5 border-t border-border pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold">Resource permissions</h4>
                      <p className="mt-1 text-xs text-muted-foreground">Select resources and the exact capabilities Karacter Hub may use. Nothing is granted by connection alone.</p>
                    </div>
                    <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted disabled:opacity-50">
                      <RefreshCw className="h-3.5 w-3.5" /> Refresh
                    </button>
                  </div>
                  {providerResources.length === 0 ? (
                    <p className="mt-3 rounded-xl bg-muted p-3 text-xs text-muted-foreground">No resources were returned for this connection. Check the provider key permissions and refresh.</p>
                  ) : (
                    <div className="mt-4 space-y-3">
                      {providerResources.map((resource) => (
                        <div key={resource.id} className="rounded-xl border border-border p-3">
                          <label className="flex cursor-pointer items-start gap-2 text-sm font-medium">
                            <input type="checkbox" checked={resource.enabled} onChange={(event) => toggleResource(managedProvider, resource.id, event.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-700" />
                            <span className="min-w-0">{resource.name}<span className="mt-0.5 block break-all font-mono text-[10px] font-normal text-muted-foreground">{resource.id}</span></span>
                          </label>
                          {resource.enabled && (
                            <div className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-2">
                              {resource.capabilities.map((capability) => (
                                <label key={capability} className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                                  <input type="checkbox" checked={resource.grantedCapabilities.includes(capability)} onChange={(event) => toggleCapability(managedProvider, resource.id, capability, event.target.checked)} className="h-3.5 w-3.5 accent-emerald-700" />
                                  {capabilityLabels[capability] ?? capability}
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4" /> {providerResources.filter((resource) => resource.enabled).length} resources selected</p>
                        <button onClick={() => void savePermissions(managedProvider)} disabled={savingGrants === managedProvider}
                          className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
                          {savingGrants === provider.id ? "Saving…" : "Save permissions"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        The permission gateway checks the authenticated user, connected provider, selected resource and capability before an action is executed. Email sending additionally requires explicit confirmation. Credentials are never returned to the browser or model.
      </p>
    </section>
  );
}

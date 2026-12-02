import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  Database,
  ExternalLink,
  KeyRound,
  LockKeyhole,
  Plug,
  RefreshCw,
  ShieldCheck,
  Workflow,
} from "lucide-react";

import { AdminPageHeading } from "@/components/karacter/admin/admin-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import type { ConnectInventory, ConnectIntegration, ConnectStatus } from "@/lib/connect-inventory";

type ConnectVerificationView = {
  integrationId: string;
  status: "verified" | "failed" | "not_configured" | "error";
  message: string;
  checkedAt?: string;
};

export const Route = createFileRoute("/_authenticated/admin/connect")({
  head: () => ({
    meta: [
      { title: "Connect | Karacter Hub Admin" },
      {
        name: "description",
        content: "Discover existing Karacter Hub integrations and configuration status.",
      },
    ],
  }),
  component: AdminConnectPage,
});

async function fetchConnectInventory(): Promise<ConnectInventory> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session?.access_token) {
    throw new Error("Your admin session has expired. Sign in again.");
  }

  const response = await fetch("/api/admin/connect", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${sessionData.session.access_token}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    if (response.status === 403) throw new Error("Administrator access is required.");
    if (response.status === 401) throw new Error("Your admin session has expired. Sign in again.");
    throw new Error("The integration inventory could not be loaded.");
  }

  return response.json() as Promise<ConnectInventory>;
}

function statusLabel(status: ConnectStatus): string {
  switch (status) {
    case "configured":
      return "Configured";
    case "missing":
      return "Missing";
    case "managed_externally":
      return "Managed externally";
    case "available":
      return "Available";
    case "implemented":
      return "Implemented";
    case "not_detected":
      return "Not detected";
  }
}

function statusVariant(status: ConnectStatus): "default" | "secondary" | "outline" | "destructive" {
  if (status === "configured") return "default";
  if (status === "missing") return "destructive";
  if (status === "implemented" || status === "available" || status === "managed_externally") {
    return "secondary";
  }
  return "outline";
}

function statusIcon(status: ConnectStatus) {
  if (status === "configured" || status === "implemented") return CheckCircle2;
  if (status === "missing") return CircleAlert;
  if (status === "not_detected") return CircleDashed;
  return ShieldCheck;
}

function integrationIcon(integration: ConnectIntegration) {
  if (integration.id.includes("supabase")) return Database;
  if (integration.id.includes("oauth")) return ShieldCheck;
  if (integration.id === "hcaptcha" || integration.id === "1password") return LockKeyhole;
  if (integration.id === "lovable-ai-gateway") return KeyRound;
  if (integration.id === "n8n") return Workflow;
  return Plug;
}

function IntegrationCard({ integration }: { integration: ConnectIntegration }) {
  const Icon = integrationIcon(integration);
  const StatusIcon = statusIcon(integration.status);

  return (
    <Card className="h-full">
      <CardHeader className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-muted">
            <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
          </div>
          <Badge variant={statusVariant(integration.status)}>
            <StatusIcon className="mr-1 size-3" aria-hidden="true" />
            {statusLabel(integration.status)}
          </Badge>
        </div>
        <div className="space-y-1">
          <CardTitle className="text-base">{integration.name}</CardTitle>
          <CardDescription>{integration.summary}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1 text-sm">
          <p className="font-medium text-foreground">{integration.connectionType}</p>
          <p className="text-muted-foreground">{integration.configurationSource}</p>
        </div>
        <p className="text-sm leading-6 text-muted-foreground">{integration.detail}</p>
        {integration.credentialLabel && (
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Credential:</span> {integration.credentialLabel}
          </div>
        )}
        {integration.manageUrl && (
          <Button asChild variant="outline" size="sm">
            <a href={integration.manageUrl} target="_blank" rel="noreferrer">
              Manage externally <ExternalLink className="ml-2 size-3.5" aria-hidden="true" />
            </a>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function AdminConnectPage() {
  const inventoryQuery = useQuery({
    queryKey: ["karacter-admin-connect-inventory"],
    queryFn: fetchConnectInventory,
    staleTime: 30_000,
  });

  const integrations = inventoryQuery.data?.integrations ?? [];
  const detected = integrations.filter((item) => item.status !== "not_detected");
  const notDetected = integrations.filter((item) => item.status === "not_detected");
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verificationResults, setVerificationResults] = useState<Record<string, ConnectVerificationView>>({});

  async function verifyIntegration(integrationId: "supabase-database" | "n8n") {
    setVerifyingId(integrationId);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session?.access_token) {
        throw new Error("Your admin session has expired. Sign in again.");
      }

      const response = await fetch("/api/admin/connect", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({ integrationId }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(typeof payload?.error === "string" ? payload.error : "Live verification failed.");
      }
      setVerificationResults((previous) => ({ ...previous, [integrationId]: payload as ConnectVerificationView }));
    } catch (error) {
      setVerificationResults((previous) => ({
        ...previous,
        [integrationId]: {
          integrationId,
          status: "error",
          message: error instanceof Error ? error.message : "Live verification failed.",
        },
      }));
    } finally {
      setVerifyingId(null);
    }
  }

  return (
    <div className="admin-page">
      <AdminPageHeading
        eyebrow="INTEGRATIONS"
        title="Connect"
        description="Discover existing services and see where their configuration is managed."
        action={(
          <Button
            variant="outline"
            className="admin-heading-action"
            onClick={() => void inventoryQuery.refetch()}
            disabled={inventoryQuery.isFetching}
          >
            <RefreshCw className={inventoryQuery.isFetching ? "mr-2 size-4 animate-spin" : "mr-2 size-4"} aria-hidden="true" />
            Refresh inventory
          </Button>
        )}
      />



      <section className="space-y-3" aria-labelledby="connect-live-checks">
        <div>
          <h2 id="connect-live-checks" className="text-lg font-semibold">Live connection checks</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            These checks make an authenticated request to the service. A configured environment
            variable alone is not treated as a verified connection.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {([
            { id: "supabase-database", label: "Verify Supabase" },
            { id: "n8n", label: "Verify n8n" },
          ] as const).map(({ id, label }) => {
            const verification = verificationResults[id];
            return (
              <Card key={id}>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">{label}</CardTitle>
                  <CardDescription>
                    {id === "supabase-database"
                      ? "Runs a user-scoped query against the connected project."
                      : "Authenticates against the n8n workflow API using server-side credentials."}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={verifyingId !== null}
                    onClick={() => void verifyIntegration(id)}
                  >
                    <RefreshCw className={verifyingId === id ? "mr-2 size-4 animate-spin" : "mr-2 size-4"} aria-hidden="true" />
                    {verifyingId === id ? "Checking…" : "Verify connection"}
                  </Button>
                  {verification && (
                    <div className="text-sm" role="status">
                      <Badge variant={verification.status === "verified" ? "default" : verification.status === "failed" || verification.status === "error" ? "destructive" : "secondary"}>
                        {verification.status === "verified"
                          ? "Verified"
                          : verification.status === "not_configured"
                            ? "Not configured"
                            : verification.status === "error"
                              ? "Check error"
                              : "Failed"}
                      </Badge>
                      <p className="mt-2 text-muted-foreground">{verification.message}</p>
                      {verification.checkedAt && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Checked {new Date(verification.checkedAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <div className="rounded-lg border bg-muted/30 p-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-medium">Read-only discovery</p>
            <p className="text-sm leading-6 text-muted-foreground">
              This first release reports integration metadata and whether selected server environment
              variables are present. It never returns secret values, reads decrypted Vault secrets,
              or changes provider settings. OAuth providers are identified separately from API-key
              connections.
            </p>
            {inventoryQuery.data && (
              <p className="text-xs text-muted-foreground">
                Runtime environment: {inventoryQuery.data.environment} · Source: server runtime
                {inventoryQuery.data.supabaseTarget && <> · Supabase target: {inventoryQuery.data.supabaseTarget}</>}
              </p>
            )}
          </div>
        </div>
      </div>

      {inventoryQuery.isPending && (
        <div className="rounded-lg border p-6 text-sm text-muted-foreground" role="status">
          Discovering current integrations…
        </div>
      )}

      {inventoryQuery.isError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4" role="alert">
          <p className="font-medium">Integration inventory unavailable</p>
          <p className="mt-1 text-sm text-muted-foreground">{inventoryQuery.error.message}</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => void inventoryQuery.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {inventoryQuery.data && (
        <>
          <section className="space-y-3" aria-labelledby="connect-detected">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="connect-detected" className="text-lg font-semibold">Existing integrations</h2>
              <Badge variant="outline">{detected.length} discovered</Badge>
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {detected.map((integration) => (
                <IntegrationCard key={integration.id} integration={integration} />
              ))}
            </div>
          </section>

          <section className="space-y-3" aria-labelledby="connect-not-detected">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="connect-not-detected" className="text-lg font-semibold">Not yet integrated</h2>
              <Badge variant="outline">{notDetected.length} not detected</Badge>
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {notDetected.map((integration) => (
                <IntegrationCard key={integration.id} integration={integration} />
              ))}
            </div>
          </section>

          <div className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>
              This is an initial inventory, not a live OAuth connection manager. Supabase Auth
              provider settings and deployment dashboards are managed externally; their secret values
              are intentionally not accessible from this page. The next implementation phase can add
              authorized OAuth handshakes and provider-specific connection workflows.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

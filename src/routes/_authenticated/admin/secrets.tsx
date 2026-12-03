import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { KeyRound, LockKeyhole, RotateCw, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { AdminPageHeading } from "@/components/karacter/admin/admin-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";

type CredentialGrant = { id: string; vault_secret_id: string; agent_id: string; purpose: string; enabled: boolean };

type VaultSecretMetadata = {
  id: string;
  name: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
};

const secretsQueryKey = ["karacter-admin-vault-secrets"];
const grantsQueryKey = ["karacter-admin-ai-credential-grants"];

export const Route = createFileRoute("/_authenticated/admin/secrets")({
  head: () => ({
    meta: [
      { title: "Secrets | Karacter Hub Admin" },
      {
        name: "description",
        content: "Store and manage encrypted Supabase Vault secrets.",
      },
    ],
  }),
  component: AdminSecretsPage,
});

async function adminRequest(path: string, init?: RequestInit): Promise<Response> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error("Your admin session has expired. Sign in again.");
  }

  return fetch(path, {
    ...init,
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
      Accept: "application/json",
      ...init?.headers,
    },
    cache: "no-store",
  });
}

async function loadCredentialGrants(): Promise<CredentialGrant[]> {
  const response = await adminRequest("/api/admin/platform?resource=credential-grants");
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "Credential grants could not be loaded.");
  return payload.grants as CredentialGrant[];
}

async function loadVaultSecrets(): Promise<VaultSecretMetadata[]> {
  const response = await adminRequest("/api/admin/secrets");
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      typeof payload?.error === "string" ? payload.error : "Vault secrets could not be loaded.",
    );
  }

  return payload.secrets as VaultSecretMetadata[];
}

function AdminSecretsPage() {
  const queryClient = useQueryClient();
  const secretsQuery = useQuery({
    queryKey: secretsQueryKey,
    queryFn: loadVaultSecrets,
    staleTime: 30_000,
  });
  const grantsQuery = useQuery({
    queryKey: grantsQueryKey,
    queryFn: loadCredentialGrants,
    staleTime: 15_000,
  });
  const [name, setName] = useState("");
  const [secret, setSecret] = useState("");
  const [description, setDescription] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editSecret, setEditSecret] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [itemError, setItemError] = useState("");
  const [itemBusy, setItemBusy] = useState(false);
  const [savedSecretId, setSavedSecretId] = useState("");
  const [grantAgent, setGrantAgent] = useState("guardian");
  const [grantPurpose, setGrantPurpose] = useState("llm.generate");
  const [grantBusy, setGrantBusy] = useState(false);
  const [grantError, setGrantError] = useState("");

  async function saveSecret(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setSaveError("");
    setSaveSuccess(false);

    try {
      const response = await adminRequest("/api/admin/secrets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, secret, description }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          typeof payload?.error === "string" ? payload.error : "Vault could not save this secret.",
        );
      }

      setSavedSecretId(typeof payload?.id === "string" ? payload.id : "");
      setName("");
      setSecret("");
      setDescription("");
      setSaveSuccess(true);
      await queryClient.invalidateQueries({ queryKey: secretsQueryKey });
    } catch (error) {
      setSecret("");
      setSaveError(error instanceof Error ? error.message : "Vault could not save this secret.");
    } finally {
      setIsSaving(false);
    }
  }

  async function grantSecret(secretId: string) {
    setGrantBusy(true); setGrantError("");
    try {
      const response = await adminRequest("/api/admin/platform", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "grant-credential", vaultSecretId: secretId, agentId: grantAgent, purpose: grantPurpose }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "Credential grant failed.");
      await queryClient.invalidateQueries({ queryKey: grantsQueryKey });
    } catch (error) {
      setGrantError(error instanceof Error ? error.message : "Credential grant failed.");
    } finally { setGrantBusy(false); }
  }

  async function revokeGrant(id: string) {
    setGrantBusy(true); setGrantError("");
    try {
      const response = await adminRequest("/api/admin/platform", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke-credential", id }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "Credential revocation failed.");
      await queryClient.invalidateQueries({ queryKey: grantsQueryKey });
    } catch (error) {
      setGrantError(error instanceof Error ? error.message : "Credential revocation failed.");
    } finally { setGrantBusy(false); }
  }

  async function rotateSecret(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    setItemBusy(true);
    setItemError("");
    try {
      const response = await adminRequest("/api/admin/secrets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, name: editName, secret: editSecret, description: editDescription }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "Secret rotation failed.");
      setEditingId(null);
      setEditSecret("");
      setEditName("");
      setEditDescription("");
      await queryClient.invalidateQueries({ queryKey: secretsQueryKey });
    } catch (error) {
      setEditSecret("");
      setItemError(error instanceof Error ? error.message : "Secret rotation failed.");
    } finally {
      setItemBusy(false);
    }
  }

  async function deleteSecret(id: string) {
    if (!window.confirm("Delete this secret permanently? Services using it may stop working.")) return;
    setItemBusy(true);
    setItemError("");
    try {
      const response = await adminRequest("/api/admin/secrets", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "Secret deletion failed.");
      await queryClient.invalidateQueries({ queryKey: secretsQueryKey });
    } catch (error) {
      setItemError(error instanceof Error ? error.message : "Secret deletion failed.");
    } finally {
      setItemBusy(false);
    }
  }

  return (
    <div className="admin-page">
      <AdminPageHeading
        eyebrow="SERVER RUNTIME"
        title="Secrets"
        description="Save server-side credentials to the encrypted Vault in your connected Supabase project."
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <KeyRound className="size-5 text-muted-foreground" aria-hidden="true" />
              <CardTitle className="text-base">Add a secret</CardTitle>
            </div>
            <CardDescription>
              The secret is sent over HTTPS directly to the server and stored through Supabase
              Vault. It will not be shown again in this interface. Names and descriptions are
              visible metadata, so do not put credentials in those fields.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={(event) => void saveSecret(event)}>
              <div className="space-y-2">
                <Label htmlFor="vault-secret-name">Name</Label>
                <Input
                  id="vault-secret-name"
                  value={name}
                  onChange={(event) => setName(event.currentTarget.value)}
                  maxLength={100}
                  autoComplete="off"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="vault-secret-value">Secret value</Label>
                <Input
                  id="vault-secret-value"
                  type="password"
                  value={secret}
                  onChange={(event) => setSecret(event.currentTarget.value)}
                  maxLength={8192}
                  autoComplete="new-password"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="vault-secret-description">Description (optional)</Label>
                <Textarea
                  id="vault-secret-description"
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                  maxLength={500}
                  rows={3}
                />
              </div>
              {saveError && (
                <p className="text-sm text-destructive" role="alert">
                  {saveError}
                </p>
              )}
              {saveSuccess && (
                <div className="space-y-1 text-sm" role="status">
                  <p className="text-foreground">Secret saved to Supabase Vault. Its value has been cleared from this form.</p>
                  {savedSecretId && <p className="break-all text-xs text-muted-foreground">Vault secret ID: {savedSecretId}</p>}
                </div>
              )}
              <Button type="submit" disabled={isSaving}>
                {isSaving ? "Saving…" : "Save encrypted secret"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <section className="space-y-3" aria-labelledby="vault-secret-list-title">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="vault-secret-list-title" className="text-lg font-semibold">
                Stored secrets
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Only labels and timestamps are listed; secret values are never fetched.
              </p>
            </div>
            {secretsQuery.data && (
              <Badge variant="outline">{secretsQuery.data.length} stored</Badge>
            )}
          </div>

          {secretsQuery.isPending && (
            <div className="rounded-lg border p-5 text-sm text-muted-foreground" role="status">
              Loading Vault metadata…
            </div>
          )}
          {secretsQuery.isError && (
            <div
              className="rounded-lg border border-destructive/40 bg-destructive/5 p-4"
              role="alert"
            >
              <p className="text-sm text-destructive">{secretsQuery.error.message}</p>
              <Button
                className="mt-3"
                variant="outline"
                size="sm"
                onClick={() => void secretsQuery.refetch()}
              >
                Try again
              </Button>
            </div>
          )}
          {itemError && <p className="text-sm text-destructive" role="alert">{itemError}</p>}\n          {grantError && <p className="text-sm text-destructive" role="alert">{grantError}</p>}
          {secretsQuery.data?.length === 0 && (
            <div className="rounded-lg border p-5 text-sm text-muted-foreground">
              No secrets have been added to Vault through this interface.
            </div>
          )}
          {secretsQuery.data && secretsQuery.data.length > 0 && (
            <div className="space-y-3">
              {secretsQuery.data.map((item) => (
                <Card key={item.id}>
                  <CardContent className="flex items-start gap-3 p-4">
                    <LockKeyhole
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="break-all font-medium">{item.name || "Unnamed secret"}</p>
                      {item.description && <p className="mt-1 break-words text-sm text-muted-foreground">{item.description}</p>}
                      <p className="mt-2 text-xs text-muted-foreground">Added {new Date(item.created_at).toLocaleString()}</p>
                      <div className="mt-4 space-y-2 border-t pt-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Agent access grants</p>
                        {(grantsQuery.data ?? []).filter((grant) => grant.vault_secret_id === item.id && grant.enabled).map((grant) => (
                          <div key={grant.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span>{grant.agent_id} · {grant.purpose}</span>
                            <Button type="button" size="sm" variant="ghost" disabled={grantBusy} onClick={() => void revokeGrant(grant.id)}>Revoke</Button>
                          </div>
                        ))}
                        <div className="flex flex-wrap gap-2">
                          <select aria-label="Agent receiving credential access" className="h-9 rounded-md border bg-background px-2 text-sm" value={grantAgent} onChange={(event) => setGrantAgent(event.currentTarget.value)}>
                            <option value="guardian">Guardian</option><option value="coding">Coding</option><option value="research">Research</option><option value="executor">Executor</option><option value="media">Media</option>
                          </select>
                          <Input aria-label="Credential purpose" className="h-9 min-w-0 flex-1" value={grantPurpose} onChange={(event) => setGrantPurpose(event.currentTarget.value)} maxLength={100} />
                          <Button type="button" size="sm" variant="outline" disabled={grantBusy || grantPurpose.trim().length < 2} onClick={() => void grantSecret(item.id)}>{grantBusy ? "Saving…" : "Grant access"}</Button>
                        </div>
                      </div>
                      {editingId === item.id ? (
                        <form className="mt-4 space-y-3" onSubmit={(event) => void rotateSecret(event, item.id)}>
                          <Input aria-label="Updated secret name" value={editName} onChange={(event) => setEditName(event.currentTarget.value)} maxLength={100} required />
                          <Input aria-label="New secret value" type="password" value={editSecret} onChange={(event) => setEditSecret(event.currentTarget.value)} maxLength={8192} autoComplete="new-password" required />
                          <Textarea aria-label="Updated description" value={editDescription} onChange={(event) => setEditDescription(event.currentTarget.value)} maxLength={500} rows={2} />
                          <div className="flex gap-2">
                            <Button type="submit" size="sm" disabled={itemBusy}>{itemBusy ? "Saving…" : "Rotate secret"}</Button>
                            <Button type="button" size="sm" variant="outline" onClick={() => { setEditingId(null); setEditSecret(""); }} disabled={itemBusy}>Cancel</Button>
                          </div>
                        </form>
                      ) : (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button type="button" size="sm" variant="outline" disabled={itemBusy} onClick={() => { setEditingId(item.id); setEditName(item.name ?? ""); setEditDescription(item.description ?? ""); setEditSecret(""); setItemError(""); }}>
                            <RotateCw className="mr-2 size-3.5" aria-hidden="true" /> Rotate
                          </Button>
                          <Button type="button" size="sm" variant="outline" disabled={itemBusy} onClick={() => void deleteSecret(item.id)}>
                            <Trash2 className="mr-2 size-3.5" aria-hidden="true" /> Delete
                          </Button>
                        </div>
                      )}
                    </div>
                    <Badge variant="secondary">Encrypted</Badge>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="rounded-lg border bg-muted/30 p-4 text-sm leading-6 text-muted-foreground">
        Vault encrypts secret values at rest in the remote project, but names and descriptions are
        not encrypted. This page deliberately cannot retrieve or reveal saved values; runtime code
        should fetch a secret only on the server for a narrowly scoped operation.
      </div>
    </div>
  );
}

import { createClient } from "@supabase/supabase-js";

import {
  getManagedProviderApiKey,
  getProviderConnection,
} from "@/lib/integrations/providers.server";
import {
  getProviderAdapter,
  type ManagedProvider,
  type ProviderExecution,
  type ProviderResource,
} from "@/lib/integrations/provider-adapters.server";

export type ProviderGrant = {
  resource_id: string;
  resource_name: string;
  capabilities: string[];
  enabled: boolean;
};

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

function serviceClient() {
  return createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  }).schema("integrations");
}

export async function listProviderGrants(
  userId: string,
  provider: ManagedProvider,
): Promise<ProviderGrant[]> {
  const { data, error } = await serviceClient()
    .from("provider_resource_grants")
    .select("resource_id,resource_name,capabilities,enabled")
    .eq("user_id", userId)
    .eq("provider", provider);
  if (error) throw new Error("Provider permissions could not be loaded.");
  return (data ?? []) as ProviderGrant[];
}

export async function listManagedProviderResources(
  userId: string,
  provider: ManagedProvider,
): Promise<Array<ProviderResource & { enabled: boolean; grantedCapabilities: string[] }>> {
  const connection = await getProviderConnection(userId, provider);
  if (!connection.connected) throw new Error(`Connect your ${provider} account first.`);
  const key = await getManagedProviderApiKey(userId, provider);
  const [resources, grants] = await Promise.all([
    getProviderAdapter(provider).listResources(key),
    listProviderGrants(userId, provider),
  ]);
  const byId = new Map(grants.map((grant) => [grant.resource_id, grant]));
  return resources.map((resource) => {
    const grant = byId.get(resource.id);
    return {
      ...resource,
      enabled: grant?.enabled ?? false,
      grantedCapabilities: grant?.capabilities ?? [],
    };
  });
}

export async function saveProviderGrants(
  userId: string,
  provider: ManagedProvider,
  requested: Array<{ resource_id: string; enabled: boolean; capabilities: string[] }>,
): Promise<number> {
  if (!Array.isArray(requested) || requested.length > 100) {
    throw new Error("A valid list of up to 100 provider resource grants is required.");
  }
  const connection = await getProviderConnection(userId, provider);
  if (!connection.connected) throw new Error(`Connect your ${provider} account first.`);
  const key = await getManagedProviderApiKey(userId, provider);
  const adapter = getProviderAdapter(provider);
  const available = await adapter.listResources(key);
  const availableById = new Map(available.map((resource) => [resource.id, resource]));
  const rows = requested.map((grant) => {
    const resource = availableById.get(grant.resource_id);
    if (!resource) throw new Error("A selected provider resource is not available to this account.");
    const capabilities = [...new Set(grant.capabilities)];
    if (capabilities.length > 20 || capabilities.some((capability) => !resource.capabilities.includes(capability))) {
      throw new Error("A selected capability is not supported for this provider resource.");
    }
    return {
      user_id: userId,
      provider,
      resource_id: resource.id,
      resource_name: resource.name,
      enabled: grant.enabled === true,
      capabilities: grant.enabled === true ? capabilities : [],
      updated_at: new Date().toISOString(),
    };
  });

  const client = serviceClient();
  const { error: disableError } = await client
    .from("provider_resource_grants")
    .update({ enabled: false, capabilities: [], updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("provider", provider);
  if (disableError) throw new Error("Existing provider permissions could not be safely reset.");

  if (rows.length > 0) {
    const { error } = await client
      .from("provider_resource_grants")
      .upsert(rows, { onConflict: "user_id,provider,resource_id" });
    if (error) throw new Error("Provider permissions could not be saved.");
  }
  return rows.filter((row) => row.enabled).length;
}

export async function executeProviderCapability(
  userId: string,
  request: ProviderExecution,
): Promise<unknown> {
  const connection = await getProviderConnection(userId, request.provider);
  if (!connection.connected) throw new Error(`Connect your ${request.provider} account first.`);

  const { data: grant, error } = await serviceClient()
    .from("provider_resource_grants")
    .select("id")
    .eq("user_id", userId)
    .eq("provider", request.provider)
    .eq("resource_id", request.resourceId)
    .eq("enabled", true)
    .contains("capabilities", [request.capability])
    .maybeSingle();
  if (error) throw new Error("Provider permission could not be verified.");
  if (!grant) throw new Error("This account has not approved the requested provider capability.");

  const adapter = getProviderAdapter(request.provider);
  if (!adapter.capabilities.includes(request.capability)) {
    throw new Error("The requested capability is not supported by this provider.");
  }
  const key = await getManagedProviderApiKey(userId, request.provider);

  // Never include credentials or request bodies in audit output.
  console.info("provider.capability.execute", {
    userId,
    provider: request.provider,
    resourceId: request.resourceId,
    capability: request.capability,
    at: new Date().toISOString(),
  });

  return adapter.execute(key, request);
}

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
  const { data, error } = await createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
  ).rpc("integration_list_provider_resource_grants", {
    p_user_id: userId,
    p_provider: provider,
  });
  if (error) throw new Error("Provider permissions could not be loaded.");
  const rows = Array.isArray(data) ? data : [];
  return rows.map((item) => ({
    resource_id: String(item.resource_id),
    resource_name: String(item.resource_name),
    capabilities: Array.isArray(item.capabilities) ? item.capabilities.map(String) : [],
    enabled: item.enabled === true,
  }));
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
  const grants = requested.map((grant) => {
    const resource = availableById.get(grant.resource_id);
    if (!resource) throw new Error("A selected provider resource is not available to this account.");
    const capabilities = [...new Set(grant.capabilities)];
    if (capabilities.length > 20 || capabilities.some((capability) => !resource.capabilities.includes(capability))) {
      throw new Error("A selected capability is not supported for this provider resource.");
    }
    return {
      resource_id: resource.id,
      resource_name: resource.name,
      enabled: grant.enabled === true,
      capabilities: grant.enabled === true ? capabilities : [],
    };
  });
  const { data, error } = await createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
  ).rpc("integration_save_provider_resource_grants", {
    p_user_id: userId,
    p_provider: provider,
    p_grants: grants,
  });
  if (error) throw new Error("Provider permissions could not be saved.");
  return typeof data === "number" ? data : 0;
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

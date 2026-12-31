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

  const { data: authorized, error: authorizationError } = await createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
  ).rpc("integration_authorize_provider_capability", {
    p_user_id: userId,
    p_provider: request.provider,
    p_resource_id: request.resourceId,
    p_capability: request.capability,
  });
  if (authorizationError) throw new Error("Provider permission could not be verified.");
  if (authorized !== true) throw new Error("This account has not approved the requested provider capability.");

  const adapter = getProviderAdapter(request.provider);
  if (!adapter.capabilities.includes(request.capability)) {
    throw new Error("The requested capability is not supported by this provider.");
  }
  const key = await getManagedProviderApiKey(userId, request.provider);
  const requestId = crypto.randomUUID();
  const rpc = createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
  );

  const log = async (status: "started" | "succeeded" | "failed", errorCode: string | null = null) => {
    const { error } = await rpc.rpc("integration_log_provider_action", {
      p_request_id: requestId,
      p_user_id: userId,
      p_provider: request.provider,
      p_resource_id: request.resourceId,
      p_capability: request.capability,
      p_status: status,
      p_error_code: errorCode,
    });
    if (error) console.error("Provider action audit write failed.", { requestId, provider: request.provider, status });
  };

  await log("started");
  try {
    const result = await adapter.execute(key, request);
    await log("succeeded");
    return result;
  } catch (error) {
    const errorCode = error instanceof Error
      ? error.name.slice(0, 64).replace(/[^a-zA-Z0-9_-]/g, "_")
      : "UnknownError";
    await log("failed", errorCode);
    throw error;
  }
}

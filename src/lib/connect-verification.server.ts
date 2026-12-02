import type { SupabaseClient, User } from "@supabase/supabase-js";

import type { KaracterDatabase } from "@/lib/karacter-database";

export type ConnectVerificationId = "supabase-database" | "n8n";

export type ConnectVerificationResult = {
  integrationId: ConnectVerificationId;
  status: "verified" | "failed" | "not_configured";
  message: string;
  checkedAt: string;
};

function result(
  integrationId: ConnectVerificationId,
  status: ConnectVerificationResult["status"],
  message: string,
): ConnectVerificationResult {
  return { integrationId, status, message, checkedAt: new Date().toISOString() };
}

/**
 * Performs real, bounded network checks. Never returns provider credentials or
 * response bodies, and only allows explicitly supported integration IDs.
 */
export async function verifyConnectIntegration(
  integrationId: ConnectVerificationId,
  supabase: SupabaseClient<KaracterDatabase>,
  user: User,
): Promise<ConnectVerificationResult> {
  if (integrationId === "supabase-database") {
    const { error } = await supabase
      .from("profiles")
      .select("user_id")
      .eq("user_id", user.id)
      .limit(1);

    return error
      ? result(integrationId, "failed", "Supabase database query failed. Check the project connection and RLS policies.")
      : result(integrationId, "verified", "Authenticated query to the connected Supabase project succeeded.");
  }

  const baseUrl = process.env["N8N_BASE_URL"]?.trim();
  const apiKey = process.env["N8N_API_KEY"]?.trim();
  if (!baseUrl || !apiKey) {
    return result(integrationId, "not_configured", "Set N8N_BASE_URL and N8N_API_KEY in the server environment to verify n8n.");
  }

  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return result(integrationId, "failed", "N8N_BASE_URL is not a valid URL.");
  }

  if (url.protocol !== "https:" && !(process.env["NODE_ENV"] === "development" && url.hostname === "localhost")) {
    return result(integrationId, "failed", "n8n verification requires HTTPS outside local development.");
  }

  url.pathname = `${url.pathname.replace(/\/$/, "")}/api/v1/workflows`;
  url.search = "?limit=1";

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "X-N8N-API-KEY": apiKey,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });

    if (response.ok) {
      return result(integrationId, "verified", "n8n API authentication and workflow endpoint responded successfully.");
    }
    if (response.status === 401 || response.status === 403) {
      return result(integrationId, "failed", "n8n rejected the configured API credential.");
    }
    return result(integrationId, "failed", `n8n returned HTTP ${response.status} during verification.`);
  } catch {
    return result(integrationId, "failed", "Could not reach the n8n API within the verification timeout.");
  }
}

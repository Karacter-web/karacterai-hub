import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";

import { authenticateRequest } from "@/lib/supabase-auth.server";

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" },
  });
}
function jsonError(status: number, message: string): Response {
  return jsonResponse({ error: message }, status);
}

async function authenticateAdmin(request: Request) {
  const authentication = await authenticateRequest(request);
  if (!authentication.ok) return { response: authentication.response };

  const { data: isAdmin, error } = await authentication.supabase.rpc("is_admin");
  if (error || isAdmin !== true) {
    return { response: jsonError(403, "Administrator access is required.") };
  }

  return { authentication };
}

function createVaultServiceClient() {
  const supabaseUrl = process.env["SUPABASE_URL"];
  const serviceRoleKey = process.env["SUPABASE_SECRET_KEY"] ?? process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!supabaseUrl || !serviceRoleKey) return null;

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { "X-Client-Info": "karacter-admin-vault-api" } },
  });
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 12_000) return null;

  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

function validNameAndSecret(body: Record<string, unknown>) {
  const { name, secret, description } = body;
  return (
    typeof name === "string" &&
    name.trim().length > 0 &&
    name.trim().length <= 100 &&
    typeof secret === "string" &&
    secret.length > 0 &&
    secret.length <= 8192 &&
    (description === undefined ||
      description === null ||
      (typeof description === "string" && description.length <= 500))
  );
}

async function writeAudit(
  service: NonNullable<ReturnType<typeof createVaultServiceClient>>,
  adminUserId: string,
  action: string,
  targetId: string,
) {
  // Audit metadata only: secret values are deliberately never written to logs.
  const { error } = await service.from("admin_audit_logs").insert({
    admin_user_id: adminUserId,
    action,
    target_id: targetId,
    details: { subsystem: "supabase_vault" },
  });
  return !error;
}

export const Route = createFileRoute("/api/admin/secrets")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const access = await authenticateAdmin(request);
        if ("response" in access) return access.response;

        const service = createVaultServiceClient();
        if (!service) return jsonError(503, "Server-side Vault credentials are not configured.");

        const { data, error } = await service.rpc("admin_list_vault_secrets");
        if (error) return jsonError(503, "Vault secrets could not be loaded.");
        return jsonResponse({ secrets: data ?? [] });
      },

      POST: async ({ request }) => {
        const access = await authenticateAdmin(request);
        if ("response" in access) return access.response;

        const body = await readBody(request);
        if (!body || !validNameAndSecret(body)) {
          return jsonError(400, "Provide a valid name and secret within the allowed length.");
        }

        const service = createVaultServiceClient();
        if (!service) return jsonError(503, "Server-side Vault credentials are not configured.");

        const { data, error } = await service.rpc("admin_create_vault_secret", {
          p_name: (body["name"] as string).trim(),
          p_secret: body["secret"] as string,
          p_description:
            typeof body["description"] === "string"
              ? body["description"].trim() || null
              : null,
        });
        if (error || typeof data !== "string") {
          return jsonError(503, "Vault could not save this secret.");
        }

        const audited = await writeAudit(service, access.authentication.user.id, "vault.secret.created", data);
        if (!audited) return jsonError(500, "Secret was saved, but its audit record could not be written. Contact an administrator.");
        return jsonResponse({ id: data });
      },

      PATCH: async ({ request }) => {
        const access = await authenticateAdmin(request);
        if ("response" in access) return access.response;

        const body = await readBody(request);
        if (
          !body ||
          typeof body["id"] !== "string" ||
          !/^[0-9a-f-]{36}$/i.test(body["id"]) ||
          !validNameAndSecret(body)
        ) {
          return jsonError(400, "Provide a valid secret ID, name and replacement value.");
        }

        const service = createVaultServiceClient();
        if (!service) return jsonError(503, "Server-side Vault credentials are not configured.");

        const { error } = await service.rpc("admin_update_vault_secret", {
          p_id: body["id"],
          p_name: (body["name"] as string).trim(),
          p_secret: body["secret"] as string,
          p_description:
            typeof body["description"] === "string"
              ? body["description"].trim() || null
              : null,
        });
        if (error) return jsonError(503, "Vault could not rotate this secret.");

        const audited = await writeAudit(service, access.authentication.user.id, "vault.secret.rotated", body["id"]);
        if (!audited) return jsonError(500, "Secret was rotated, but its audit record could not be written. Contact an administrator.");
        return jsonResponse({ updated: true });
      },

      DELETE: async ({ request }) => {
        const access = await authenticateAdmin(request);
        if ("response" in access) return access.response;

        const body = await readBody(request);
        if (!body || typeof body["id"] !== "string" || !/^[0-9a-f-]{36}$/i.test(body["id"])) {
          return jsonError(400, "Provide a valid secret ID.");
        }

        const service = createVaultServiceClient();
        if (!service) return jsonError(503, "Server-side Vault credentials are not configured.");

        const { error } = await service.rpc("admin_delete_vault_secret", { p_id: body["id"] });
        if (error) return jsonError(503, "Vault could not delete this secret.");

        const audited = await writeAudit(service, access.authentication.user.id, "vault.secret.deleted", body["id"]);
        if (!audited) return jsonError(500, "Secret was deleted, but its audit record could not be written. Contact an administrator.");
        return jsonResponse({ deleted: true });
      },
    },
  },
});

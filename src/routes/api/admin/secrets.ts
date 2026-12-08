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

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const raw = await request.text();
    if (raw.length > 12_000) return null;
    const body: unknown = JSON.parse(raw);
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

/**
 * Vault functions deliberately execute with the authenticated administrator's JWT.
 * Their SECURITY DEFINER bodies independently require auth.uid() and is_admin().
 * Do not replace this user-scoped client with the service-role client: that would
 * remove auth.uid() and cause the database-side authorization guard to reject calls.
 */
export const Route = createFileRoute("/api/admin/secrets")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const access = await authenticateAdmin(request);
        if ("response" in access) return access.response;

        const { data, error } = await access.authentication.supabase.rpc("admin_list_vault_secrets");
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

        const description =
          typeof body["description"] === "string" && body["description"].trim().length > 0
            ? body["description"].trim()
            : undefined;
        const { data, error } = await access.authentication.supabase.rpc("admin_create_vault_secret", {
          p_name: (body["name"] as string).trim(),
          p_secret: body["secret"] as string,
          ...(description ? { p_description: description } : {}),
        });
        if (error || typeof data !== "string") {
          return jsonError(503, "Vault could not save this secret.");
        }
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

        const description =
          typeof body["description"] === "string" && body["description"].trim().length > 0
            ? body["description"].trim()
            : undefined;
        const { error } = await access.authentication.supabase.rpc("admin_update_vault_secret", {
          p_id: body["id"],
          p_name: (body["name"] as string).trim(),
          p_secret: body["secret"] as string,
          ...(description ? { p_description: description } : {}),
        });
        if (error) return jsonError(503, "Vault could not rotate this secret.");
        return jsonResponse({ updated: true });
      },

      DELETE: async ({ request }) => {
        const access = await authenticateAdmin(request);
        if ("response" in access) return access.response;

        const body = await readBody(request);
        if (!body || typeof body["id"] !== "string" || !/^[0-9a-f-]{36}$/i.test(body["id"])) {
          return jsonError(400, "Provide a valid secret ID.");
        }

        const { error } = await access.authentication.supabase.rpc("admin_delete_vault_secret", {
          p_id: body["id"],
        });
        if (error) return jsonError(503, "Vault could not delete this secret.");
        return jsonResponse({ deleted: true });
      },
    },
  },
});

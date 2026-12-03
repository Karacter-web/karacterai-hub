import { createFileRoute } from "@tanstack/react-router";

import { authenticateRequest } from "@/lib/supabase-auth.server";

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
    },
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

export const Route = createFileRoute("/api/admin/secrets")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const access = await authenticateAdmin(request);
        if ("response" in access) return access.response;

        const { data, error } = await access.authentication.supabase.rpc(
          "admin_list_vault_secrets",
        );
        if (error) {
          return jsonError(503, "Vault secrets could not be loaded.");
        }

        return jsonResponse({ secrets: data ?? [] });
      },
      POST: async ({ request }) => {
        const access = await authenticateAdmin(request);
        if ("response" in access) return access.response;

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return jsonError(400, "A valid JSON request body is required.");
        }

        if (typeof body !== "object" || body === null || Array.isArray(body)) {
          return jsonError(400, "Provide a name and secret.");
        }

        const { name, secret, description } = body as Record<string, unknown>;
        if (
          typeof name !== "string" ||
          name.trim().length === 0 ||
          name.trim().length > 100 ||
          typeof secret !== "string" ||
          secret.length === 0 ||
          secret.length > 8192 ||
          (description !== undefined &&
            description !== null &&
            (typeof description !== "string" || description.length > 500))
        ) {
          return jsonError(400, "Provide a name and secret within the allowed length.");
        }

        const { data, error } = await access.authentication.supabase.rpc(
          "admin_create_vault_secret",
          {
            p_name: name.trim(),
            p_secret: secret,
            p_description: typeof description === "string" ? description.trim() || null : null,
          },
        );
        if (error) {
          return jsonError(503, "Vault could not save this secret.");
        }

        return jsonResponse({ id: data });
      },
    },
  },
});

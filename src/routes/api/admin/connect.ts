import { createFileRoute } from "@tanstack/react-router";

import { authenticateRequest } from "@/lib/supabase-auth.server";
import { buildConnectInventory } from "@/lib/connect-inventory";
import { verifyConnectIntegration, type ConnectVerificationId } from "@/lib/connect-verification.server";

function jsonError(status: number, message: string): Response {
  return Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/admin/connect")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authentication = await authenticateRequest(request);
        if (!authentication.ok) return authentication.response;

        const { data: isAdmin, error } = await authentication.supabase.rpc("is_admin");
        if (error || isAdmin !== true) {
          return jsonError(403, "Administrator access is required.");
        }

        const inventory = buildConnectInventory(process.env);
        return Response.json(inventory, {
          headers: {
            "Cache-Control": "no-store, max-age=0",
            "Pragma": "no-cache",
          },
        });
      },
      POST: async ({ request }) => {
        const authentication = await authenticateRequest(request);
        if (!authentication.ok) return authentication.response;

        const { data: isAdmin, error } = await authentication.supabase.rpc("is_admin");
        if (error || isAdmin !== true) {
          return jsonError(403, "Administrator access is required.");
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return jsonError(400, "A valid JSON request body is required.");
        }

        const integrationId =
          typeof body === "object" && body !== null && "integrationId" in body
            ? body.integrationId
            : undefined;
        if (integrationId !== "supabase-database" && integrationId !== "n8n") {
          return jsonError(400, "This integration does not support live verification yet.");
        }

        const verification = await verifyConnectIntegration(
          integrationId as ConnectVerificationId,
          authentication.supabase,
          authentication.user,
        );
        return Response.json(verification, {
          headers: {
            "Cache-Control": "no-store, max-age=0",
            "Pragma": "no-cache",
          },
        });
      },
    },
  },
});

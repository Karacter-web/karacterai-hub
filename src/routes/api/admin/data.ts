import { createFileRoute } from "@tanstack/react-router";

import { authenticateRequest } from "@/lib/supabase-auth.server";

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" },
  });
}

export const Route = createFileRoute("/api/admin/data")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authentication = await authenticateRequest(request);
        if (!authentication.ok) return authentication.response;

        const { data: isAdmin, error: roleError } = await authentication.supabase.rpc("is_admin");
        if (roleError) return json({ error: "Your administrator role could not be verified." }, 503);
        if (isAdmin !== true) return json({ error: "Administrator access is required." }, 403);

        const url = new URL(request.url);
        const resource = url.searchParams.get("resource");

        if (resource === "access") return json({ isAdmin: true });

        if (resource === "overview") {
          const { data, error } = await authentication.supabase.rpc("get_admin_system_metrics");
          if (error || data === null) return json({ error: "Platform overview data could not be loaded." }, 500);
          return json({ metrics: data });
        }

        if (resource === "users") {
          const page = Math.max(0, Math.floor(Number(url.searchParams.get("page") ?? "0") || 0));
          const pageSize = 50;
          const start = page * pageSize;
          const end = start + pageSize - 1;
          const { data: profiles, count, error } = await authentication.supabase
            .from("profiles")
            .select("user_id, display_name, preferred_language, avatar_url, created_at", { count: "exact" })
            .order("created_at", { ascending: false })
            .range(start, end);
          if (error) return json({ error: "The user directory could not be loaded." }, 500);

          const profileRows = profiles ?? [];
          const userIds = profileRows.map((profile) => profile.user_id);
          if (userIds.length === 0) return json({ profiles: profileRows, rolesByUser: {}, totalCount: count ?? 0 });

          const { data: roleRows, error: rolesError } = await authentication.supabase
            .from("user_roles")
            .select("user_id, role")
            .in("user_id", userIds);
          if (rolesError) return json({ error: "Account roles could not be loaded." }, 500);

          const rolesByUser: Record<string, string[]> = {};
          for (const row of roleRows ?? []) {
            (rolesByUser[row.user_id] ??= []).push(row.role);
          }
          return json({ profiles: profileRows, rolesByUser, totalCount: count ?? 0 });
        }

        if (resource === "audit") {
          const { data, error } = await authentication.supabase
            .from("admin_audit_logs")
            .select("id, admin_user_id, action, target_id, details, created_at")
            .order("created_at", { ascending: false })
            .limit(100);
          if (error) return json({ error: "The audit history could not be loaded." }, 500);
          return json({ logs: data });
        }

        return json({ error: "Unknown administrator data resource." }, 404);
      },
    },
  },
});

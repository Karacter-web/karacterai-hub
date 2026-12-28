import { createFileRoute } from "@tanstack/react-router";

import { createSupabaseServerClient } from "@/lib/supabase/server";

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" },
  });
}

export const Route = createFileRoute("/api/building-blocks/session")({
  server: {
    handlers: {
      GET: async () => {
        const supabase = createSupabaseServerClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) return json({ authenticated: false }, 401);

        const { data: moderatorRole, error: roleError } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .eq("role", "moderator")
          .maybeSingle();

        if (roleError) {
          return json({ authenticated: true, isModerator: false, error: "Permissions could not be verified." }, 503);
        }
        if (!moderatorRole) {
          return json({ authenticated: true, isModerator: false }, 403);
        }

        const metadata = user.user_metadata ?? {};
        const displayName = [metadata["display_name"], metadata["full_name"], metadata["name"]]
          .find((value): value is string => typeof value === "string" && value.trim().length > 0)
          ?.trim() ?? user.email?.split("@")[0] ?? "Team member";

        return json({
          authenticated: true,
          isModerator: true,
          user: { id: user.id, email: user.email ?? "", displayName },
        });
      },
    },
  },
});

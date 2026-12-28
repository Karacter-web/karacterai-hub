import { createFileRoute } from "@tanstack/react-router";

import { createSupabaseServerClient } from "@/lib/supabase/server";

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
    },
  });
}

export const Route = createFileRoute("/api/building-blocks/access")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const supabase = createSupabaseServerClient();
          const { data: { user }, error: authError } = await supabase.auth.getUser();

          if (authError) {
            const status = typeof authError.status === "number" &&
              (authError.status === 0 || authError.status === 429 || authError.status >= 500)
              ? 503
              : 401;
            return json({ authorized: false }, status);
          }
          if (!user) return json({ authorized: false }, 401);

          // The existing RLS policy limits this query to the caller's own role.
          const { data, error } = await supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", user.id)
            .eq("role", "moderator")
            .maybeSingle();

          if (error) {
            console.error("[Building Blocks] Moderator authorization lookup failed.", error);
            return json({ authorized: false }, 503);
          }

          if (data?.role !== "moderator") return json({ authorized: false }, 403);
          return json({ authorized: true });
        } catch (error) {
          console.error("[Building Blocks] Access verification failed.", error);
          return json({ authorized: false }, 503);
        }
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";

import { authenticateRequest } from "@/lib/supabase-auth.server";
import {
  deleteGithubConnection,
  getGithubAccessToken,
  getGithubConnection,
  revokeGithubAuthorization,
} from "@/lib/integrations/github.server";

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0", Pragma: "no-cache" },
  });
}

export const Route = createFileRoute("/api/github")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await authenticateRequest(request);
        if (!auth.ok) return auth.response;
        try {
          return json({ connection: await getGithubConnection(auth.user.id) });
        } catch {
          return json({ error: "GitHub connection status could not be loaded." }, 503);
        }
      },
      DELETE: async ({ request }) => {
        const auth = await authenticateRequest(request);
        if (!auth.ok) return auth.response;
        try {
          const connection = await getGithubConnection(auth.user.id);
          let revoked = true;
          if (connection.connected) {
            try {
              revoked = await revokeGithubAuthorization(await getGithubAccessToken(auth.user.id));
            } catch {
              revoked = false;
            }
          }
          await deleteGithubConnection(auth.user.id);
          return json({ disconnected: true, providerRevoked: revoked });
        } catch {
          return json({ error: "GitHub could not be disconnected. Try again." }, 503);
        }
      },
    },
  },
});

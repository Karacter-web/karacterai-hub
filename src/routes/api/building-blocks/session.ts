import { createFileRoute } from "@tanstack/react-router";

import { authenticateModeratorRequest, buildingBlocksJson } from "@/lib/building-blocks-auth.server";

export const Route = createFileRoute("/api/building-blocks/session")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authentication = await authenticateModeratorRequest(request);
        if (!authentication.ok) return authentication.response;

        const metadata = authentication.user.user_metadata ?? {};
        const displayName = [
          metadata["display_name"],
          metadata["full_name"],
          metadata["name"],
        ].find(
          (value): value is string => typeof value === "string" && value.trim().length > 0,
        )?.trim() ?? authentication.user.email?.split("@")[0] ?? "Team member";

        return buildingBlocksJson({
          authenticated: true,
          isModerator: true,
          user: {
            id: authentication.user.id,
            email: authentication.user.email ?? "",
            displayName,
          },
        });
      },
    },
  },
});

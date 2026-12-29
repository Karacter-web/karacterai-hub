import { createFileRoute, redirect } from "@tanstack/react-router";

import BuildingBlocksApp from "@/features/building-blocks/app";
import { karacterFetch } from "@/lib/karacter-fetch";
import "@/features/building-blocks/building-blocks.css";

type AccessResponse = {
  authenticated?: boolean;
  isModerator?: boolean;
  error?: string;
};

export const Route = createFileRoute("/building-blocks/dashboard")({
  ssr: false,
  beforeLoad: async () => {
    const response = await karacterFetch("/api/building-blocks/session");
    const access = await response.json().catch(() => null) as AccessResponse | null;

    if (response.status === 401 || !access?.authenticated) {
      throw redirect({ to: "/auth" });
    }
    if (response.status === 403 || access.isModerator !== true) {
      throw redirect({ to: "/chat" });
    }
    if (!response.ok) {
      throw new Error(access.error ?? "Building Blocks access could not be verified.");
    }
  },
  component: () => <div className="building-blocks-root"><BuildingBlocksApp /></div>,
});

import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("matches each admin page inside the authenticated route tree", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const destinations = [
      ["/admin", "/_authenticated/admin/"],
      ["/admin/users", "/_authenticated/admin/users"],
      ["/admin/languages", "/_authenticated/admin/languages"],
      ["/admin/audit", "/_authenticated/admin/audit"],
      ["/admin/secrets", "/_authenticated/admin/secrets"],
    ] as const;

    for (const [path, expectedRouteId] of destinations) {
      expect(router.matchRoutes(path).at(-1)?.routeId).toBe(expectedRouteId);
    }
  });
});

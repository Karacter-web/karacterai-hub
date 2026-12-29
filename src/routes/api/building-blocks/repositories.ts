import { createFileRoute } from "@tanstack/react-router";

import {
  authenticateModeratorRequest,
  buildingBlocksJson,
} from "@/lib/building-blocks-auth.server";
import {
  GitHubIntegrationNotConfiguredError,
  listPlatformRepositories,
} from "@/lib/building-blocks/github.server";

type ModeratorContext = Extract<
  Awaited<ReturnType<typeof authenticateModeratorRequest>>,
  { ok: true }
>;

async function readRepositoryRegistry(auth: ModeratorContext): Promise<Response> {
  const { data, error } = await auth.devs
    .from("repositories")
    .select("id,provider_repository_id,owner,name,full_name,default_branch,visibility,description,updated_at")
    .eq("enabled", true)
    .order("owner")
    .order("name");

  if (error) {
    console.error("[Building Blocks] Repository lookup failed.", error);
    return buildingBlocksJson({ error: "The shared repository registry could not be loaded." }, 503);
  }

  return buildingBlocksJson({ repositories: data ?? [], source: "supabase" });
}

async function synchronizeRepositories(auth: ModeratorContext): Promise<string | null> {
  try {
    const repositories = await listPlatformRepositories();

    if (repositories.length > 0) {
      const { error: upsertError } = await auth.devs
        .from("repositories")
        .upsert(
          repositories.map((repository) => ({
            provider: "github",
            provider_repository_id: repository.id,
            owner: repository.owner.login,
            name: repository.name,
            default_branch: repository.default_branch,
            visibility: repository.private ? "private" : "public",
            description: repository.description,
            metadata: { archived: repository.archived },
            enabled: true,
          })),
          { onConflict: "provider_repository_id" },
        );

      if (upsertError) throw upsertError;
    }

    // The GitHub App installation is authoritative. Disable cached entries
    // no longer present in the installation instead of showing stale repos.
    let staleQuery = auth.devs
      .from("repositories")
      .update({ enabled: false })
      .eq("provider", "github");

    if (repositories.length > 0) {
      const repositoryIds = repositories.map((repository) => repository.id);
      staleQuery = staleQuery.not(
        "provider_repository_id",
        "in",
        `(${repositoryIds.join(",")})`,
      );
    }

    const { error: staleError } = await staleQuery;
    if (staleError) throw staleError;
    return null;
  } catch (error) {
    console.error("[Building Blocks] GitHub repository synchronization failed.", error);
    return error instanceof GitHubIntegrationNotConfiguredError
      ? "GitHub App credentials are not configured. Showing previously registered repositories."
      : "GitHub repository synchronization failed. Showing previously registered repositories.";
  }
}

export const Route = createFileRoute("/api/building-blocks/repositories")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await authenticateModeratorRequest(request);
        if (!auth.ok) return auth.response;
        // GET is deliberately read-only; synchronization is a same-origin POST.
        return readRepositoryRegistry(auth);
      },

      POST: async ({ request }) => {
        const auth = await authenticateModeratorRequest(request);
        if (!auth.ok) return auth.response;

        const warning = await synchronizeRepositories(auth);
        const { data, error } = await auth.devs
          .from("repositories")
          .select("id,provider_repository_id,owner,name,full_name,default_branch,visibility,description,updated_at")
          .eq("enabled", true)
          .order("owner")
          .order("name");

        if (error) {
          console.error("[Building Blocks] Repository lookup failed after synchronization.", error);
          return buildingBlocksJson({ error: "The shared repository registry could not be loaded." }, 503);
        }

        return buildingBlocksJson({
          repositories: data ?? [],
          source: warning ? "supabase-cache" : "github-app-installation",
          ...(warning ? { warning } : {}),
        });
      },
    },
  },
});

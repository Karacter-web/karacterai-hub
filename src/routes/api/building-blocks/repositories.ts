import { createFileRoute } from "@tanstack/react-router";

import {
  authenticateModeratorRequest,
  buildingBlocksJson,
} from "@/lib/building-blocks-auth.server";
import { listGithubRepositories } from "@/lib/integrations/github.server";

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
    const repositories = await listGithubRepositories(auth.user.id);
    if (repositories.length === 0) {
      return "No repositories are available to this GitHub App installation. Install the app on the account or organization containing the repositories, then retry. Existing repository records were left unchanged.";
    }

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

    const repositoryIds = repositories.map((repository) => repository.id);
    const { error: staleError } = await auth.devs
      .from("repositories")
      .update({ enabled: false })
      .eq("provider", "github")
      .not("provider_repository_id", "in", `(${repositoryIds.join(",")})`);
    if (staleError) throw staleError;
    return null;
  } catch (error) {
    console.error("[Building Blocks] User GitHub repository synchronization failed.", error);
    return error instanceof Error
      ? error.message
      : "GitHub repository synchronization failed. Check the connected account and app installation.";
  }
}

export const Route = createFileRoute("/api/building-blocks/repositories")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await authenticateModeratorRequest(request);
        if (!auth.ok) return auth.response;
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
          source: warning ? "supabase-cache" : "user-github-authorization",
          ...(warning ? { warning } : {}),
        });
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";
import { authenticateModeratorRequest, buildingBlocksJson } from "@/lib/building-blocks-auth.server";

type ActivityRow = {
  id: string;
  event_type: string;
  resource_type: string | null;
  resource_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  repository_id: string | null;
  task_id: string | null;
  actor_user_id: string | null;
};

function uniqueIds(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => typeof value === "string"))];
}

export const Route = createFileRoute("/api/building-blocks/activity")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await authenticateModeratorRequest(request);
        if (!auth.ok) return auth.response;

        const { data, error } = await auth.devs
          .from("activity_events")
          .select("id,event_type,resource_type,resource_id,metadata,created_at,repository_id,task_id,actor_user_id")
          .order("created_at", { ascending: false })
          .limit(100);

        if (error) {
          console.error("[Building Blocks] Activity lookup failed.", error);
          return buildingBlocksJson({ error: "Shared activity history could not be loaded." }, 503);
        }

        const events = (data ?? []) as ActivityRow[];
        const repoIds = uniqueIds(events.map((event) => event.repository_id));
        const taskIds = uniqueIds(events.map((event) => event.task_id));
        const userIds = uniqueIds(events.map((event) => event.actor_user_id));

        const [repos, tasks, profiles] = await Promise.all([
          repoIds.length
            ? auth.devs.from("repositories").select("id,full_name").in("id", repoIds)
            : Promise.resolve({ data: [] }),
          taskIds.length
            ? auth.devs.from("development_tasks").select("id,title").in("id", taskIds)
            : Promise.resolve({ data: [] }),
          userIds.length
            ? auth.supabase.from("profiles").select("user_id,display_name").in("user_id", userIds)
            : Promise.resolve({ data: [] }),
        ]);

        const repoRows = (repos.data ?? []) as Array<{ id: string; full_name: string }>;
        const taskRows = (tasks.data ?? []) as Array<{ id: string; title: string }>;
        const profileRows = (profiles.data ?? []) as Array<{ user_id: string; display_name: string }>;
        const repositoryNames = new Map(repoRows.map((row) => [row.id, row.full_name]));
        const taskTitles = new Map(taskRows.map((row) => [row.id, row.title]));
        const displayNames = new Map(profileRows.map((row) => [row.user_id, row.display_name]));

        return buildingBlocksJson({
          events: events.map((event) => ({
            ...event,
            repository_name: event.repository_id ? repositoryNames.get(event.repository_id) ?? null : null,
            task_title: event.task_id ? taskTitles.get(event.task_id) ?? null : null,
            actor_email: event.actor_user_id ? displayNames.get(event.actor_user_id) ?? "Team member" : null,
          })),
        });
      },
    },
  },
});

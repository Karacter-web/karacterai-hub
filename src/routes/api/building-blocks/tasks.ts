import { createFileRoute } from "@tanstack/react-router";
import {
  authenticateModeratorRequest,
  buildingBlocksJson,
  readBuildingBlocksJson,
} from "@/lib/building-blocks-auth.server";

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  repository_id: string | null;
  requested_by_user_id: string | null;
  assigned_to_user_id: string | null;
};

function uniqueIds(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => typeof value === "string"))];
}

export const Route = createFileRoute("/api/building-blocks/tasks")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await authenticateModeratorRequest(request);
        if (!auth.ok) return auth.response;

        const { data, error } = await auth.devs
          .from("development_tasks")
          .select("id,title,description,status,priority,created_at,updated_at,completed_at,repository_id,requested_by_user_id,assigned_to_user_id")
          .order("updated_at", { ascending: false })
          .limit(200);

        if (error) {
          console.error("[Building Blocks] Task list failed.", error);
          return buildingBlocksJson({ error: "Shared engineering tasks could not be loaded." }, 503);
        }

        const tasks = (data ?? []) as TaskRow[];
        const repositoryIds = uniqueIds(tasks.map((task) => task.repository_id));
        const userIds = uniqueIds(tasks.flatMap((task) => [
          task.requested_by_user_id,
          task.assigned_to_user_id,
        ]));

        const [repos, profiles] = await Promise.all([
          repositoryIds.length
            ? auth.devs.from("repositories").select("id,full_name").in("id", repositoryIds)
            : Promise.resolve({ data: [] }),
          userIds.length
            ? auth.supabase.from("profiles").select("user_id,display_name").in("user_id", userIds)
            : Promise.resolve({ data: [] }),
        ]);

        const repoRows = (repos.data ?? []) as Array<{ id: string; full_name: string }>;
        const profileRows = (profiles.data ?? []) as Array<{ user_id: string; display_name: string }>;
        const repositoryNames = new Map(repoRows.map((row) => [row.id, row.full_name]));
        const displayNames = new Map(profileRows.map((row) => [row.user_id, row.display_name]));

        return buildingBlocksJson({
          tasks: tasks.map((task) => ({
            ...task,
            repository: task.repository_id ? repositoryNames.get(task.repository_id) ?? null : null,
            requested_by_email: task.requested_by_user_id
              ? displayNames.get(task.requested_by_user_id) ?? "Team member"
              : null,
            assigned_to_email: task.assigned_to_user_id
              ? displayNames.get(task.assigned_to_user_id) ?? "Team member"
              : null,
          })),
        });
      },

      POST: async ({ request }) => {
        const auth = await authenticateModeratorRequest(request);
        if (!auth.ok) return auth.response;

        const parsed = await readBuildingBlocksJson(request);
        if (!parsed.ok) {
          return buildingBlocksJson(
            { error: parsed.status === 413 ? "The task request is too large." : "A valid task is required." },
            parsed.status,
          );
        }

        const input = parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value)
          ? parsed.value as Record<string, unknown>
          : {};
        const title = typeof input["title"] === "string" ? input["title"].trim() : "";
        const description = typeof input["description"] === "string" ? input["description"].trim() : "";
        const priority = input["priority"] ?? "normal";
        const repositoryId = input["repositoryId"];

        if (!title || title.length > 240 || !["low", "normal", "high", "urgent"].includes(String(priority))) {
          return buildingBlocksJson({ error: "Provide a task title and valid priority." }, 400);
        }
        if (
          repositoryId !== undefined &&
          repositoryId !== null &&
          (typeof repositoryId !== "string" || !/^[0-9a-f-]{36}$/i.test(repositoryId))
        ) {
          return buildingBlocksJson({ error: "The repository identifier is invalid." }, 400);
        }

        const { data: task, error } = await auth.devs
          .from("development_tasks")
          .insert({
            title,
            description: description || null,
            priority: String(priority),
            repository_id: typeof repositoryId === "string" ? repositoryId : null,
            requested_by_user_id: auth.user.id,
          })
          .select("id,title,description,status,priority,created_at,updated_at,repository_id")
          .single();

        if (error || !task) {
          console.error("[Building Blocks] Task creation failed.", error);
          return buildingBlocksJson({ error: "The engineering task could not be created." }, 503);
        }

        await auth.devs.from("activity_events").insert({
          actor_user_id: auth.user.id,
          repository_id: task.repository_id,
          task_id: task.id,
          event_type: "task.created",
          resource_type: "development_task",
          resource_id: task.id,
        });

        return buildingBlocksJson({ task }, 201);
      },
    },
  },
});

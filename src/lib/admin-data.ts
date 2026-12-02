import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";

const ADMIN_USER_PAGE_SIZE = 50;
const ADMIN_AUDIT_PAGE_SIZE = 100;

export type AdminRole = Database["public"]["Enums"]["app_role"];

export type AdminOverviewMetrics = {
  totalUsers: number;
  totalConversations: number;
  totalMessages: number;
  messagesLast24Hours: number;
  languageDistribution: Record<string, number>;
  generatedAt: string | null;
};

export function isAdminAccessGranted(data: boolean | null, error: unknown): boolean {
  return error === null && data === true;
}

export function adminAccessQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ["karacter-admin-access", userId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("is_admin");
      return isAdminAccessGranted(data, error);
    },
    staleTime: 30_000,
  });
}

function readCount(value: Json | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

function readObject(value: Json | undefined): Record<string, Json | undefined> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value;
}

function parseOverviewMetrics(value: Json): AdminOverviewMetrics {
  const record = readObject(value) ?? {};
  const rawDistribution = readObject(record["language_distribution"]);
  const languageDistribution: Record<string, number> = {};

  for (const [language, count] of Object.entries(rawDistribution ?? {})) {
    if (typeof count === "number" && Number.isFinite(count) && count >= 0) {
      languageDistribution[language] = Math.floor(count);
    }
  }

  const generatedAt = record["generated_at"];

  return {
    totalUsers: readCount(record["total_users"]),
    totalConversations: readCount(record["total_conversations"]),
    totalMessages: readCount(record["total_messages"]),
    messagesLast24Hours: readCount(record["messages_24h"]),
    languageDistribution,
    generatedAt: typeof generatedAt === "string" ? generatedAt : null,
  };
}

export function adminOverviewQueryOptions() {
  return queryOptions({
    queryKey: ["karacter-admin-overview"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_system_metrics");
      if (error || data === null) {
        throw new Error("Platform overview data could not be loaded.");
      }

      return parseOverviewMetrics(data);
    },
    staleTime: 60_000,
  });
}

export function adminUsersQueryOptions(pageIndex: number) {
  const page = Math.max(0, Math.floor(pageIndex));

  return queryOptions({
    queryKey: ["karacter-admin-users", page],
    queryFn: async () => {
      const start = page * ADMIN_USER_PAGE_SIZE;
      const end = start + ADMIN_USER_PAGE_SIZE - 1;
      const { data: profiles, count, error } = await supabase
        .from("profiles")
        .select("user_id, display_name, preferred_language, avatar_url, created_at", {
          count: "exact",
        })
        .order("created_at", { ascending: false })
        .range(start, end);

      if (error) {
        throw new Error("The user directory could not be loaded.");
      }

      const userIds = profiles.map((profile) => profile.user_id);
      if (userIds.length === 0) {
        return { profiles, rolesByUser: new Map<string, AdminRole[]>(), totalCount: count ?? 0 };
      }

      const { data: roleRows, error: rolesError } = await supabase
        .from("user_roles")
        .select("user_id, role")
        .in("user_id", userIds);

      if (rolesError) {
        throw new Error("Account roles could not be loaded.");
      }

      const rolesByUser = new Map<string, AdminRole[]>();
      for (const row of roleRows) {
        const currentRoles = rolesByUser.get(row.user_id) ?? [];
        currentRoles.push(row.role);
        rolesByUser.set(row.user_id, currentRoles);
      }

      return { profiles, rolesByUser, totalCount: count ?? 0 };
    },
    staleTime: 30_000,
  });
}

export function adminAuditQueryOptions() {
  return queryOptions({
    queryKey: ["karacter-admin-audit", ADMIN_AUDIT_PAGE_SIZE],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_audit_logs")
        .select("id, admin_user_id, action, target_id, details, created_at")
        .order("created_at", { ascending: false })
        .limit(ADMIN_AUDIT_PAGE_SIZE);

      if (error) {
        throw new Error("The audit history could not be loaded.");
      }

      return data;
    },
    staleTime: 30_000,
  });
}
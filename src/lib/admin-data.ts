import { queryOptions } from "@tanstack/react-query";

import { karacterFetch } from "@/lib/karacter-fetch";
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

async function readAdminData<T>(resource: string): Promise<T> {
  const response = await karacterFetch(`/api/admin/data?resource=${encodeURIComponent(resource)}`);
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof payload === "object" && payload !== null && "error" in payload &&
      typeof payload.error === "string" ? payload.error : "Administrator data could not be loaded.";
    throw new Error(message);
  }
  return payload as T;
}

export function adminAccessQueryOptions(userId: string) {
  return queryOptions({
    queryKey: ["karacter-admin-access", userId],
    queryFn: async () => {
      const result = await readAdminData<{ isAdmin: boolean }>("access");
      return isAdminAccessGranted(result.isAdmin, null);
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
      const result = await readAdminData<{ metrics: Json }>("overview");
      return parseOverviewMetrics(result.metrics);
    },
    staleTime: 60_000,
  });
}

export function adminUsersQueryOptions(pageIndex: number) {
  const page = Math.max(0, Math.floor(pageIndex));
  return queryOptions({
    queryKey: ["karacter-admin-users", page],
    queryFn: async () => {
      const response = await karacterFetch(`/api/admin/data?resource=users&page=${page}`);
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok || !payload || typeof payload !== "object" || !("profiles" in payload)) {
        const message = payload && typeof payload === "object" && "error" in payload &&
          typeof payload.error === "string" ? payload.error : "The user directory could not be loaded.";
        throw new Error(message);
      }
      const result = payload as {
        profiles: Array<{
          user_id: string;
          display_name: string;
          preferred_language: string;
          avatar_url: string | null;
          created_at: string;
        }>;
        rolesByUser: Record<string, AdminRole[]>;
        totalCount: number;
      };
      return {
        profiles: result.profiles,
        rolesByUser: new Map(Object.entries(result.rolesByUser ?? {})),
        totalCount: result.totalCount,
      };
    },
    staleTime: 30_000,
  });
}

export function adminAuditQueryOptions() {
  return queryOptions({
    queryKey: ["karacter-admin-audit", ADMIN_AUDIT_PAGE_SIZE],
    queryFn: async () => {
      const result = await readAdminData<{ logs: Array<{
        id: string;
        admin_user_id: string;
        action: string;
        target_id: string | null;
        details: Json;
        created_at: string;
      }> }>("audit");
      return result.logs;
    },
    staleTime: 30_000,
  });
}

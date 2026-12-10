export type GlobalAssistantAccessResult =
  | { allowed: true }
  | { allowed: false; status: 403 | 503; message: string };

type AdminRoleCheck = () => PromiseLike<{ data: boolean | null; error: unknown }>;

/**
 * Fail-closed role-service health check shared by Gemini-backed entry points.
 * Every authenticated account, including administrators, may use global Gemini.
 */
export async function assertGlobalAssistantAccess(
  checkAdminRole: AdminRoleCheck,
): Promise<GlobalAssistantAccessResult> {
  try {
    const { data: isAdmin, error } = await checkAdminRole();
    if (error) {
      return {
        allowed: false,
        status: 503,
        message: "Your account role could not be verified.",
      };
    }
    if (typeof isAdmin !== "boolean") {
      return {
        allowed: false,
        status: 503,
        message: "Your account role could not be verified.",
      };
    }
    return { allowed: true };
  } catch {
    return {
      allowed: false,
      status: 503,
      message: "Your account role could not be verified.",
    };
  }
}

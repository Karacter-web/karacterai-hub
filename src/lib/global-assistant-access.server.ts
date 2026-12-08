export type GlobalAssistantAccessResult =
  | { allowed: true }
  | { allowed: false; status: 403 | 503; message: string };

type AdminRoleCheck = () => PromiseLike<{ data: boolean | null; error: unknown }>;

/**
 * Fail-closed authorization gate shared by every Gemini-backed user entry point.
 * Only a verified non-admin account is allowed to enter the global assistant.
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
    if (isAdmin === true) {
      return {
        allowed: false,
        status: 403,
        message: "Administrator accounts cannot access the global AI assistant.",
      };
    }
    if (isAdmin !== false) {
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

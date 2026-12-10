import { describe, expect, it, vi } from "vitest";

import { assertGlobalAssistantAccess } from "@/lib/global-assistant-access.server";

describe("global Gemini assistant authorization", () => {
  it("allows a verified global user", async () => {
    const checkAdminRole = vi.fn().mockResolvedValue({ data: false, error: null });

    await expect(assertGlobalAssistantAccess(checkAdminRole)).resolves.toEqual({
      allowed: true,
    });
  });

  it("allows an administrator to use the global Gemini assistant", async () => {
    const checkAdminRole = vi.fn().mockResolvedValue({ data: true, error: null });

    await expect(assertGlobalAssistantAccess(checkAdminRole)).resolves.toEqual({
      allowed: true,
    });
  });

  it("fails closed when the role lookup fails or returns an indeterminate result", async () => {
    await expect(
      assertGlobalAssistantAccess(async () => ({ data: null, error: new Error("database unavailable") })),
    ).resolves.toMatchObject({ allowed: false, status: 503 });

    await expect(
      assertGlobalAssistantAccess(async () => ({ data: null, error: null })),
    ).resolves.toMatchObject({ allowed: false, status: 503 });

    await expect(
      assertGlobalAssistantAccess(async () => {
        throw new Error("network unavailable");
      }),
    ).resolves.toMatchObject({ allowed: false, status: 503 });
  });
});

import { describe, expect, it } from "vitest";

import { isAdminAccessGranted } from "@/lib/admin-data";

describe("admin route access decision", () => {
  it("allows entry only when the database confirms admin access", () => {
    expect(isAdminAccessGranted(true, null)).toBe(true);
    expect(isAdminAccessGranted(false, null)).toBe(false);
  });

  it("denies entry when the database check fails, even if a value is returned", () => {
    expect(isAdminAccessGranted(true, new Error("request failed"))).toBe(false);
    expect(isAdminAccessGranted(null, new Error("request failed"))).toBe(false);
  });
});
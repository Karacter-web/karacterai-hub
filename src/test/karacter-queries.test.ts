import { describe, expect, it } from "vitest";

import { threadQueryOptions } from "@/lib/karacter-queries";

describe("thread query isolation", () => {
  it("uses a separate cache entry for each account opening the same thread URL", () => {
    const accountAKey = threadQueryOptions("user-a", "thread-42").queryKey;
    const accountBKey = threadQueryOptions("user-b", "thread-42").queryKey;

    expect(accountAKey).toEqual(["karacter-thread", "user-a", "thread-42"]);
    expect(accountBKey).toEqual(["karacter-thread", "user-b", "thread-42"]);
    expect(accountAKey).not.toEqual(accountBKey);
  });
});
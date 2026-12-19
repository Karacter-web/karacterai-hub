import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/lib/supabase/service-role.server", () => ({
  supabaseServiceRole: { rpc },
}));

import {
  acquireVoiceSessionLease,
  enforceTextRequestLimits,
  enforceVoiceSessionStartLimit,
  enforceVoiceTurnLimit,
  hashRateLimitSubject,
  RateLimitExceededError,
  releaseVoiceSessionLease,
  renewVoiceSessionLease,
} from "@/lib/ai-rate-limit.server";

describe("server-side AI rate limiting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env["KARACTERHUB_RATE_LIMIT_HMAC_SECRET"] = "test-only-secret-with-at-least-32-bytes";
    rpc.mockResolvedValue({
      data: [{ allowed: true, retry_after_seconds: 0, acquired: true }],
      error: null,
    });
  });

  it("creates stable, scoped HMAC subject hashes without exposing identifiers", () => {
    const first = hashRateLimitSubject("user", "user-123");
    expect(first).toBe(hashRateLimitSubject("user", "user-123"));
    expect(first).not.toBe(hashRateLimitSubject("voice-session", "user-123"));
    expect(first).not.toContain("user-123");
    expect(first).toMatch(/^[a-f0-9]{64}$/);
  });

  it("fails closed when the HMAC secret is missing or too short", () => {
    process.env["KARACTERHUB_RATE_LIMIT_HMAC_SECRET"] = "short";
    expect(() => hashRateLimitSubject("user", "user-123")).toThrow(
      "KARACTERHUB_RATE_LIMIT_HMAC_SECRET",
    );
  });

  it("consumes both text request windows for a new request", async () => {
    await expect(enforceTextRequestLimits("user-123")).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(1, "consume_ai_rate_limit", expect.objectContaining({
      p_policy_key: "text_per_minute",
      p_cost: 1,
    }));
    expect(rpc).toHaveBeenNthCalledWith(2, "consume_ai_rate_limit", expect.objectContaining({
      p_policy_key: "text_per_hour",
      p_cost: 1,
    }));
  });

  it("blocks a text request when a configured policy is exhausted", async () => {
    rpc.mockResolvedValueOnce({
      data: [{ allowed: false, retry_after_seconds: 24 }],
      error: null,
    });
    await expect(enforceTextRequestLimits("user-123")).rejects.toBeInstanceOf(
      RateLimitExceededError,
    );
  });

  it("applies voice session and transcript-turn policies", async () => {
    await expect(enforceVoiceSessionStartLimit("user-123")).resolves.toBeUndefined();
    await expect(enforceVoiceTurnLimit("user-123")).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledWith("consume_ai_rate_limit", expect.objectContaining({
      p_policy_key: "voice_sessions_per_hour",
    }));
    expect(rpc).toHaveBeenCalledWith("consume_ai_rate_limit", expect.objectContaining({
      p_policy_key: "voice_turn_per_minute",
    }));
  });

  it("acquires, renews, and releases a voice-session lease", async () => {
    await expect(acquireVoiceSessionLease("user-123", "session-123")).resolves.toBe(true);
    rpc.mockResolvedValueOnce({ data: true, error: null });
    await expect(renewVoiceSessionLease("user-123", "session-123")).resolves.toBe(true);
    await expect(releaseVoiceSessionLease("user-123", "session-123")).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledWith("acquire_ai_voice_session", expect.any(Object));
    expect(rpc).toHaveBeenCalledWith("renew_ai_voice_session", expect.any(Object));
    expect(rpc).toHaveBeenCalledWith("release_ai_voice_session", expect.any(Object));
  });

  it("fails closed when the database RPC fails", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: new Error("database unavailable") });
    await expect(enforceVoiceTurnLimit("user-123")).rejects.toThrow(
      "Rate-limit check failed",
    );
  });
});

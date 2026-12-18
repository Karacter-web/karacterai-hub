import { createHmac } from "node:crypto";

type RateLimitRow = {
  allowed: boolean;
  retry_after_seconds: number;
};

type RpcResult = { data: unknown; error: unknown };

type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;

export class RateLimitExceededError extends Error {
  constructor(
    readonly retryAfterSeconds: number,
    message = "Too many requests. Please try again shortly.",
  ) {
    super(message);
    this.name = "RateLimitExceededError";
  }
}

function getHmacSecret(): string {
  const secret = process.env["KARACTERHUB_RATE_LIMIT_HMAC_SECRET"]?.trim();
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("KARACTERHUB_RATE_LIMIT_HMAC_SECRET must contain at least 32 bytes.");
  }
  return secret;
}

/** Stable, non-reversible identifiers. Raw user/session IDs never enter rate-limit tables. */
export function hashRateLimitSubject(scope: string, identifier: string): string {
  return createHmac("sha256", getHmacSecret())
    .update(`karacterhub-rate-limit:v1:${scope}:${identifier}`)
    .digest("hex");
}

async function getRpc(): Promise<Rpc> {
  const { supabaseServiceRole } = await import("@/lib/supabase/service-role.server");
  return supabaseServiceRole.rpc.bind(supabaseServiceRole) as unknown as Rpc;
}

export async function consumeRateLimit(
  policyKey: string,
  subjectHash: string,
  cost = 1,
): Promise<RateLimitRow> {
  const rpc = await getRpc();
  const { data, error } = await rpc("consume_ai_rate_limit", {
    p_policy_key: policyKey,
    p_subject_hash: subjectHash,
    p_cost: cost,
  });
  if (error) throw new Error(`Rate-limit check failed for ${policyKey}.`);

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object" || !("allowed" in row)) {
    throw new Error(`Rate-limit check returned an invalid result for ${policyKey}.`);
  }
  return row as RateLimitRow;
}

export async function enforceTextRequestLimits(userId: string): Promise<void> {
  const subjectHash = hashRateLimitSubject("user", userId);
  for (const policy of ["text_per_minute", "text_per_hour"]) {
    const result = await consumeRateLimit(policy, subjectHash);
    if (!result.allowed) {
      throw new RateLimitExceededError(result.retry_after_seconds);
    }
  }
}

export async function enforceVoiceTurnLimit(userId: string): Promise<void> {
  const result = await consumeRateLimit(
    "voice_turn_per_minute",
    hashRateLimitSubject("user", userId),
  );
  if (!result.allowed) {
    throw new RateLimitExceededError(
      result.retry_after_seconds,
      "Voice request limit reached. Please wait before speaking again.",
    );
  }
}

export async function acquireVoiceSessionLease(
  userId: string,
  sessionId: string,
): Promise<boolean> {
  const rpc = await getRpc();
  const { data, error } = await rpc("acquire_ai_voice_session", {
    p_user_hash: hashRateLimitSubject("user", userId),
    p_session_hash: hashRateLimitSubject("voice-session", sessionId),
    p_lease_seconds: 900,
  });
  if (error) throw new Error("Voice concurrency check failed.");
  const row = Array.isArray(data) ? data[0] : data;
  return !!row && typeof row === "object" && "acquired" in row && row.acquired === true;
}

export async function renewVoiceSessionLease(
  userId: string,
  sessionId: string,
): Promise<boolean> {
  const rpc = await getRpc();
  const { data, error } = await rpc("renew_ai_voice_session", {
    p_user_hash: hashRateLimitSubject("user", userId),
    p_session_hash: hashRateLimitSubject("voice-session", sessionId),
    p_lease_seconds: 900,
  });
  if (error) throw new Error("Voice session lease renewal failed.");
  return data === true;
}

export async function releaseVoiceSessionLease(
  userId: string,
  sessionId: string,
): Promise<void> {
  const rpc = await getRpc();
  const { error } = await rpc("release_ai_voice_session", {
    p_user_hash: hashRateLimitSubject("user", userId),
    p_session_hash: hashRateLimitSubject("voice-session", sessionId),
  });
  if (error) throw new Error("Voice session lease release failed.");
}

export async function enforceVoiceSessionStartLimit(userId: string): Promise<void> {
  const result = await consumeRateLimit(
    "voice_sessions_per_hour",
    hashRateLimitSubject("user", userId),
  );
  if (!result.allowed) {
    throw new RateLimitExceededError(
      result.retry_after_seconds,
      "Voice session limit reached. Please try again later.",
    );
  }
}

/** Best-effort bounded cleanup; the database function itself is privileged. */
export async function maybeCleanupRateLimitData(): Promise<void> {
  if (Math.random() >= 0.01) return;
  try {
    const rpc = await getRpc();
    await rpc("cleanup_ai_rate_limit_data", {});
  } catch {
    // Cleanup is opportunistic; enforcement must not depend on it.
  }
}

import { createPublicKey, verify as verifySignature } from "node:crypto";
import { getDeveloperDatabase } from "../_lib/database";

export const config = { api: { bodyParser: false } };

type ApiRequest = AsyncIterable<Uint8Array> & {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
};
type ApiResponse = {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(body: unknown): void;
};

type NeonWebhookPayload = {
  event_type?: string;
  user?: { email?: string };
};

function header(req: ApiRequest, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

async function readRawBody(req: ApiRequest): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const value = Buffer.from(chunk);
    size += value.length;
    if (size > 64 * 1024) throw new Error("Webhook payload too large.");
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function verifyWebhook(req: ApiRequest, rawBody: string): Promise<NeonWebhookPayload> {
  const signature = header(req, "neon-better-auth-signature");
  const kid = header(req, "neon-better-auth-signature-kid");
  const timestamp = header(req, "neon-better-auth-timestamp");
  const authBase = process.env.NEON_AUTH_BASE_URL?.trim();
  if (!signature || !kid || !timestamp || !authBase) throw new Error("Missing Neon webhook verification data.");

  const timestampNumber = Number(timestamp);
  if (!Number.isFinite(timestampNumber) || Math.abs(Date.now() - timestampNumber) > 5 * 60 * 1000) {
    throw new Error("Neon webhook timestamp is invalid or stale.");
  }

  const jwksResponse = await fetch(authBase.replace(/\/$/, "") + "/.well-known/jwks.json");
  if (!jwksResponse.ok) throw new Error("Unable to retrieve Neon webhook signing keys.");
  const jwks = await jwksResponse.json() as { keys?: Array<JsonWebKey & { kid?: string }> };
  const jwk = jwks.keys?.find((key) => key.kid === kid);
  if (!jwk) throw new Error("Neon webhook signing key was not found.");

  const [headerB64, emptyPayload, signatureB64] = signature.split(".");
  if (!headerB64 || emptyPayload !== "" || !signatureB64) throw new Error("Malformed detached webhook signature.");
  const payloadB64 = Buffer.from(rawBody, "utf8").toString("base64url");
  const signedPayload = Buffer.from(`${timestamp}.${payloadB64}`, "utf8").toString("base64url");
  const signingInput = `${headerB64}.${signedPayload}`;
  const publicKey = createPublicKey({ key: jwk as unknown as import("node:crypto").JsonWebKey, format: "jwk" });
  const valid = verifySignature(
    null,
    Buffer.from(signingInput, "utf8"),
    publicKey,
    Buffer.from(signatureB64, "base64url"),
  );
  if (!valid) throw new Error("Neon webhook signature is invalid.");

  return JSON.parse(rawBody) as NeonWebhookPayload;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const payload = await verifyWebhook(req, await readRawBody(req));
    if (payload.event_type !== "user.before_create") {
      return res.status(200).json({ success: true });
    }

    const email = typeof payload.user?.email === "string"
      ? payload.user.email.trim().toLowerCase()
      : "";
    if (!email) {
      return res.status(200).json({
        allowed: false,
        error_message: "Only pre-provisioned Karacter Hub team accounts can be created.",
        error_code: "TEAM_ACCOUNT_REQUIRED",
      });
    }

    const sql = getDeveloperDatabase();
    const rows = await sql`
      SELECT u.id
      FROM neon_auth."user" AS u
      WHERE lower(u.email) = ${email}
        AND u."emailVerified" = true
        AND COALESCE(u.banned, false) = false
        AND (u."banExpires" IS NULL OR u."banExpires" <= now())
        AND (
          EXISTS (
            SELECT 1 FROM neon_auth.account AS credential_account
            WHERE credential_account."userId" = u.id
              AND credential_account."providerId" = 'credential'
          )
          OR EXISTS (
            SELECT 1 FROM neon_auth.account AS github_account
            WHERE github_account."userId" = u.id
              AND github_account."providerId" = 'github'
              AND github_account."accountId" = '202744330'
              AND lower(u.email) = 'karacterbhad@gmail.com'
          )
        )
      LIMIT 1
    `;

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(200).json({
        allowed: false,
        error_message: "Only pre-provisioned Karacter Hub team accounts can be created.",
        error_code: "TEAM_ACCOUNT_REQUIRED",
      });
    }

    return res.status(200).json({ allowed: true });
  } catch {
    // Blocking webhook events fail closed. Do not expose database or signature details.
    return res.status(500).json({ allowed: false, error_message: "Team identity validation failed." });
  }
}

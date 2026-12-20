import { getDeveloperDatabase, DatabaseNotConfiguredError } from "../../_lib/database";

type ApiRequest = {
  method?: string;
  headers: { origin?: string; host?: string; [key: string]: string | string[] | undefined };
  body?: unknown;
};
type ApiResponse = {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(body: unknown): void;
};

function parseEmail(body: unknown): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const email = (body as Record<string, unknown>).email;
  if (typeof email !== "string") return null;
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return null;
  return normalized;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vary", "Origin");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  const host = typeof req.headers.host === "string" ? req.headers.host : "";
  try {
    if (!origin || new URL(origin).host !== host) {
      return res.status(403).json({ error: "Request origin is not allowed." });
    }
  } catch {
    return res.status(403).json({ error: "Request origin is not allowed." });
  }

  const email = parseEmail(req.body);
  if (!email) return res.status(400).json({ error: "A valid email address is required." });

  const authBase = process.env.NEON_AUTH_BASE_URL?.trim();
  if (!authBase) return res.status(503).json({ error: "Neon Auth is not configured." });

  try {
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

    // Do not disclose whether an email belongs to the internal team directory.
    // Unknown or unverified addresses receive the same outward response, but no OTP.
    if (Array.isArray(rows) && rows.length > 0) {
      const endpoint = authBase.replace(/\/$/, "") + "/email-otp/send-verification-otp";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, type: "sign-in" }),
      });
      if (!response.ok) {
        return res.status(502).json({ error: "The sign-in code could not be delivered. Try again shortly." });
      }
    }
    return res.status(202).json({
      accepted: true,
      message: "If this is a provisioned and verified team email, a sign-in code has been sent.",
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return res.status(503).json({ error: "The internal team directory is not configured." });
    }
    return res.status(503).json({ error: "The internal team directory could not be checked." });
  }
}

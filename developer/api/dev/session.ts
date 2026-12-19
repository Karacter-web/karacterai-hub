import { authenticateDeveloper } from "../_lib/neon-auth";

type ApiRequest = {
  method?: string;
  headers: { authorization?: string | string[] };
};

type ApiResponse = {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(body: unknown): void;
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vary", "Authorization");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const result = await authenticateDeveloper(req.headers.authorization);
  if (!result.ok) {
    return res.status(result.status).json({ authenticated: false, error: result.error });
  }

  return res.status(200).json({
    authenticated: true,
    user: { id: result.user.id },
  });
}

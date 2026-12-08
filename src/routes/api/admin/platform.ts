import { createFileRoute } from "@tanstack/react-router";

function retiredResponse(): Response {
  return Response.json(
    { error: "The legacy Admin AI platform runtime has been retired." },
    {
      status: 410,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        Pragma: "no-cache",
      },
    },
  );
}

/**
 * Compatibility tombstone for the retired Guardian/agent platform API.
 * Independent Admin Connect, Vault Secrets, and voice administration use
 * their own dedicated routes and do not depend on this endpoint.
 */
export const Route = createFileRoute("/api/admin/platform")({
  server: {
    handlers: {
      GET: async () => retiredResponse(),
      POST: async () => retiredResponse(),
      PATCH: async () => retiredResponse(),
      DELETE: async () => retiredResponse(),
    },
  },
});

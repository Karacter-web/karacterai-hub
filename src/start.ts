import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// CSRF middleware protects TanStack server-function requests. It is not an
// authentication layer and does not automatically protect file-route API handlers.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// Authentication is managed by the Karacter Hub BFF:
// - the browser receives an opaque HttpOnly session cookie, never Supabase tokens;
// - API handlers call authenticateRequest(request), which loads/decrypts the server-side
//   session and creates a user-scoped Supabase client for RLS-protected operations;
// - unsafe API requests enforce same-origin and double-submit CSRF checks in the BFF.
// This Start middleware's CSRF helper applies to server functions only; it is not the
// authentication or CSRF boundary for file-route API handlers.
export const startInstance = createStart(() => ({
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));

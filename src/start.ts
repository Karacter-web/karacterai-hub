import {
  createStart,
  createCsrfMiddleware,
  createMiddleware,
} from "@tanstack/react-start";

import { createSupabaseServerClient, hasSupabaseAuthCookie } from "./lib/supabase/server";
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

// Supabase SSR refreshes sessions in request middleware so any rotated tokens
// can be written to the outgoing response before route rendering completes.
// Only initialize the client when a native Supabase auth cookie is present;
// the existing BFF cookie remains in use until the route migration is complete.
const supabaseSessionMiddleware = createMiddleware().server(async ({ next }) => {
  if (hasSupabaseAuthCookie()) {
    try {
      await createSupabaseServerClient().auth.getClaims();
    } catch (error) {
      // Authentication is enforced by the relevant route/API handler. A
      // transient refresh failure must not make public pages unavailable.
      console.error("[Supabase] Session refresh check failed.", error);
    }
  }

  return next();
});

// CSRF middleware protects TanStack server-function requests. It is not an
// authentication layer and does not automatically protect file-route API handlers.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// The legacy BFF still authenticates existing API routes during this staged
// migration. Supabase SSR middleware independently handles native Supabase
// cookie refresh for requests that already carry a Supabase auth cookie.
export const startInstance = createStart(() => ({
  requestMiddleware: [errorMiddleware, supabaseSessionMiddleware, csrfMiddleware],
}));

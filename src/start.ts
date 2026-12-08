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

// Authentication currently has two explicit boundaries:
// - the browser Supabase session guards the client-rendered authenticated route tree;
// - API handlers call authenticateRequest(request) to validate the supplied bearer token.
// Do not add a global bearer-token middleware: it would not replace either boundary
// and would incorrectly assume every request is a server-function invocation.
export const startInstance = createStart(() => ({
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));

import { createServerOnlyFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";

export const getRequestCspNonce = createServerOnlyFn(() =>
  getRequestHeader("x-karacter-csp-nonce"),
);
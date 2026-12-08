import { describe, expect, it } from "vitest";

import {
  captureRequestError,
  consumeRequestCapturedError,
  runWithRequestErrorContext,
} from "@/lib/error-capture";

describe("request-scoped SSR error capture", () => {
  it("keeps concurrent request errors isolated", async () => {
    const firstError = new Error("first request failed");
    const secondError = new Error("second request failed");

    const firstRequest = runWithRequestErrorContext(async () => {
      captureRequestError(firstError);
      await new Promise((resolve) => setTimeout(resolve, 15));
      return consumeRequestCapturedError();
    });

    const secondRequest = runWithRequestErrorContext(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      captureRequestError(secondError);
      return consumeRequestCapturedError();
    });

    const [firstCaptured, secondCaptured] = await Promise.all([firstRequest, secondRequest]);
    expect(firstCaptured).toBe(firstError);
    expect(secondCaptured).toBe(secondError);
  });

  it("does not retain errors outside an active request context", () => {
    captureRequestError(new Error("unscoped error"));
    expect(consumeRequestCapturedError()).toBeUndefined();
  });

  it("consumes a captured error only once", () => {
    const error = new Error("one-time error");

    runWithRequestErrorContext(() => {
      captureRequestError(error);
      expect(consumeRequestCapturedError()).toBe(error);
      expect(consumeRequestCapturedError()).toBeUndefined();
    });
  });
});

import { AsyncLocalStorage } from "node:async_hooks";

type CapturedRequestError = {
  error: unknown;
  at: number;
};

type RequestErrorContext = {
  capturedError?: CapturedRequestError;
};

const requestErrorContext = new AsyncLocalStorage<RequestErrorContext>();
const TTL_MS = 5_000;

// Each incoming server request gets its own async context. AsyncLocalStorage keeps
// the context isolated across concurrent requests and through awaited h3 handlers.
export function runWithRequestErrorContext<T>(callback: () => T): T {
  return requestErrorContext.run({}, callback);
}

export function captureRequestError(error: unknown) {
  const context = requestErrorContext.getStore();
  if (context) context.capturedError = { error, at: Date.now() };
}

// h3's HTTPError can be serialized into a generic 500 response without its stack.
// Expand Error-like args before logging so the server log retains the cause chain.
const CAUSE_DEPTH_LIMIT = 5;
const DESCRIPTION_LENGTH_LIMIT = 8_000;

export function describeError(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < CAUSE_DEPTH_LIMIT && current != null; depth++) {
    if (!(current instanceof Error)) {
      parts.push(typeof current === "string" ? current : safeStringify(current));
      break;
    }
    const label = depth === 0 ? "" : "caused by: ";
    const status = describeStatus(current);
    parts.push(`${label}${current.stack ?? `${current.name}: ${current.message}`}${status}`);
    current = current.cause;
  }
  return parts.join("\n").slice(0, DESCRIPTION_LENGTH_LIMIT);
}

function describeStatus(error: Error): string {
  const { status, statusCode } = error as { status?: unknown; statusCode?: unknown };
  const value = status ?? statusCode;
  return typeof value === "number" ? ` (status ${value})` : "";
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function isErrorLike(value: unknown): value is Error {
  return value instanceof Error;
}

// Keep console logging intact, but capture errors only in the active request's
// async context. Errors outside a request are logged without entering shared state.
const originalConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const expanded = args.map((arg) => {
    if (!isErrorLike(arg)) return arg;
    captureRequestError(arg);
    return describeError(arg);
  });
  originalConsoleError(...expanded);
};

export function consumeRequestCapturedError(): unknown {
  const context = requestErrorContext.getStore();
  const captured = context?.capturedError;
  if (!context || !captured) return undefined;

  context.capturedError = undefined;
  if (Date.now() - captured.at > TTL_MS) return undefined;
  return captured.error;
}

/** Same-origin API fetch using the browser's native Supabase SSR cookie session. */
export function karacterFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  return fetch(input, {
    ...init,
    credentials: "same-origin",
    cache: init.cache ?? "no-store",
  });
}

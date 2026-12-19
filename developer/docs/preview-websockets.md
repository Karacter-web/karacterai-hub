# Building Blocks preview WebSocket gateway

## Status

The developer app now has a Vercel Node.js WebSocket endpoint that can proxy a browser WebSocket connection to a port inside the matching E2B sandbox.

The endpoint is a transport primitive. It does not by itself turn on Vite HMR for arbitrary projects. A Vite dev server must be started with its HMR WebSocket path set to the exact path returned by the preview-ticket endpoint.

## Connection path

1. The authenticated workspace client requests `POST /api/dev/sandboxes/preview-ticket` with a sandbox session ID and port.
2. The API verifies the Neon session and checks sandbox ownership plus workspace membership.
3. The API issues a random, short-lived preview capability and stores only its SHA-256 hash.
4. The response contains:
   - `previewUrl`: HTTP iframe URL.
   - `previewWsPath`: WebSocket gateway path scoped to the same session, port and ticket.
5. The browser opens a `wss://` connection to `previewWsPath`.
6. The Vercel function validates the ticket, checks that the sandbox is running, obtains the E2B traffic token server-side and tunnels frames to the sandbox port.
7. The E2B traffic token is never returned to the browser.

The gateway preserves the WebSocket subprotocol and query string. This is required for Vite's `vite-hmr` subprotocol and its own HMR token query parameter.

## Vite HMR configuration

For a Vite project, configure the dev server with the ticketed path before starting it:

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const hmrPath = process.env.BB_PREVIEW_WS_PATH;

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    strictPort: true,
    ws: hmrPath
      ? {
          protocol: "wss",
          clientPort: 443,
          path: hmrPath,
        }
      : undefined,
  },
});
```

Set `BB_PREVIEW_WS_PATH` to the exact `previewWsPath` returned by the API, then restart Vite. The preview iframe and WebSocket must use the same Vercel origin. Vite appends its own `?token=...` query parameter; the gateway preserves it when forwarding the connection to E2B.

The current workspace UI issues a preview ticket after the user starts a server. It does not yet automate stopping/restarting Vite with `BB_PREVIEW_WS_PATH`. That UI orchestration is a follow-up implementation task; do not claim HMR is active until it is wired and tested.

## Security controls

- Ticket is generated with 256 bits of randomness.
- Only a SHA-256 hash is stored in Neon.
- Ticket is scoped to one sandbox session and one port.
- Ticket expiry and sandbox running/expiry state are checked before the WebSocket upgrade.
- The gateway rejects cross-origin requests except the opaque `null` origin produced by the current sandboxed iframe. The high-entropy scoped ticket remains the browser capability.
- E2B traffic access is performed server-side.
- Per-message compression is disabled and payload size is capped at 1 MiB.
- Pending frames are bounded while the upstream E2B connection is opening.
- Both sides are closed when either side disconnects or fails.

## Runtime constraints

- Vercel WebSockets require Fluid Compute. This project enables it in `vercel.json`.
- The endpoint uses a 300-second maximum function duration on the current Hobby-compatible setting. Clients must reconnect after the function duration ends.
- Preview tickets expire no later than the sandbox session. They are capped at 20 minutes and are valid for reconnects after Vercel's five-minute function-duration boundary, as long as the sandbox remains active.
- End-to-end verification still requires a live E2B sandbox, a Vite server configured with the returned `previewWsPath`, and a browser edit test.

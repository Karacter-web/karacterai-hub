# Building Blocks — Karacter Hub Developer Platform

A separately deployed, private developer workspace contained in this repository.

## Application boundary

- Primary Karacter Hub application: repository root, deployed separately at `karacterhub.xyz`, uses its existing Supabase project and root environment configuration.
- Developer platform: this directory, intended for a separate Vercel project rooted at `developer/` and custom domain `dev.karacterhub.xyz`.
- Developer identity: a separate Neon project with Neon Managed Auth.
- Isolated execution: E2B sandboxes, controlled only by server-side services.
- GitHub and Vercel automation: server-side only, with narrow permissions and explicit approval gates.

## Local development

Requirements: Node.js 22 and npm.

```sh
cp .env.example .env.local
npm install
npm run dev
```

The landing UI can be explored without credentials. Authentication requires `VITE_NEON_AUTH_URL` and server-side Neon issuer/JWKS/allowlist configuration. The workspace now calls the Neon-backed workspace/project APIs and the E2B sandbox, file and terminal APIs; real execution remains unavailable until the isolated Neon schema/database URL and E2B key/template are configured.

## Environment variables

See [`.env.example`](./.env.example). Only `VITE_NEON_AUTH_URL` is public configuration. `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, the developer user-ID allowlist, database URLs, E2B keys, GitHub credentials and Vercel tokens remain server-only and must never use a `VITE_` prefix.

## Separate Vercel project (manual setup later)

1. Create a second Vercel project connected to this same GitHub repository.
2. Set Root Directory to `developer`.
3. Set Framework Preset to Vite, Build Command to `npm run build`, Output Directory to `dist`.
4. Add `dev.karacterhub.xyz` to this developer project only.
5. Add the developer environment variables after the Neon/E2B integrations are provisioned.
6. Keep the primary `karacter-hub` Vercel project, its root directory, root environment variables and production domain unchanged.
7. For this app's API handlers, retain the `api/` directory at the project root (`developer/api/`) so Vercel deploys the serverless functions alongside the Vite output.

## Authentication status

The sign-in UI is for existing Neon Auth identities only. There is no public registration flow. The client obtains a Neon Auth JWT and calls the protected `/api/dev/session` endpoint before considering a private route authenticated. The API verifies the token signature with the configured Neon JWKS, checks its issuer and expiration, and enforces `KARACTERHUB_DEVELOPER_USER_IDS`. Shared API authorization logic lives in `api/_lib/neon-auth.ts` and must be reused by every future private API route.

The connected Neon project was inspected successfully: `karacterhub-dev` (`super-silence-76036824`), region `aws-us-east-2`, PostgreSQL 18. Its only observed branch is `production`, also the default branch. Neon Managed Auth is enabled; email/password is enabled, public sign-up is disabled, and GitHub OAuth is configured. The verified browser Auth URL and server JWKS endpoint are prefilled in `.env.example`. The current trusted origins are recorded in `developer/database/README.md`; localhost is not yet allowed. The branch is currently not protected. Do not apply development migrations to this default branch.

## E2B status

The E2B server foundation is implemented. Build a Node 22 template from this directory with `npm run e2b:build-template` after setting server-only `E2B_API_KEY`. The default name is `building-blocks-node22`; set server-only `E2B_TEMPLATE_ID` to the template name/ID returned by E2B. Sandbox outbound internet access is disabled by default (`E2B_ALLOW_INTERNET_ACCESS=false`) to reduce data-exfiltration risk from untrusted project files or prompt-injected commands. This means npm installs, GitHub clones and other outbound network calls will not work inside the sandbox until the owner deliberately enables egress. For future use, prefer an explicit network allowlist over unrestricted access. Runtime handlers require the isolated `developer_platform` schema and the connection string for its branch in server-only `DATABASE_URL`.

The preview uses a short-lived (10-minute) random ticket scoped to one active sandbox session and port. Only its SHA-256 hash is stored in Neon. The proxy attaches E2B's private `e2b-traffic-access-token` header server-side; that token is never sent to the browser. It relays bounded JSON/text HTTP API requests (2 MB request body cap), rewrites common asset paths, and streams responses with a 4 MB cap. Multipart uploads and WebSocket/HMR forwarding are not implemented yet, and the preview has not been runtime-tested.

The workspace includes a Gemini coding agent through the AI SDK's direct Google provider (not Vercel AI Gateway). It can inspect files and run predefined validation scripts in read-only mode. The user must enable edit mode before the model receives file-write and custom shell-command tools. Agent execution runs inside the user's E2B sandbox; the Google API key stays in the developer server and is never injected into the sandbox. Agent tool loops are capped at four steps, commands at 15 seconds, and tool output at 12 KB per stream. Vercel config assigns a 60-second maximum duration to the agent function; deployment still depends on the Vercel plan's function-duration allowance.

## Current scope

The landing page, sign-in UI, dashboard with recent activity, database-backed workspace/project UI, E2B execution APIs, Gemini coding-agent panel, activity page and settings page are implemented in the feature branch. Neon project/auth settings were inspected read-only. No Neon schema/migrations, E2B sandbox/template, Vercel project or DNS record has been changed or provisioned.

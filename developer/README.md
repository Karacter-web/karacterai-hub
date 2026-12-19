# Building Blocks — Karacter Hub Developer Platform

A separately deployed, private developer workspace contained in this repository.

## Application boundary

- Primary Karacter Hub application: repository root, deployed separately at `karacterhub.xyz`, uses its existing Supabase project and root environment configuration.
- Developer platform: this directory, intended for a separate Vercel project rooted at `developer/` and custom domain `dev.karacterhub.xyz`.
- Developer identity and data: the separate Neon project `karacter-hub-dev` (`wispy-firefly-82004345`), not the primary app's Supabase project.
- Isolated execution: E2B sandboxes, controlled only by server-side services.
- GitHub and Vercel automation: server-side only, with narrow permissions and explicit approval gates.

## Local development

Requirements: Node.js 22 and npm.

```sh
cp .env.example .env.local
npm install
npm run dev
```

The landing UI can be explored without credentials. Authentication requires `VITE_NEON_AUTH_URL` and server-side Neon issuer/JWKS configuration. The workspace APIs require the isolated Neon schema and server-only database URL. E2B execution additionally requires the E2B API key and a built template.

## Environment variables

See [`.env.example`](./.env.example). Only `VITE_NEON_AUTH_URL` is public configuration. `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, database URLs, E2B keys, GitHub credentials and Vercel tokens remain server-only and must never use a `VITE_` prefix.

## Separate Vercel project

1. Create a second Vercel project connected to this same GitHub repository.
2. Set Root Directory to `developer`.
3. Use the Vite framework preset, `npm run build` as the build command and `dist` as the output directory.
4. Keep the `api/` directory at the root of this project root (`developer/api/`) so Vercel can deploy its serverless functions.
5. Add `dev.karacterhub.xyz` to this developer project only.
6. Add the variables from `.env.example` in the new project's settings. Use separate Preview and Production scopes as appropriate.
7. Keep the primary Vercel project, its repository-root configuration, environment variables and production domain unchanged.

A second Vercel project can use the same Git repository. Its Root Directory, build configuration, environment variables, deployments and domains are independently configured; it does not require a second repository.

## Authentication status

Email/password registration uses six-digit email OTP verification; GitHub OAuth remains available. The server validates Neon Auth JWT signatures using the configured JWKS, exact issuer, allowed signing algorithm and expiration. There is no developer user-ID allowlist and no temporary access-mode bypass. After identity verification, each private API handler must enforce resource-level authorization using workspace membership and ownership in the isolated `developer_platform` database. The JWT subject identifies the authenticated account for those ownership checks; it is not an allowlist. MFA/TOTP, passkeys/WebAuthn, recovery codes, trusted-device controls and fresh authentication for sensitive actions are planned security work and must be implemented before private beta.

The connected Neon project was inspected read-only: `karacter-hub-dev` (`wispy-firefly-82004345`), region `aws-us-east-2`, PostgreSQL 18. Its default branch is `development` (`br-square-cake-bnvj8kvd`). Neon Managed Auth is enabled. Email/password is enabled with sign-up disabled; GitHub OAuth is configured and Google's shared development provider is present. Trusted origins currently include `https://dev.karacterhub.xyz`; localhost is allowed. The branch is not protected. Its `neon_auth` schema exists, while the `public` schema has no application tables. The `developer_platform` migration has not been applied.

## E2B status

The E2B server foundation is implemented. Build a Node 22 template from this directory with `npm run e2b:build-template` after setting server-only `E2B_API_KEY`. A manual GitHub Actions workflow (`E2B Template Build`) is also provided; configure the repository Actions secret `E2B_API_KEY`, then run it from Actions → E2B Template Build → Run workflow. It prints the resulting template ID to the workflow summary. The default name is `building-blocks-node22`; set server-only `E2B_TEMPLATE_ID` to the template name/ID returned by E2B. Sandbox outbound internet access is disabled by default (`E2B_ALLOW_INTERNET_ACCESS=false`). This means npm installs, GitHub clones and other outbound network calls will not work inside the sandbox until egress is deliberately enabled. Prefer an explicit network allowlist over unrestricted access. Runtime handlers require the isolated `developer_platform` schema and the connection string for this Neon project's development branch in server-only `DATABASE_URL`.

The preview uses a short-lived (10-minute) random ticket scoped to one active sandbox session and port. Only its SHA-256 hash is stored in Neon. The proxy attaches E2B's private `e2b-traffic-access-token` header server-side; that token is never sent to the browser. It relays bounded JSON/text HTTP API requests (2 MB request body cap), rewrites common asset paths, and streams responses with a 4 MB cap. Multipart uploads and WebSocket/HMR forwarding are not implemented yet, and the preview has not been runtime-tested.

The workspace includes a Gemini coding agent through the AI SDK's direct Google provider (not Vercel AI Gateway). It can inspect files and run predefined validation scripts in read-only mode. The user must enable edit mode before the model receives file-write and custom shell-command tools. Agent execution runs inside the user's E2B sandbox; the Google API key stays in the developer server and is never injected into the sandbox. Agent tool loops are capped at four steps, commands at 15 seconds, and tool output at 12 KB per stream. Vercel config assigns a 60-second maximum duration to the agent function; deployment still depends on the Vercel plan's function-duration allowance.

## Current scope

The landing page, sign-in UI, dashboard, workspace/project UI, E2B execution APIs, Gemini coding-agent panel, activity page and settings page are implemented in the feature branch. The new Neon project and its Auth settings were inspected; public sign-up was disabled. No Neon schema migration, E2B sandbox/template, Vercel project or DNS record has been provisioned.

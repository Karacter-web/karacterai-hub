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

The UI can be explored without Neon or E2B credentials. Until `VITE_NEON_AUTH_URL` is configured, authentication remains deliberately unavailable and protected pages show a setup state. The workspace is currently an interface shell; it does not execute commands or create real sandboxes.

## Environment variables

See [`.env.example`](./.env.example). Only `VITE_NEON_AUTH_URL` is public configuration. `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, the developer user-ID allowlist, database URLs, E2B keys, GitHub credentials and Vercel tokens remain server-only and must never use a `VITE_` prefix.

## Separate Vercel project (manual setup later)

1. Create a second Vercel project connected to this same GitHub repository.
2. Set Root Directory to `developer`.
3. Set Framework Preset to Vite, Build Command to `npm run build`, Output Directory to `dist`.
4. Add `dev.karacterhub.xyz` to this developer project only.
5. Add the developer environment variables after the Neon/E2B integrations are provisioned.
6. Keep the primary `karacter-hub` Vercel project, its root directory, root environment variables and production domain unchanged.

## Authentication status

The sign-in UI is for existing Neon Auth identities only. There is no public registration flow. The client obtains a Neon Auth JWT and calls the protected `/api/dev/session` endpoint before considering a private route authenticated. The API verifies the token signature with the configured Neon JWKS, checks its issuer and expiration, and enforces `KARACTERHUB_DEVELOPER_USER_IDS`. Shared API authorization logic lives in `api/_lib/neon-auth.ts` and must be reused by every future private API route.

The connected Neon project was inspected successfully: `karacterhub-dev` (`super-silence-76036824`), region `aws-us-east-2`, PostgreSQL 18. Its only observed branch is `production`, also the default branch. Neon Managed Auth is enabled; email/password is enabled, public sign-up is disabled, and GitHub OAuth is configured. The exact base URL/JWKS URL and trusted-origin state are recorded in `developer/database/README.md`. The branch is currently not protected. Do not apply development migrations to this default branch.

## E2B status

The workspace currently presents the editor, file tree, terminal and preview surfaces. They are intentionally non-executing until the backend integration is implemented and `E2B_API_KEY` is configured. Do not simulate successful sandbox operations.

## Current scope

The landing page, sign-in UI, dashboard, workspace shell, activity page and settings page are implemented as a first interface milestone. No Neon project, database, OAuth provider, E2B sandbox, Vercel project or DNS record has been provisioned or changed.

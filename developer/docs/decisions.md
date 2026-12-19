# Developer Platform — Decision and Progress Log

Last updated: 2026-12-19

## Accepted decisions

1. Keep the developer platform in the existing `Karacter-web/karacterai-hub` repository under `developer/`, outside the primary application's `src/` tree.
2. Deploy it as an independent Vercel project rooted at `developer/`, intended to use `dev.karacterhub.xyz`. The existing `karacterhub.xyz` production app remains a different project and deployment.
3. Keep the root `.env`, root `.env.example`, root Supabase configuration, primary auth and primary database ownership unchanged.
4. Use a separate Neon PostgreSQL project and Neon Managed Auth for developer identity and data. Authentication is invite/existing-account only: email/password and GitHub OAuth; no public sign-up.
5. Use Node.js 22, TypeScript, React and Vite for the isolated developer app. Avoid coupling its build to the root TanStack Start application.
6. Use E2B as the isolated execution environment. E2B credentials and execution operations remain server-side.
7. Never pass production Supabase credentials or real primary-user data into the developer app or E2B sandboxes.
8. Keep code changes on `feat/developer-platform-foundation`. Do not merge, deploy or modify production infrastructure without approval.

## Initial interface scope

- Landing page: “Building Blocks — A gaming room where coding and learning meet.”
- Landing Start button: shows a “Coming soon” notification.
- Brand mark opens the sign-in page.
- Sign-in only: email/password and GitHub OAuth UI; no sign-up.
- Dashboard: welcome, activity summary, quick actions and navigation.
- Workspace: responsive file explorer, editor surface, terminal and preview surface.
- Activity and Settings route shells.
- Add `noindex,nofollow` metadata to discourage search indexing; this is not an access-control mechanism.

## Implementation status

- [x] Separate developer directory and independent Vite application scaffold.
- [x] Separate developer environment template; no root `.env` changes.
- [x] Landing, sign-in, dashboard, workspace, activity and settings UI shells.
- [x] Mobile-responsive sidebar and workspace layout.
- [x] Neon Managed Auth integration point using the current `@neon/auth` SDK (email/password and GitHub OAuth).
- [x] Verify dependency installation, TypeScript checks and production build from `developer/` (GitHub Actions passed on commit `1c0b683c91be2bf5578ddb14c31c89df5de83c5f`; the final head also includes a copy-only notification text adjustment).
- [x] Add a shared server-side Neon JWT verifier using the configured JWKS, exact issuer, EdDSA signature and expiration checks.
- [x] Add protected `GET /api/dev/session` endpoint with issuer-pinned Neon JWT verification; do not use developer user-ID allowlists.
- [x] Require the client to receive a positive server verification before treating dashboard/workspace routes as authenticated.
- [x] Read the connected Neon project's base URL, JWKS URL, authentication methods and trusted origins.
- [ ] Verify Neon issuer/JWKS environment variables in the isolated developer Vercel project. Add `http://localhost:5173` to trusted origins only if local browser testing is needed.
- [x] Inspect connected Neon project and confirm existing-user-only Managed Auth settings; no DB writes performed.
- [x] Prepare a non-applied SQL migration for the dedicated `developer_platform` schema.
- [x] Add a server-only Neon HTTP SQL client.
- [x] Add user-scoped workspace and project list/create API endpoints; both require the verified Neon identity.
- [ ] Create an isolated Neon branch, apply and validate the migration there, then set `DATABASE_URL` to that branch.
- [x] Add server-side E2B sandbox create/stop lifecycle, with Neon persistence and membership checks.
- [x] Add bounded terminal command and filesystem APIs; reject path traversal and symlink traversal.
- [x] Add Node 22 E2B template build script and seed starter files.
- [x] Add 10-minute, session/port-scoped preview tickets; persist only SHA-256 ticket hashes.
- [x] Add HTTP preview proxy that uses the E2B private traffic token server-side and caps streamed responses at 4 MB.
- [x] Connect workspace UI to Neon workspace/project APIs, E2B sandbox lifecycle, file editing and terminal execution.
- [ ] Add WebSocket/HMR proxying and verify preview routing in a live E2B sandbox.
- [x] Add a Gemini coding-agent endpoint using AI SDK and the direct Google provider; Vercel AI Gateway is not enabled.
- [x] Default the agent to read-only file inspection and predefined validation tools; only expose write-file and arbitrary shell tools when the user explicitly enables edit mode.
- [ ] Configure the server-side Google Gemini API key and model ID, then validate real agent tool-calling in E2B.
- [x] Configure Vercel function maxDuration to 60 seconds for the agent endpoint and 30 seconds for sandbox operations. Actual plan entitlement must be verified before deployment.
- [ ] Implement GitHub branch/PR workflows and Vercel preview/deployment workflows with approval gates.
- [ ] Create separate Vercel project, add `dev.karacterhub.xyz`, and configure isolated environment variables.
- [ ] Security review, mobile QA and end-to-end testing.

## Security and correctness notes

- Server auth verifies Neon JWT signatures, issuer and expiration using JWKS. No developer user-ID allowlist or temporary access-mode bypass is used. Runtime validation against a real authenticated Neon session remains required.
- Workspace, project, sandbox and preview handlers require a verified developer JWT before database/E2B operations. Runtime integration still requires the isolated schema/database URL and E2B template/key.
- A browser session check or hidden navigation item is never sufficient authorization for sandbox, GitHub, Vercel or database operations. Reuse `authenticateDeveloper` on every future private API handler, then enforce resource-level membership/ownership. Implement MFA/TOTP, passkeys/WebAuthn, recovery codes, trusted-device management and fresh authentication before private beta.
- The backend fails closed until `NEON_AUTH_BASE_URL` and `NEON_AUTH_JWKS_URL` are configured. Each resource API must separately enforce workspace membership and ownership.
- The workspace UI can start/stop a sandbox, read/write files, run terminal commands and request a private HTTP preview once the DB schema/connection and E2B credentials/template exist.
- The Gemini coding agent runs tools inside E2B, not the server runtime. Its Google API key remains server-side and is never forwarded into the sandbox. Read-only is default; explicit edit mode unlocks file writes and arbitrary sandbox shell commands.
- HTTP preview uses a random 10-minute ticket stored only as a SHA-256 hash; the E2B traffic token stays server-side. WebSocket/HMR proxying remains pending.
- A `noindex` directive only asks compliant crawlers not to index content. Real protection comes from authentication, authorization, private deployment controls and server-side checks.
- No secrets are included in this repository. Neon project/Auth details were inspected read-only; no Neon schema, migration or data was changed. E2B/GitHub/Vercel credentials remain unconfigured.

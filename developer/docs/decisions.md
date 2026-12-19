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
- [x] Add a fail-closed developer user-ID allowlist and protected `GET /api/dev/session` endpoint.
- [x] Require the client to receive a positive server verification before treating dashboard/workspace routes as authenticated.
- [x] Read the connected Neon project's base URL, JWKS URL, authentication methods and trusted origins.
- [ ] Add the verified Neon URLs and explicitly approved user IDs to the isolated developer environment. Add `http://localhost:5173` to trusted origins only if local browser testing is needed.
- [ ] Provision Neon project, configure email/password and GitHub OAuth, set trusted origins.
- [x] Prepare a non-applied SQL migration for the dedicated `developer_platform` schema.
- [x] Add a server-only Neon HTTP SQL client.
- [x] Add user-scoped workspace list and create API endpoints; both require the verified Neon identity.
- [ ] Create an isolated Neon branch, apply and validate the migration there, then set `DATABASE_URL` to that branch.
- [ ] Implement E2B sandbox lifecycle, file operations, terminal sessions and preview proxy.
- [ ] Implement GitHub branch/PR workflows and Vercel preview/deployment workflows with approval gates.
- [ ] Create separate Vercel project, add `dev.karacterhub.xyz`, and configure isolated environment variables.
- [ ] Security review, mobile QA and end-to-end testing.

## Security and correctness notes

- The UI milestone now includes one server-side authentication gate, but it is not yet runtime-validated against the connected Neon project. No sensitive data or sandbox/GitHub/Vercel operations are exposed by the current API.
- A browser session check or hidden navigation item is never sufficient authorization for sandbox, GitHub, Vercel or database operations. Reuse `authenticateDeveloper` on every future private API handler.
- The backend fails closed until `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL` and a non-empty `KARACTERHUB_DEVELOPER_USER_IDS` allowlist are configured.
- The E2B workspace surfaces explicitly report that no sandbox is connected; Run and terminal execution remain disabled.
- A `noindex` directive only asks compliant crawlers not to index content. Real protection comes from authentication, authorization, private deployment controls and server-side checks.
- No secrets are included in this repository. The Neon connection is owner-reported; the integration could not currently resolve Neon project-listing calls, so no project settings or database state were changed or assumed. E2B/GitHub/Vercel credentials remain unconfigured.

# Manual Setup Checklist — When the UI Milestone Is Ready

Do not perform these steps in the primary Karacter Hub Vercel project or Supabase project.

## Neon Console

1. Use the verified project `karacterhub-dev` (`super-silence-76036824`); do not create a duplicate project.
2. Its only observed branch is `production`, which is also the default branch. Do not apply the developer-platform migration to this branch. Create a dedicated development branch before schema changes.
3. Neon Managed Auth is already enabled. Email/password is enabled and public sign-up is disabled. GitHub OAuth is already configured.
4. The currently trusted origins are `https://dev.karacterhub.xyz` and `https://dev-server.vercel.app`. Localhost is currently disabled. Add `http://localhost:5173` only when local browser authentication testing is needed.
5. Use the base URL and JWKS URL shown in `developer/database/README.md`. Add the base URL as both `VITE_NEON_AUTH_URL` (public browser config) and `NEON_AUTH_BASE_URL` (server-only issuer config); add the JWKS URL as `NEON_AUTH_JWKS_URL`.
6. Add the exact Neon Auth user IDs explicitly approved for developer-platform access as comma-separated `KARACTERHUB_DEVELOPER_USER_IDS`. The API intentionally rejects all users when this allowlist is empty. Do not automatically allow every existing Neon Auth identity.
7. Create the dedicated Neon development branch, apply the reviewed migration there, and verify the `developer_platform` tables before enabling workspace storage.
8. Obtain the connection string for that isolated branch (not the current default `production` branch) and add it only as server-side `DATABASE_URL`.
9. Do not paste credentials into chat or commit them.

## E2B

1. Create or select the E2B organization/project for this developer platform.
2. Create a dedicated API key with the minimum available scope.
3. Add it only as the server-side `E2B_API_KEY` environment variable.
4. Build the Node 22 template from `developer/` using `npm run e2b:build-template`.
5. Set server-only `E2B_TEMPLATE_ID` to the resulting template name or ID.

## GitHub

1. Prefer a GitHub App installed only on `Karacter-web/karacterai-hub`.
2. Grant only required repository metadata, contents, pull-request and checks permissions.
3. Keep the private key server-side. Do not use a broad personal access token unless the GitHub App route is unavailable and the owner approves the narrower fallback.

## Vercel

1. Create a new Vercel project from the existing repository.
2. Set Root Directory to `developer`.
3. Configure the build from this directory: `npm install`, `npm run build`, output `dist`.
4. Assign `dev.karacterhub.xyz` to this project, not to the existing primary app project.
5. Add `VITE_NEON_AUTH_URL` as the public auth endpoint.
6. Add database, E2B, GitHub and Vercel API credentials only when their server-side integrations are implemented.
7. Keep Preview and Production variables separate. Never copy primary Supabase production secrets into this project.

## Before enabling real workspace operations

- Configure and runtime-test the server-side Neon session verification and developer allowlist against the connected project.
- Create a dedicated Neon development branch before applying `database/migrations/0001_developer_platform.sql`; do not run it on the current default `production` branch.
- Add CSRF/origin checks and rate limits to state-changing APIs.
- Validate sandbox ownership on every request.
- Apply E2B timeout, resource and network policies.
- Add audit events for sandbox creation, terminal commands, repository writes and deployments.
- Require explicit user approval before branch pushes, PR creation/updates, or deployment promotion.

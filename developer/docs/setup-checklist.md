# Manual Setup Checklist — When the UI Milestone Is Ready

Do not perform these steps in the primary Karacter Hub Vercel project or Supabase project.

## Neon Console

1. Use the dedicated Neon Console project that the owner has connected; do not create a duplicate project.
2. Confirm its project ID and default branch before any database operation.
3. Confirm Neon Managed Auth is enabled on that branch.
4. Enable email/password authentication and configure GitHub OAuth with the intended OAuth application credentials.
5. Add local development origin `http://localhost:5173` and the eventual production origin `https://dev.karacterhub.xyz` to Neon Auth trusted origins.
6. Keep user creation invite-only; disable public registration. Only previously provisioned identities should sign in.
7. Copy the Neon Auth base URL and the JWKS URL from the connected branch's Neon Auth project information.
8. Add the base URL as both `VITE_NEON_AUTH_URL` (public browser config) and `NEON_AUTH_BASE_URL` (server-only issuer config). Add the JWKS URL as `NEON_AUTH_JWKS_URL`.
9. Add the exact existing Neon Auth user IDs permitted to use this developer app as comma-separated `KARACTERHUB_DEVELOPER_USER_IDS`. The API intentionally rejects all users when this allowlist is empty.
10. Keep the PostgreSQL connection string server-only as `DATABASE_URL`. Do not paste credentials into chat or commit them.

## E2B

1. Create or select the E2B organization/project for this developer platform.
2. Create a dedicated API key with the minimum available scope.
3. Add it only as the server-side `E2B_API_KEY` environment variable after backend endpoints are implemented.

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
- Add CSRF/origin checks and rate limits to state-changing APIs.
- Validate sandbox ownership on every request.
- Apply E2B timeout, resource and network policies.
- Add audit events for sandbox creation, terminal commands, repository writes and deployments.
- Require explicit user approval before branch pushes, PR creation/updates, or deployment promotion.

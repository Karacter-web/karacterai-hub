# Manual Setup Checklist — When the UI Milestone Is Ready

Do not perform these steps in the primary Karacter Hub Vercel project or Supabase project.

## Neon Console

1. Create a separate Neon project for the developer platform.
2. Enable Neon Managed Auth.
3. Enable email/password authentication.
4. Enable GitHub OAuth and configure the GitHub OAuth application credentials in Neon.
5. Add local development origin `http://localhost:5173` and the eventual production origin `https://dev.karacterhub.xyz` to Neon Auth trusted origins.
6. Keep user creation invite-only; do not enable public registration.
7. Copy the Neon Auth URL. It is the only Neon value currently required by the browser client.
8. Keep the PostgreSQL connection string server-only for the later backend/data layer.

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

- Complete server-side Neon session verification and developer allowlist enforcement.
- Add CSRF/origin checks and rate limits to state-changing APIs.
- Validate sandbox ownership on every request.
- Apply E2B timeout, resource and network policies.
- Add audit events for sandbox creation, terminal commands, repository writes and deployments.
- Require explicit user approval before branch pushes, PR creation/updates, or deployment promotion.

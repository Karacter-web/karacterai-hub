# Setup Checklist — Building Blocks

Do not perform these steps in the primary Karacter Hub Vercel project or Supabase project.

## Neon — connected isolated project

- Project: `karacter-hub-dev` (`wispy-firefly-82004345`)
- Region: `aws-us-east-2`; PostgreSQL 18.
- Default branch: `development` (`br-square-cake-bnvj8kvd`); currently unprotected.
- Neon Auth is enabled. Email/password sign-in and sign-up are temporarily enabled for OTP registration testing. GitHub OAuth is configured; Google's shared development provider is present.
- Trusted origin: `https://dev.karacterhub.xyz`. Localhost is allowed.
- The `neon_auth` schema exists. The `public` schema has no application tables. The `developer_platform` migration has not been applied.

1. Use this project; do not create a duplicate.
2. Keep developer-platform tables in the dedicated `developer_platform` schema. Do not modify Neon Auth tables or create app tables in `public`.
3. Review the proposed `database/migrations/0001_developer_platform.sql`, then apply it only to the `development` branch after explicit approval. Verify the resulting tables.
4. Obtain the connection string for this branch and add it only as server-side `DATABASE_URL`.
5. Add `VITE_NEON_AUTH_URL` using the verified Neon Auth base URL from `.env.example`; add the same issuer as `NEON_AUTH_BASE_URL` and the JWKS endpoint as `NEON_AUTH_JWKS_URL`.
6. Do not configure a developer user-ID allowlist or temporary access-mode variable. The API validates the Neon JWT; database handlers enforce ownership and workspace membership.
7. Do not paste credentials into chat or commit them.

## E2B

1. Create or select the E2B organization/project for this developer platform.
2. Create a dedicated API key with the minimum available scope.
3. Add it only as the server-side `E2B_API_KEY` environment variable in the new Vercel project.
4. Build the Node 22 template from `developer/` using `npm run e2b:build-template`.
5. Set server-only `E2B_TEMPLATE_ID` to the resulting template name or ID.
6. Keep `E2B_ALLOW_INTERNET_ACCESS=false` unless outbound access is required and its security implications are accepted.

## GitHub

1. Prefer a GitHub App installed only on `Karacter-web/karacterai-hub`.
2. Grant only required repository metadata, contents, pull-request and checks permissions.
3. Keep the private key server-side. Do not use a broad personal access token unless the GitHub App route is unavailable and the owner approves the narrower fallback.

## Separate Vercel project

1. Create a new Vercel project connected to the same `Karacter-web/karacterai-hub` repository.
2. Set Root Directory to `developer`; this keeps the existing primary app's repository-root Vercel project independent.
3. Select Vite, build command `npm run build`, output directory `dist`. Ensure `developer/api/` remains included as the Vercel Functions directory.
4. Add `dev.karacterhub.xyz` to this new project only.
5. Add `VITE_NEON_AUTH_URL` and the server-side Neon, E2B, Gemini, GitHub and optional Vercel variables to this project's Environment Variables. Never copy the primary app's Supabase production secrets.
6. Add `E2B_API_KEY` as a sensitive server-side variable, not a `VITE_` variable. Add it to Preview and Production scopes only where required.
7. Keep Preview and Production values separate. Redeploy after changing environment variables.

## Before enabling real workspace operations

- Configure and runtime-test server-side Neon JWT signature, issuer and expiry verification. Confirm each database/E2B handler enforces ownership and workspace membership.
- Apply and verify the migration only on the isolated `development` branch.
- Add CSRF/origin checks and rate limits to state-changing APIs.
- Validate sandbox ownership on every request.
- Apply E2B timeout, resource and network policies.
- Add audit events for sandbox creation, terminal commands, repository writes and deployments.
- Require explicit user approval before branch pushes, PR creation/updates, or deployment promotion.

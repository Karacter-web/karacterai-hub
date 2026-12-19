# Build and Security Validation Plan

## Current build gate

The isolated app is validated from `developer/` only:

1. `npm install --no-audit --no-fund`
2. `npm run typecheck`
3. `npm run build`

The GitHub Actions workflow `.github/workflows/developer-platform.yml` runs these checks when developer-platform files change.

## Manual QA after a preview deployment

- Public landing route renders without a Neon connection.
- Logo routes to `/auth`; Start displays the Coming Soon notice.
- Email/password and GitHub login are only enabled after Neon Auth is configured.
- No sign-up UI is present.
- Unauthenticated visitors are redirected away from the client-side dashboard/workspace routes.
- Mobile navigation opens, closes and routes correctly.
- Workspace shows a clear disconnected state; Run and terminal controls cannot execute until the E2B backend exists.
- All private data and privileged actions remain unavailable until server-side session checks and authorization are implemented.

## Explicitly not validated yet

- Real Neon authentication, GitHub OAuth callback and trusted-origin behavior against the connected project.
- Live API request using the verified JWKS URL and issuer against a signed-in Neon session.
- Runtime allowlist testing using explicitly approved Neon user IDs.
- Local login flow until localhost is added to Neon Auth trusted origins.
- Neon schema, migrations or data access (not yet implemented).
- E2B sandbox lifecycle, terminal, filesystem and preview (not yet implemented).
- GitHub App permissions and repository actions.
- Vercel project isolation, custom domain and deployment protection.
- End-to-end security review.

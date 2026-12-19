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
- Workspace loads or creates only the signed-in user's workspace and project.
- Sandbox start/stop, terminal, file read/write and preview-ticket controls show clear errors when server configuration is absent.
- Unauthorized users cannot access another user's projects or sandbox sessions.

## Explicitly not validated yet

- Real Neon authentication, GitHub OAuth callback and trusted-origin behavior against the connected project.
- Live API request using the verified JWKS URL and issuer against a signed-in Neon session.
- Runtime allowlist testing using explicitly approved Neon user IDs.
- Local login flow until localhost is added to Neon Auth trusted origins.
- Neon schema and migration application on an isolated development branch (migration is prepared but unapplied).
- Live workspace/project database calls against the isolated branch.
- E2B template build, sandbox lifecycle, 30-second command timeout, output cap, file size/path/symlink rules and cleanup.
- Preview ticket expiration and replay behavior, SHA-256 ticket storage, HTTP proxy auth header, streamed 4 MB body cap, MIME/path rewrites.
- JSON/text preview requests preserve method, content type, body and authorization headers within the 2 MB request cap; multipart is not supported.
- Vercel function maxDuration settings are accepted by the selected deployment plan.
- Preview WebSockets/HMR (not implemented).
- Gemini agent works only for an allowlisted Neon identity with an owned active E2B session.
- Read-only mode exposes file listing/reading and predefined checks, but no write-file or arbitrary shell tools.
- Edit mode exposes bounded file writes and 15-second shell commands only inside the disposable sandbox.
- Google API key is never included in client bundles, HTTP responses or E2B environment variables.
- Agent stops after at most four model/tool steps and bounded output is returned to the model.
- GitHub App permissions and repository actions.
- Vercel project isolation, custom domain and deployment protection.
- End-to-end security review.

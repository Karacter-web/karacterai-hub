# Building Blocks — Internal Engineering Control Plane

**Repository:** `Karacter-web/karacterai-hub`  
**Application root:** `developer/`  
**Vercel project:** `dev-server`  
**Intended host:** `https://dev.karacterhub.xyz`  
**Database:** Neon project `karacter-hub-dev`, branch `development`, database `neondb`

## Product contract

Building Blocks is a private control panel for Karacter Hub infrastructure team members. It is not a public developer product and does not create personal workspaces.

All authorized team members share the same repositories, tasks, sessions, agent history, activity and platform integrations. The signed-in identity is used for authentication and audit attribution only; it does not partition infrastructure ownership.

The central repository registry is the source of truth for the Karacter-web repositories. Agents must operate against a selected registered repository and a shared E2B session. GitHub access must be through a platform-owned GitHub App installation, not a team member's personal token.

## Shared database schema — applied

The `developer_platform` schema has been applied to the Neon development parent branch `br-square-cake-bnvj8kvd`.

Nine tables were verified:
- `repositories`
- `development_tasks`
- `sandbox_sessions`
- `preview_tickets`
- `agent_runs`
- `integration_connections`
- `activity_events`
- `otp_rate_limits`
- `platform_settings`

The schema contains no `owner_user_id`, `workspace_id` or `project_id` columns. `created_by_user_id`, `requested_by_user_id`, `assigned_to_user_id`, `actor_user_id` and `issued_by_user_id` are audit/assignment fields, not exclusive ownership controls.

The existing `neon_auth` tables and `public` schema were not modified. One repository row has been seeded from verified GitHub metadata: `Karacter-web/karacterai-hub`. This is not the complete five-repository inventory.

## Authentication policy and verified limitations

Required policy:
- Passwordless email OTP or GitHub OAuth for the single approved, pre-provisioned GitHub identity. No password sign-in and no public registration.
- Only existing, verified, non-banned Neon team identities may obtain private API access.
- GitHub sign-in is restricted to the existing linked GitHub account `Karacter-web`, numeric account ID `202744330`, verified email `karacterbhad@gmail.com`.
- No example addresses are hardcoded as team identities.
- Do not reintroduce `KARACTERHUB_DEVELOPER_USER_IDS` or a per-user access mode.

Verified Neon settings on the development branch:
- email/password auth disabled;
- public sign-up disabled;
- magic-link plugin disabled;
- email verification method is OTP;
- Neon email provider is the shared Neon sender;
- GitHub OAuth provider is configured;
- the existing GitHub-linked Neon account matches `Karacter-web` / account ID `202744330`;
- the Neon `user.before_create` webhook is currently disabled.

Managed Better Auth supports Email OTP through its `email-otp/send-verification-otp` endpoint and the SDK's `signIn.emailOtp()` method, as well as GitHub OAuth through `signIn.social()`. The Building Blocks sign-in flow uses a server-side, directory-checked preflight before sending an OTP; only an existing, verified, non-banned team identity matching the policy above receives a code. The preflight forwards the validated application origin to Neon Auth. The browser verifies the code through the Managed Auth client, retrieves the JWT through `authClient.token()`, and the server verifies that token plus the team-directory identity before granting dashboard/API access.

The public landing-page brand mark navigates home. The explicit **Team sign in** action opens `/auth`; the authentication-page brand mark returns to the public landing page. GitHub OAuth returns to `/dashboard`, with failures directed back to the authentication page.

The code path is now aligned with the current Neon SDK contract, but successful email delivery, GitHub callback completion, and protected dashboard access must still be tested against the live `dev-server` deployment and the actual Neon trusted-domain/OAuth configuration. Do not report live sign-in as verified until those end-to-end checks pass.

The signed Neon `user.before_create` webhook handler exists in `api/webhooks/neon.ts`, but it is not deployed or enabled. Consequently, the no-new-GitHub-identity rule is not yet enforced at Neon identity creation time. The API rejects unapproved identities after token verification, but this is not equivalent to preventing identity creation.

## Shared application APIs

- `GET /api/dev/repositories`: syncs from the platform GitHub App when configured; otherwise returns previously registered repository rows with a warning.
- `GET /api/dev/sandboxes`: returns shared sandbox session history.
- `POST /api/dev/sandboxes`: starts a shared E2B session for a registered Karacter-web repository.
- `DELETE /api/dev/sandboxes`: stops a shared session.
- `/api/dev/sandboxes/files`, `/command`, `/preview-ticket` and `/preview/*`: operate on shared session IDs without personal workspace ownership.
- `POST /api/dev/agent`: executes the coding agent in a shared session and records the agent run.
- `GET/POST /api/dev/tasks`: shared engineering task queue.
- `GET /api/dev/activity`: team-wide activity history.

The retired personal-project and personal-workspace API routes have been removed. They are not part of the shared repository/session contract.

All private APIs validate the Neon JWT and then verify the subject against the internal Neon user directory. Frontend route guards are presentation only; the API is the security boundary.

## Frontend

The developer app is a React 19 + Vite client-rendered SPA. It does not use TanStack Start or SSR. Its custom History API router includes landing, auth, dashboard, repository workspace, tasks, sessions, activity, settings and a not-found fallback.

The workspace now selects a centrally registered repository. Team members share the same E2B session records. The session creator is shown for accountability, not access control.

## Security

The developer Vercel project has nosniff, frame denial, referrer, permissions and HSTS headers. CSP is currently report-only pending compatibility tests. Preview proxy CORS is restricted to the developer host and preview tickets are checked for expiry and revocation.

Do not treat the client-side route guard as authorization. Do not expose Neon, E2B, GitHub App, Gemini or Vercel secrets to Vite-prefixed variables. Repository writes, pushes, pull requests and deployments must require explicit approval and be audited.

## Deployment prerequisites still outstanding

The application is **not yet production-deployment-ready**. The current blockers are verified from the connected services:

1. **Vercel verified-commit policy:** preserve this supply-chain control and deploy from a GitHub-verified signed commit. Do not disable the policy merely to force a preview.
2. **Vercel Hobby function limit:** the previous deployment exceeded the 12-serverless-function limit. The two retired API routes have been removed to reduce the function count; confirm the resulting function count and deployment before merging.
3. **GitHub App credentials are not configured** in the `dev-server` Vercel project. The platform-owned GitHub App ID, private key and installation ID must be added server-side. The currently linked GitHub connection exposed only one repository, not the complete five-repository inventory.
4. **E2B template ID is missing.** `E2B_API_KEY` is present in Vercel for production and preview, but `E2B_TEMPLATE_ID` is not. Build/publish the `building-blocks-node24` template using the existing GitHub Actions workflow, then set the returned template ID in Vercel.
5. **Gemini model name is not configured.** `GOOGLE_GENERATIVE_AI_API_KEY` exists for production and preview; `GOOGLE_GENERATIVE_AI_MODEL` is absent.
6. **Email OTP flow requires an end-to-end test.** The UI/API code is present, but the Managed Auth provider capability is not confirmed.
7. **GitHub identity-creation webhook is not enabled.** Deploy the webhook endpoint and configure the Neon webhook with signature verification before claiming the no-new-identity policy is complete.
8. **Full validation is outstanding.** GitHub Actions typecheck/build runs must pass; then test OTP, approved GitHub login, shared visibility across two accounts, repository clone, E2B, file/terminal operations, agent run history, preview proxy and security headers.

The following Vercel variables have been scoped to both preview and production: `E2B_API_KEY`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`. Existing `DATABASE_URL`, `VITE_NEON_AUTH_URL`, `GOOGLE_GENERATIVE_AI_API_KEY` were already present for preview and production. Secret values were not read or copied into source control.

## Local development

Requirements: **Node.js 24.x** and npm.

```sh
cp .env.example .env.local
npm install
npm run dev
```

Keep all server-side credentials out of `VITE_*` variables and out of Git.

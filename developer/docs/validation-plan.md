# Building Blocks Validation Plan

## Required identity tests

- Email/password sign-in is disabled at the Neon provider level and absent from the UI.
- Email OTP is the email sign-in path; GitHub OAuth is available only for the approved pre-provisioned identity. No password, public registration or magic-link path is exposed.
- OTP requests are issued only for existing, verified, non-banned Neon team records, with a generic outward response for unknown addresses.
- The approved GitHub identity is exactly `Karacter-web` (account ID `202744330`, email `karacterbhad@gmail.com`).
- A different GitHub account cannot access any private API, even if it obtains a Neon Auth session.
- Verify whether Managed Better Auth blocks all unapproved social identity creation before calling the identity/session behavior fully restricted; see limitation in the PR description.

- Neon sign-up is disabled at the provider configuration level.
- Only pre-provisioned Neon Auth users can authenticate.
- JWT signature, issuer, algorithm, expiry and subject are validated server-side.
- The JWT subject resolves to an existing Neon user with verified email and no active ban.
- Email OTP sign-in and the requirement for a fresh OTP on every new authentication are verified separately; do not treat email verification-once as proof of per-login OTP.
- GitHub OAuth callback returns to the application and cannot create or authorize an account outside the pre-provisioned Neon team directory.
- Expired/revoked sessions fail both frontend refresh and every protected API request.

## Shared control-plane tests

- All authorized team accounts see the same repository registry, task queue, development sessions, agent runs and activity history.
- Account A can see a task/session created by Account B; actor attribution remains accurate.
- No API query filters shared resources by `owner_user_id`, personal workspace membership or personal project ownership.
- All repository and sandbox identifiers are validated against the central registry server-side.
- Read-only agent audits work across each registered repository.
- Repository writes, pull-request changes and deployment actions require explicit approval and are audited.
- Concurrent sessions against one repository have a defined coordination/locking strategy.

## Database migration tests

- Apply `database/migrations/0001_developer_platform.sql` to a disposable Neon branch first.
- Verify every table, foreign key, unique constraint and index.
- Verify the migration touches only `developer_platform`; do not modify `neon_auth` or `public`.
- Do not apply to the development parent branch until API/UI migration is complete and reviewed.

## Frontend, routing and security tests

- Direct navigation and refresh work for every explicit route.
- Unknown paths render a real 404, not the dashboard.
- OAuth callback behavior is verified in a deployed preview.
- Private API responses are no-store and carry appropriate security headers.
- CSP is tested against auth, fonts, assets, API calls, OAuth redirects and sandbox preview before production enforcement.
- HSTS, nosniff, frame denial, referrer policy and permissions policy are present on the developer deployment.

## Execution and audit tests

- E2B sessions are shared control-plane resources with actor attribution, not personal sandbox ownership.
- Sandbox lifecycle, command limits, file path/symlink rules, output caps, expiry and cleanup are verified.
- Agent read-only mode cannot write files or execute arbitrary commands.
- Edit mode and remote repository writes are approval-gated.
- Agent runs, task state changes, session lifecycle events and repository actions appear in shared activity history.
- GitHub App installation is restricted to the approved Karacter Hub repositories.
- Vercel project integration is limited to the intended developer project and approved deployment actions.

## Current validation status

The current main-branch frontend/API still implements personal workspaces and per-user resource filtering. The replacement schema is a target definition, not yet applied. The React/Vite SPA's client route guard is not a security boundary. The current Vercel headers do not yet include CSP. Do not call this application production-ready until the shared-model API/UI refactor and the tests above pass.

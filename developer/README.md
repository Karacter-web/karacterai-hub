# Building Blocks — Verified Architecture Baseline

**Status:** target architecture and current-state audit, 20 December 2026  
**Repository:** `Karacter-web/karacterai-hub`  
**Application boundary:** `developer/`, separate Vercel project and `dev.karacterhub.xyz`

## Product contract

Building Blocks is the private engineering control plane for Karacter Hub infrastructure. It is not a public developer product, not a customer-facing workspace product, and not a per-user project hosting service.

Karacter Hub owns the repositories, development environments, tasks, agent runs, sessions, integration credentials and operational history. Authorized team members share one stable control-panel experience. Their identities are retained for sign-in, audit attribution and accountability; identity does not partition the infrastructure into personal workspaces.

The five (and future) Karacter Hub repositories must be represented in a central repository registry. An authorized team member can select a repository and ask an agent to inspect, audit, test or propose improvements against it. Repository access is granted to the platform integration at the GitHub App installation level, not through each developer's personal GitHub token.

## Identity and authorization

- Primary sign-in is passwordless email OTP. Email/password and magic-link authentication are disabled in the connected Neon development branch; the frontend contains no password field or registration route.
- OTP requests are preflighted against existing, verified, non-banned Neon team records. The browser receives a generic response so the endpoint does not disclose whether an email is in the internal directory.
- The existing GitHub OAuth identity is the only approved GitHub identity: login `Karacter-web`, GitHub numeric account ID `202744330`, verified email `karacterbhad@gmail.com`. The corresponding existing Neon Auth account link was verified in `neon_auth.account`.
- Private API authorization permits existing credential-backed Neon accounts for OTP sign-in and the one exact pre-linked GitHub account. A newly created GitHub-only Neon user does not pass the API identity check.

- Neon Managed Auth is the identity provider and `neon_auth."user"` is the authoritative internal team-member directory.
- Public sign-up is disabled. Accounts are provisioned by the platform owner; an arbitrary authenticated public user must not be able to create an account.
- Email OTP remains required as the email ownership / sign-in verification mechanism. GitHub OAuth is an additional sign-in method, not a way around the internal Neon account requirement.
- A valid Neon JWT is necessary but not sufficient. The API must verify signature, exact issuer, allowed algorithm, expiry and subject, then confirm that the subject maps to an existing, email-verified, non-banned Neon Auth user.
- Do not reintroduce `KARACTERHUB_DEVELOPER_USER_IDS`, `KARACTERHUB_DEVELOPER_ACCESS_MODE`, per-user workspace membership or personal sandbox ownership.
- Every authorized team member has the same baseline control-plane visibility. Sensitive actions can have explicit approval requirements, but must not create different product surfaces by account.
- Record the actor's Neon user ID on every task, agent run, session lifecycle change, repository write, integration change and deployment action.

## Shared data model

The isolated Neon database uses only the `developer_platform` schema for application data. Do not alter `neon_auth` and do not create application tables in `public`.

The replacement migration defines:
- `repositories`: central GitHub repository registry.
- `development_tasks`: shared task queue and assignment metadata.
- `sandbox_sessions`: shared E2B sessions; creator is audit attribution, not exclusive owner.
- `agent_runs`: agent execution history linked to repository, task and session.
- `integration_connections`: platform-level integration references to a secret manager.
- `activity_events`: shared audit history.
- `platform_settings`: central control-plane settings.

No user-owned workspaces or per-user project partitioning are part of this model. Repository rows are populated from the approved GitHub App installation; the migration does not invent or seed repository names.

## Execution and repository operations

- E2B is the isolated execution environment. The browser never receives E2B credentials or privileged integration tokens.
- GitHub App credentials and Vercel credentials remain server-side.
- Repository clone/fetch operations use short-lived, least-privilege credentials scoped to the installed repositories.
- Agent runs are tied to a repository and a sandbox session. Prompts, tool calls, results and state changes are recorded with actor attribution.
- Read-only audit is the default. Writes, branch pushes, pull-request changes and deployments require an explicit approval gate and an auditable record.
- A sandbox session is a shared infrastructure resource, not a personal developer-owned resource. Concurrent work on the same repository needs coordination/locking to avoid conflicting edits.

## Verified current state

Read-only inspection of Neon project `karacter-hub-dev`:
- Project ID `wispy-firefly-82004345`; default branch `development`, ID `br-square-cake-bnvj8kvd`; PostgreSQL 18.
- Neon Managed Auth is enabled and uses Better Auth.
- `neon_auth` contains the user, session, account, verification and related Better Auth tables.
- Four Neon Auth user records exist; two have `emailVerified = true` at the time of inspection. No email addresses or user identifiers are copied into this document.
- `developer_platform` does not exist; `public` has no application tables.
- The previous migration was not applied.

Authentication settings were corrected on this Neon development branch during this task:
- email/password authentication is disabled;
- public sign-up is disabled;
- magic-link authentication is disabled;
- passwordless email OTP sign-in is implemented through the Neon Email OTP API;
- email verification remains required;
- automatic sign-in after email verification is disabled;
- session revocation on password reset remains enabled.

The live Neon user directory currently has two email-verified users: `karacterbhad@gmail.com` and `cryptovestbot@gmail.com`. `karacterhub@outlook.com` was not present as an email-verified Neon user during this inspection, so it is not hardcoded or assumed to exist.

Important distinction: the above configuration requests verification when an account is unverified. It does **not by itself prove that every login by an already-verified account receives a fresh OTP**. That stricter requirement must be implemented and tested as an explicit sign-in challenge. The GitHub OAuth flow must be checked against the same internal-account policy.

## Current implementation gaps

The current UI and API code are still based on the superseded personal-workspace model:
- the React SPA auto-creates a personal workspace and project;
- API queries filter activity and sandbox sessions by the current user's workspace membership and ownership;
- the sign-in screen still contains registration UI and signup-related code;
- route protection is client-side presentation logic; each API separately validates the bearer JWT;
- unknown client routes currently fall through to the dashboard rather than a 404;
- Vercel response headers do not yet include a Content-Security-Policy;
- the old migration does not match the shared control-plane data model.

Therefore this document and replacement migration define the corrected target; the application is not yet considered migrated or production-ready. Do not apply the migration until the API/UI refactor is complete and tested against a temporary Neon branch.

## Routing and security boundary

The current developer frontend is a React 19 + Vite SPA using `createRoot`, not TanStack Start or SSR. It has a small custom History API router. Vercel's SPA rewrite supports direct navigation to frontend routes; API functions remain server-side under `developer/api/`.

Client route guards are UX only. All private data and operations must be protected by server-side Neon identity checks and resource validation. The frontend must implement explicit routes for landing, sign-in, dashboard, repositories, tasks, sessions, activity, settings and a real not-found page. OAuth callback handling must be verified end-to-end; the current GitHub sign-in requests a callback to `/dashboard`.

Security headers belong to the separate developer Vercel project. They must include a tested CSP in addition to nosniff, frame denial, referrer policy, permissions policy and HSTS. CSP must permit only the required Neon Auth endpoint and required static font assets; do not use a broad wildcard `connect-src`. Deploy first to a preview and verify OTP, OAuth, navigation, API requests and E2B preview before enforcing a stricter policy in production.

## Change control

All implementation changes go to a feature branch and pull request. Do not merge or deploy without explicit owner approval. Do not apply a Neon schema migration to the development parent branch until the shared-model API/UI migration has passed validation on a disposable Neon branch.


## Local development

Requirements: Node.js 22 and npm.

```sh
cp .env.example .env.local
npm install
npm run dev
```

Only `VITE_NEON_AUTH_URL` is public. Keep database URLs, E2B keys, Gemini keys, GitHub App credentials and Vercel tokens server-side.

## Deployment boundary

This application is deployed separately from the primary Karacter Hub frontend. The Vercel project root is `developer/`, with the intended host `dev.karacterhub.xyz`. Do not copy the primary app's Supabase production credentials into this project.

## Operational prerequisites

The shared schema migration is a target definition only. Do not apply it until the API and UI have been migrated from personal workspaces to shared repositories and sessions and tested on a disposable Neon branch. E2B template build, GitHub App repository installation, Vercel integration, OAuth callback validation, security-header validation and end-to-end agent tests remain separate setup/validation work.

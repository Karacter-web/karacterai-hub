# Karacter Hub — Agent Development Rules

## Project authority

- This repository is the source of truth for application code and reviewed database migrations.
- The independently managed Supabase project identified by `supabase/config.toml` is the authoritative backend for Auth, PostgreSQL and Storage. TanStack Start does not provision or require a database provider.
- Lovable.dev is an optional editor/development collaborator only. It is not the project owner, production runtime, database authority, secrets manager, AI provider, or deployment authority.
- Never provision, connect to, or migrate to Lovable Cloud. Never treat editor preview state, editor telemetry, injected environment values, or preview credentials as production truth.
- Never send production secrets to Lovable.dev, a preview iframe, Codespaces, or any development agent. Do not copy production environment variables into Preview or Development environments unless the user explicitly authorizes a specific public/non-sensitive variable.
- The hCaptcha production-only configuration is intentional and user-controlled. Do not change its code, sitekey/secret handling, environment targeting, verification behavior, Supabase Auth settings, or related Vercel settings without a separate explicit instruction. Do not add hCaptcha credentials to development or editor-preview environments.

## Approved application architecture

- Frontend and application server: TanStack Start, React, Vite and Nitro.
- Hosting/deployment: Vercel.
- Database and authentication provider: the user's external Supabase project.
- Global Karacter AI inference: direct Google Gemini Developer API from trusted server-side code, using the existing `GEMINI_API_KEY`. Do not route global chat through Lovable AI Gateway or Vercel AI Gateway.
- Voice: preserve the existing approved ElevenLabs integration.
- Do not add Express, Render, a second application backend, a second database host, or a separate AI gateway.
- Supabase Edge Functions are optional, not a TanStack Start requirement. Use TanStack Start server routes for application backend operations unless a separately justified Supabase-hosted function is required.
- Keep provider calls and privileged operations server-side. Use user-scoped Supabase clients and RLS for normal user data access.

## Authentication target and transition rules

- The approved target is a server-managed BFF: opaque, random, HttpOnly session cookies; Supabase access/refresh tokens retained only in an encrypted server-side session store; refresh and rotation; logout/revocation; expiry; OAuth state and PKCE; CSRF and origin validation.
- The browser must not receive or persist Supabase access/refresh tokens once the BFF migration is complete.
- The sanitation branch now contains the BFF implementation and server-side API data paths. The session-store migration is not applied to the hosted project, the encryption key is not configured in Vercel, and provider callback allowlists have not been updated. Do not deploy or claim production readiness until those prerequisites and end-to-end tests are completed. The default production branch remains on its pre-BFF architecture until an approved merge and rollout.
- Migrate every authenticated route, API endpoint, OAuth callback, voice flow, admin operation and data client consistently. Do not introduce a partial cookie flow alongside old browser bearer-token paths.
- Use user-scoped Supabase JWTs for RLS. Do not use the service-role key as a shortcut for user-scoped operations.
- Any session-store schema or migration must be reviewed and tested locally first. No remote migration, data rewrite, reset, or production auth-setting change without explicit approval.
- Use official, version-compatible documentation for TanStack Start, Nitro, Supabase Auth and all libraries involved. Do not assume Next.js middleware examples apply to TanStack Start.

## Admin and AI boundaries

- The legacy Admin AI / Guardian gateway subsystem and its separate Render PostgreSQL service are approved for removal. Do not extend, repair, provision, or add credentials for that subsystem.
- Preserve independent Admin capabilities that do not depend on the removed gateway: user/account management, role checks, audit logs, and independently working Connect/Secrets functionality. Audit each dependency before removal; do not delete a shared route or module wholesale if it also serves these features.
- Global Gemini chat is available to authenticated global-user accounts only. Accounts verified as administrators must be denied at both the text-chat API and voice-session creation API; the privileged voice WebSocket runtime must independently re-check the session owner's admin role before generating any response. Fail closed if role verification is unavailable.
- Keep `GEMINI_API_KEY` server-only. Never expose it in browser bundles, client responses, logs, documentation, or VITE-prefixed variables.
- Remove stale Guardian/Render instructions, gateway configuration, generated gateway types and unused packages only after checking all imports, routes, tests, workflows and deployment references.

## Supabase and migration workflow

- Verify the Supabase CLI version with `npx supabase --version` before schema work. Generate migration filenames with `npx supabase migration new <name>`; never invent or hand-number migration filenames. Use the CLI for local schema validation and type generation. Remote workflows require explicit approval.
- Verify the external project reference before any remote operation; never rely on an implicit platform/editor link.
- Inspect actual live schema and migration history before designing changes. The current migration chain is known not to reproduce the full hosted schema; do not reset or push blindly.
- Keep schema changes in reviewed, version-controlled files under `supabase/migrations/`. Never delete or rewrite migration history to hide conflicts.
- No remote migration, migration repair, destructive SQL, database reset, or production data rewrite without explicit user approval for that operation.
- Generate database types only from a validated schema baseline and review the diff before committing.
- Preserve RLS and least-privilege grants. Prefer authenticated user JWTs for user-owned data. Service-role use must be narrowly scoped to trusted server operations.

## Secrets, security and privacy

- Never commit API keys, service-role/secret keys, OAuth tokens, webhook secrets, database passwords, production environment files, or decrypted credentials.
- Never log passwords, cookies, access/refresh tokens, OAuth codes, API keys, hCaptcha secrets, raw authorization headers, or decrypted Vault values.
- Redact personal data and provider payloads from operational logs. Keep diagnostic detail access-controlled.
- Validate authorization on every server operation; hidden UI controls are not access control.
- Verify webhook signatures, enforce request size/time limits, rate-limit sensitive endpoints where appropriate, and audit privileged actions.
- Do not expose raw stack traces, SQL errors, internal paths, environment values, or provider secrets to unauthorised clients.

## Development and package management

- Use npm as the single package manager. Keep `package-lock.json` authoritative; remove alternative lockfiles only after a valid npm install/lockfile update and CI verification.
- Align local, CI and Vercel Node.js versions to the repository's explicitly selected supported version.
- Keep the app on TanStack Start / React / Vite / Nitro / Vercel unless the user approves a stack change.
- Replace Lovable-specific build/runtime integrations with standard supported Tanstack/Vite/Nitro configuration only after verifying the installed package versions and deployment output.
- Remove editor preview auth brokers and editor telemetry from the application runtime. Do not remove ordinary application error handling or create a telemetry dependency on the editor.
- Do not make opportunistic dependency upgrades. Remove only dependencies proven obsolete after checking imports, package scripts, generated code, tests and lockfiles.
- Preserve the existing Karacter Hub UI, routing, branding and working features. Prefer small, reviewable changes.

## Validation and Git delivery

- Work on a focused feature branch unless the user explicitly directs work on `main`. Never merge or deploy without approval.
- Keep production Vercel configuration and the live Supabase database unchanged during branch development.
- Run relevant type checks, tests, lint and production builds where the available environment supports them. Report precisely what ran and what was not run.
- Do not claim completion based only on a successful build; verify runtime behavior or state the limitation.
- Read back every changed file and verify the resulting commit.

# Karacter Hub

Karacter Hub is a personal AI assistant and multilingual conversational workspace.

## Architecture

- **Application:** TanStack Start, React, Vite and Nitro.
- **Deployment:** Vercel.
- **Database and authentication:** the user's independently managed Supabase project, referenced in `supabase/config.toml`.
- **Global AI:** direct Google Gemini Developer API from server-side code.
- **Voice:** the existing ElevenLabs integration.
- **Package manager:** npm.

TanStack Start does not depend on Supabase or provision a database. Supabase is Karacter Hub's selected external backend. Supabase Edge Functions are optional; application API handlers run through TanStack Start/Nitro unless a separate function is explicitly justified.

Lovable.dev is an editor/development collaborator only. It is not the production owner, database authority, AI gateway, secrets manager or deployment platform. Do not provision Lovable Cloud or use Lovable AI Gateway for application runtime. Never provide production secrets to the editor or copy them into editor preview/development environments.

The Admin AI / Guardian gateway and its separate Render PostgreSQL subsystem are retired. The gateway bridge and Render setup artifacts have been removed; the legacy platform endpoint returns HTTP 410 and is not a runtime integration. Independent Admin features such as user management, roles, audit logs, Connect, Secrets and voice administration remain separate.

## Requirements

- Node.js 22 (align local development, CI and Vercel to the selected runtime).
- npm.
- Access to the independently managed Supabase project for authorised schema/auth operations.

## Local development

```sh
npm ci
cp .env.example .env
npm run dev
```

Set only the environment variables required for local application development. Variables prefixed with `VITE_` are public and must never contain service-role keys, hCaptcha secrets, OAuth secrets or `GEMINI_API_KEY`. Keep server credentials in the trusted server environment only.

**hCaptcha is intentionally configured for Production only.** Preserve the current production-only configuration and verification behavior. Do not add its sitekey or secret to local, Preview, Codespaces or Lovable editor environments as part of this sanitation.

## Supabase

The configured external project reference is recorded in `supabase/config.toml`. Verify the target project before any remote CLI operation.

The tracked migration chain is not yet a complete reproducible baseline of the hosted schema. It contains migration-history conflicts and schema objects that were created outside the tracked migration chain. Do not run remote `db push`, `migration repair`, `db reset`, or destructive SQL to resolve this. First reconcile the actual schema and migration history, then prepare reviewed forward migrations. Production migration application requires separate explicit approval.

For safe local work, use the repository-pinned CLI:

```sh
npx supabase --version
npx supabase config validate
npx supabase start
npx supabase migration list
```

Use local migrations only after confirming they accurately represent the intended schema. Do not overwrite generated database types from an incomplete local baseline.

## Authentication

The architecture-sanitation branch contains the server-managed BFF and moves workspace/admin data access behind authenticated server routes. The BFF uses an opaque HttpOnly cookie, AES-256-GCM encrypted server-side Supabase tokens, refresh coordination, revocation, OAuth PKCE/state and Origin/CSRF validation. The production branch remains on the previous architecture until an approved merge and rollout.

**Deployment gate:** the new session-store migration is prepared but has not been applied to the hosted Supabase project; `KARACTERHUB_SESSION_ENCRYPTION_KEY` has not been configured in Vercel; and the new `/api/auth/callback` URL has not been added to the Supabase Auth redirect allowlist. Do not deploy this branch to Production until these prerequisites, OAuth tests and full auth/data-access integration tests are verified. Do not mix browser-held Supabase tokens with the BFF.

## Global Karacter AI

Global-user chat uses Google's Gemini Developer API directly. `GEMINI_API_KEY` is server-only. The text-chat API and voice-session API reject administrator accounts, and the privileged voice WebSocket runtime independently verifies the session owner's role before calling Gemini. Role-check failures deny access. Do not add Lovable AI Gateway or Vercel AI Gateway dependencies.

Administrator accounts are intentionally excluded from the global Gemini assistant runtime, including text and voice. Preserve the separate Admin workspace and its independent administrative capabilities.

## Vercel deployment

Use the connected Vercel project and Nitro's Vercel preset. Install with `npm ci` and build with `npm run build`. Do not change production environment variables, domains, hCaptcha configuration or deployment settings during branch sanitation. Any required environment-variable changes must be documented and separately approved.

## Scripts

```sh
npm run dev
npm run test
npm run test:rls
npm run lint
npm run build
```

The RLS integration test uses two dedicated non-production test accounts. Never use real production user accounts or production data for that test.

## Operational safety

- Keep API keys, OAuth tokens, cookies, passwords, service-role keys and decrypted credentials out of source control and logs.
- Use user-scoped Supabase clients and RLS for normal user operations.
- Keep privileged operations server-only and enforce admin authorization at the server boundary.
- Preserve independent administrative features while removing the obsolete Admin AI / Render gateway.
- No production database changes or deployment until explicitly approved.
## AI rate limiting

The application server enforces the initial per-user limits through the existing Supabase PostgreSQL project:

- Text: 10 requests/minute and 100 requests/hour.
- Voice: 5 transcript turns/minute and 3 new sessions/hour.
- Voice concurrency: one active session per user, maintained by a renewable 15-minute lease.

The rate-limit tables live in the non-exposed `private` schema. Privileged RPC functions are exposed through `public` with execution granted only to `service_role`; browser roles have no direct table or RPC access. Server-generated HMAC identifiers are used instead of storing raw user IDs in rate-limit counters.

Configure `KARACTERHUB_RATE_LIMIT_HMAC_SECRET` as a server-only secret (at least 32 bytes; generate with `openssl rand -hex 32`). Do not add it to any `VITE_*` variable or editor-preview environment. Missing/invalid configuration causes AI rate-limit checks to fail closed. Token-budget policies remain disabled until Gemini usage accounting and reservation/reconciliation are implemented.

The SQL foundation was manually applied to the external Supabase project by the project owner. The corresponding version-controlled migration and database migration-history reconciliation remain separate work; do not run remote migration commands automatically.

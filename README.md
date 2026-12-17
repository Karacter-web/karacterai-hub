# Karacter Hub

Karacter Hub is a multilingual personal AI assistant and conversational workspace built with React, TanStack Start, Vite, Nitro, Vercel, and an independently managed Supabase project. Global AI inference uses the Google Gemini Developer API directly from trusted server-side code.

## Requirements

- Node.js 22 (the CI runtime; keep local and deployment versions aligned)
- npm
- The independently managed Supabase project identified in `supabase/config.toml`
- A server-side `GEMINI_API_KEY` for the global assistant

## Local development

```sh
npm ci
cp .env.example .env
npm run dev
```

Set the environment values in `.env` before opening the app. `VITE_` variables are public and must contain only public values such as the Supabase project URL, publishable key, project ID, and hCaptcha sitekey. Never put a Supabase secret/service-role key, hCaptcha secret, or `GEMINI_API_KEY` in a `VITE_` variable.
The project reference in `supabase/config.toml` identifies the independently managed Supabase CLI target; it does not configure the app runtime. Set the external project's URL and publishable key in the appropriate application environment. Keep production credentials isolated from editor previews and untrusted development sandboxes.

## Supabase setup

### CLI and local workspace

After cloning, install the pinned dependencies and verify the project-installed CLI:

```sh
npm ci
npx supabase --version
npx supabase config validate
```

The Supabase CLI is a project dev dependency. npm is the package manager for this repository; `package-lock.json` is authoritative. `package-lock.json` is authoritative. This repository uses npm only.

This checkout already has a root workspace with `supabase/config.toml` and `supabase/migrations/`. Verify those exist; do not run `supabase init` over this workspace. Only run `npx supabase init` in a checkout that does not yet have a Supabase workspace. Initialization creates local configuration; it does not authenticate or link a hosted project.

The application's `.env` is separate from the CLI's remote credentials. For the app, copy `.env.example` to `.env` and fill the existing variables as needed. Local Supabase development does not require a hosted-project access token or database password. The CLI uses local defaults for the local stack; `npx supabase login` authenticates the CLI for remote platform operations, and remote database commands may also require the hosted database password. Use the CLI's secure prompt/credential storage, not committed files or command-line literals, for remote credentials. Never put secrets in `package.json`, Supabase config, GitHub workflows, documentation, `.env.example`, or committed `.env` files.

Running the local Supabase services requires an available and running Docker-compatible container runtime. The CLI starts local containers; it does not link to or modify the hosted project.

### Local database development

Run these commands from the repository root. Starting the stack requires an available and running Docker-compatible container runtime:

```sh
npx supabase start
npx supabase status
```

Create a reviewed migration, then apply pending migrations to the local database:

```sh
npx supabase migration new descriptive_change_name
npx supabase migration up
```

Reset only the local database when you intend to discard its data. This destroys and recreates it, then applies migrations and configured seed data:

```sh
npx supabase db reset
```

Stop the local stack when finished:

```sh
npx supabase stop
```

`status` reports local containers. These local commands do not target the hosted project; never add `--remote` to `db reset`.

**Migration reconciliation is still pending.** The hosted project currently records six applied migrations. The repository contains eight timestamped files under `supabase/migrations/`; the two newer schema/authorization reconciliation files are still pending and are labelled as review drafts. Because they are inside the CLI migration directory, Supabase CLI workflows can treat them as pending migration candidates. Review and validate them locally before any remote operation. The admin authorization objects and private AI rate-limit tables/RPCs also require exact reconciliation against the live schema. The historical migration for the retired opaque-session store remains immutable; the live table currently has zero rows. Live authorization review also found that `has_role(user_id, role)` is still executable by authenticated users, and the current role-management RLS predicates allow any assigned admin—not only the sovereign owner—to modify role rows. The pending hardening draft does not yet revoke authenticated UPDATE/DELETE grants on `admin_audit_logs` or tighten default privileges for `supabase_admin`; these must be corrected and re-reviewed before migration approval. Anonymous table ACLs exist on several public tables, but current RLS policies do not grant anon access. See [the migration reconciliation notes](docs/architecture/migration-reconciliation.md) and [SQL drafts](docs/architecture/sql-drafts/README.md). Do not run remote DDL or delete migration history to resolve these differences.

### Supabase TypeScript types

The authoritative generated database type file is `src/lib/supabase/database.types.ts`. The server and browser Supabase SSR clients and admin data code use this generated type. `src/lib/karacter-database.ts` is a separate app-specific narrowed type used by Karacter-specific code; do not generate a competing file or change those imports as part of type generation.

Generate TypeScript types from the **local** database after the local stack is running and its migrations represent the complete intended schema:

```sh
npx supabase gen types --schema public > src/lib/supabase/database.types.ts
```

The CLI defaults to the local database and TypeScript. For the external project, first authenticate and verify that the expected reference appears in the project list:

```sh
npx supabase login
npx supabase projects list
npx supabase gen types --schema public --remote=rhcxjcklfbiyqtvkxmjt > src/lib/supabase/database.types.ts
```

Only run the last command after confirming the project reference and authorization to read its schema. It reads schema for type generation; it does not apply migrations. Both commands replace the same authoritative file. Review the generated diff with `git diff -- src/lib/supabase/database.types.ts` before committing it with the corresponding migration changes. Do not include production data in seed files.

### Remote database workflow

The external project reference for this repository is `rhcxjcklfbiyqtvkxmjt`, recorded in `supabase/config.toml`. Never assume the remote database is empty. Before remote inspection, authenticate when needed with `npx supabase login`, then confirm that `npx supabase projects list` shows this exact project reference. Pass the confirmed reference explicitly to remote commands rather than relying on implicit link state.

```sh
npx supabase migration list --remote=rhcxjcklfbiyqtvkxmjt
```

Review the local and remote migration histories for missing, pending, or conflicting versions. Preview migrations that would be applied with:

```sh
npx supabase db push --dry-run --remote=rhcxjcklfbiyqtvkxmjt
```

The dry run previews pending migrations; it is not a full live-schema drift comparison. Review every migration and preview, confirm backup and rollback plans, and obtain explicit user approval before applying reviewed migrations with:

```sh
npx supabase db push --remote=rhcxjcklfbiyqtvkxmjt
```

**Remote-changing commands:** `db push` and `migration up --remote` execute migration SQL and update remote migration history; migration SQL can also change data. `db push` may also apply Vault values from config unless `--skip-vault` is used. `db reset --remote` is destructive and must not be used as a routine workflow. `migration repair --remote` changes remote migration history. The CLI's migration-mode `db pull --remote` compares local migrations with the remote schema, writes one or more new `supabase/migrations/<timestamp>_remote_schema.sql` files, and records those versions in the remote migration-history table after confirmation. It is therefore not a read-only snapshot. Do not run it without explicit approval for that remote history update and a review plan for the exact local files it will create. Never overwrite or delete existing migrations to resolve a conflict.

### AI coding agent safety

Before proposing database changes, inspect the tracked migrations and the current schema/history when authorized; never assume the hosted database is empty. Make changes as reviewed migrations rather than editing the live database. Never apply remote migrations without explicit user approval, or delete migration history to hide a conflict. Keep this project on its independently managed Supabase project; never switch it to Lovable Cloud.

For command details, see the official [CLI workflows](https://supabase.com/docs/guides/local-development/cli-workflows), [database migrations](https://supabase.com/docs/guides/local-development/database-migrations), and [CLI reference](https://supabase.com/docs/reference/cli/introduction).

1. Use the connected external Supabase project for authentication and user data.
2. Enable email/password authentication and configure Google and GitHub OAuth providers and callback URLs in the Supabase dashboard.
3. Configure the Supabase Auth site URL as `https://karacterhub.xyz`. Add the following redirect URLs and any needed preview URL explicitly; avoid broad production wildcards:
   - `https://karacterhub.xyz/auth` (application auth page / legacy redirect)
   - `https://karacter-hub.vercel.app/auth` (application auth page / legacy redirect)
   - `http://localhost:5173/auth` for local development
   - `https://karacterhub.xyz/api/auth/callback`
   - `https://www.karacterhub.xyz/api/auth/callback`
   - `https://karacter-hub.vercel.app/api/auth/callback`
   - `http://localhost:5173/api/auth/callback` for local development
   The `/api/auth/callback` URLs are used by the native Supabase SSR PKCE flow. Confirm the actual allowlist in Supabase Auth → URL Configuration.
4. Add the project URL and publishable key as `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY`. Set the project ID in the corresponding `*_SUPABASE_PROJECT_ID` variables.
5. hCaptcha is intentionally configured for Production only. Preserve the existing production-only sitekey, secret, hostname allowlist, and fail-closed verification behaviour. Do not add hCaptcha credentials or enable the challenge in Lovable preview, local development, Codespaces, or Vercel Preview. Do not modify this policy without explicit authorization.

The current `/settings` route is a UI prototype: profile, memory and preference interactions use local component state and are not persisted to the account. Do not describe billing, memory, security or profile settings as operational services until their APIs and storage are implemented.

The admin Secrets page stores values in Supabase Vault (`vault.secrets`) through admin-only database functions. Vault stores secret ciphertext on disk and exposes decrypted values only through the privileged `vault.decrypted_secrets` view; the page lists metadata only and never reads decrypted values. The live project inspection found `vault.secrets` but reported zero rows at inspection time. Do not grant browser roles access to decrypted Vault values.

Supabase Auth's current JavaScript SDK does not accept a CAPTCHA token for `signInWithOAuth`, so the Google and GitHub OAuth start flow is not covered by Supabase's built-in CAPTCHA integration. Do not treat the visible hCaptcha widget as protection for OAuth; evaluate a supported server-side mitigation with Supabase before promising OAuth CAPTCHA enforcement.

## Native Supabase SSR authentication

The application uses `@supabase/ssr` for browser and request-scoped server clients. Supabase Auth owns the PKCE cookie session, token refresh and revocation. The server validates authenticated API requests with `auth.getUser()`; user-scoped database operations use the publishable key and remain subject to RLS. The browser client is a singleton created with `createBrowserClient`; the server client is created per request and adapts TanStack Start cookie and response-header utilities.

Email/password sign-in, sign-up, OAuth (Google and GitHub), email confirmation, password recovery, password updates and sign-out are handled through the native SSR client. The production-only hCaptcha requirement remains enforced by the email sign-in, sign-up and password-reset flows. Without a sitekey, those CAPTCHA-required flows are intentionally unavailable in local/Preview environments; do not copy Production hCaptcha credentials into them. The OAuth-start flow currently does not submit a CAPTCHA token. Do not expose Supabase secret/service-role keys to browser code.

The session endpoint currently couples identity validation to `is_admin()` because it returns an `isAdmin` flag. A role-RPC failure therefore returns 503 and blocks the authenticated route parent even for regular users. Global chat and voice also perform a role-service health check even though all authenticated accounts are allowed. This is known coupling to separate during a reviewed refactor; privileged admin operations must continue to fail closed on role-check errors.

The repository previously contained a custom opaque-session implementation with encrypted token storage. Its application runtime has been replaced by native Supabase SSR. The historical migration that created the custom session table is already recorded in the hosted project's migration history; keep that migration file as immutable history. Removing the now-unused database table and refresh-lock functions requires a separate reviewed cleanup migration and explicit approval. Do not drop the table or rewrite migration history as part of application refactoring.
## Global Karacter AI chat runtime

The authenticated global-user chat uses Google's Gemini Developer API directly. Configure `GEMINI_API_KEY` as a server-only secret in the intended Vercel environments. The chat handler does not enforce a hard-coded production-host allowlist. Generation is available on deployments where the server-side `GEMINI_API_KEY` and required rate-limit configuration are present. A Gemini key alone does not enable Preview/Development chat: the current rate limiter also requires `KARACTERHUB_RATE_LIMIT_HMAC_SECRET` and a privileged Supabase server key, which are currently configured only for Production. Keep all provider keys server-only. The runtime calls the configured Gemini model through Google's streaming API. The API key is never sent to the browser. Administrators are authenticated users and must also be permitted to use global chat. Do not configure or depend on a Lovable AI Gateway key for global-user chat.

The chat endpoint preserves authenticated, user-scoped Supabase conversation history and persists the final assistant response to the existing `messages` table. The server emits a terminal `done` event only after the assistant message has been saved. The browser clears its sending/thinking state as soon as that event arrives; conversation-list refreshes run independently and cannot keep the composer in a thinking state.

## Vercel deployment

1. Import the repository into Vercel and select the connected Git branch. Both `https://karacterhub.xyz` and `https://karacter-hub.vercel.app` are configured as production domains in the Vercel dashboard.
2. Use npm (`npm ci`) and run `npm run build`. Nitro is configured with the Vercel preset. Keep Node.js versions aligned across CI, local development and Vercel.
3. Add the Supabase public/runtime variables and the server-only `GEMINI_API_KEY` in Vercel Project Settings for the environments where global-user chat is enabled.
4. Add each Vercel deployment domain to Supabase Auth's site URL and redirect allowlist, then redeploy.
5. Confirm the production build and test email/OAuth sign-in, a streamed reply, conversation deletion, and RLS account isolation.

`vercel.json` adds baseline security headers. Its CSP permits the configured Supabase endpoints. AI inference is performed server-side, so the browser does not connect directly to Gemini. The marketing home page is indexable; authentication and workspace routes use `noindex, nofollow`.

## Scripts

```sh
npm run dev
npm test
npm run test:rls
npm run lint
npm run build
```

`npm run test:rls` runs the two-account Supabase row-level-security integration tests. Use two dedicated test accounts in the connected Supabase project and set these local environment variables before running it:

```sh
SUPABASE_TEST_USER_A_EMAIL=
SUPABASE_TEST_USER_A_PASSWORD=
SUPABASE_TEST_USER_B_EMAIL=
SUPABASE_TEST_USER_B_PASSWORD=
```

The tests create a temporary conversation and message as account A, verify account B cannot read, insert, update or delete those records, verify ownership cannot be reassigned, and verify a non-admin cannot call admin RPCs or assign themselves an admin role. The test deletes the temporary conversation afterward. Both accounts must be dedicated non-admin test users. It is intentionally not part of the default test run, so ordinary tests do not require live Supabase accounts. Never use real user accounts or production data for this test.


## Retired infrastructure

The legacy Admin AI / Guardian orchestration subsystem and its separate Render PostgreSQL/Gateway dependency have been removed from the application architecture. Preserve independent administration features that do not depend on that subsystem. Global Karacter AI is a single Gemini-backed assistant available to all authenticated users, including administrators. Lovable editor/preview integrations are not application infrastructure and must not be required for production builds, authentication, database access or AI inference.

## AI rate limiting

The application server enforces the initial per-user limits through the existing Supabase PostgreSQL project:

- Text: 10 requests/minute and 100 requests/hour.
- Voice: 5 transcript turns/minute and 3 new sessions/hour.
- Voice concurrency: one active session per user, maintained by a renewable 15-minute lease.

The rate-limit tables live in the non-exposed `private` schema. Privileged RPC functions are exposed through `public` with execution granted only to `service_role`; browser roles have no direct table or RPC access. Server-generated HMAC identifiers are used instead of storing raw user IDs in rate-limit counters.

Configure `KARACTERHUB_RATE_LIMIT_HMAC_SECRET` as a server-only secret (at least 32 bytes; generate with `openssl rand -hex 32`). Do not add it to any `VITE_*` variable or editor-preview environment. Missing/invalid configuration causes AI rate-limit checks to fail closed. Token-budget policies remain disabled until Gemini usage accounting and reservation/reconciliation are implemented.

The SQL foundation was manually applied to the external Supabase project by the project owner. The corresponding version-controlled migration and database migration-history reconciliation remain separate work; do not run remote migration commands automatically.

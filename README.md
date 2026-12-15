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

**The current migration chain is not a complete hosted-schema baseline.** It contains one migration for profiles, conversations, and messages. `supabase/karacter_hub_setup.sql` duplicates those definitions, while `supabase/admin_setup.sql` defines additional admin schema outside migration history. This does not establish whether those migrations are applied remotely or whether the remote schema differs. A local reset reproduces only tracked migrations and configured seed data; do not overwrite the existing generated types from this incomplete local schema.

### Supabase TypeScript types

The authoritative generated database type file is `src/lib/supabase/database.types.ts`. The server-side Supabase clients, BFF session code, and admin data code import its `Database` type. Browser-side token persistence is being removed as part of the BFF rollout. `src/lib/karacter-database.ts` is a separate app-specific narrowed type used by Karacter-specific code; do not generate a competing file or change those imports as part of type generation.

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
   - `http://localhost:5173/api/auth/callback` for local BFF development
   The `/api/auth/callback` URLs are required by the server-managed BFF. These are the repository's documented previous redirects and proposed BFF redirects, not a live readout of the dashboard. Confirm the actual allowlist in Supabase Auth → URL Configuration before rollout.
4. Add the project URL and publishable key as `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY`. Set the project ID in the corresponding `*_SUPABASE_PROJECT_ID` variables.
5. hCaptcha is intentionally configured for Production only. Preserve the existing production-only sitekey, secret, hostname allowlist, and fail-closed verification behaviour. Do not add hCaptcha credentials or enable the challenge in Lovable preview, local development, Codespaces, or Vercel Preview. Do not modify this policy without explicit authorization.

The admin Secrets page stores values in Supabase Vault (`vault.secrets`) through admin-only database functions. Vault stores secret ciphertext on disk and exposes decrypted values only through the privileged `vault.decrypted_secrets` view; the page lists metadata only and never reads decrypted values. The live project inspection found `vault.secrets` but reported zero rows at inspection time. Do not grant browser roles access to decrypted Vault values.

Supabase Auth's current JavaScript SDK does not accept a CAPTCHA token for `signInWithOAuth`, so the Google and GitHub OAuth start flow is not covered by Supabase's built-in CAPTCHA integration. Do not treat the visible hCaptcha widget as protection for OAuth; evaluate a supported server-side mitigation with Supabase before promising OAuth CAPTCHA enforcement.

## Server-managed authentication (BFF)

The repair branch moves browser authentication to an opaque `HttpOnly` session cookie. The cookie contains a random identifier only; the server hashes that identifier and stores the Supabase access/refresh-token bundle encrypted with AES-256-GCM in `public.karacterhub_auth_sessions`. Supabase Auth continues to own user identity and refresh-token validity; this application table is the server-side storage needed by the BFF. It is not a replacement for Supabase Auth.

Configure `KARACTERHUB_SESSION_ENCRYPTION_KEY` as a server-only Vercel environment variable. Generate a 32-byte key using `openssl rand -base64 32`; the application expects Base64 that decodes to exactly 32 bytes. Verify the exact variable name, Base64 format, Production environment scope and latest deployment before assuming it is active. Do not use a `VITE_` prefix, commit the value, or reuse it in untrusted preview/editor environments. Also configure the server-only Supabase secret/service-role key used by the session store. The BFF session migration is a review draft and has not been applied to the hosted database; production rollout requires the migration, key, callback allowlist and end-to-end tests.

The live Supabase project currently has no `public.karacterhub_auth_sessions` table. Do not apply the migration without separate explicit approval.

## Global Karacter AI chat runtime

The authenticated global-user chat uses Google's Gemini Developer API directly. Configure `GEMINI_API_KEY` as a server-only secret in the intended Vercel environments. The chat endpoint currently restricts inference to the production hosts `karacterhub.xyz`, `www.karacterhub.xyz`, and `karacter-hub.vercel.app`; preserve this restriction unless explicitly changed. The runtime calls the configured Gemini model through Google's streaming API. The API key is never sent to the browser. Administrators are authenticated users and must also be permitted to use global chat. Do not configure or depend on a Lovable AI Gateway key for global-user chat.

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

The test creates a temporary conversation and message as account A, verifies account B cannot read or add messages to them, and deletes the test conversation afterward. It is intentionally not part of the default test run, so ordinary tests do not require live Supabase accounts. Never use real user accounts or production data for this test.


## Retired infrastructure

The legacy Admin AI / Guardian orchestration subsystem and its separate Render PostgreSQL/Gateway dependency have been removed from the sanitation branch. The production `main` branch retains its prior implementation until the repair branch is reconciled and rolled out. Preserve independent administration features that do not depend on that subsystem. Global Karacter AI is a single Gemini-backed assistant available to all authenticated users, including administrators. Lovable editor/preview integrations are not application infrastructure and must not be required for production builds, authentication, database access or AI inference.

## AI rate limiting

The application server enforces the initial per-user limits through the existing Supabase PostgreSQL project:

- Text: 10 requests/minute and 100 requests/hour.
- Voice: 5 transcript turns/minute and 3 new sessions/hour.
- Voice concurrency: one active session per user, maintained by a renewable 15-minute lease.

The rate-limit tables live in the non-exposed `private` schema. Privileged RPC functions are exposed through `public` with execution granted only to `service_role`; browser roles have no direct table or RPC access. Server-generated HMAC identifiers are used instead of storing raw user IDs in rate-limit counters.

Configure `KARACTERHUB_RATE_LIMIT_HMAC_SECRET` as a server-only secret (at least 32 bytes; generate with `openssl rand -hex 32`). Do not add it to any `VITE_*` variable or editor-preview environment. Missing/invalid configuration causes AI rate-limit checks to fail closed. Token-budget policies remain disabled until Gemini usage accounting and reservation/reconciliation are implemented.

The SQL foundation was manually applied to the external Supabase project by the project owner. The corresponding version-controlled migration and database migration-history reconciliation remain separate work; do not run remote migration commands automatically.

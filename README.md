# Karacter Hub

Karacter Hub is a multilingual conversational workspace built with TanStack Start, React, Vercel, Supabase Auth/Postgres, and the Lovable AI Gateway.

## Requirements

- Node.js 22 or newer
- Bun
- A Supabase project connected to this app
- A Lovable AI Gateway key for chat inference

## Local development

```sh
bun install
cp .env.example .env
bun run dev
```

Set the environment values in `.env` before opening the app. `VITE_` variables are public and must contain only public values such as the Supabase project URL, publishable key, project ID, and hCaptcha sitekey. Never put a Supabase secret/service-role key, hCaptcha secret, `LOVABLE_API_KEY`, or `GEMINI_API_KEY` in a `VITE_` variable.
The project reference in `supabase/config.toml` identifies the CLI target; it does not configure the app runtime. Set the external project's URL and publishable key in the local environment and the matching deployment environment.

## Supabase setup

### CLI and local workspace

After cloning, install the pinned dependencies and verify the project-installed CLI:

```sh
npm ci
npx supabase --version
npx supabase config validate
```

The Supabase CLI is a project dev dependency and requires Node.js 20 or later. This repository also has a `bun.lock` for its existing app workflow; use npm for the documented Supabase CLI setup and do not replace either lockfile.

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

The authoritative generated database type file is `src/integrations/supabase/types.ts`. The browser client, server client, auth middleware, and admin data code import its `Database` type. `src/lib/karacter-database.ts` is a separate app-specific narrowed type used by Karacter-specific code; do not generate a competing file or change those imports as part of type generation.

Generate TypeScript types from the **local** database after the local stack is running and its migrations represent the complete intended schema:

```sh
npx supabase gen types --schema public > src/integrations/supabase/types.ts
```

The CLI defaults to the local database and TypeScript. For the external project, first authenticate and verify that the expected reference appears in the project list:

```sh
npx supabase login
npx supabase projects list
npx supabase gen types --schema public --remote=rhcxjcklfbiyqtvkxmjt > src/integrations/supabase/types.ts
```

Only run the last command after confirming the project reference and authorization to read its schema. It reads schema for type generation; it does not apply migrations. Both commands replace the same authoritative file. Review the generated diff with `git diff -- src/integrations/supabase/types.ts` before committing it with the corresponding migration changes. Do not include production data in seed files.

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
   - `https://karacterhub.xyz/auth`
   - `https://karacter-hub.vercel.app/auth`
   - `http://localhost:5173/auth` for local development
4. Add the project URL and publishable key as `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY`. Set the project ID in the corresponding `*_SUPABASE_PROJECT_ID` variables.
5. Enable CAPTCHA protection in Supabase Auth and select hCaptcha. Store the hCaptcha secret in the Supabase dashboard, then set the matching public sitekey as `VITE_HCAPTCHA_SITE_KEY` in local development and Vercel. Allowlist each app hostname in the hCaptcha site settings. Email sign-in, sign-up, and password-reset requests require a completed challenge; the app fails closed if the sitekey is missing.

The admin Secrets page stores values with `vault.create_secret()` through admin-only database functions. Apply the tracked Vault migration only after verifying the external project's schema and migration history and reviewing the migration; do not apply remote migrations without explicit approval. The page lists metadata only and never reads decrypted Vault values.

Supabase Auth's current JavaScript SDK does not accept a CAPTCHA token for `signInWithOAuth`, so the Google and GitHub OAuth start flow is not covered by Supabase's built-in CAPTCHA integration. Do not treat the visible hCaptcha widget as protection for OAuth; evaluate a supported server-side mitigation with Supabase before promising OAuth CAPTCHA enforcement.

## Global Karacter AI chat runtime

The authenticated global-user chat uses the Lovable AI Gateway as its primary inference provider. Set `LOVABLE_API_KEY` as a server-only environment secret; it is never sent to the browser. The primary model is `google/gemini-3.8-flash`. `LOVABLE_AI_GATEWAY_URL` is optional for deployments using a non-default gateway.

For the production hosts `karacterhub.xyz`, `www.karacterhub.xyz`, and `karacter-hub.vercel.app`, the chat API can fall back to Google's Gemini Developer API if the Lovable gateway is unavailable, fails while streaming, or returns no usable text. Configure `GEMINI_API_KEY` as a server-only Vercel Production environment variable. The fallback calls `gemini-3.8-flash` directly using Google's `streamGenerateContent` endpoint. It is not enabled for arbitrary preview or local hosts. Keep both AI provider keys out of all `VITE_` variables and browser code.

The fallback preserves the same authenticated user-scoped Supabase conversation history and persists the final assistant message to the existing `messages` table. If the primary provider fails after partial output, the stream emits a reset event before beginning the Gemini response so partial text is not duplicated.

## Vercel deployment

1. Import the repository into Vercel and select the connected Git branch. Both `https://karacterhub.xyz` and `https://karacter-hub.vercel.app` are configured as production domains in the Vercel dashboard.
2. Use Bun to install from the committed `bun.lock` and run `bun run build`. Nitro is configured with the Vercel preset.
3. Add the Supabase public/runtime variables and `LOVABLE_API_KEY` in Vercel Project Settings for Preview and Production as appropriate.
4. Add each Vercel deployment domain to Supabase Auth's site URL and redirect allowlist, then redeploy.
5. Confirm the production build and test email/OAuth sign-in, a streamed reply, conversation deletion, and RLS account isolation.

`vercel.json` adds baseline security headers. Its CSP permits the default Supabase and Lovable Gateway endpoints. If a custom Supabase or gateway host is configured, update the corresponding `connect-src` entries. The marketing home page is indexable; authentication and workspace routes use `noindex, nofollow`.

## Scripts

```sh
bun run dev
bun run test
bun run test:rls
bun run lint
bun run build
```

`bun run test:rls` runs the two-account Supabase row-level-security integration tests. Use two dedicated test accounts in the connected Supabase project and set these local environment variables before running it:

```sh
SUPABASE_TEST_USER_A_EMAIL=
SUPABASE_TEST_USER_A_PASSWORD=
SUPABASE_TEST_USER_B_EMAIL=
SUPABASE_TEST_USER_B_PASSWORD=
```

The test creates a temporary conversation and message as account A, verifies account B cannot read or add messages to them, and deletes the test conversation afterward. It is intentionally not part of the default test run, so ordinary tests do not require live Supabase accounts. Never use real user accounts or production data for this test.


## Admin AI integration

The administrator interface proxies Guardian, task monitoring, approvals, credential grants, GitHub App controls and artifact downloads through the server-only Admin Bridge. Configure ADMIN_AI_GATEWAY_URL and the matching ADMIN_BRIDGE_JWT_SECRET in the application server environment after the separate Render Gateway has been provisioned. Do not expose either variable with a VITE_ prefix.

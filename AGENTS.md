# Karacter Hub — Agent Development Rules

## Project authority and infrastructure

- This repository is the source of truth for application code and database change history.
- Use the user's independently managed external Supabase project as the authoritative backend. Do not substitute, provision, migrate to, or depend on Lovable Cloud Supabase or a Lovable-managed database unless the user explicitly directs it.
- Lovable is an optional development/editor integration, not the owner or authority for this repository's database, schema, credentials, or deployment architecture.
- Do not call Lovable connectors, Lovable Secrets, or Lovable AI Gateway as a required infrastructure dependency unless the current implementation and the user's explicit architecture decision require it.
- When a project instruction conflicts with the user's explicit architecture or a more recent decision, follow the user's decision and update this file to remove the stale instruction.

## Supabase CLI and database workflow

- Use the Supabase CLI for database schema management, migrations, local development, type generation, and approved deployment workflows.
- The CLI is a development tool. Keep it in `devDependencies`, pin it through `package.json` and `package-lock.json`, and use `npx supabase` (or an npm script) so contributors and agents use the repository's version.
- Use the external Supabase project ID configured for this repository. Verify the project reference before any remote operation; never rely on a project selected implicitly by another platform.
- Before proposing database changes, inspect the current schema and migration history when authorized; never assume the external database is empty. Represent changes as reviewed, version-controlled migrations under `supabase/migrations/` rather than silently editing the live database.
- Safe local commands include `npx supabase init` (only if not already initialized), `npx supabase start`, `npx supabase migration new <name>`, `npx supabase db diff`, and `npx supabase gen types`.
- Treat remote database operations as production-impacting. Verify the configured project reference and obtain explicit user approval before applying remote migrations or running destructive SQL. Review the migration and preview, and confirm backup/rollback strategy. Never assume a dry run detects all live-schema drift.
- Never delete or rewrite existing migrations to hide a conflict; investigate first and add a forward corrective migration when needed. Never switch this project to Lovable Cloud.
- Generate and commit database types from the validated local schema after its migrations represent the complete intended schema. Generate types from the external project only after the schema change is approved and applied to the intended environment.

## Security and credentials

- Never commit API keys, service-role/secret keys, OAuth tokens, webhook secrets, database passwords, or production environment files.
- Keep privileged credentials server-side only. Never expose Supabase service-role/secret keys in browser bundles or client-visible API responses.
- Prefer authenticated user JWTs and RLS for normal application operations. Use service-role access only in narrowly scoped trusted server code when required.
- Do not store decrypted credentials in application tables, browser storage, logs, telemetry, or audit metadata. Store only secret references and non-sensitive metadata in the database.
- Verify provider credentials before replacing an active credential. Do not return secret values from connection-verification APIs.
- Apply least privilege to OAuth scopes, MCP tools, n8n workflow permissions, database grants, and service accounts. Default new tool permissions to denied.

## Application architecture

- Keep the app on the TanStack Start / React / Vite / Vercel path unless the user explicitly approves a stack change.
- Use the external Supabase project for authentication and user data.
- Keep privileged server operations in server-only modules and routes. Validate the user's session and admin role before administrative operations.
- Admin pages stay inside the authenticated route tree, verify access with Supabase `is_admin()`, and rely on database RLS for data access.
- The authenticated workspace shell lives in `src/components/karacter/workspace-shell.tsx` so conversation navigation and account controls remain consistent across protected pages.
- Keep the AI provider and gateway choice aligned with the user's latest explicit decision. Do not silently switch providers, route inference through Lovable, or add another gateway.

## Git and delivery

- Work directly on `main` when the user explicitly asks for direct-main development. Otherwise use a focused branch.
- Do not create a new branch when the user has explicitly requested work on `main`.
- Do not force-push, rebase, amend, or squash commits already published to the shared repository.
- Make small, reviewable commits with clear messages. Read back changed files and verify the resulting commit before reporting completion.
- Run the relevant lint, type-check, and test commands when the environment supports them. Clearly distinguish checks that passed from checks that were not run.
- Do not claim a feature is complete based only on a successful build. Verify its runtime behavior or clearly report what remains untested.

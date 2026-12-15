# Supabase migration reconciliation drafts

These files are reviewable SQL drafts, not applied migrations. The hosted project is currently read-only from this workflow.

## Current migration history

The six historical migrations are recorded in production and must remain immutable. The voice server-write file now uses the production version `20261210064154`. Do not edit or delete historical migration files to hide drift.

## Creating the reconciliation migrations

Use the project-installed Supabase CLI from the repository root. The repository uses npm and pins the CLI in devDependencies.

1. Generate the baseline migration:
   ```sh
   npx supabase migration new schema_baseline_reconciliation
   ```
   Copy the complete contents of `schema-baseline-reconciliation.sql` into the newly generated file under `supabase/migrations/`.

2. Generate the authorization hardening migration:
   ```sh
   npx supabase migration new authorization_and_default_privilege_hardening
   ```
   Copy `security-hardening.sql` into that generated migration.

3. Start the local Supabase stack and rebuild it from the complete migration chain:
   ```sh
   npx supabase start
   npx supabase db reset
   npx supabase migration list
   npx supabase test db
   ```
   The local reset is destructive to local data only. It must never be run with a remote target. The pgTAP suite verifies function grants, administrator RPC guards, RLS coverage, private-schema isolation and default privileges.

4. Run application checks:
   ```sh
   npm test
   npm run build
   npm run test:rls
   ```
   Configure two dedicated non-admin test users against the local stack for the RLS suite. The suite verifies cross-account reads/writes, ownership reassignment, admin RPC guards and role-escalation denial. Do not use production accounts or production data.

5. Inspect production migration history and preview the pending migrations:
   ```sh
   npx supabase migration list --remote=rhcxjcklfbiyqtvkxmjt
   npx supabase db push --dry-run --remote=rhcxjcklfbiyqtvkxmjt
   ```
   Confirm that the six historical versions are aligned and that the dry run lists only the two new reconciliation migrations. A dry run is a preview, not a schema-drift proof.

Supabase CLI v3 targets the local stack by default. The explicit `--remote=<project-ref>` flag is required for hosted database commands. Never use `db reset --remote`. Review every SQL statement and obtain explicit approval before applying production migrations.

## Retired opaque session cleanup

`legacy-auth-session-cleanup.sql` is intentionally separate and destructive. Production inspection found zero rows, but the draft checks again and aborts if rows exist. Do not turn it into a production migration or apply it until the owner explicitly approves dropping the obsolete table and functions.

## Security settings

Leaked-password protection and MFA configuration are Auth dashboard settings. Decide which MFA methods should be supported and how enrollment should be rolled out before changing production Auth configuration.

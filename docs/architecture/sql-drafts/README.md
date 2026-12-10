# Pending BFF session-store migration

This SQL is a reviewed draft only. It is deliberately outside `supabase/migrations` because the Supabase CLI is not available in the current repository-editing environment.

Before turning it into a migration:

1. Run `supabase --version` and verify the CLI version.
2. Run `supabase migration new server_managed_auth_sessions` from the repository root.
3. Copy this SQL into the generated migration file.
4. Validate the migration against a disposable/local Supabase database.
5. Run Supabase security/performance issues or advisors against that database.
6. Review the generated diff and migration history.
7. Obtain explicit approval before applying it to the hosted production project.

The hosted Supabase project has not been modified by this draft.

# Supabase migration and schema reconciliation

**Project:** `karacter-db` (`rhcxjcklfbiyqtvkxmjt`, PostgreSQL 17.12, us-west-2)

This is a read-only reconciliation record. No hosted schema, migration history, Auth setting, or stored data was changed.

## Live database snapshot

- 4 migrations recorded remotely: `20261201100720`, `20261203064856`, `20261204075855`, `20261205040817`.
- 7 public tables: `profiles`, `conversations`, `messages`, `user_roles`, `admin_audit_logs`, `voice_consent_events`, `voice_sessions`.
- RLS is enabled on all 7 tables.
- 4 Auth users at the time of inspection.
- No deployed Supabase Edge Functions.
- No `karacterhub_auth_sessions` table; BFF SQL remains a draft outside `supabase/migrations`.

## Repository migration files

| File | Remote status | Decision |
|---|---|---|
| `20261201100720_d449c1c3-7dde-403f-bc24-b719705a1794.sql` | Recorded | Keep |
| `20261203064856_admin_vault_secret_management.sql` | Recorded | Keep as historical migration; live function definitions have since drifted |
| `20261204075855_voice_sessions_and_consent.sql` | Recorded | Keep |
| `20261205040817_restore_authenticated_is_admin_execute.sql` | Recorded | Keep |
| `20261203050000_admin_vault_secret_management.sql` | Not recorded; duplicates the later Vault migration | Removed on this branch |
| `20261203091500_admin_ai_vault_read.sql` | Not recorded; Admin AI Credential Manager only | Removed on this branch |
| `20261204120000_voice_session_server_writes.sql` | Not recorded; tightens client write permissions | Keep pending review and integration tests |

The `supabase/admin_setup.sql` script creates `user_roles`, `admin_audit_logs`, role functions, triggers and policies, but those objects are not represented by the four recorded migrations. This is why a clean reset from the tracked migration chain does not currently reproduce the live schema. The script has been hardened on this branch (consolidated profile read policy, statement-level auth checks, restricted `has_role` execution, and fixed search paths), but it still must be incorporated into a reviewed baseline/reconciliation migration before claiming reproducible database provisioning.

## Live function drift

The recorded Vault migration defines service-role-only RPCs without user-identity checks. The live database currently has different definitions for `admin_list_vault_secrets`, `admin_create_vault_secret`, `admin_update_vault_secret` and `admin_delete_vault_secret`: they check `auth.uid()` and `public.is_admin()`, and create/update/delete write audit records.

The current Admin Secrets API was using a service-role client to call those functions. That loses `auth.uid()` and causes the live authorization guard to reject the request. The application route has been corrected on this branch to call the RPCs with the authenticated administrator's BFF user-scoped Supabase client. Secret values remain server-side and the Vault functions retain their own database authorization checks. The live function definitions have been captured in `docs/architecture/sql-drafts/admin-vault-auth-guards.sql` so a generated migration can reconcile the recorded migration without weakening the live guards.

`get_admin_system_metrics()` also has an internal `is_admin()` guard. `is_admin()` checks only the current `auth.uid()`. These functions are intentionally callable by authenticated users but reject non-admin identities internally.

`has_role(_user_id, _role)` accepts an arbitrary caller-supplied user ID and has no caller-identity check. No current application code or RLS policy references it. A separate SQL draft revokes its Data API execution privileges.

## Current Supabase advisor findings

- Leaked password protection disabled.
- Insufficient MFA options.
- 8 RLS initialization-plan performance warnings.
- Duplicate permissive SELECT policies on `profiles`.
- 7 SECURITY DEFINER functions executable by authenticated users. Six have internal `is_admin()` guards or current-user-only semantics; `has_role` is the outlier.
- 2 unindexed foreign keys.
- 1 currently unused index (`idx_admin_audit_logs_action)); do not drop without workload evidence.

The exact SQL and dashboard settings are kept as review items. No advisor fix has been applied to Production.

## Safe next steps

1. Remove the unrecorded duplicate Vault migration and the unrecorded Admin AI-only Vault-read migration.
2. Keep the voice server-write migration pending until its API flow is integration-tested.
3. Generate proper migration files with the Supabase CLI; the CLI is not available in the current repository-editing environment, so SQL drafts are stored under `docs/architecture/sql-drafts/`.
4. Build a reproducible baseline that includes the currently out-of-band admin setup.
5. Reconcile the Vault function definitions and grants without overwriting the live admin guards.
6. Review and approve security hardening SQL and Auth dashboard settings separately.
7. Apply migrations to a disposable/development database first. Production application requires separate explicit approval.

# Supabase migration and authorization reconciliation

**Project:** `karacter-db` (`rhcxjcklfbiyqtvkxmjt`, PostgreSQL 17.12, us-west-2)  
**Inspection date:** 2026-12-15  
**Inspection mode:** read-only. No hosted schema, migration history, Auth setting, or stored data was changed.

## 1. Migration history

Production records these six migrations:

| Remote version | Remote name | Repository migration |
|---|---|---|
| `20261201100720` | `d449c1c3-7dde-403f-bc24-b719705a1794` | `20261201100720_d449c1c3-7dde-403f-bc24-b719705a1794.sql` |
| `20261203064856` | `admin_vault_secret_management` | `20261203064856_admin_vault_secret_management.sql` |
| `20261204075855` | `voice_sessions_and_consent` | `20261204075855_voice_sessions_and_consent.sql` |
| `20261205040817` | `restore_authenticated_is_admin_execute` | `20261205040817_restore_authenticated_is_admin_execute.sql` |
| `20261210064154` | `voice_session_server_writes` | `20261210064154_voice_session_server_writes.sql` |
| `20261210064218` | `karacterhub_server_managed_auth_sessions` | `20261210064218_karacterhub_server_managed_auth_sessions.sql` |

The feature branch renames the local voice migration from the incorrect timestamp `20261204120000` to the exact remote version `20261210064154`. Its SQL is unchanged. Do not alter the SQL or timestamps of the six historical migrations after this reconciliation.

The current CLI migration history is therefore aligned by version. That does **not** mean the tracked migration chain fully reproduces the live schema.

## 2. Schema present outside migration history

The live project has seven RLS-enabled public application tables plus three RLS-enabled tables in the non-exposed `private` schema.

### Admin authorization schema

`supabase/admin_setup.sql` creates objects not included in the six historical migrations:

- `public.user_roles` and the `app_role` enum.
- `public.admin_audit_logs`.
- `public.is_admin()`, `public.has_role()`, `public.protect_primary_admin()`, and `public.get_admin_system_metrics()`.
- The primary-admin protection trigger and role/audit/profile policies.

Production currently has one role row and zero audit-log rows. The admin setup script is idempotent, but it is not a tracked migration. A clean database reset from the six historical migrations therefore does not reproduce this part of the live schema.

### Private AI rate-limit schema

The application calls these server-only RPCs:

- `consume_ai_rate_limit`
- `cleanup_ai_rate_limit_data`
- `acquire_ai_voice_session`
- `renew_ai_voice_session`
- `release_ai_voice_session`

They operate on:

- `private.ai_rate_limit_policies`
- `private.ai_rate_limit_buckets`
- `private.ai_active_voice_sessions`

These tables and functions were manually applied to the hosted project. They are not in the tracked migration chain. The private tables have RLS enabled, no client-facing policies, and no direct grants to browser roles. The public RPC functions are `SECURITY DEFINER`, use an empty search path, and are executable only by `service_role`. The current policy rows include 10 text requests/minute, 100/hour, 5 voice turns/minute and 3 new voice sessions/hour; token budgets remain disabled.

The new `schema-baseline-reconciliation.sql` draft captures the current admin setup, guarded Vault functions and private rate-limit schema/functions in one idempotent script. It preserves existing rate-limit policy values by using `ON CONFLICT DO NOTHING`.

## 3. Vault function drift

The historical Vault migration initially created service-role-only functions without caller identity checks. The live functions have since been replaced with guarded definitions:

- Each Vault function requires non-null `auth.uid()` and `public.is_admin() = true`.
- Create, update and delete operations write metadata-only audit records.
- The functions use an empty search path.
- `authenticated` execution is intentional because the Admin Secrets API calls the RPCs with the authenticated administrator's request-scoped Supabase client. The API must not switch to a service-role client for these calls, because that removes `auth.uid()`.

The existing `admin-vault-auth-guards.sql` draft contains these live definitions and is included in the schema-baseline draft. The four historical migration files remain immutable.

## 4. Authorization findings

### Confirmed defect: arbitrary-user role oracle

`public.has_role(_user_id, _role)` accepts an arbitrary user ID and returns whether that user has the requested role. It has no caller-identity check, is not used by application code or RLS policies, and is currently executable by `authenticated`. Revoke execution from `PUBLIC`, `anon`, `authenticated` and `service_role`. Keep `public.is_admin()` callable by `authenticated`: it derives identity exclusively from `auth.uid()` and is required by the application and RLS policies.

### Intentionally callable guarded functions

The advisor reports seven authenticated-callable `SECURITY DEFINER` functions. Six are intentional and have internal authorization checks:

- `is_admin()` checks the caller's own identity.
- Four Vault functions check `auth.uid()` and `is_admin()`.
- `get_admin_system_metrics()` checks `is_admin()`.

Do not blindly revoke these grants. Doing so would break admin APIs or role-based RLS checks. Keep their search paths pinned to the empty string.

### Excess anonymous table grants

The live database grants `anon` broad table privileges on public tables even though the RLS policies do not permit anonymous row access. Remove those unnecessary grants and explicitly grant the required operations to `authenticated` and `service_role`. Preserve the insert-only client behavior for `voice_sessions` and `voice_consent_events`.

### Default privileges

The live default privileges for the `postgres` migration owner automatically grant broad table and function access to browser roles on newly created objects. Revoke these defaults for `public` schema tables, sequences and functions. Existing object privileges are not changed by default-privilege changes; the hardening draft separately defines explicit current grants. Future migrations must explicitly grant the privileges they require.

### RLS policy hygiene

The live schema has duplicate permissive profile SELECT policies. Consolidate them into one owner-or-admin policy. Keep ownership predicates on conversations and messages, role-gated access on `user_roles` and audit logs, and server-managed updates for voice sessions. Add indexes for the currently unindexed audit-log and voice-consent foreign keys.

## 5. Retired opaque BFF sessions

The production migration history includes `20261210064218`, and the live table `public.karacterhub_auth_sessions` exists with **zero rows**. Its two refresh-lock functions also remain. The application runtime now uses native Supabase SSR and has no source references to the table, its RPCs or the old encryption-key environment variable.

Keep the historical creation migration unchanged. The separate `legacy-auth-session-cleanup.sql` draft first refuses to continue if any session rows exist, then drops the two obsolete functions and the unused table without `CASCADE`. This is destructive DDL and must be approved separately before production application.

## 6. Auth configuration findings

Supabase's security advisor reports:

- Leaked-password protection disabled.
- Insufficient MFA options enabled.

These are Auth dashboard configuration items, not SQL migration changes. They require an explicit decision about supported MFA methods and user enrollment impact. Do not silently alter production Auth settings.

## 7. Verification status and next steps

- Production migration history and schema were inspected read-only.
- All seven public application tables and all three private rate-limit tables have RLS enabled.
- The RLS integration suite exists but CI skips its two tests because two dedicated test accounts are not configured. Run it against a local or disposable test project, never with real production users.
- The current `karacter-dev` project is inactive. Do not assume it is available for testing or restore it without approval.
- The SQL drafts have not been applied to production.
- `supabase/tests/database/authorization.test.sql` contains pgTAP regression checks for grants, role RPC boundaries, search paths, RLS coverage and private-schema isolation. Run it with `npx supabase test db` after the local migrations are complete.

Recommended execution order:

1. Create the schema-baseline migration from `schema-baseline-reconciliation.sql` using `npx supabase migration new`.
2. Create the authorization hardening migration from `security-hardening.sql`.
3. Run a local Supabase reset and verify the complete schema can be recreated from tracked migrations.
4. Run unit tests and the two-account RLS integration suite against dedicated test accounts.
5. Inspect the remote migration list and run a dry-run preview.
6. Apply the reviewed, non-destructive migrations to production only after explicit approval.
7. Apply the guarded opaque-session cleanup as a separate approved migration.
8. Configure leaked-password protection and MFA separately after choosing the intended MFA methods.

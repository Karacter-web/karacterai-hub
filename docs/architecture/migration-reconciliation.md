# Supabase migration and authorization reconciliation

**Project:** `karacter-db` (`rhcxjcklfbiyqtvkxmjt`, PostgreSQL 17)  
**Last verified:** 2026-12-18  
**Inspection mode:** read-only. No hosted schema, migration history, Auth setting, or stored data was changed.

## 1. Migration history and schema drift

Production records six historical migrations, and each has a matching tracked SQL file. The local migration chain does not yet reproduce all objects in the hosted schema.

The hosted project also contains manually applied application-role, audit, Vault and private AI rate-limit objects. The pending files `20261215134500_schema_baseline_reconciliation.sql` and `20261215134600_authorization_and_default_privilege_hardening.sql` are review drafts. Neither has been applied to the hosted database. They must be validated locally and reconciled with the actual live schema before any production approval.

The legacy `public.karacterhub_auth_sessions` table and its historical migration remain. The table had zero rows at the last inspection. Keep the historical migration immutable; cleanup is a separate destructive database operation.

## 2. Product roles and infrastructure ownership

The product role enum remains exactly `admin`, `moderator`, and `user`. No `developer` role exists or should be added to `public.user_roles`.

Supabase project/database ownership is infrastructure control-plane authority. It is not a product role. The former SQL setup hard-coded a “sovereign primary admin” user UUID into `is_admin()`, `has_role()`, a protection trigger and a seed statement. That model incorrectly coupled one application account to an infrastructure-owner concept.

The current review drafts remove that hard-coded identity and protection trigger. An application admin is now only a product role assignment in `public.user_roles`. Role assignment is intended to occur through controlled Supabase Studio/database-owner operations, not through the browser application.

At the last inspection, production contained one `admin` role assignment and no `moderator` assignment. The source-code branch preserves existing role records; it does not modify live assignments.

## 3. Admin application retirement

The in-app admin frontend, admin-specific application API handlers, admin data client and admin dashboard components have been removed on the review branch. The normal authenticated workspace, authentication endpoints, Gemini chat, voice session endpoints and user-scoped workspace APIs remain.

Database objects are retained for continuity and future separately approved use: `user_roles`, `admin_audit_logs`, Vault-related functions and aggregate metrics. The review migration removes browser execution/access to these admin operations. Retaining a database object does not mean the product still exposes an admin application.

The server-only service-role client is named `src/lib/supabase/service-role.server.ts`. It bypasses RLS and is used only for trusted server-owned operations such as rate limiting and voice-session lifecycle writes. It is not a Supabase project-owner credential and is not an application admin account.

## 4. Private AI rate-limit schema

The application calls these server-only RPCs:

- `consume_ai_rate_limit`
- `cleanup_ai_rate_limit_data`
- `acquire_ai_voice_session`
- `renew_ai_voice_session`
- `release_ai_voice_session`

They operate on `private.ai_rate_limit_policies`, `private.ai_rate_limit_buckets`, and `private.ai_active_voice_sessions`. These tables are not exposed to browser roles. Public RPC execution is reserved for `service_role`. The current policy values include 10 text requests/minute, 100/hour, 5 voice turns/minute and 3 new voice sessions/hour; token budgets remain disabled.

## 5. Authorization repair in review

The revised migration draft is intended to:

- Make Supabase Auth identity independent from application-role lookup.
- Revoke browser and service-role execution of the retired role-inspection and admin RPCs.
- Remove the former hard-coded primary-admin trigger/function.
- Restrict `user_roles` reads to the caller's own row and remove browser role mutation grants/policies.
- Remove browser access to `admin_audit_logs` while preserving the table and its records.
- Remove cross-account profile visibility and retain owner-only profile, conversation and message access.
- Preserve voice consent/session client behavior and trusted server-side voice lifecycle operations.
- Explicitly revoke stale audit-log UPDATE/DELETE grants.
- Pin SECURITY DEFINER search paths and restrict future default privileges for the `postgres` migration owner.

The live default ACLs also include grants created under `supabase_admin`. The inspected migration connection is `postgres` and is not a member of `supabase_admin`; it cannot alter that role's defaults. This remains a separate platform-owner-level task. Do not use `SET ROLE` or claim that the migration has hardened those defaults.

## 6. Vault and retained administrative database functions

Vault functions and `get_admin_system_metrics()` remain as database objects for continuity, but the review drafts revoke their execution from `anon`, `authenticated` and `service_role`. There is no in-app Secrets page or admin API after the application removal. Do not grant browser access to Vault or decrypted secret values.

The function definitions still require a careful local validation of their qualified object references and SECURITY DEFINER behavior. The existence of a function in the database does not imply that it is callable by the product.

## 7. Verification and deployment boundaries

- The hosted Supabase project has not been modified.
- No production Auth dashboard setting, role assignment, Vault value or migration history was changed.
- No Vercel environment variable, project setting, domain, deployment or hCaptcha configuration was changed.
- The separate `karacter-dev` Supabase project was inactive at the last check; do not assume it is available as a test environment.
- The two-account RLS integration tests require dedicated non-production test accounts and are not part of the default CI run.
- The pgTAP suite is intended to validate grants, role RPC boundaries, search paths, RLS coverage and private-schema isolation after the local schema is reproducible.

Before any production migration:
1. Restore or provision a disposable active Supabase development project with isolated data.
2. Reconcile all manually applied schema objects into a reproducible local migration chain.
3. Run `npx supabase db reset` only against the local/disposable database.
4. Run pgTAP and two-account RLS integration tests.
5. Inspect the remote migration list and review a dry-run preview.
6. Obtain explicit approval before applying any migration to production.
7. Keep legacy auth-session cleanup separate; it is destructive DDL and requires its own approval.
8. Review leaked-password protection and MFA dashboard settings separately; neither should be changed silently.

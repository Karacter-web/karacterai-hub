# Karacter Hub Build and Remediation Roadmap

## Existing product foundations

- [x] TanStack Start / React application foundation.
- [x] External Supabase project for Auth and PostgreSQL.
- [x] User-scoped profiles, conversations and messages with RLS.
- [x] Authenticated workspace shell and global Gemini chat runtime.
- [x] Vercel deployment foundation and production-only hCaptcha verification.

## Architecture sanitation

- [x] Align repository instructions, README and architecture documents with the external Supabase, direct Gemini, Vercel, npm and administrator-exclusion requirements.
- [x] Replace the Lovable-specific Vite wrapper with explicit TanStack Start, Vite, React, Tailwind and Nitro configuration.
- [x] Remove Lovable preview auth brokering and editor telemetry without changing hCaptcha.
- [x] Retire the Admin AI / Guardian gateway and Render PostgreSQL subsystem while preserving independent Admin capabilities.
- [x] Use native Supabase Auth SSR with `@supabase/ssr` and TanStack Start request/response cookies; do not introduce a parallel opaque-cookie BFF.
- [ ] Separate authenticated identity/session validation from the `is_admin()` role lookup so regular-user workspace access and global Gemini do not depend on administrator-role service health.
- [ ] Reconcile Supabase schema and migration history against the live external project; no remote writes until separately approved.
- [ ] Reconcile the two pending schema/authorization drafts with the live database; remove the arbitrary-user `has_role` RPC grant and pin privileged function search paths through a reviewed migration.
- [ ] Correct the role-management policy so only the sovereign owner can grant/revoke privileged roles; add audited role changes.
- [ ] Explicitly revoke authenticated UPDATE/DELETE on `admin_audit_logs` and review default privileges for both `postgres` and `supabase_admin`.
- [ ] Complete two-account RLS integration tests and privileged-role negative tests.
- [ ] Review MFA options, leaked-password protection and RLS performance warnings in Supabase Auth/database settings.
- [ ] Design and implement persisted Settings and Memory APIs/schema, encryption and retention lifecycle; current `/settings` is a local-state prototype.
- [x] Standardise npm lockfiles and Node.js versions across local, CI and Vercel.

## Validation and release gates

- [ ] CI type-check, lint, unit tests and production build pass.
- [ ] Auth flow tests cover email/password, Google OAuth, GitHub OAuth, PKCE callback, refresh, logout, session revocation, CSRF and account isolation.
- [ ] Define and implement the user/moderator/admin/developer capability model; current moderator has no workspace, developer is not a database role, and the admin directory is read-only.
- [ ] Production-only hCaptcha configuration remains unchanged and is verified separately by the owner.
- [ ] Preview and local environments use non-production credentials; Gemini is available only where a server-side key is explicitly configured, while hCaptcha remains production-only.
- [ ] No production database migration or deployment is performed without separate approval.

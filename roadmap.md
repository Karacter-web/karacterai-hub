# Karacter Hub Build and Remediation Roadmap

This roadmap records the current implementation and remaining release gates. Checked items describe repository work on the current review branch; they do not imply a production database migration or deployment has occurred.

## Existing product foundations

- [x] TanStack Start / React application foundation.
- [x] External Supabase project for Auth and PostgreSQL.
- [x] User-scoped profiles, conversations and messages with RLS.
- [x] Authenticated workspace shell and global Gemini chat runtime.
- [x] Vercel deployment foundation and production-only hCaptcha verification.
- [x] Native Supabase Auth SSR with `@supabase/ssr`; no parallel opaque-cookie BFF session store.

## Authentication and authorization repair

- [x] Make Supabase Auth `getUser()` the identity check for authenticated sessions.
- [x] Remove application-role lookup from session bootstrap, OAuth callback routing, authenticated workspace access, Gemini chat and voice session creation.
- [x] Keep application roles as `user`, `moderator`, and `admin`; do not add a `developer` role to Supabase.
- [x] Remove the hard-coded “sovereign primary admin” identity and protection trigger from review SQL setup/baseline drafts. Supabase project/database ownership remains infrastructure authority, not an application role.
- [x] Remove browser role assignment and browser execution of retained admin/Vault/metrics RPCs from the review SQL drafts.
- [x] Preserve existing hosted role records and database objects in the proposed migration; no remote migration has been applied.
- [ ] Validate baseline and authorization SQL against a disposable/local Supabase database.
- [ ] Run pgTAP authorization tests and two-account RLS integration tests with dedicated non-production accounts.
- [ ] Review SECURITY DEFINER functions and the remaining `supabase_admin` default ACLs through the appropriate platform-owner connection.
- [ ] Decide separately whether any retained admin database objects are obsolete and should be cleaned up in a later migration.

## In-app admin application retirement

- [x] Remove the in-app admin frontend routes and dashboard components.
- [x] Remove admin-specific application API handlers and the admin data client.
- [x] Remove admin dashboard styles, route-access helpers and obsolete role-gating tests.
- [x] Retain database role/audit/Vault objects and trusted infrastructure utilities for continuity.
- [x] Rename the privileged server-only Supabase client to `service-role.server.ts` so it is not confused with an application admin role.
- [ ] Do not rebuild an in-app admin dashboard unless the project owner explicitly reopens that decision.

## Product capability boundaries

- [x] Regular users retain their own workspace, profile, conversations, Gemini chat and consent-based voice access.
- [x] Moderator and admin remain product-level roles only; no admin frontend or browser-facing role-management API is exposed.
- [ ] Design a scoped moderator/support capability for future support operations, without blanket access to private user conversations, secrets or infrastructure.
- [ ] Design developer access separately through GitHub, Vercel and approved development tooling. Developer permissions must not be stored in Supabase application roles.
- [ ] Establish isolated Development, Staging and Production deployments and Supabase projects. The previously inspected `karacter-dev` project was inactive; do not assume environment separation is operational until verified.
- [ ] Keep Production secrets and user data out of Development and Staging. Preserve the existing production-only hCaptcha policy.

## Runtime and documentation

- [x] Use direct Gemini Developer API for the global assistant; do not activate Vercel AI Gateway or Lovable AI Gateway.
- [x] Preserve the existing ElevenLabs voice integration and user/session ownership checks.
- [x] Use npm and Node.js 22 consistently across CI and Vercel.
- [x] Reorder CI so TanStack route generation runs before TypeScript checks and tests after route deletions.
- [x] Update AGENTS.md, README, architecture and migration reconciliation documentation for identity/role separation and admin application retirement.
- [ ] Continue the external dependency and environment-variable audit after the auth/database repair is validated.

## Validation and release gates

- [x] CI dependency installation, Supabase config validation, application build, TypeScript check and unit tests pass on the review branch.
- [x] Vercel Preview build is READY; it is not a Production deployment.
- [ ] Test email/password, Google OAuth, GitHub OAuth, PKCE callback, recovery, refresh, sign-out and session revocation in an isolated non-production environment.
- [ ] Run the two-account RLS suite and pgTAP SQL suite; these were not part of the passing default CI run.
- [ ] Verify admin routes and APIs are absent in the generated route tree and deployed Preview behavior.
- [ ] Validate migration ordering and dry-run output against the intended isolated database.
- [ ] Obtain explicit approval before applying any hosted Supabase migration, merging this PR or deploying to Production.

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
- [ ] Complete the server-managed BFF: opaque HttpOnly cookies, encrypted server-side Supabase tokens, refresh/rotation, revocation, expiry, OAuth state/PKCE and CSRF/origin validation.
- [ ] Migrate every browser and server auth call site to the BFF and remove browser-persisted Supabase tokens.
- [ ] Reconcile Supabase schema and migration history against the live external project; no remote writes until separately approved.
- [ ] Harden database policies, grants, functions, MFA settings and indexes through reviewed changes.
- [ ] Design and implement the Settings and Memory schema, encryption and retention lifecycle.
- [x] Standardise npm lockfiles and Node.js versions across local, CI and Vercel.

## Validation and release gates

- [ ] CI type-check, lint, unit tests and production build pass.
- [ ] Auth flow tests cover email/password, Google OAuth, GitHub OAuth, refresh, logout, session revocation, CSRF and account isolation.
- [ ] Production-only hCaptcha configuration remains unchanged and is verified separately by the owner.
- [ ] Preview and local environments use non-production credentials; Gemini is available only where a server-side key is explicitly configured, while hCaptcha remains production-only.
- [ ] No production database migration or deployment is performed without separate approval.

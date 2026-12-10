# Karacter Hub architecture: current state and approved target

Updated 2026-12-10. This document describes the repository state observed during the architecture sanitation branch and the target explicitly approved by the project owner.

## Authority and ownership

- The GitHub repository is the source of truth for application code and versioned schema changes.
- The independently managed Supabase project referenced by `supabase/config.toml` is the authoritative backend.
- Vercel is the deployment platform and application server runtime.
- Lovable.dev is an optional editor/collaboration surface. Its preview iframe, telemetry, injected environment and auth broker are not authoritative application infrastructure.
- Production credentials must not be shared with Lovable preview, local development or third-party coding agents.
- The existing hCaptcha production-only configuration is intentional and outside this sanitation's change scope.

## Runtime architecture

| Concern | Approved provider/runtime |
|---|---|
| Web application | TanStack Start + React |
| Build and dev server | Vite |
| Server runtime | Nitro |
| Hosting | Vercel |
| Authentication | Supabase Auth, orchestrated by the Karacter Hub BFF |
| Database | External Supabase PostgreSQL |
| Global assistant | Direct Gemini Developer API |
| Voice | Existing ElevenLabs integration |
| Package manager | npm |

TanStack Start does not require Supabase, provision a database, or require Supabase Edge Functions. It supplies application routing and server execution. Supabase is the selected external data/auth provider. Application-specific backend handlers can run as TanStack Start server routes through Nitro.

## Current authentication state

The sanitation branch now implements an opaque-cookie BFF, encrypted server-side token storage and server API routes for workspace/admin data. The production branch remains on the legacy browser-session architecture until the approved branch is merged and deployed. The BFF migration SQL is prepared but not applied remotely. The owner has reported adding the session-encryption secret to Vercel, but its exact variable name, value format (32 decoded bytes), and environment scope have not been independently verified. Supabase Auth callback allowlist entries also remain unverified.

## Approved BFF target

1. Browser receives only a cryptographically random opaque session cookie with HttpOnly, Secure in production, SameSite=Lax (or stricter where compatible), Path=/ and bounded expiry.
2. The cookie contains no Supabase access token, refresh token, user ID or other meaningful claims.
3. The server hashes the cookie identifier before lookup and stores Supabase access/refresh tokens encrypted at rest in a server-managed session record.
4. Refresh is serialized per session, rotates credentials safely, updates encrypted token state and handles revoked/expired sessions.
5. Logout revokes the server session and expires the cookie. Admin-initiated revocation invalidates sessions server-side.
6. OAuth uses PKCE and one-time state with expiry, exact redirect validation and replay protection. Temporary PKCE verifier material is isolated from the persistent session cookie.
7. CSRF and Origin/Referer validation protect cookie-authenticated mutations. API authorization is checked on every request.
8. User-scoped Supabase clients use the user's current JWT so existing RLS ownership remains effective. Service-role access is not used for normal user data.
9. Every existing auth-dependent route, API, voice operation, admin action and query path is migrated before browser token persistence is removed.
10. The BFF is not complete until integration tests cover email/password, each enabled OAuth provider, refresh, token rotation, logout, revocation, expiry, CSRF, account isolation and access to global Gemini from both ordinary and administrator accounts.

## AI provider boundary

The global Karacter AI assistant calls Google's Gemini Developer API directly from server-only code and is available to every authenticated account, including administrators. `GEMINI_API_KEY` must never enter browser code, public configuration, client-visible responses or logs. Authentication and required role-service health checks fail closed. The Lovable AI Gateway, Vercel AI Gateway and separate Admin AI/Guardian gateway are not part of the approved global assistant architecture.

## Admin subsystem boundary

The separate Admin AI/Guardian orchestration service and its Render PostgreSQL database are retired. The gateway bridge and Render setup artifacts have been removed; the legacy platform endpoint is a non-proxy HTTP 410 tombstone. Independent administration features—user management, role checks, audit logs, Connect, Secrets and voice administration—remain on dedicated routes.

## Database and deployment safety

- The live Supabase schema and migration history must be reconciled with tracked SQL before creating a reproducible baseline.
- Existing remote users, tables, RLS policies, functions and Vault values must be preserved.
- No remote migration, migration repair, database reset, destructive SQL, production environment change or deployment is included in this sanitation without separate explicit approval.
- npm is the selected package manager. CI and Vercel Node versions must be aligned after confirming the supported runtime.
- Preview/local environments must use non-production credentials. The production-only hCaptcha configuration must remain unchanged.

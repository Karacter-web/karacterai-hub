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
| Authentication | Supabase Auth with native `@supabase/ssr` cookies and request-scoped server clients |
| Database | External Supabase PostgreSQL |
| Global assistant | Direct Gemini Developer API |
| Voice | Existing ElevenLabs integration |
| Package manager | npm |

TanStack Start does not require Supabase, provision a database, or require Supabase Edge Functions. It supplies application routing and server execution. Supabase is the selected external data/auth provider. Application-specific backend handlers can run as TanStack Start server routes through Nitro.

## Current authentication state

The application uses native Supabase Auth SSR through `@supabase/ssr` and the TanStack Start request/response cookie adapter. The browser client is created with `createBrowserClient`; server requests use a request-scoped `createServerClient`. Authentication-sensitive server handlers validate the user with `supabase.auth.getUser()` and use the caller's JWT for RLS-protected operations.

There is no active custom opaque-cookie session store in the application runtime. The historical `karacterhub_auth_sessions` migration/table is legacy and has no current application call sites; its historical migration remains immutable. Any eventual cleanup is a separate, explicitly approved database operation.

## Authentication invariants

1. Supabase Auth and `@supabase/ssr` own session persistence and refresh through the supported cookie adapter. Do not introduce a parallel opaque-cookie session store or custom refresh-token subsystem.
2. Use request-scoped server clients for server operations and the existing browser singleton for browser operations. Do not share a request-scoped client across users or requests.
3. Validate identity on the server with `auth.getUser()` (or another currently documented server-validated method appropriate to the call); do not treat unverified cookie contents or `getSession()` alone as proof of identity.
4. Use user-scoped Supabase clients for ordinary user data so RLS evaluates the signed-in user's JWT.
5. Keep service-role/secret-key access server-only and narrowly scoped to trusted internal operations. Never use it as a shortcut for user-owned reads/writes.
6. Preserve OAuth authorization-code/PKCE, one-time state, callback allowlists, mutation origin/CSRF checks and no-store handling.
7. Keep the production-only hCaptcha configuration unchanged unless separately authorized.
8. Any authentication or authorization change must be checked against installed package versions and tested for account isolation, refresh, sign-out, OAuth callbacks, mutation origin validation and role enforcement.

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

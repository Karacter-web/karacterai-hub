# Karacter Hub architecture: verified current state and proposed access model

Updated 2026-12-17. This document separates what is verified in the repository/live services from proposed future access capabilities. Proposed routes and roles are not implemented until the source, schema and platform configuration are changed and validated.

## Authority and ownership

- GitHub repository `Karacter-web/karacterai-hub` is the source of truth for application code and reviewed migrations.
- The external Supabase project referenced by `supabase/config.toml` is authoritative for Supabase Auth, PostgreSQL, RLS and Vault.
- Vercel is the application hosting/build/runtime platform.
- Lovable is an optional editor/collaboration surface. The root `.lovable/project.json` contains template metadata; the inspected package/build configuration does not show a Lovable runtime dependency.
- Do not infer runtime independence solely from that metadata. Re-check code, dependencies, environment variables and deployment settings when those change.
- Keep production secrets out of local development, Codespaces, browser bundles, editor previews and coding agents. Environment stores are separate.
- hCaptcha is intentionally Production-only and is outside the scope of changes unless the owner explicitly authorizes them.

## Runtime architecture

| Concern | Verified implementation |
|---|---|
| Application | React + TanStack Start |
| Build/dev server | Vite |
| Server runtime | Nitro |
| Hosting | Vercel, Node 22.x |
| Package manager | npm |
| Authentication | Supabase Auth with native `@supabase/ssr` cookies |
| Database | External Supabase PostgreSQL |
| Global text assistant | Direct Gemini Developer API |
| Conversational voice | ElevenLabs Speech Engine + Nitro WebSocket upstream |
| CAPTCHA | hCaptcha, Production-only |

TanStack Start server routes are application backend endpoints executed through Nitro. They are not Vite development-server controls. Supabase is the selected external auth/data service; it does not need to host the TanStack application or provide Edge Functions for the current route handlers.

## Authentication architecture

### Session and cookie lifecycle

The browser client is a singleton created with `createBrowserClient` in `src/lib/supabase/client.ts`. Each server request creates a request-scoped `createServerClient` in `src/lib/supabase/server.ts`. The server adapter reads/writes cookies using TanStack Start request/response utilities. Supabase Auth and `@supabase/ssr` own session persistence, cookie chunking, refresh and revocation.

The application validates server identity with `supabase.auth.getUser()`. Ordinary user data requests use the caller's JWT and remain subject to RLS. The privileged server client is isolated in `src/lib/supabase/admin.server.ts` and must be used only for narrow trusted operations.

The previous custom opaque-cookie/BFF session store is not part of the current application runtime. The historical `karacterhub_auth_sessions` migration/table remains as immutable history; the live table currently has zero rows. Do not create a second session system or drop the historical table without a separate reviewed migration and explicit approval.

### Implemented flows

- Password sign-in, signup/email confirmation, Google/GitHub OAuth, password recovery/update and sign-out are handled by `src/routes/api/auth.$action.ts`.
- The auth UI is `src/routes/auth.tsx`.
- OAuth uses Supabase Auth authorization-code/PKCE and the callback `/api/auth/callback`.
- Mutation handlers validate exact same-origin Origin and reject cross-site Fetch Metadata.
- API identity validation is centralized in `src/lib/supabase-auth.server.ts`; user data operations use the request-scoped client.
- hCaptcha is required for password sign-in, signup and recovery in the configured Production environment. It is deliberately unavailable in local/Preview environments. OAuth start currently does not submit a CAPTCHA token.

### Known identity/role coupling

`GET /api/auth/session` validates the user and then calls `public.is_admin()` to return an `isAdmin` flag. The authenticated route parent calls this endpoint for all authenticated pages. Consequently, an `is_admin()` RPC failure currently blocks regular users from the workspace even if Supabase identity validation succeeds.

The Gemini chat and voice-start routes also call `assertGlobalAssistantAccess`. That helper permits both admins and non-admins but requires the role RPC to return a boolean. A role-service outage therefore blocks global AI for every account. This is not a requirement of the global assistant policy; identity/session validation should be separated from privileged role authorization in a reviewed refactor. Privileged admin operations must continue to fail closed if authorization cannot be verified.

## Current route and service map

### Browser routes

- `/`: public landing page.
- `/auth`: authentication UI.
- `/chat` and `/chat/:threadId`: shared authenticated global conversation workspace.
- `/settings`: prototype only; profile, memory and preference interactions use local component state and are not persisted.
- `/admin`: administrator workspace.

There is currently no `/dashboard`, moderator route or developer route.

### Server endpoints

- `/api/auth/$action`: session, callback, sign-in, sign-up, OAuth, recovery, password update and sign-out.
- `/api/workspace`: authenticated profile, conversation, message and language-preference operations, scoped to the caller.
- `/api/chat/:threadId`: authenticated Gemini generation, ownership checks, rate limiting, persistence and streaming.
- `/api/voice/session`: consent and voice-session lifecycle.
- `/api/voice-upstream`: Nitro WebSocket provider endpoint for ElevenLabs, authenticated by a provider-signed upstream token and mapped to a server-side owned voice session.
- `/api/admin/data`, `/api/admin/connect`, `/api/admin/secrets`, `/api/admin/voice-setup`: administrator-only APIs.
- `/api/admin/platform`: retired 410 tombstone.

An API route is an application server endpoint, not a public development-server control. Each API must enforce identity, authorization, ownership, request limits and RLS as appropriate. Do not delete an endpoint without mapping its callers and responsibilities.

## Role and capability model

### Current database/application state

- Live `public.app_role` enum: `admin`, `moderator`, `user`.
- Current live `user_roles` data: one admin assignment. Accounts without a row are treated as regular users by the admin directory.
- The `auth.users` insert trigger creates a profile but does not currently insert a default user-role row.
- Moderator has no dedicated route or moderator-specific server capabilities in the inspected application.
- Developer is not a current database role and has no route.
- The admin user directory is read-only; no application role-assignment endpoint is currently implemented.

### Proposed future capabilities

| Capability | User | Moderator | Administrator | Developer |
|---|---|---|---|---|
| Own profile/settings and own conversations | Yes | Yes | Yes | Own account only |
| Global Gemini and consented voice | Yes | Yes | Yes | Only as a separately signed-in user |
| Other users' profile data | No | Minimal case-scoped metadata | Operationally necessary fields | No |
| Reported/flagged content | No | Case-scoped access only | Escalation/oversight | No |
| Limited account restrictions | No | Yes, reversible and scoped | Yes | No |
| Role assignment | No | No | Restricted; privileged grants reserved to sovereign owner/admin | No |
| Aggregate metrics/audit | No | Moderation audit subset | Yes | Sanitized operational telemetry |
| Vault/integration credentials | No | No | Yes, through audited controls | No production secret access by default |
| Source, CI, preview and sandbox | No | No | Oversight | Yes, via GitHub/Vercel permissions |
| Production secrets/data administration | No | No | Explicit owner-controlled access | No standing access; just-in-time approved access |

Moderators must not receive blanket access to private conversations, Vault, billing or infrastructure. Administrators must not automatically receive unrestricted access to every private conversation; sensitive support access should be purpose-limited and audited. Developers maintain code and isolated development/preview systems, but developer status must not imply admin privileges, production secrets or customer-data access.

GitHub/Vercel membership and application roles are separate control planes. A developer role, if implemented in the application, requires a reviewed schema/authorization change. Candidate routes such as `/dashboard`, `/moderation` and `/developer` are proposals only; route names and role grants remain architecture decisions.

## Supabase security and migration state

- Current application tables include profiles, conversations, messages, user_roles, admin_audit_logs, voice_consent_events and voice_sessions; RLS is enabled.
- `is_admin()` is a SECURITY DEFINER function used by privileged checks and RLS.
- The live `has_role(user_id, role)` function currently allows authenticated execution and can inspect arbitrary users' roles. The app does not require this role oracle; the pending hardening draft revokes it.
- `user_roles` policies named “Only sovereign admins” actually use `is_admin()`, which returns true for every assigned admin, not only the sovereign owner. Any current admin can therefore grant or revoke role rows through the authenticated Data API, even though the application UI has no role-management endpoint. The primary-admin trigger protects only the primary account. Role changes have no automatic audit trigger.
- The live `is_admin()`, `has_role()` and `get_admin_system_metrics()` definitions currently use `public` search paths. The pending hardening draft pins search paths.
- Anon has table ACLs on profiles, conversations, messages, user_roles and admin_audit_logs, but no anon RLS policies apply; RLS currently denies anon row access/writes. The hardening draft revokes those grants.
- Authenticated has direct UPDATE/DELETE ACLs on admin_audit_logs, but no RLS policies for those operations; RLS currently denies them. The hardening draft does not explicitly revoke those existing authenticated grants.
- Live default privileges for both postgres and supabase_admin in public grant table/sequence privileges and function EXECUTE to anon/authenticated/service_role. The hardening draft only changes defaults for postgres; supabase_admin defaults require separate review.
- Vault RPCs are SECURITY DEFINER and authenticated-executable, but require `auth.uid()` and `is_admin()` inside the function and use an empty search path. The API independently checks admin access. The current list operation returns metadata only.
- Live migration history records six applied versions. The repository contains eight timestamped migration files; the two newer reconciliation files are pending review drafts even though they reside in the CLI migration directory. Do not push/repair/reset remotely until reviewed and explicitly approved.
- The two-account RLS integration suite is not part of the default CI run and is skipped unless dedicated test-account credentials are configured. A skipped suite is not evidence that account isolation passed.

## Secrets and external dependencies

Vercel currently targets public Supabase VITE configuration to Development, Preview and Production; Gemini key to all three environments; and privileged Supabase keys, rate-limit HMAC secret, ElevenLabs credentials/engine ID, project-level server config and GH token to Production. hCaptcha sitekey is Production-only. Never reveal values or assume environment parity.

The AI rate limiter requires `KARACTERHUB_RATE_LIMIT_HMAC_SECRET` and a privileged Supabase server client. Therefore, Gemini key presence alone does not make Preview/Development chat functional. ElevenLabs voice is also Production-only in the current Vercel configuration.

Core external runtime services: Vercel, Supabase Auth/Postgres/Vault, Google Gemini, ElevenLabs and hCaptcha. Google and GitHub OAuth are managed through Supabase Auth. Lovable is not a verified runtime dependency. Do not add Lovable Cloud, Render, Admin AI/Guardian, Lovable AI Gateway or Vercel AI Gateway to the current architecture.

## AI and voice boundary

Global Karacter AI text inference calls Gemini directly from server-only code. The app implements custom SSE parsing and NDJSON streaming; it does not use the AI SDK `streamText`/React `useChat` orchestration. Voice uses ElevenLabs Speech Engine and the Nitro upstream, which invokes the same Gemini runtime. Global Gemini is intended for all authenticated users, including administrators.

## Documentation caveats

- `README.md` must not claim a production-host allowlist: the current chat handler does not implement a hard-coded host restriction.
- `docs/connect-control-plane-storage-contract.md` describes a future connection registry, tool-permission registry and server-only Vault adapter. Those components are not implemented merely because the contract describes them.
- `src/routes/_authenticated/settings.tsx` is a local-state prototype, not a persisted settings backend.
- Keep this document, `AGENTS.md`, README, migration notes and source code aligned. Report contradictions rather than silently choosing a desired architecture over verified implementation.

## Change safety

No production environment change, Supabase Auth-setting change, remote migration, destructive SQL, deployment, hCaptcha change, new paid service or architecture replacement without explicit user approval. Work on focused branches, validate against installed package versions, run relevant tests/builds, and report precisely what was and was not verified.

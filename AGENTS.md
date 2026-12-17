# Karacter Hub — Agent Development Contract

This file describes the verified application architecture and the boundaries agents must preserve. Distinguish current implementation from proposed future capabilities. A route, role, database object, provider or integration described as a target is not implemented merely because it appears here.

## 1. Authority, ownership and operating boundaries

- The GitHub repository is the source of truth for application code and reviewed database migrations.
- The external Supabase project referenced by `supabase/config.toml` is authoritative for Supabase Auth, PostgreSQL, RLS and Vault.
- The Vercel project linked to this repository is the production application host and Nitro runtime.
- Lovable is an optional editor/development collaborator, not the production runtime, database authority, secrets manager, AI provider or deployment authority.
- The root `.lovable/project.json` currently contains template metadata only. Do not infer a production dependency from that file. Before removing any editor-related artifact, search source, lockfiles, build configuration, environment variables and deployment settings.
- Do not provision or migrate to Lovable Cloud. Do not add Lovable AI Gateway or Vercel AI Gateway to global chat.
- Do not claim legal ownership of generated code solely from repository access. Third-party dependencies, assets and services remain subject to their respective licences and terms.
- Keep production credentials out of Lovable previews, browser bundles, public source, local development and third-party coding agents. Environment variables in VS Code/Codespaces, Vercel and Supabase are separate stores; no automatic synchronization should be assumed.
- Preserve the production-only hCaptcha configuration exactly. Do not change its code, sitekey/secret handling, environment targeting, verification behaviour, Supabase Auth CAPTCHA settings or Vercel variables without separate explicit user authorization.

## 2. Verified application architecture

| Concern | Current implementation |
|---|---|
| Application | React + TanStack Start |
| Build/dev server | Vite |
| Server runtime | Nitro |
| Hosting | Vercel |
| Package manager | npm; `package-lock.json` is authoritative |
| Node runtime | Node.js 22.x |
| Authentication | External Supabase Auth using `@supabase/ssr` |
| Database | External Supabase PostgreSQL |
| Global text assistant | Direct Google Gemini Developer API from server-only code |
| Conversational voice | ElevenLabs Speech Engine + authenticated Nitro WebSocket upstream |
| CAPTCHA | hCaptcha, intentionally production-only |

TanStack Start server routes are application backend endpoints executed through Nitro. They are not Vite development-server controls. Do not remove or rename a server endpoint until its frontend consumers, database operations, external callers, tests and replacement responsibilities have been mapped.

The production deployment is linked to `Karacter-web/karacterai-hub`, uses the TanStack Start framework configuration and Node 22.x. The Vercel project currently has the production domains `karacterhub.xyz`, `www.karacterhub.xyz` and `karacter-hub.vercel.app`. Verify live Vercel settings before changing any of these values.

## 3. Authentication: current design and required invariants

### 3.1 Session ownership

- Supabase Auth owns identity, password verification, OAuth provider exchange, access/refresh token lifecycle, session revocation and the authenticated session.
- `@supabase/ssr` owns the supported SSR cookie representation, including chunking and cookie refresh behaviour.
- The browser client is a singleton created with `createBrowserClient` in `src/lib/supabase/client.ts`.
- Each server request creates a request-scoped `createServerClient` in `src/lib/supabase/server.ts`. Its cookie adapter reads and writes cookies through TanStack Start request/response utilities.
- Do not introduce a custom opaque-cookie BFF session store, encrypted token table, custom refresh-token rotation system or parallel session architecture. The old `karacterhub_auth_sessions` table/migration is historical; the application runtime no longer uses it. Keep applied migration history immutable. Any database cleanup requires a reviewed migration and explicit approval.
- Authenticate server requests with `supabase.auth.getUser()`. Do not treat unverified cookie contents, client state or `getSession()` alone as proof of identity.
- Ordinary user reads and writes must use the request-scoped user JWT and remain subject to PostgreSQL RLS. The browser may use only the public Supabase URL and publishable key.

### 3.2 Sign-in, sign-up and recovery flows

The UI is `src/routes/auth.tsx`; the server handlers are consolidated in `src/routes/api/auth.$action.ts`.

- Password sign-in: the browser POSTs to `/api/auth/sign-in`. The handler validates same-origin mutation headers, parses a bounded JSON body, requires email/password and a CAPTCHA token, then calls `supabase.auth.signInWithPassword`. The SSR cookie adapter persists the returned session. The UI clears cached account data and requests `/api/auth/session` before navigating.
- Sign-up: POST `/api/auth/sign-up` validates the fields and CAPTCHA token, calls `supabase.auth.signUp`, stores display-name/language metadata and sets an email-confirmation redirect to `/api/auth/callback?flow=signup`. If Supabase requires email confirmation, the UI tells the user to check email. The live `auth.users` insert trigger creates a `public.profiles` row; it does not currently create a `user_roles` row.
- OAuth: POST `/api/auth/oauth` accepts only Google or GitHub, asks Supabase Auth for an OAuth URL with redirect `/api/auth/callback`, then sends the browser to the provider. Supabase Auth manages the authorization-code/PKCE verifier and provider exchange. The callback exchanges the returned code using the request-scoped SSR client.
- Password recovery: POST `/api/auth/recovery` requires email and CAPTCHA, then calls `resetPasswordForEmail` with callback flow `recovery`. The callback exchanges the code and redirects to `/auth?type=recovery`. The new-password request POSTs to `/api/auth/password`; the server validates the recovery session with `getUser()` before calling `updateUser({ password })`.
- Sign-out: POST `/api/auth/sign-out` calls `supabase.auth.signOut()`; the SSR cookie adapter clears the session. The workspace clears React Query state and broadcasts sign-out to other tabs.
- Callback: GET `/api/auth/callback` requires a code, exchanges it for a Supabase session, then currently calls `is_admin()` to select the post-auth destination. Signup and recovery flows are redirected to their respective UI states.

### 3.3 Request authentication and CSRF

- `src/lib/supabase-auth.server.ts` exports `authenticateRequest`. It rejects cross-origin mutations unless the Origin exactly matches the request URL origin and `Sec-Fetch-Site` is not `cross-site`, then creates the request-scoped Supabase client and validates the user with `getUser()`.
- Missing/invalid sessions return 401. Transient Supabase failures return 503. Authentication responses are no-store.
- The auth action handler applies the same-origin check to every POST. OAuth callback is a GET and is validated through Supabase's code/PKCE exchange.
- Every privileged API operation must repeat server-side authentication and role authorization. Hiding a link or protecting a client route is not an authorization boundary.
- Do not claim OAuth sign-in is protected by hCaptcha. The current OAuth-start path does not submit a CAPTCHA token; the README records that Supabase's current OAuth SDK flow does not accept one.

### 3.4 Current role-check coupling — known technical debt

- `GET /api/auth/session` validates the Supabase user and then calls `public.is_admin()` to return an `isAdmin` flag. A role RPC error returns 503 even when the user's Supabase identity is valid.
- The authenticated route parent uses that endpoint for all authenticated pages. Therefore, an `is_admin()` outage currently blocks ordinary users from opening the authenticated workspace even though their identity may still be valid.
- The Gemini chat and voice-start paths call `assertGlobalAssistantAccess`. That helper does not require the caller to be an administrator; it requires the role RPC to return a boolean. A role-service outage therefore blocks global AI for every user even though global AI is intended for all authenticated accounts.
- Preserve fail-closed authorization for privileged operations, but do not make ordinary user identity, profile, conversation or global-assistant access depend on an administrator-only capability check. Separate identity/session validation from role lookup when this flow is refactored. Until then, do not silently bypass the existing checks.
- The parent authenticated route has `ssr: false` and uses a client-side route guard. This is a navigation/UX guard only. API handlers and RLS must continue enforcing access independently.

## 4. Current routes and API responsibilities

### Browser routes

- `/`: public landing page.
- `/auth`: sign-in, sign-up, OAuth start, password recovery and password reset UI.
- `/chat` and `/chat/:threadId`: authenticated global conversation workspace for regular users and administrators.
- `/settings`: authenticated settings prototype. Its profile/memory/preferences interactions are local component state and explicitly report preview-only behaviour; do not describe them as persisted account settings.
- `/admin` and nested admin pages: administrator-only UI for overview, user directory, audit, Connect and Vault Secrets.

There is currently no `/dashboard`, moderator workspace route or developer workspace route. Do not claim those roles or routes are already implemented.

### Server endpoints

- `/api/auth/$action`: session, callback, sign-in, sign-up, OAuth, recovery, password update and sign-out.
- `/api/workspace`: authenticated profile, conversation list/thread, conversation creation/deletion and language preference operations. Queries are scoped to the authenticated user and additionally protected by RLS.
- `/api/chat/:threadId`: authenticated Gemini generation, conversation ownership check, request limits, persistence and NDJSON streaming.
- `/api/voice/session`: consent status/accept/revoke, session start/end, provider token coordination and server-managed session records.
- `/api/admin/data`: administrator-only overview metrics, user directory and audit reads.
- `/api/admin/connect`: administrator-only integration inventory and bounded verification.
- `/api/admin/secrets`: administrator-only Supabase Vault secret create/list/rotate/delete.
- `/api/admin/voice-setup`: administrator-only ElevenLabs Speech Engine provisioning.
- `/api/admin/platform`: retired compatibility tombstone returning 410; do not revive the former Admin AI/Guardian platform.
- `/api/voice-upstream`: Nitro WebSocket endpoint for the ElevenLabs Speech Engine. It verifies the provider's signed upstream authorization token, resolves the matching server-side voice session, checks ownership/lease/rate limits, then invokes Gemini. It is not a browser login endpoint.

Retain, refactor, consolidate or remove an endpoint only after mapping every caller and capability. Deleting a handler does not imply deleting its underlying data model or feature.

## 5. Role and capability model

### 5.1 What exists today

- The live `public.app_role` enum contains `admin`, `moderator` and `user`.
- The live `user_roles` table currently has one assigned admin row. The profile-creation trigger creates profiles but does not insert a default `user` role. The UI treats an account with no role row as `user`.
- The current moderator role has no dedicated moderator route or moderator-specific server capability in the inspected application.
- There is no `developer` value in the live enum and no developer route.
- The Admin user directory is read-only. No application endpoint currently assigns, changes or revokes roles.
- The role table's RLS policies currently allow any account for which `is_admin()` returns true to manage role rows. The policy names say “Only sovereign admins”, but the predicate is `is_admin()`, which also returns true for every assigned admin. The primary-admin trigger protects only the designated primary administrator from demotion/deletion. There is no application role-management endpoint and no automatic audit trigger for role changes. This must be corrected before granting additional administrator accounts.

### 5.2 Recommended target capability boundaries (not yet implemented)

| Capability | Regular user | Moderator | Administrator | Developer |
|---|---:|---:|---:|---:|
| Own profile, preferences and settings | Yes | Yes | Yes | Own account only |
| Own conversations and global Gemini | Yes | Yes | Yes | Only if separately signed in as a user |
| Voice, after explicit consent | Yes | Yes | Yes | Only if separately signed in as a user |
| View/manage other users' profiles | No | Minimal case-scoped metadata | Yes, operationally necessary fields | No |
| Review reported content | No | Yes, only reported/flagged items with case context | Escalation/oversight | No by default |
| Suspend/restrict accounts | No | Limited, reversible moderation actions | Yes | No |
| Assign/revoke roles | No | No | Restricted; privileged role grants should be reserved to the sovereign owner/admin | No |
| Platform metrics and audit records | No | Moderation audit subset | Yes | Sanitized operational telemetry only |
| Vault/integration credential management | No | No | Yes, through audited controls | No production secret access by default |
| Application source, CI and preview deployments | No | No | Ownership/oversight | Yes, through GitHub/Vercel permissions |
| Production environment variables and database administration | No | No | Explicit owner-controlled access | No standing access; just-in-time approved access only |
| Coding-agent execution and repository changes | No | No | Approve policy/permissions | Dedicated, sandboxed developer capability |

Principles for the target model:

- Regular users own their own profile, settings, conversations, messages and consent records. They may use the global Gemini assistant. RLS must prevent cross-account access.
- Moderators handle abuse reports, flagged content and limited account restrictions. They must not receive blanket access to private conversations, Vault, credentials, billing or infrastructure. Access to sensitive content must be case-scoped, time-bounded and audited.
- Administrators manage platform operations, accounts, role assignments, aggregate metrics, audit records and approved integrations. Administrator status must not automatically imply unrestricted browsing of every private conversation. Sensitive support access should be purpose-limited and audited.
- Developers maintain source code, tests, build/deployment workflows and isolated development/preview systems. Developer status must not confer administrator privileges, user-data access or standing production-secret access. Coding-agent execution is a separate capability from the global Gemini assistant and must be sandboxed with explicit repository/tool permissions and approval gates.
- Do not equate GitHub organization membership or Vercel team membership with an in-product user role. Infrastructure permissions and application permissions are separate control planes.
- If the developer workspace is implemented as an application role, add it through a reviewed schema/authorization change. Do not assume the current `app_role` enum already supports it.
- Proposed browser destinations such as `/dashboard`, `/moderation` and `/developer` are design candidates only. Final route names and role grants require an explicit architecture decision. Server-side authorization must be enforced for every route handler and data operation.

## 6. Supabase data, RLS and migration safety

- Current application tables include `profiles`, `conversations`, `messages`, `user_roles`, `admin_audit_logs`, `voice_consent_events` and `voice_sessions`. RLS is enabled on these tables.
- User conversation/message queries must constrain by authenticated `user.id` and remain protected by RLS. Do not use a service-role client for ordinary user reads/writes.
- The auth.users insert trigger `handle_new_karacter_profile` creates the profile using signup metadata. It currently does not create a user-role row.
- `is_admin()` is a SECURITY DEFINER function used by admin checks and RLS. It includes a hard-coded sovereign primary-admin invariant plus `user_roles` lookup.
- `has_role(user_id, role)` currently allows authenticated execution in the live database and can answer questions about arbitrary users. The application does not need this arbitrary-user role oracle. The pending hardening draft revokes its execution; verify the live grants before any authorization work.
- The live database's current function definitions include `public` search paths on `is_admin()`, `has_role()` and `get_admin_system_metrics()`. The pending hardening draft pins search paths and removes the `has_role` grant. Validate exact definitions/grants before any remote change.
- Live `public` table ACLs grant `anon` table privileges on profiles, conversations, messages, user_roles and admin_audit_logs, although no anon RLS policies exist and RLS currently blocks anon rows/writes. The hardening draft revokes PUBLIC/anon grants.
- Authenticated currently has UPDATE/DELETE table privileges on `admin_audit_logs`, but there are no corresponding RLS policies, so RLS blocks those operations. The hardening draft grants SELECT/INSERT but does not explicitly revoke existing authenticated UPDATE/DELETE privileges; add explicit revokes before treating it as complete.
- Live default privileges for both `postgres` and `supabase_admin` in `public` grant broad table/sequence privileges and function EXECUTE to `anon`, `authenticated` and `service_role`. The hardening draft changes defaults only for `postgres`; review the `supabase_admin` defaults and migration-owner requirements before applying.
- Vault RPCs are SECURITY DEFINER and callable by authenticated users, but their current bodies require `auth.uid()` and `is_admin()`, validate inputs, and use an empty search path. The application also checks admin before calling them. Do not remove these guards or replace the user-scoped RPC call with service-role calls without a reviewed design.
- Vault list operations return metadata only. The current UI does not fetch decrypted secret values. Do not expose `vault.decrypted_secrets` or decrypted credentials to browser roles.
- The live migration history currently records six versions; the repository contains eight timestamped files. The two newer schema/authorization reconciliation files are pending and are labelled as review drafts. Because they are inside `supabase/migrations/`, the CLI can treat them as pending migrations. Do not run `db push`, remote migration, migration repair or reset until these files are reviewed, validated locally and explicitly approved.
- Never delete, rewrite or fabricate applied migration history. Preserve production data, tables and RLS. Any cleanup of the historical `karacterhub_auth_sessions` table requires a separate reviewed migration and explicit approval.
- Use `npx supabase --version` to verify the installed CLI. Generate migration names with `npx supabase migration new <name>`; validate against a local database before requesting remote approval.
- Generate database types only from a validated schema baseline and review the diff.

## 7. Secrets and external runtime dependencies

- Vercel environment variables are distinct from local/Codespaces and Supabase settings. Do not assume a secret exists in all environments because it exists in Production.
- The inspected Vercel configuration currently has `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_PROJECT_ID` for Development, Preview and Production. These are public configuration values only.
- The inspected Vercel configuration currently has `GEMINI_API_KEY` in Development, Preview and Production. It must remain server-only and must never use a `VITE_` prefix.
- The inspected Vercel configuration currently has `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `KARACTERHUB_RATE_LIMIT_HMAC_SECRET`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PROJECT_ID`, ElevenLabs credentials/engine ID and `GH_TOKEN` targeted to Production. Do not assume these are available in Preview or Development.
- The current rate limiter requires `KARACTERHUB_RATE_LIMIT_HMAC_SECRET` and a privileged Supabase client for `consume_ai_rate_limit`. Missing configuration fails closed. Therefore, a Preview/Development Gemini key alone does not guarantee that chat generation works in those environments.
- The ElevenLabs voice API key and Speech Engine ID are currently Production-only. Voice requires the authenticated app session, explicit consent, an owned conversation, rate-limit/session lease checks and the authenticated Nitro upstream.
- `VITE_HCAPTCHA_SITE_KEY` is Production-only by design. Without it, the current password sign-in/sign-up/recovery UI cannot complete its CAPTCHA-required flow in Development/Preview. Do not solve this by copying Production hCaptcha credentials into those environments. Use a separately approved non-production testing strategy.
- Google and GitHub OAuth provider credentials, callback allowlists and Supabase Auth CAPTCHA secret/settings are managed in Supabase Auth. The repository/Vercel inventory does not prove their live values or enabled state. Verify in the Supabase dashboard when required; never print credentials.
- The Connect inventory checks runtime variable presence; it does not reveal values and does not prove that an integration is reachable. A configured flag is not a live provider health check.
- The current external services are Vercel, Supabase Auth/Postgres/Vault, Google Gemini, ElevenLabs, hCaptcha, and Google/GitHub OAuth through Supabase. Treat optional Connect integrations separately from core runtime dependencies.
- Keep all privileged credentials server-only. The server admin client in `src/lib/supabase/admin.server.ts` uses `SUPABASE_SECRET_KEY` or the legacy `SUPABASE_SERVICE_ROLE_KEY` and bypasses RLS. Use it only for narrowly scoped trusted operations such as internal rate-limit and voice-session coordination.

## 8. AI and voice boundaries

- Global text chat calls Google's Gemini Developer API directly from `src/lib/karacter-gemini.server.ts`. The Gemini API key is read only from the server environment. The application implements its own SSE parsing and NDJSON client protocol; do not assume the AI SDK's `streamText` or `useChat` orchestration is active.
- The `ai` package currently supplies the `UIMessage` type used by the UI and message parser. No `@ai-sdk/react` imports were found in the inspected source. Do not remove dependencies without a complete usage/lockfile/build review.
- Voice uses ElevenLabs for the conversational Speech Engine and a Nitro WebSocket upstream that invokes the same Gemini runtime. Do not describe the voice provider as LiveKit or Deepgram.
- Global Gemini access is intended for all authenticated users, including administrators. Do not add role tiers to the assistant unless the product owner explicitly changes that policy.
- The former Admin AI/Guardian orchestration subsystem and separate Render dependency are retired. Preserve independent administration features that do not depend on that subsystem. Do not revive the old platform route beyond its 410 tombstone.

## 9. Documentation and implementation discipline

- Treat `README.md`, this file, architecture docs, migrations, source code and live platform configuration as separate evidence. If they disagree, report the contradiction and verify against the implementation/platform before changing anything.
- `docs/architecture/current-and-target.md` is an earlier snapshot and must be reconciled when material architecture decisions change.
- `docs/connect-control-plane-storage-contract.md` describes a future Connect/credential-registry design. It is not proof that the registry, MCP tool permissions, or the documented server-only Vault read adapter are implemented.
- `src/routes/_authenticated/settings.tsx` is a prototype with local component state, not a persisted settings backend. Do not describe its profile, billing, memory or security panels as operational account services.
- Before adding/removing a route, service, dependency, schema object or external provider, search the repository for imports, call sites, tests, environment variables, workflows and docs. Map downstream consumers and preserve unrelated working functionality.
- Research official, version-compatible documentation for material framework, provider and library changes. Do not apply Next.js-specific middleware patterns to TanStack Start without a verified equivalent.
- Do not introduce Express, Render, another database host, a separate auth/session system or a second AI gateway without explicit architecture approval.
- Do not make opportunistic dependency upgrades or delete dependencies based only on package names. Check lockfiles, imports, build output and tests.

## 10. Validation and delivery

- Work on a focused feature branch unless the user explicitly directs work on `main`. Do not merge or deploy without approval.
- Run relevant unit tests, type checks, lint and production builds where the environment supports them. Report exactly what ran, what passed, what failed and what was skipped.
- The current RLS integration suite requires two dedicated Supabase test accounts. A skipped integration suite is not a passing account-isolation test.
- Do not claim production authentication or authorization has passed solely because the UI can sign in or CI is green. Validate password, signup/confirmation, OAuth PKCE callback, recovery, sign-out, session refresh, cross-account RLS and each privileged role boundary.
- Keep production Vercel settings and the live Supabase database unchanged during branch development.
- No production environment edits, Supabase Auth-setting changes, remote migrations, destructive SQL, deployment, HCaptcha change or new paid service without explicit user authorization.
- Read back every changed file and verify the resulting commit. Do not force-push, rebase, amend or squash published shared commits.

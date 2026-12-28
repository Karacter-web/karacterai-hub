# Karacter Hub — Agent Development Rules

## Project authority

- This repository is the source of truth for application code and reviewed database migrations.
- The independently managed Supabase project identified by `supabase/config.toml` remains authoritative for the primary Karacter Hub application (Auth, PostgreSQL and Storage). The separately deployed `developer/` application is an explicitly approved exception: it has its own Neon PostgreSQL database and Neon Managed Auth, its own environment file, build root, deployment and credentials. Never share database connections, auth sessions or privileged credentials between these applications.
- Lovable.dev is an optional editor/development collaborator only. It is not the project owner, production runtime, database authority, secrets manager, AI provider, or deployment authority.
- Never provision, connect to, or migrate to Lovable Cloud. Never treat editor preview state, editor telemetry, injected environment values, or preview credentials as production truth.
- Never send production secrets to Lovable.dev, a preview iframe, Codespaces, or any development agent. Do not copy production environment variables into Preview or Development environments unless the user explicitly authorizes a specific public/non-sensitive variable.
- The hCaptcha production-only configuration is intentional and user-controlled. Do not change its code, sitekey/secret handling, environment targeting, verification behavior, Supabase Auth settings, or related Vercel settings without a separate explicit instruction. Do not add hCaptcha credentials to development or editor-preview environments.

## Mandatory research-first development protocol

- Before changing any code, configuration, dependency, database schema, infrastructure definition, or deployment workflow for a development request, first understand the requested outcome and inspect the relevant existing implementation in this repository.
- Research the latest applicable official documentation for every material framework, library, API, provider, runtime, and platform involved. Prefer the provider's official documentation and release notes; use reputable secondary sources only where official documentation does not answer the question.
- Verify the documentation applies to the versions actually installed or configured in this repository. Do not assume that an API, configuration option, code example, or feature from a newer release is compatible with the project's installed version.
- Establish feasibility against the current architecture before implementation. Identify required capabilities, version constraints, provider limitations, security implications, operational costs or constraints where material, and dependencies on existing services.
- Inspect relevant source files, package scripts, lockfiles, configuration, tests, migrations, and call sites. Search for existing implementations before adding a new package, service, abstraction, endpoint, schema object, or duplicated feature.
- Determine whether existing code should be extended, refactored, replaced, or retained. Do not refactor or remove working code merely for stylistic preference; justify changes with concrete evidence and assess downstream dependencies.
- Before substantial work, provide an implementation plan that identifies intended files/resources, changes, reuse strategy, risks, validation steps, and any user decisions still required. Obtain explicit user approval before material architecture changes, destructive operations, production-impacting changes, new paid services, or changes to authentication, authorization, secrets, data ownership, or deployment topology.
- Do not begin implementation while feasibility, required documentation, existing behavior, or a material architectural decision remains unresolved. Ask one focused clarification when necessary.
- Record material documentation sources and the versions or release dates checked in the implementation notes or pull request summary. Do not claim documentation research was completed unless it was actually performed.
- After implementation, run relevant tests, linting, type checks, and builds where supported. Report exactly what ran, what passed, what failed, and what was not run.

## Karacter Hub identity, branding, and naming standard

- Karacter Hub is the primary product identity. Preserve the approved Karacter Hub / Karacter Ai branding, visual language, naming conventions, and established user experience in all new and modified product surfaces.
- Do not introduce template, scaffold, editor, hosting-provider, or third-party branding into Karacter Hub product interfaces unless explicitly required for a truthful provider attribution, legal notice, consent flow, or user-requested integration.
- All newly created Karacter Hub-owned code modules, services, workers, jobs, queues, database objects, schemas, storage resources, runtime processes, telemetry service names, secrets references, and other named resources must use a clear `karacterhub` or `KARACTERHUB` identity prefix wherever the underlying platform permits it.
- Prefer descriptive names such as `karacterhub-agent-worker`, `karacterhub-execution-queue`, `karacterhub-artifacts`, `karacterhub_agent_platform`, and `KARACTERHUB_*`. Follow provider naming restrictions, length limits, reserved names, and existing compatibility requirements; document any necessary exception.
- Do not rename existing resources blindly. Before renaming, inspect references, integrations, DNS, permissions, deployment configuration, data dependencies, and rollback requirements. Obtain approval for production-impacting renames.
- Use `karacterhub.xyz` as the primary production domain identity. For Karacter Hub-owned production-facing hosts, prefer subdomains beneath that domain, such as `api.karacterhub.xyz`, `admin.karacterhub.xyz`, `auth.karacterhub.xyz`, `hooks.karacterhub.xyz`, and `preview.karacterhub.xyz`, where the relevant platform and DNS configuration support them.
- For third-party integrations, use Karacter Hub-owned API endpoints, callback URLs, custom domains, or reverse proxies where supported and architecturally appropriate. Do not pretend that a third party's infrastructure is hosted by Karacter Hub, or break required provider endpoints, OAuth flows, webhook verification, or service-to-service authentication merely to force a Karacter Hub hostname.
- Maintain a documented exception when a provider requires its own domain, hostname, callback, or resource naming scheme. Keep the provider's identity visible in internal configuration and diagnostics while presenting a consistent Karacter Hub experience to end users.
- Karacter Hub must remain the primary product identity in operational interfaces and user-facing workflows. Do not make unsupported claims that Karacter Hub owns or operates underlying third-party infrastructure.

## Approved application architecture

- Frontend and application server: TanStack Start, React, Vite and Nitro.
- Hosting/deployment: Vercel.
- Database and authentication provider: the user's external Supabase project.
- Global Karacter AI inference: direct Google Gemini Developer API from trusted server-side code, using the existing `GEMINI_API_KEY`. Do not route global chat through Lovable AI Gateway or Vercel AI Gateway.
- Voice: preserve the existing approved ElevenLabs integration.
- Do not add Express, Render, or a second backend/database to the primary Karacter Hub application. The only approved second-provider exception is the isolated `developer/` application described above. Do not route primary-user data or production Supabase credentials through it.
- Supabase Edge Functions are optional, not a TanStack Start requirement. Use TanStack Start server routes for application backend operations unless a separately justified Supabase-hosted function is required.
- Keep provider calls and privileged operations server-side. Use user-scoped Supabase clients and RLS for normal user data access.

## Authentication architecture and invariants

- The current approved authentication architecture is **native Supabase Auth SSR using `@supabase/ssr`**, integrated with TanStack Start request/response cookies. The implementation lives in `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`, `src/lib/supabase-auth.server.ts`, and `src/routes/api/auth.$action.ts`.
- The browser and server use the same Supabase Auth session through the cookie adapter provided by `@supabase/ssr`. The server creates a request-scoped Supabase client; the browser uses the singleton browser client. Supabase owns access-token refresh and session persistence through its supported SSR cookie mechanism.
- **Do not introduce a custom opaque-cookie BFF session store, encrypted token table, custom refresh-rotation subsystem, or a second parallel session architecture.** The previous `karacterhub_auth_sessions` design is retired from application runtime. Its historical migration remains immutable; any later removal of unused database objects requires a separate reviewed migration and explicit approval.
- Authenticate server requests with `supabase.auth.getUser()` (or another currently documented server-validated method appropriate to the call). Do not treat unverified cookie contents or `getSession()` alone as proof of identity.
- Use request-scoped, user-authenticated Supabase clients for normal application reads/writes so PostgreSQL RLS evaluates the signed-in user's JWT. Do not use the service-role/secret key to bypass user authorization.
- Keep service-role/secret-key clients in server-only modules and restrict them to narrowly justified trusted operations (for example, internal rate limiting or voice-session coordination). The module is named `src/lib/supabase/service-role.server.ts`; it is infrastructure privilege, not an application administrator. Never pass privileged clients or credentials to browser code.
- Preserve OAuth authorization-code/PKCE handling, callback allowlists, origin/CSRF protections for mutations, secure cookie defaults supported by the installed `@supabase/ssr` version, and no-store handling for authentication responses. Do not weaken these controls while changing routes or server configuration.
- Preserve the existing production-only hCaptcha configuration exactly. Do not move its keys into development/preview environments or change its production verification behavior without separate explicit authorization.
- Keep authenticated routes, API endpoints, OAuth callbacks, voice flows and user data clients consistent with native Supabase SSR. Do not reintroduce legacy browser bearer-token paths or custom BFF session state.
- Any authentication, callback, cookie, authorization, or session change must be researched against the installed versions of Supabase Auth, `@supabase/ssr`, TanStack Start and Nitro; tested locally and in the relevant deployed environment. No remote migration, production Auth-setting change, or deployment without explicit approval.
- Use official, version-compatible documentation for Tanstack Start, Nitro, Supabase Auth and all libraries involved. Do not assume Next.js middleware examples apply to TanStack Start.

## Product roles, developer access and AI boundaries

- Application roles are exactly `user`, `moderator` and `admin`. Do not add a `developer` role to Supabase or the product role enum.
- Supabase project/database ownership is infrastructure control-plane authority. It is not an application role, must not be inferred from an `admin` row in `public.user_roles`, and must never be exposed to frontend code.
- Building Blocks access is granted to authenticated users who hold the existing `moderator` role in `public.user_roles`. This role check is scoped to the Building Blocks entry point and must not grant general database ownership, secrets access, or unrestricted deployment administration.
- The in-app admin frontend and its admin-specific application API/data services are being retired. Do not recreate `/admin`, `/api/admin/*`, admin dashboards, or browser-facing role/secret management unless the project owner explicitly reopens that product decision.
- Preserve the database's existing application-role schema and role records during this source-code removal. Future role assignments are managed through controlled Supabase Studio/database-owner operations, not through the retired application interface.
- For the current Building Blocks milestone, `moderator` is the required application role for `/building-blocks/dashboard`. The role is checked server-side through the authenticated user's own `public.user_roles` row. Do not grant moderators blanket access to private conversations, secrets, deployment controls or database ownership.
- Ordinary authenticated users must not depend on moderator/admin role lookup to establish identity, open their workspace, use global Gemini or start consent-based voice sessions.
- Any future privileged product capability must enforce its own server-side authorization and fail closed. UI visibility is not a security boundary.
- The legacy Admin AI / Guardian gateway subsystem and its separate Render PostgreSQL service are retired. Do not extend, repair, provision or reintroduce that subsystem.
- Global Gemini chat remains available to every authenticated user. Keep `GEMINI_API_KEY` server-only. Do not route global chat through Lovable AI Gateway or Vercel AI Gateway.
- Preserve the existing ElevenLabs voice integration and its user-scoped ownership/consent checks.

## Supabase and migration workflow

- Verify the Supabase CLI version with `npx supabase --version` before schema work. Generate migration filenames with `npx supabase migration new <name>`; never invent or hand-number migration filenames. Use the CLI for local schema validation and type generation. Remote workflows require explicit approval.
- Verify the external project reference before any remote operation; never rely on an implicit platform/editor link.
- Inspect actual live schema and migration history before designing changes. The current migration chain is known not to reproduce the full hosted schema; do not reset or push blindly.
- Keep schema changes in reviewed, version-controlled files under `supabase/migrations/`. Never delete or rewrite migration history to hide conflicts.
- No remote migration, migration repair, destructive SQL, database reset, or production data rewrite without explicit user approval for that operation.
- Generate database types only from a validated schema baseline and review the diff before committing.
- Preserve RLS and least-privilege grants. Prefer authenticated user JWTs for user-owned data. Service-role use must be narrowly scoped to trusted server operations.

## Secrets, security and privacy

- Never commit API keys, service-role/secret keys, OAuth tokens, webhook secrets, database passwords, production environment files, or decrypted credentials.
- Never log passwords, cookies, access/refresh tokens, OAuth codes, API keys, hCaptcha secrets, raw authorization headers, or decrypted Vault values.
- Redact personal data and provider payloads from operational logs. Keep diagnostic detail access-controlled.
- Validate authorization on every server operation; hidden UI controls are not access control.
- Verify webhook signatures, enforce request size/time limits, rate-limit sensitive endpoints where appropriate, and audit privileged actions.
- Do not expose raw stack traces, SQL errors, internal paths, environment values, or provider secrets to unauthorised clients.

## Development and package management

- Use npm as the single package manager. Keep `package-lock.json` authoritative; remove alternative lockfiles only after a valid npm install/lockfile update and CI verification.
- Align local, CI and Vercel Node.js versions to the repository's explicitly selected supported version.
- Keep the primary app on TanStack Start / React / Vite / Nitro / Vercel. The isolated `developer/` application may use its own lightweight React/Vite/Node.js stack and a separate Vercel project rooted at `developer/`.
- Replace Lovable-specific build/runtime integrations with standard supported Tanstack/Vite/Nitro configuration only after verifying the installed package versions and deployment output.
- Remove editor preview auth brokers and editor telemetry from the application runtime. Do not remove ordinary application error handling or create a telemetry dependency on the editor.
- Do not make opportunistic dependency upgrades. Remove only dependencies proven obsolete after checking imports, package scripts, generated code, tests and lockfiles.
- Preserve the existing Karacter Hub UI, routing, branding and working features. Prefer small, reviewable changes.

## Validation and Git delivery

- Work on a focused feature branch unless the user explicitly directs work on `main`. Never merge or deploy without approval.
- Keep production Vercel configuration and the live Supabase database unchanged during branch development.
- Run relevant type checks, tests, lint and production builds where the available environment supports them. Report precisely what ran and what was not run.
- Do not claim completion based only on a successful build; verify runtime behavior or state the limitation.
- Do not force-push, rebase, amend or squash commits already published to the shared repository.
- Read back every changed file and verify the resulting commit.

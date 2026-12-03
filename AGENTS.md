# Karacter Hub — Agent Development Rules

## Project authority and infrastructure

- This repository is the source of truth for application code and database change history.
- Use the user's independently managed external Supabase project as the authoritative backend. Do not substitute, provision, migrate to, or depend on Lovable Cloud Supabase or a Lovable-managed database unless the user explicitly directs it.
- Lovable is an optional development/editor integration, not the owner or authority for this repository's database, schema, credentials, or deployment architecture.
- Do not call Lovable connectors, Lovable Secrets, or Lovable AI Gateway as a required infrastructure dependency unless the current implementation and the user's explicit architecture decision require it.
- When a project instruction conflicts with the user's explicit architecture or a more recent decision, follow the user's decision and update this file to remove the stale instruction.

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

## Supabase CLI and database workflow

- Use the Supabase CLI for database schema management, migrations, local development, type generation, and approved deployment workflows.
- The CLI is a development tool. Keep it in `devDependencies`, pin it through the repository's selected package manager and lockfile, and use the repository-pinned CLI (for example, through the documented package script or package-manager execution command) so contributors and agents use the repository's version.
- Use the external Supabase project ID configured for this repository. Verify the project reference before any remote operation; never rely on a project selected implicitly by another platform.
- Before proposing database changes, inspect the current schema and migration history when authorized; never assume the external database is empty. Represent changes as reviewed, version-controlled migrations under `supabase/migrations/` rather than silently editing the live database.
- Safe local commands include `npx supabase init` (only if not already initialized), `npx supabase start`, `npx supabase migration new <name>`, `npx supabase db diff`, and `npx supabase gen types`, provided they invoke the repository-pinned CLI and match the package-manager setup.
- Treat remote database operations as production-impacting. Verify the configured project reference and obtain explicit user approval before applying remote migrations or running destructive SQL. Review the migration and preview, and confirm backup/rollback strategy. Never assume a dry run detects all live-schema drift.
- Never delete or rewrite existing migrations to hide a conflict; investigate first and add a forward corrective migration when needed. Never switch this project to Lovable Cloud.
- Generate and commit database types from the validated local schema after its migrations represent the complete intended schema. Generate types from the external project only after the schema change is approved and applied to the intended environment.

## AI provider and Admin Assistant / Guardian boundaries

- Preserve the Gemini API key already configured in the Vercel environment for the existing Admin AI integration. Use that configured key through trusted server-side code; never expose it to browser code, client bundles, public configuration, logs, or client-visible responses.
- Do not create a second Gemini credential, silently change the provider, move the key to another hosting provider, or introduce another AI gateway unless the user explicitly approves that architecture change.
- The existing Admin Assistant page and Guardian are not interchangeable concepts. The Admin Assistant is the existing administrative chat page/capability; Guardian is the intended administrative command, oversight, and orchestration agent. Do not label or treat the existing Admin Assistant as Guardian without implementing and verifying the Guardian responsibilities.
- Before extending either capability, audit the existing page, API route, authentication and admin authorization checks, Gemini integration, request validation, and error handling. Reuse working implementation where appropriate and document what is missing for Guardian.
- Guardian must not be granted execution authority merely because it can reason or generate a plan. Sensitive actions require explicit authorization and the approved approval workflow, least-privilege tool permissions, and auditable execution.
- Keep provider calls and credentials server-side. Validate administrator identity and authorization on every protected server operation; never rely on hidden UI controls as access control.

## Security, sensitive operations, and error handling

- Never commit API keys, service-role/secret keys, OAuth tokens, webhook secrets, database passwords, or production environment files.
- Keep privileged credentials server-side only. Never expose Supabase service-role/secret keys in browser bundles or client-visible API responses.
- Prefer authenticated user JWTs and RLS for normal application operations. Use service-role access only in narrowly scoped trusted server code when required.
- Do not store decrypted credentials in application tables, browser storage, logs, telemetry, or audit metadata. Store only secret references and non-sensitive metadata in the database.
- Verify provider credentials before replacing an active credential. Do not return secret values from connection-verification APIs.
- Apply least privilege to OAuth scopes, MCP tools, n8n workflow permissions, database grants, and service accounts. Default new tool permissions to denied.
- Treat user-facing error responses as a security boundary. Return stable Karacter Hub error identifiers and safe, actionable messages; do not expose stack traces, raw SQL errors, internal file paths, environment values, access tokens, database hostnames, provider secrets, or implementation details to unauthorised clients.
- Preserve detailed diagnostic information in access-controlled server-side logs and monitoring, with appropriate redaction of credentials and personal data. Sanitising a client response must not mean suppressing internal diagnostics.
- Do not misrepresent provider failures or conceal information required for consent, legal attribution, security notices, or informed user decisions. Distinguish internal diagnostics from user-facing error presentation.
- Validate inputs, enforce authorization at the server boundary, rate-limit sensitive endpoints where appropriate, verify webhook signatures, and audit privileged actions. Naming prefixes and branded error messages are not substitutes for security controls.

## Application architecture

- Keep the app on the TanStack Start / React / Vite / Vercel path unless the user explicitly approves a stack change.
- Use the external Supabase project for authentication and user data.
- Keep privileged server operations in server-only modules and routes. Validate the user's session and admin role before administrative operations.
- Admin pages stay inside the authenticated route tree, verify access with Supabase `is_admin()`, and rely on database RLS for data access.
- The authenticated workspace shell lives in `src/components/karacter/workspace-shell.tsx` so conversation navigation and account controls remain consistent across protected pages.
- Keep the AI provider and gateway choice aligned with the user's latest explicit decision. Do not silently switch providers, route inference through Lovable, or add another gateway.
- Keep existing packages and working build configuration in place unless a documented audit demonstrates that a change is necessary and the user has approved the relevant scope. Do not perform opportunistic dependency upgrades, package removals, or broad cleanup as part of an unrelated feature request.
- Prefer incremental, evidence-based refactoring: preserve verified working behavior, change only what the requirement needs, avoid duplicate implementations, and remove obsolete code only after checking all imports, call sites, scripts, runtime paths, tests, and deployment references.

## Git and delivery

- Work directly on `main` when the user explicitly asks for direct-main development. Otherwise use a focused branch.
- Do not create a new branch when the user has explicitly requested work on `main`.
- Do not force-push, rebase, amend, or squash commits already published to the shared repository.
- Make small, reviewable commits with clear messages. Read back changed files and verify the resulting commit before reporting completion.
- Run the relevant lint, type-check, and test commands when the environment supports them. Clearly distinguish checks that passed from checks that were not run.
- Do not claim a feature is complete based only on a successful build. Verify its runtime behavior or clearly report what remains untested.

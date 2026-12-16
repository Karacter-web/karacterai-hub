# Karacter Hub Database Operations Assistant — Architecture Proposal

**Status:** Proposal for owner review; not an implementation specification  
**Prepared:** 15 December 2026  
**Scope:** Research-backed design for a moderator-controlled assistant that inspects and operates on explicitly connected Supabase projects, executes approved database tasks, and returns durable reports.

> No application feature, UI, database schema, OAuth integration, MCP connection, worker, or deployment is implemented by this document. This proposal is intended for review and revision before development.

## 1. Executive recommendation

Build this as a **privileged administrative capability inside the existing Karacter Hub application**, backed by a separate server-side task orchestration module and a durable queue. Do not build a second general-purpose AI agent, a second database platform, or a separate frontend application for the first release.

Use the existing Karacter Hub authentication and role system to authorize entry to the feature. Use Gemini (the product's approved AI provider) for task interpretation, planning, tool selection and report synthesis. Use the official Supabase MCP server as the database capability interface where its OAuth and tool contracts support the required application integration. Reuse Supabase's own SQL, migration, schema-inspection and advisor tools rather than implementing those capabilities from scratch.

The first release should be **read-only**. It should inspect schema, migration history, grants, RLS, security/performance advisors and logs, then produce a report. Later releases can introduce reviewed migrations and explicitly approved write operations.

Recommended starting decisions:

| Concern | Recommendation |
|---|---|
| User-facing host | Existing Karacter Hub origin; route under the protected admin area. |
| Separate domain | Not for v1. Consider `admin.karacterhub.xyz` only if isolation, access policy or operational ownership later justifies it. |
| Codebase | Keep one repository; isolate the feature under `src/features/database-operations/`. |
| Execution | Server-side orchestration plus durable Supabase Queues (pgmq) and a bounded worker. |
| AI model | Existing server-side Gemini integration; no additional model provider. |
| Database capability | Official Supabase MCP server, subject to OAuth integration validation. |
| Connection model | One centrally approved, organization-controlled Supabase connection; moderators use that shared connection and never connect personal Supabase accounts. |
| First permission tier | Read-only, project-scoped database access. |
| Internal metadata | A non-exposed schema, preferably a dedicated `karacterhub_ops` schema or a clearly namespaced area of the existing `private` schema. |
| UI system | Retain existing shadcn/ui configuration and components. No redesign or replacement. |
| VS Code configuration | Not required at runtime. Optional developer MCP configuration only. |
| Production writes | Disabled in v1; future writes require approval tied to an immutable plan/SQL hash. |

## 2. Research basis and important distinctions

Research was checked against official Supabase and TanStack documentation on 15 December 2026. The platform documentation is evolving; re-check it against the actual OAuth app eligibility, project settings and package versions before implementation.

### 2.1 Supabase MCP is the database-tool interface

The official Supabase MCP server exposes database tools including:

- `list_tables`
- `list_extensions`
- `list_migrations`
- `execute_sql`
- `apply_migration`
- `get_advisors`
- `query_logs`
- project URL and TypeScript type helpers

It supports project scoping and a read-only connection mode. A project-scoped read-only endpoint is documented in this form:

```text
https://mcp.supabase.com/mcp?project_ref=<PROJECT_REF>&read_only=true
```

The MCP configuration also supports selecting tool feature groups. These controls reduce the capability surface but do not replace authorization, project-level permissions or server-side policy. MCP confirmation prompts are client-dependent; they must not be treated as the sole human-approval mechanism in Karacter Hub.

Sources:
- [Supabase MCP Server](https://supabase.com/docs/guides/ai-tools/mcp)
- [Supabase MCP server implementation](https://github.com/supabase/mcp)

**Important distinction:** Supabase Studio's in-dashboard AI Assistant, the hosted Supabase MCP server, and Supabase's Management API are related but are not interchangeable interfaces. The proposal uses MCP as the tool protocol. It does not assume that the Studio AI Assistant exposes a public API that Karacter Hub can invoke.

### 2.2 Supabase OAuth integration is the connection mechanism to investigate

Supabase documents an OAuth integration flow for applications that manage a user's Supabase organizations and projects. It includes:

1. Register and publish an OAuth application in Supabase.
2. Redirect the user to Supabase's authorization endpoint.
3. Use a random `state` value and PKCE (S256).
4. Receive and validate the callback.
5. Exchange the authorization code server-side.
6. Store and refresh tokens securely.
7. Read the granted scopes and project references returned by Supabase.
8. Handle revocation, expiry and changed member permissions.

Supabase documents scopes such as Projects read, Database read and Database write. Its current scoped-access documentation describes member permissions and project selection; scoped access is identified as private beta in the OAuth integration guide at the time of research. Eligibility and exact OAuth/MCP interoperability must therefore be confirmed before committing to this design.

Sources:
- [Build a Supabase OAuth integration](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration)
- [OAuth scopes](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/oauth-scopes)
- [Scoped access for OAuth apps](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/scoped-access)
- [Update an app for scoped access](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/update-for-scoped-access)
- [MCP with scoped OAuth access](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/mcp-scoped-access)

**Integration validation gate:** a Supabase Management API OAuth token must not be assumed to be interchangeable with an MCP access token. Before implementation, validate the supported Supabase OAuth app registration, remote MCP OAuth discovery/authorization flow, token audience, scopes, refresh behavior and project-selection semantics end to end. If the official hosted MCP server does not support the intended first-party application OAuth client pattern, use a documented supported integration or a narrowly scoped custom MCP adapter; do not reverse-engineer private Studio APIs.

### 2.3 Durable background work belongs in a queue, not an open HTTP request

Supabase Queues is a Postgres-native durable queue built on pgmq. Its documented features include durable messages, visibility timeouts, retries/redelivery, archival and queue-level access control. Supabase also documents Edge Function background tasks using `EdgeRuntime.waitUntil`, but those tasks are bounded by function wall-clock, CPU and memory limits.

For this feature, `waitUntil` alone is not a durable job system. Use a persistent queue and checkpoint task progress. A worker should process a bounded amount of work, persist progress, and allow retries without duplicating side effects.

Sources:
- [Supabase Queues](https://supabase.com/docs/guides/queues)
- [PGMQ extension](https://supabase.com/docs/guides/queues/pgmq)
- [Supabase background tasks](https://supabase.com/docs/guides/functions/background-tasks)

### 2.4 Internal schema design and exposed Data API

Supabase's `public` schema is exposed by default. Supabase documents custom schemas and recommends a dedicated API schema where appropriate, while keeping internal tables and helper functions in schemas that are not exposed.

Operational task records, connection metadata, approvals and execution events are internal control-plane data. They should not be exposed as ordinary browser-facing tables. Keep them in a non-exposed schema, enable RLS as defense in depth, and grant access only to trusted server-side execution identities and narrowly scoped functions.

Sources:
- [Using custom schemas](https://supabase.com/docs/guides/api/using-custom-schemas)
- [Securing the Data API](https://supabase.com/docs/guides/api/securing-your-api)

### 2.5 TanStack Start is not inherently a blocker

TanStack Start provides server routes, server functions and middleware; the current project already uses TanStack Start with Vite and Nitro for Vercel deployment. The Database Operations feature can use server routes for moderator-facing requests and keep execution logic in server-only modules. A separate host or a second application server is not required to achieve that separation.

Sources:
- [TanStack Start](https://tanstack.com/start/latest)
- [TanStack Start hosting](https://tanstack.com/start/latest/docs/framework/react/guide/hosting)

## 3. Product boundary and host topology

### 3.1 V1: same application, protected route

Recommended route:

```text
/admin/database-operations
/admin/database-operations/connections
/admin/database-operations/tasks
/admin/database-operations/tasks/:taskId
/admin/database-operations/approvals
```

Keep this under the existing authenticated Karacter Hub origin. It reuses the current Supabase SSR login, admin shell, role verification and deployment pipeline. It avoids introducing a second login system, cross-domain cookies, additional CORS policy, separate OAuth callback registration and another deployment target.

The route must be protected twice:
- Route/layout guard for navigation and user experience.
- Server-side authorization on every loader, action, API endpoint and task operation.

The server must resolve the current user through the existing native Supabase SSR architecture and check the authoritative role record. A hidden menu item is not an authorization control.

### 3.2 When a separate host becomes justified

A dedicated `admin.karacterhub.xyz` host may be appropriate later if:
- administrative access needs a separate identity/access policy;
- the operational workspace is deployed and released independently;
- a separate security boundary or network policy is required;
- the worker/control-plane service becomes a separately operated service.

It is not required merely because the feature performs database operations. A separate host does not itself secure the database. It adds OAuth redirect, session, CORS, cookie and deployment complexity. Do not create it for v1.

### 3.3 No separate repository or second frontend

Keep the feature in the existing Karacter Hub repository. Isolate its domain logic, UI and server adapters so it can later be extracted if scale or security boundaries justify that move. Do not fork the existing application or create a parallel dashboard at this stage.

## 4. Supabase project connection flow

The intended experience is a centrally provisioned **Karacter Hub Supabase connection**. A designated owner/organization administrator establishes and approves the single shared connection once. Moderators do not connect personal Supabase accounts, authorize individual OAuth grants, or supply credentials. Do not ask anyone to paste a database password or service-role key into a form.

### 4.1 Proposed connection sequence

1. A designated Karacter Hub owner/organization administrator initiates the one-time central connection setup from a restricted owner-only control surface or approved deployment operation.
2. The server creates a one-time OAuth state and PKCE S256 verifier/challenge, bound to the owner setup session, callback and short expiry.
3. The designated Supabase organization owner/admin authorizes the Karacter Hub OAuth application and selects the production project(s) that the central connection is permitted to inspect.
4. Supabase redirects to a fixed Karacter Hub callback.
5. The server validates state, expiry, PKCE and the initiating owner session, then exchanges the code server-side.
6. The server validates the granted scopes, organization and immutable project references. It must not trust project references supplied only by the browser.
7. The owner explicitly approves the production project binding and read-only capability set.
8. Karacter Hub stores one encrypted central credential set and non-secret connection metadata in the dedicated operational schema/secret store.
9. Karacter Hub performs a read-only production health check and records the result.
10. The UI displays the centrally managed connection, approved production project, effective read-only scope, last verification time and health.
11. Moderators can submit authorized inspection tasks against the centrally approved project; they cannot add, replace, broaden or reauthorize the external connection.

### 4.2 Central connection ownership

Maintain exactly one active, centrally approved Supabase connection for the initial production target. The connection belongs to the Karacter Hub organization, not to the moderator who submits a task. The authorizing principal is a designated Supabase organization owner/admin or a centrally managed service identity supported by Supabase's documented authorization model.

- No per-moderator Supabase OAuth records or personal token vaults.
- Moderators authenticate only to Karacter Hub; application RBAC determines who may submit tasks and view reports.
- The central connection's Supabase scopes and database role determine the maximum external capability. Karacter Hub moderator status cannot increase those privileges.
- Only a designated owner-level workflow may rotate, revoke, replace or broaden the central connection.
- If the central grant expires, is revoked, loses project access or fails health checks, block new tasks and pause queued tasks. Do not fall back to a moderator's personal account.
- Record who approved or changed the central connection and when, without storing secrets in the audit log.

### 4.3 Requested OAuth capabilities

**V1:** the central connection is explicitly approved for the production project and grants only project identification/read and database read capabilities required by the inspection tools. Enforce read-only MCP mode and a database role that cannot mutate production. Do not request Secrets, Auth write, Database write, project creation or broad organization permissions.

**Future write tier:** requires a separate owner-approved connection change or distinct privileged grant. Do not silently expand the existing read-only production credential. Keep the read-only connection available as the baseline and enforce the actual granted scopes and immutable project reference on every task.

### 4.4 Credential handling

- OAuth code exchange and refresh happen only on the server.
- Encrypt refresh/access tokens at rest using a dedicated encryption key or managed secret facility.
- Keep ciphertext and token metadata in a non-exposed schema; never return token values to the browser.
- Do not reuse the existing Admin Secrets/Vault UI as a generic token store without a separate security review.
- Never log authorization codes, access tokens, refresh tokens, cookies, database URLs or decrypted credentials.
- Support explicit disconnect, token revocation, expiry, refresh failure, reauthorization and moderator offboarding.
- Use a dedicated OAuth client secret in server-side secrets management. Never commit it or place it in a `VITE_*` variable.

## 5. AI planning and tool-execution model

### 5.1 Responsibilities

**Gemini — planner and report writer**
- Interpret moderator instructions.
- Ask for missing scope when necessary.
- Produce a typed task plan with objective, project, read/write classification, tool sequence and expected evidence.
- Select from a fixed allowlist of tool definitions.
- Summarize validated tool results and produce a structured report.

**Supabase MCP — database capability provider**
- Supply documented schema, migration, SQL, advisor and log operations.
- Enforce the connection's project and scope restrictions.
- Avoid implementing a duplicate SQL toolset inside Karacter Hub.

**Karacter Hub orchestrator — policy and control**
- Authenticate and authorize the moderator.
- Resolve the connected project and granted scopes.
- Validate plans and arguments.
- Apply risk classification and approval requirements.
- Enqueue, execute, checkpoint and retry tasks.
- Record audit events and generate task reports.
- Prevent the model from choosing credentials, projects or privilege levels.

The model must never be the authority for user identity, project selection, permission checks or approval status.

### 5.2 Task contract

Every task should have a typed, validated envelope:

- task ID and idempotency key;
- requesting user ID and role snapshot/reference;
- connection ID and immutable Supabase project reference;
- natural-language objective;
- task category and risk tier;
- structured plan and plan version/hash;
- required scopes;
- approval state and approver, if required;
- queue/lease metadata;
- status, progress and checkpoints;
- tool-call records and evidence references;
- final report, error classification and timestamps.

Do not pass raw user instructions directly to an unrestricted SQL execution tool. The planner proposes actions; the policy layer decides whether those actions are permitted.

### 5.3 Task lifecycle

Recommended state machine:

```text
draft
  -> validating
  -> queued
  -> planning
  -> awaiting_approval (only when required)
  -> running
  -> succeeded | failed | cancelled | expired
```

A task can also enter `blocked` when the connection, scope, project health or policy checks fail. State transitions must be validated server-side. Record each transition as an append-only event.

### 5.4 Risk tiers

| Tier | Operations | V1 behavior |
|---|---|---|
| 0 — Read-only inspection | List tables/migrations, inspect schema and grants, read advisors/logs, safe SELECT queries | Allowed after connection and policy checks |
| 1 — Proposed change | Generate SQL or migration draft without applying it | Allowed as a report/artifact only |
| 2 — Controlled write | Apply a reviewed migration or approved non-destructive change | Disabled in v1; future explicit approval |
| 3 — High impact | DROP/TRUNCATE, broad UPDATE/DELETE, role/grant changes, auth changes, destructive data changes | Disabled by default; separate explicit approval and stricter controls |

For future write tasks, approval must bind to the exact project, plan version, SQL content hash, risk classification and expiry. Any change to the SQL or plan invalidates the approval and requires a new one. A general “approve this task” flag is insufficient.

### 5.5 SQL policy

- V1 connection must use read-only database permissions and read-only MCP mode where available.
- Prefer catalog queries and Supabase advisors over arbitrary SQL.
- Validate query type and reject multi-statement or mutation-capable input in read-only task policy.
- Enforce statement timeout, result-row limits, response-byte limits and per-task tool-call budgets.
- Redact secrets and personal data from results before they reach Gemini or the report store.
- Never expose `service_role`, OAuth tokens, database passwords or decrypted credentials to Gemini.
- A later write tier should apply reviewed migration artifacts, not arbitrary model-generated SQL against production.

Read-only mode at the MCP endpoint is defense in depth, not the only control. OAuth scopes, project selection, database role permissions and Karacter Hub policy must agree.

## 6. Durable task execution and reporting

### 6.1 Recommended worker topology

Use Supabase Queues (pgmq) for durable task dispatch. A worker can be implemented as a Supabase Edge Function or another bounded server-side worker. The initial preference is a Supabase Edge Function triggered by a controlled schedule/dispatcher, because it avoids introducing a permanently running service or an unrelated host.

Do not rely on a single Vercel request or `EdgeRuntime.waitUntil` to run an arbitrarily long job. Function execution limits apply. Process tasks in bounded steps, checkpoint results and let the queue retry expired leases. If measured task duration later exceeds the Edge Function model, evaluate a dedicated worker runtime as a separately approved infrastructure decision.

### 6.2 Worker loop

1. Claim a queue message with a visibility timeout/lease.
2. Load task and connection metadata using a server-only execution identity.
3. Revalidate connection status, project binding, OAuth grant and requested scopes.
4. Check cancellation, approval and task expiry.
5. Run one bounded plan step through the MCP client.
6. Persist redacted tool output, evidence, timing and checkpoint.
7. Renew the lease or enqueue the next step.
8. On completion, validate the evidence and synthesize the report with Gemini.
9. Persist final report and status.
10. Publish a completion event for the admin UI and optionally trigger an in-app notification.

Retries must be idempotent. A tool call that may have changed external state must not be blindly repeated. V1 read-only tasks reduce this risk.

### 6.3 Report structure

Each completed task should produce:

- task objective and requested scope;
- target project name/reference;
- requesting moderator and connection identity;
- start/end times and total duration;
- final status;
- concise executive summary;
- checks performed and evidence collected;
- affected schemas/tables/functions/policies, if any;
- tool names and execution outcomes;
- findings classified by severity and confidence;
- explicit limitations and checks not performed;
- SQL/query excerpts where safe, with sensitive literals redacted;
- recommended next steps;
- approval and execution audit references.

Distinguish **observed facts** from **AI interpretation**. A report must never say a migration was applied, a policy was fixed or a vulnerability was resolved unless the tool result confirms that outcome.

### 6.4 User notification

V1 can show task progress and completion in the Database Operations workspace, with a durable report detail page. Use the app's existing notification mechanism if one exists; do not add email/SMS as a prerequisite. Realtime is an optional delivery optimization, not the source of truth. The task record remains authoritative and can be reloaded after reconnecting.

## 7. Data model and schema recommendation

### 7.1 Keep application user data in its existing model

Do not move existing user profiles, conversations, messages, roles or application data into a new schema for this feature. The Database Operations assistant is an internal control-plane capability, not a reason to restructure the existing product schema.

### 7.2 Create a non-exposed operational schema

Recommended logical namespace: `karacterhub_ops`. The repository currently has a non-exposed `private` schema used for internal server-side rate-limit/voice coordination. Before implementation, inspect its ownership, grants, default privileges and migration baseline. Either:
- extend `private` with consistently prefixed `karacterhub_db_*` objects; or
- create a dedicated non-exposed `karacterhub_ops` schema if clearer ownership and permission boundaries justify it.

**Preferred proposal:** a dedicated `karacterhub_ops` schema for this feature, provided the schema is not exposed through the Supabase Data API and the current migration-reconciliation work has made default privileges explicit. This avoids mixing queue/task/connection records with rate-limit internals and makes ownership auditable.

Suggested logical tables:

| Table | Purpose |
|---|---|
| `karacterhub_ops.connections` | The single centrally approved Supabase organization/project reference, granted scopes, connection status, credential-secret reference and approval metadata |
| `karacterhub_ops.tasks` | Task objective, requester, project, category, status, idempotency key, plan version/hash and timestamps |
| `karacterhub_ops.task_steps` | Ordered plan steps, tool names, status, checkpoints and bounded outputs |
| `karacterhub_ops.approvals` | Approver, exact plan/SQL hash, risk tier, expiry and decision |
| `karacterhub_ops.task_events` | Append-only state and security audit trail |
| `karacterhub_ops.reports` | Final structured report and artifact references |
| `karacterhub_ops.connection_events` | OAuth connect, refresh, revoke, scope-change and health-check events |

These are logical proposals, not final DDL. Avoid storing large raw result payloads in task rows. Store redacted summaries and, if needed, controlled artifacts in private storage with explicit retention.

### 7.3 Access model

- Schema not included in Supabase's exposed schemas.
- No direct `anon` or browser `authenticated` table grants.
- RLS enabled as defense in depth.
- Browser reads task/report data only through server-validated APIs or narrowly scoped RPCs.
- Worker credentials are server-only and limited to the operational functions/tables required.
- Separate moderator visibility rules: moderators see tasks they initiated unless explicitly granted shared operational visibility; admins can inspect all tasks.
- Do not rely on client-supplied `user_id`, project reference, role or approval fields.
- Audit events should be append-only to normal application identities; only trusted server code may append, and no normal user may rewrite history.

Queue internals should remain private. Do not expose pgmq tables/functions directly to the browser.

## 7.4 Design for additional service integrations

Supabase is the first provider, not the permanent boundary of the feature. Keep the task lifecycle, moderator authorization, queue, audit trail, report format and UI independent from any one external service.

Introduce a small server-only provider contract, for example:

- `OperationsProvider`: provider identity, connection health, supported capabilities and normalized tool discovery.
- `OperationsConnection`: centrally approved credential reference, provider account/tenant reference, resource allowlist, scopes and lifecycle state.
- `OperationsTool`: typed input/output schema, read/write classification, risk tier and execution handler.
- `OperationsResult`: normalized evidence, warnings, timing and redaction metadata.

Implement `SupabaseOperationsProvider` first. Future adapters may support other infrastructure, cloud, repository or business services after their authentication, scopes and tool contracts are separately reviewed. Do not build speculative adapters now.

Keep provider-specific OAuth, token refresh, MCP transport and API clients inside their adapter. The shared orchestrator must receive a validated provider connection and capability set; it must not assume every service uses Supabase OAuth, SQL, schemas or project references. Reuse the same task/event/report envelope where possible, but allow provider-specific evidence types.

For v1, the provider registry should expose only the centrally approved Supabase production connection and read-only capabilities. Adding a provider later requires a separate central approval and least-privilege review; it must not inherit Supabase credentials or permissions.

## 8. Proposed repository structure

Keep the current repository and isolate feature code:

```text
src/
  features/
    database-operations/
      domain/
        task.ts
        task-policy.ts
        risk-classification.ts
        report-schema.ts
      server/
        authorization.server.ts
        connection-service.server.ts
        oauth/
          start.server.ts
          callback.server.ts
          token-vault.server.ts
        mcp/
          client.server.ts
          tool-registry.server.ts
          project-scope.server.ts
        planner/
          gemini-planner.server.ts
          plan-validator.server.ts
        execution/
          enqueue.server.ts
          task-service.server.ts
          report-service.server.ts
      components/
        connection-card.tsx
        task-composer.tsx
        task-status.tsx
        task-timeline.tsx
        approval-review.tsx
        report-viewer.tsx
      schemas/
        connection.schema.ts
        task.schema.ts
        approval.schema.ts
      index.ts
  routes/
    _authenticated/
      admin/
        database-operations/
          index.tsx
          connections.tsx
          tasks.tsx
          tasks.$taskId.tsx
          approvals.tsx

supabase/
  functions/
    karacterhub-database-ops-worker/
      index.ts
      ...
  migrations/
    <generated-timestamp>_karacterhub_database_ops_control_plane.sql

docs/
  plan/
    database-agent.md
```

The exact route nesting must follow the existing route tree and admin authorization conventions after inspecting current routes. Do not create duplicate role middleware. Worker code may live under `supabase/functions` because it is a Supabase-hosted execution component; it is not a second frontend or second application backend.

## 9. UI system and component requirements

### 9.1 Retain shadcn/ui

The repository already contains:
- `components.json` configured for shadcn/ui, New York style, React, Tailwind CSS and Lucide icons;
- a populated `src/components/ui/` directory with primitives including button, card, dialog, alert-dialog, command, table, tabs, sidebar, sheet, select, input, textarea, badge, progress, skeleton, sonner, tooltip, separator, dropdown menu, scroll area and related controls;
- Tailwind CSS 4 and Radix UI dependencies.

Do not replace shadcn/ui, install a second component framework, or change the design system as part of this feature. Reuse the existing components and tokens. Do not reinstall components already present.

### 9.2 Required component patterns

The v1 workspace needs these component patterns, composed from existing primitives:

- **Admin navigation:** existing admin sidebar and breadcrumb.
- **Connection panel:** Card, Button, Badge, Dialog/AlertDialog, Table.
- **Task submission:** Textarea, Select/Combobox (Command + Popover), Button, Alert.
- **Task queue:** Table, Badge, Tabs, Pagination pattern if needed.
- **Task detail:** Card, Tabs, ScrollArea, Progress/Spinner, Timeline composed from existing layout primitives.
- **Approval review (future write tier):** Dialog/AlertDialog, Checkbox, code/diff viewer, explicit confirmation text.
- **Report viewer:** Card, Tabs, Badge, Table, existing Streamdown renderer for safe Markdown, copy action with redaction.
- **Feedback:** existing Sonner toast system.
- **Loading/empty/error states:** Skeleton, Alert, Empty state built from existing primitives.

Do not add `@tanstack/react-table` for v1 unless the current tables demonstrably need advanced sorting/filtering/column virtualization. A normal shadcn table is sufficient for the first operational queue. If advanced grid behavior becomes a real requirement, add the dependency deliberately and document its use.

### 9.3 Suggested UI areas

1. **Overview:** connected projects, active tasks, failed tasks and recent reports.
2. **Connections:** connect/disconnect, scope display, project access and health.
3. **New task:** natural-language task composer, project selector, read-only scope indicator and task preview.
4. **Task execution:** progress timeline, current step, tool activity and cancellation where safe.
5. **Report:** findings, evidence, severity, query details, limitations and export/copy.
6. **Approvals:** future-only write approval queue, disabled in v1.

The UI should clearly identify the target project and whether a task is read-only or write-capable before submission.

## 10. VS Code, MCP and Agent Skills

### 10.1 VS Code configuration is not a runtime requirement

The deployed application does not need a VS Code extension. VS Code extensions and local MCP settings help developers and coding agents work on the repository; they do not make the production Database Operations assistant function.

Optional developer setup:
- a project-scoped MCP configuration for local development only;
- recommended extensions in `.vscode/extensions.json` only if the team benefits from them;
- no personal OAuth token or Supabase access token committed to `.vscode/settings.json`, `.mcp.json` or repository files.

A developer's local MCP connection must not become the production application's credential source.

### 10.2 Install official Supabase Agent Skills for coding agents, not runtime

Supabase Agent Skills are instruction/resource folders loaded by compatible coding agents. The official docs show project-scope installation with:

```bash
npx skills add supabase/agent-skills
```

These skills improve development-time work on Supabase migrations, RLS, Auth, SQL and debugging. They are not an autonomous production worker, do not grant database permissions and are not required by the deployed application.

Source: [Supabase Agent Skills](https://supabase.com/docs/guides/ai-tools/ai-skills)

Before installing, inspect the skill files and supported agents, then commit the generated skill directory and any lock/manifest files intentionally. Do not install unreviewed community skills or execute scripts from a skill without inspecting them.

### 10.3 Runtime MCP client

The production worker will need a supported MCP client transport/library to connect to the official hosted Supabase MCP endpoint. Select the package only after verifying:
- official MCP protocol compatibility and supported transport;
- OAuth 2.1 support and secure token handling;
- server-side runtime compatibility with the chosen Edge Function/worker runtime;
- maintained package status and supply-chain posture;
- bounded tool timeouts and cancellation.

Do not assume a VS Code MCP extension or a local `.mcp.json` is the runtime integration.

## 11. Requirements checklist

### Product and access
- [ ] Existing Karacter Hub admin/moderator identity is authoritative.
- [ ] Explicitly decide which app roles may connect projects, submit tasks, view shared reports and approve changes.
- [ ] Every server action re-checks the caller's role.
- [ ] V1 is read-only.
- [ ] User sees target project, effective scope and task risk before submission.

### Supabase connection
- [ ] Supabase OAuth app published and callback URL registered.
- [ ] Confirm current eligibility for scoped OAuth access and project selection.
- [ ] Confirm official MCP OAuth client flow and token audience compatibility.
- [ ] PKCE, state, nonce/CSRF binding, fixed callback and one-time code exchange.
- [ ] Exactly one centrally approved connection record for the production target; no per-moderator external accounts.
- [ ] Central owner approval, project reference and granted scopes validated on every task.
- [ ] Central token encryption, refresh, revocation, expiry and owner-only reauthorization implemented.
- [ ] No manual database password or service-role key collection.

### AI and execution
- [ ] Gemini server-side planner with typed structured output.
- [ ] Strict allowlisted MCP tool registry.
- [ ] Server policy engine independent of model output.
- [ ] Read-only database permission and MCP read-only mode.
- [ ] SQL/query timeouts, row/byte caps, tool-call budget and rate limits.
- [ ] Prompt-injection treatment for schema comments, table data, logs and query results as untrusted content.
- [ ] Durable queue, worker leases, retries, checkpoints and idempotency.
- [ ] Task cancellation and expiry behavior.
- [ ] Structured evidence-backed report.

### Data and audit
- [ ] Non-exposed operational schema and migration baseline verified.
- [ ] RLS and least-privilege grants.
- [ ] Append-only task/security event trail.
- [ ] Secret/token values excluded from logs and reports.
- [ ] Retention and deletion policy for task output and reports.
- [ ] Backups and rollback plan for any future write tier.

### UI and operations
- [ ] Existing shadcn/ui primitives reused.
- [ ] Connection, task, approval and report screens.
- [ ] In-app completion state and durable report page.
- [ ] Operational health, failed-task visibility and retry controls.
- [ ] No separate host, VS Code extension or new component framework required for v1.

## 12. Delivery phases

### Phase 0 — Validation spike (no production writes)
1. Confirm Supabase OAuth app availability and scoped-access eligibility.
2. Build a minimal non-production OAuth connection proof of concept.
3. Confirm whether the official hosted MCP endpoint accepts the intended OAuth client and per-project grant.
4. Connect the centrally approved production Supabase project with a database role that is technically read-only and MCP read-only mode enabled.
5. Execute only harmless inspection tools: list tables, list migrations, read advisors and bounded catalog queries.
6. Verify central credential storage/refresh/revocation, owner-only rotation and that moderator actions cannot alter connection scope.
7. Verify the selected worker runtime can process a queue message, checkpoint and resume.

**Exit criteria:** the designated owner establishes one central connection; moderators can submit read-only inspections against the approved production project without connecting external accounts; mutation attempts are denied by the MCP mode and database role; revocation stops access; no secret reaches the browser or logs.

### Phase 1 — Read-only MVP
- Connection management.
- Task submission and validation.
- Durable queue and worker.
- Read-only inspection plans.
- Progress tracking and reports.
- Task/event audit history.
- Failure, retry and cancellation handling.
- No write tools enabled.

### Phase 2 — Controlled change proposals
- Generate migration/SQL proposals as artifacts.
- Run static policy validation and advisor checks.
- Show diff and expected impact.
- Require a human to apply the migration through the existing reviewed migration workflow.
- Do not let the agent directly alter production.

### Phase 3 — Explicitly approved write execution (separate approval)
Only after v1 is stable and the owner approves:
- project-scoped write OAuth grant;
- approval binding to exact SQL/plan hash;
- staging/branch execution before production;
- backup/rollback and failure handling;
- destructive-operation blocklist and elevated approval;
- complete before/after evidence and audit trail.

## 13. Risks and unresolved decisions

1. **Supabase OAuth/MCP compatibility:** the exact app registration and token audience flow must be proven. The Management API OAuth guide alone does not prove a token can call the hosted MCP endpoint.
2. **Scoped access availability:** official documentation currently describes scoped access as private beta. Confirm access for the intended OAuth application before committing to per-project scopes.
3. **Database read permission breadth:** confirm the effective database role and visibility of internal schemas. Read-only access can still reveal sensitive data; tool allowlists and query policies remain necessary.
4. **Queue/worker limits:** verify current Edge Function execution limits, queue extension availability and operational pricing for the actual Supabase plan.
5. **Token storage:** select the exact encryption/key-management design and rotation process before storing OAuth refresh tokens.
6. **Moderator vs admin authority:** decide whether moderator may connect projects and see only their own tasks, while admins can inspect all operations.
7. **Report retention:** choose retention duration and whether reports may contain schema names, SQL text or sampled data.
8. **Production project boundary:** decide whether v1 may connect only a dedicated development/staging project or may inspect production read-only.
9. **Write execution:** explicitly defer until after review of the read-only MVP.

## 14. Decisions requested from the owner

Please review and amend the following before development begins:

1. **Central connection owner:** which owner-level Karacter Hub role or named organizational process may establish, rotate and revoke the shared Supabase connection? Moderators do not connect personal accounts.
2. **Report visibility:** private to the task creator, shared among moderators, or admin-only?
3. **Worker preference:** Supabase Edge Function + Queues as proposed, or a separately hosted worker if task duration/streaming requirements demand it?
4. **Central credential storage:** approve the proposed encrypted server-side credential reference and owner-only lifecycle controls.
5. **Future service integrations:** which external services should be prioritized after the Supabase-first release?
6. **Write tier:** keep production writes out of scope until a separate approval, as proposed?

**Current owner decisions recorded:** one centrally approved Supabase connection; production database inspection in read-only mode for v1; a dedicated non-exposed `karacterhub_ops` schema; no moderator-owned external connections.

**Default recommendation:** same Karacter Hub host, existing repository, existing native Supabase SSR auth, existing shadcn/ui, Gemini, official Supabase MCP (subject to OAuth/MCP compatibility validation), one centrally managed production connection with read-only OAuth/database permissions, a dedicated non-exposed operational schema, Supabase Queues and a bounded worker. Keep service integration behind provider adapters so future services can be added without coupling the task engine to Supabase-specific assumptions. No VS Code extension, second frontend, new AI provider, or production write access in v1.

---

## References

All links below are official product documentation or source repositories checked on 15 December 2026.

1. [Supabase MCP Server](https://supabase.com/docs/guides/ai-tools/mcp)
2. [Supabase Agent Skills](https://supabase.com/docs/guides/ai-tools/ai-skills)
3. [Build a Supabase OAuth integration](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration)
4. [Supabase OAuth scopes](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/oauth-scopes)
5. [Scoped access for OAuth apps](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/scoped-access)
6. [MCP with scoped OAuth access](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/mcp-scoped-access)
7. [Supabase Queues](https://supabase.com/docs/guides/queues)
8. [PGMQ](https://supabase.com/docs/guides/queues/pgmq)
9. [Supabase Edge Function background tasks](https://supabase.com/docs/guides/functions/background-tasks)
10. [Supabase custom schemas](https://supabase.com/docs/guides/api/using-custom-schemas)
11. [Supabase API security](https://supabase.com/docs/guides/api/securing-your-api)
12. [TanStack Start](https://tanstack.com/start/latest)
13. [TanStack Start hosting](https://tanstack.com/start/latest/docs/framework/react/guide/hosting)

# Karacter Hub Developer Platform — Scoped Agent Rules

These instructions apply only to files beneath `developer/`. The repository-level `AGENTS.md` continues to govern the primary Karacter Hub application under `src/` and its existing Supabase integration.

## Product and deployment boundary

- This is a separate developer-facing application, deployed as its own Vercel project with Vercel Root Directory set to `developer` and intended host `dev.karacterhub.xyz`.
- The primary application at `karacterhub.xyz` remains separate. Do not import developer modules into `../src`, expose developer routes from the primary app, or change the primary app's root environment configuration.
- This application uses its own Neon PostgreSQL project and Neon Managed Auth. Do not use the primary Supabase project for developer-platform identity or data.
- Its environment file is `developer/.env.local`; its safe template is `developer/.env.example`. Never commit real credentials.
- E2B API calls and all privileged GitHub/Vercel operations must run server-side, never in browser code.

## Security requirements

- No public self-registration. Only identities provisioned in Neon Auth by the owner can sign in.
- A successful browser login is not sufficient authorization for privileged backend actions. Every API that accesses E2B, GitHub, Vercel or developer data must verify the Neon Auth session server-side and enforce an explicit developer allowlist/permission policy.
- Do not trust user-supplied sandbox IDs, repository paths, branch names, commands, deployment IDs or resource identifiers without server-side ownership and authorization checks.
- Never place API keys, database URLs, OAuth client secrets, session secrets or access tokens in Vite-prefixed variables. Only the public Neon Auth URL may use a `VITE_` prefix.
- Do not send production Supabase credentials, production user data, or primary-app session tokens into this application or its E2B sandboxes.
- E2B sandboxes are untrusted execution environments. Use task-scoped credentials, resource limits, lifecycle limits and explicit approval for actions that can alter remote repositories or deployments.
- Do not claim that client-side route guards provide security. They are presentation controls only; backend authorization is mandatory before enabling privileged functionality.

## Implementation and validation

- Keep this application independently buildable from this directory with its own `package.json`, Vite configuration and environment template.
- Use Node.js 22 and npm.
- Keep mobile navigation and workspace controls usable on narrow screens.
- Do not add a second ORM or database abstraction until a real Neon schema is introduced. Prefer a small, explicit database layer.
- Record architectural decisions, credential setup steps, known limitations and validation results in `developer/docs/`.
- Never configure a production Neon project, OAuth callback, E2B key, Vercel project or DNS record without the owner's explicit instruction and credentials.
- Do not merge or deploy without the owner's approval.

# Building Blocks — Internal Engineering Control Plane Rules

These rules apply only beneath `developer/`. The repository-root application remains the public Karacter Hub product and keeps its existing Supabase boundary.

## Product ownership and audience

- Building Blocks is a private internal control plane for Karacter Hub infrastructure. It is not a public developer platform and not a customer workspace product.
- Karacter Hub centrally owns repositories, tasks, development sessions, agent runs, integrations, credentials and history.
- Every provisioned Neon team member sees the same shared infrastructure and baseline control-panel experience. Do not partition repositories, tasks, sessions or history by user.
- Neon user identity is used for authentication and audit attribution, not personal resource ownership.
- Do not implement public registration, personal workspaces, per-user projects, per-user sandbox ownership, or a separate developer-user allowlist.

## Identity and authorization

- Sign-in is passwordless email OTP only. Do not add password fields, password sign-in, public sign-up, or magic-link sign-in.
- OTP issuance is checked against the existing verified Neon team directory. Do not hardcode example email addresses as user identities.
- The sole approved GitHub OAuth identity is `Karacter-web` (GitHub account ID `202744330`, verified email `karacterbhad@gmail.com`); do not authorize another GitHub account.
- Private APIs accept existing credential-backed Neon identities for OTP sign-in and the exact pre-linked GitHub identity above. All other identities must be rejected.

- Neon Managed Auth is the identity provider. Only pre-provisioned `neon_auth."user"` accounts are internal team members.
- Disable public sign-up in Neon Auth. Keep email OTP verification. GitHub OAuth must not bypass the Neon internal-account requirement.
- Server APIs must verify JWT signature, exact issuer, algorithm, expiry and subject, then confirm the subject exists in `neon_auth."user"`, has verified email and is not banned.
- Never trust client route guards. Every API must authenticate and validate the requested shared resource server-side.
- Record the acting Neon user ID on every mutation and operational event.
- Do not use user identity to hide or partition shared repositories, tasks, sessions or history.

## Shared data and integrations

- Keep all app data in the isolated Neon `developer_platform` schema. Never modify `neon_auth` tables or put application tables in `public`.
- The schema models central repositories, shared tasks, shared E2B sessions, agent runs, platform integrations, activity events and settings.
- Platform integration credentials are centrally managed and referenced through a secret manager. Never store raw tokens or private keys in Postgres.
- GitHub App access must be limited to Karacter Hub-owned repositories. Do not depend on each team member's personal GitHub authorization.
- E2B is an untrusted execution boundary. Keep privileged credentials server-side; use short-lived scoped credentials, limits and explicit approval for repository writes and deployments.

## Implementation and change control

- Keep the app independently buildable from this directory with Node.js 22 and npm.
- The current frontend is a React/Vite SPA. Do not describe it as TanStack Start or SSR unless the architecture is deliberately migrated.
- Preserve the separate Vercel project boundary and server-only environment variables.
- Do not apply schema migrations until the UI/API use the shared model and migration tests pass on a disposable Neon branch.
- Make changes on feature branches and submit pull requests. Do not merge or deploy without explicit owner approval.
- Record architecture decisions, operational setup and validation results in `developer/docs/`.

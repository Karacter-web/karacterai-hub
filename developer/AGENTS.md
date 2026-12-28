# Retired developer application

The standalone application beneath `developer/` is retired and is not a deployment target. Building Blocks now belongs in the repository-root Karacter Hub application.

- Use the root TanStack Start routes and main Supabase Auth session.
- Moderator access is checked server-side and reinforced by Supabase RLS.
- Use the `devs` schema for Building Blocks data.
- Use the platform GitHub App integration for repository metadata and operations.
- Do not reintroduce Neon Auth, E2B, sandbox execution, terminal/file APIs, preview tickets, preview proxies, or a second Vercel project.
- Never modify production data, assign roles, merge pull requests, or deploy without explicit approval.

# Superseded architecture decisions

The historical decisions in this file described a standalone Vite application, Neon Auth, Neon PostgreSQL, a second Vercel project, E2B execution, and sandbox previews. Those decisions are retired.

Current direction: integrate Building Blocks into the main Karacter Hub TanStack Start deployment, use the existing Supabase Auth identity and the Supabase `devs` schema, and retain GitHub App integration. E2B, sandbox sessions, terminal/file execution, preview tickets, and preview proxy functionality are removed from the product scope.

Do not use this historical file as an implementation guide. See the repository-root application and current pull request for the active architecture.

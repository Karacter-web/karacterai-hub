# Building Blocks migration

The standalone application under `developer/` is retired. Building Blocks is being integrated into the main Karacter Hub application at `https://karacterhub.xyz`.

- Canonical application: repository root (TanStack Start).
- Authentication: main Karacter Hub Supabase Auth session and moderator authorization.
- Database: the Supabase `devs` schema.
- Source control: platform-owned GitHub App integration.
- Deployment: the main Karacter Hub Vercel project only.

The former Neon/E2B application, sandbox lifecycle, terminal/file execution APIs, and browser preview proxy are not part of the integrated product. Do not restore the old separate Vercel deployment or add E2B credentials. Use the root application and its current API routes as the source of truth.

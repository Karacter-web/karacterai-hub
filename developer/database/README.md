# Neon database boundary

## Current connected project inspection

- Neon project: `karacterhub-dev`
- Project ID: `super-silence-76036824`
- Region: `aws-us-east-2`
- PostgreSQL: 18
- Database: `neondb`
- Only branch observed: `production` (also the default branch)
- Branch status: ready; currently not protected
- Neon Managed Auth: enabled on the `production` branch
- Email/password sign-in: enabled
- Public sign-up: disabled
- GitHub OAuth: configured
- Trusted origins: `https://dev.karacterhub.xyz` and `https://dev-server.vercel.app`
- Localhost origin: not enabled
- Neon Auth base URL: `https://ep-lively-dawn-bdddq3vb.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth`
- Neon Auth JWKS URL: `https://ep-lively-dawn-bdddq3vb.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json`
- Default branch ID: `br-noisy-bar-bdjfcqju`

The database already contains `neon_auth`, `drizzle`, and several existing `public` application tables. Do not assume it is an empty database. Do not add developer-platform tables to `public`.

## Environment variables

Use the Neon Auth endpoint values retrieved from this project:

- `VITE_NEON_AUTH_URL=https://ep-lively-dawn-bdddq3vb.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth`: the Neon Auth base URL (public browser config)
- `NEON_AUTH_BASE_URL=https://ep-lively-dawn-bdddq3vb.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth`: the same value, server-side, used as the exact JWT issuer
- `NEON_AUTH_JWKS_URL=https://ep-lively-dawn-bdddq3vb.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json`: the Neon Auth JWKS endpoint
- `KARACTERHUB_DEVELOPER_USER_IDS`: comma-separated UUIDs for identities explicitly authorized to use this developer platform
- `DATABASE_URL`: the Neon PostgreSQL connection string; server-side only

Do not commit credentials or paste secret values into chat. The base URL and JWKS URL are endpoints, not database passwords; the database connection string is secret.

## Migration policy

`migrations/0001_developer_platform.sql` is a proposed initial schema only. It has not been applied.

The only branch currently observed is named `production`, and it is the default branch. Do not apply this migration there. Before applying schema changes, create and validate a dedicated Neon development branch (or obtain explicit approval for a different target), then apply and verify the migration against that isolated branch.

The proposed schema uses `developer_platform` and references only Neon Auth's user ID table for identity linkage. It does not alter existing `public` or `neon_auth` tables. It stores metadata and secret references, never raw credentials. The migration includes a `preview_tickets` table which stores only SHA-256 hashes of short-lived browser preview capabilities, never raw ticket values or E2B traffic tokens.

The server-side APIs now include owner-scoped workspace and project access, E2B sandbox session creation/stop, bounded command and file operations, and an HTTP preview proxy. These remain inactive until the migration has been applied to an isolated development branch and the app is configured to use that branch's server-only `DATABASE_URL`.

The server-side Neon HTTP SQL driver and user-scoped workspace list/create endpoints are implemented in `developer/api/`. They remain inactive until `DATABASE_URL` points to an isolated branch where the proposed schema has been applied. Every future database endpoint must authenticate the Neon JWT first, then scope its query by the verified user ID or workspace membership.

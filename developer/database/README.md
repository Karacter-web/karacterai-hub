# Neon database boundary

## Connected isolated developer project

- Neon project: `karacter-hub-dev`
- Project ID: `wispy-firefly-82004345`
- Region: `aws-us-east-2`
- PostgreSQL: 18
- Database: `neondb`
- Default branch: `development`
- Branch ID: `br-square-cake-bnvj8kvd`
- Branch status: ready; currently not protected
- Neon Managed Auth: enabled on this branch
- Email/password sign-in and sign-up: enabled temporarily for owner-led registration and OTP verification testing
- OAuth: GitHub configured; Google's shared development provider present
- Trusted origins: `https://dev.karacterhub.xyz`
- Localhost: allowed
- Neon Auth base URL: `https://ep-small-mouse-bnoehjmg.neonauth.c-10.us-east-2.aws.neon.tech/neondb/auth`
- Neon Auth JWKS URL: `https://ep-small-mouse-bnoehjmg.neonauth.c-10.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json`

Read-only inspection found the `neon_auth` schema and its managed authentication tables. The `public` schema currently has no application tables. The proposed `developer_platform` schema has not been created; no application migration has been applied.

## Environment variables

The verified Neon Auth endpoints are recorded in `../.env.example`:

- `VITE_NEON_AUTH_URL`: public browser Auth endpoint
- `NEON_AUTH_BASE_URL`: same base URL, server-side, used as the exact JWT issuer
- `NEON_AUTH_JWKS_URL`: server-side JWKS endpoint
- `DATABASE_URL`: connection string for this isolated project's development branch; server-side only

The base URL and JWKS URL are endpoints, not passwords. The Postgres connection string is secret. Do not commit credentials or paste secret values into chat.

## Migration policy

`migrations/0001_developer_platform.sql` is a proposed initial schema only. It has not been applied.

The project is dedicated to Building Blocks, and its default branch is named `development`. Apply the reviewed migration to this branch only after explicit approval. Do not create application tables in `public` or alter the managed `neon_auth` schema.

The proposed schema uses `developer_platform` and references Neon Auth's user identity for ownership. It stores metadata and secret references, never raw credentials. The migration includes a `preview_tickets` table which stores only SHA-256 hashes of short-lived browser preview capabilities, never raw ticket values or E2B traffic tokens.

The server-side APIs include owner-scoped workspace and project access, E2B sandbox session creation/stop, bounded command and file operations, and an HTTP preview proxy. These remain inactive until the migration is applied and `DATABASE_URL` points to this project's development branch.

Every database endpoint must authenticate the Neon JWT first, then scope its query by the verified user ID or workspace membership. The JWT subject is used as the authenticated account identity for ownership; it is not compared against a static developer-user allowlist.

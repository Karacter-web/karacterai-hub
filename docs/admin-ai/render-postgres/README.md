# Admin AI Render PostgreSQL staging schema

This folder contains the initial operational schema for the separate Admin AI Gateway. It is intentionally **not** part of the Supabase migration chain.

## Target database

Reuse the existing Render PostgreSQL instance:

- Render service: `karacter-agent-db`
- Database: `karacter_agent_db`
- Region: Oregon (US West)
- Current plan: Free; Render has shown an expiry warning for January 2, 2027.

The Gateway service must also be deployed in Oregon to use the database's internal connection URL. For GitHub Codespaces, use the external connection URL from Render's Connect panel. Do not commit either URL or its password.

## Schema boundary

All Admin AI operational tables live in the dedicated `agent_platform` schema. Do not put these tables in the existing Karacter Hub Supabase `public` schema. The schema is intended for a backend-only Render PostgreSQL connection; it is not exposed to browser clients.

The schema covers agent registry, workflows, tasks, approvals, execution events, audit events, credential grants, GitHub installation/repository allowlists and artifact metadata. It stores only Supabase Vault secret UUIDs for credentials, never credential values.

## Environment configuration for the future Gateway

Configure these values in the Gateway's local ignored `.env.local` (or `.env`) and in Render's service Environment settings:

```dotenv
NODE_ENV=development
PORT=4000
DATABASE_URL=
DATABASE_SCHEMA=agent_platform
SUPABASE_URL=
SUPABASE_SECRET_KEY=
ADMIN_BRIDGE_JWT_SECRET=
GEMINI_API_KEY=
```

Use Render's **internal** database URL in the deployed Gateway service. Use Render's **external** database URL in Codespaces/local development. The URL must remain private. Keep `.env` and `.env.local` in `.gitignore`; commit only an empty-value `.env.example`.

## Applying the schema

This SQL is a reviewed initial migration artifact only. It has not been run against Render. Apply it only after the separate Gateway repository exists, the Render database connection has been verified, and the migration has been reviewed in that repository. The existing Render database is currently reserved for development and has a scheduled Free-plan expiry warning; do not treat it as durable production storage.

The Gateway must connect using a dedicated database role and least-privilege grants before production. The current initial schema is owned by the database role that applies it; it does not yet provision a separate runtime role or automated migration runner.

-- Building Blocks developer-platform schema.
-- Apply ONLY to a dedicated Neon development branch/database after review.
-- Do not apply this file to the default branch named "production".
-- All objects stay inside developer_platform; do not reuse the existing public schema.
-- No raw API keys, OAuth secrets, database passwords or sandbox credentials belong here.

BEGIN;

CREATE SCHEMA IF NOT EXISTS developer_platform;

CREATE TABLE IF NOT EXISTS developer_platform.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+([a-z0-9-]*[a-z0-9])?$'),
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, slug)
);

CREATE TABLE IF NOT EXISTS developer_platform.workspace_members (
  workspace_id uuid NOT NULL REFERENCES developer_platform.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  membership_role text NOT NULL CHECK (membership_role IN ('owner', 'editor', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE IF NOT EXISTS developer_platform.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES developer_platform.workspaces(id) ON DELETE CASCADE,
  created_by_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+([a-z0-9-]*[a-z0-9])?$'),
  repository_url text,
  default_branch text NOT NULL DEFAULT 'main',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, slug)
);

CREATE TABLE IF NOT EXISTS developer_platform.sandbox_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES developer_platform.projects(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE RESTRICT,
  provider text NOT NULL DEFAULT 'e2b' CHECK (provider = 'e2b'),
  provider_sandbox_id text UNIQUE,
  status text NOT NULL DEFAULT 'provisioning'
    CHECK (status IN ('provisioning', 'running', 'paused', 'stopped', 'failed', 'expired')),
  started_at timestamptz,
  expires_at timestamptz,
  stopped_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS developer_platform.integration_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES developer_platform.workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('github', 'vercel')),
  external_account_id text,
  secret_reference text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'revoked', 'error')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider, external_account_id)
);

CREATE TABLE IF NOT EXISTS developer_platform.preview_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sandbox_session_id uuid NOT NULL REFERENCES developer_platform.sandbox_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  port integer NOT NULL CHECK (port BETWEEN 3000 AND 9999),
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS developer_platform.activity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES developer_platform.workspaces(id) ON DELETE SET NULL,
  project_id uuid REFERENCES developer_platform.projects(id) ON DELETE SET NULL,
  actor_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (length(btrim(event_type)) BETWEEN 1 AND 120),
  resource_type text,
  resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workspaces_owner_user_idx
  ON developer_platform.workspaces (owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS workspace_members_user_idx
  ON developer_platform.workspace_members (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS projects_workspace_idx
  ON developer_platform.projects (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sandbox_sessions_project_idx
  ON developer_platform.sandbox_sessions (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sandbox_sessions_owner_idx
  ON developer_platform.sandbox_sessions (owner_user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS sandbox_sessions_one_running_per_project_idx
  ON developer_platform.sandbox_sessions (project_id, owner_user_id)
  WHERE status = 'running';
CREATE INDEX IF NOT EXISTS integration_connections_workspace_idx
  ON developer_platform.integration_connections (workspace_id, provider);
CREATE INDEX IF NOT EXISTS activity_events_workspace_idx
  ON developer_platform.activity_events (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS activity_events_actor_idx
  ON developer_platform.activity_events (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS preview_tickets_session_expiry_idx
  ON developer_platform.preview_tickets (sandbox_session_id, expires_at DESC);

COMMENT ON SCHEMA developer_platform IS
  'Private application data for the Building Blocks developer platform.';

COMMENT ON TABLE developer_platform.sandbox_sessions IS
  'Sandbox lifecycle metadata only. Never store sandbox tokens, raw environment secrets or command output containing credentials.';
COMMENT ON TABLE developer_platform.integration_connections IS
  'Store a secret-manager reference, never the GitHub, Vercel or OAuth credential itself.';
COMMENT ON TABLE developer_platform.activity_events IS
  'Append-only audit metadata. Do not store raw secrets, private keys or unredacted secret-bearing command output.';
COMMENT ON TABLE developer_platform.preview_tickets IS
  'Short-lived SHA-256 hashes of browser preview capabilities. Never store the raw ticket or E2B traffic-access token.';

COMMIT;

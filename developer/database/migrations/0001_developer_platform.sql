-- Building Blocks: shared Karacter Hub engineering control plane.
-- Applies only to the dedicated Neon development branch/database.
-- The authenticated Neon user is the team-member identity source.
-- There are no personal workspaces, per-user projects, or per-user sandbox ownership.
-- All authorized team members can see shared repositories, tasks, sessions and history.
-- actor/requested_by/created_by columns are audit attribution, not resource access boundaries.
-- Never store raw credentials, access tokens, private keys or sandbox traffic tokens here.

BEGIN;

CREATE SCHEMA IF NOT EXISTS developer_platform;

CREATE TABLE IF NOT EXISTS developer_platform.repositories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'github' CHECK (provider = 'github'),
  provider_repository_id bigint UNIQUE,
  owner text NOT NULL CHECK (length(btrim(owner)) BETWEEN 1 AND 100),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  full_name text GENERATED ALWAYS AS (owner || '/' || name) STORED,
  default_branch text NOT NULL DEFAULT 'main',
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public', 'internal')),
  enabled boolean NOT NULL DEFAULT true,
  description text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_by_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, owner, name)
);

CREATE TABLE IF NOT EXISTS developer_platform.development_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid REFERENCES developer_platform.repositories(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 240),
  description text,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'in_progress', 'blocked', 'completed', 'cancelled')),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  requested_by_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  assigned_to_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  external_issue_url text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS developer_platform.sandbox_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid NOT NULL REFERENCES developer_platform.repositories(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'e2b' CHECK (provider = 'e2b'),
  provider_sandbox_id text UNIQUE,
  status text NOT NULL DEFAULT 'provisioning'
    CHECK (status IN ('provisioning', 'running', 'paused', 'stopped', 'failed', 'expired')),
  created_by_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  started_at timestamptz,
  expires_at timestamptz,
  stopped_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);


CREATE TABLE IF NOT EXISTS developer_platform.preview_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sandbox_session_id uuid NOT NULL REFERENCES developer_platform.sandbox_sessions(id) ON DELETE CASCADE,
  issued_by_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  port integer NOT NULL CHECK (port BETWEEN 3000 AND 9999),
  token_hash text NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS preview_tickets_session_port_expiry_idx
  ON developer_platform.preview_tickets (sandbox_session_id, port, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS developer_platform.agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid NOT NULL REFERENCES developer_platform.repositories(id) ON DELETE CASCADE,
  sandbox_session_id uuid REFERENCES developer_platform.sandbox_sessions(id) ON DELETE SET NULL,
  task_id uuid REFERENCES developer_platform.development_tasks(id) ON DELETE SET NULL,
  requested_by_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  provider text NOT NULL DEFAULT 'google',
  model text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  prompt text,
  summary text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS developer_platform.integration_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('github', 'vercel', 'google')),
  external_account_id text,
  secret_reference text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'revoked', 'error')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, external_account_id)
);

CREATE TABLE IF NOT EXISTS developer_platform.activity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  repository_id uuid REFERENCES developer_platform.repositories(id) ON DELETE SET NULL,
  task_id uuid REFERENCES developer_platform.development_tasks(id) ON DELETE SET NULL,
  sandbox_session_id uuid REFERENCES developer_platform.sandbox_sessions(id) ON DELETE SET NULL,
  agent_run_id uuid REFERENCES developer_platform.agent_runs(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (length(btrim(event_type)) BETWEEN 1 AND 120),
  resource_type text,
  resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);


CREATE TABLE IF NOT EXISTS developer_platform.otp_rate_limits (
  key_hash text PRIMARY KEY CHECK (length(key_hash) = 64),
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS developer_platform.platform_settings (
  setting_key text PRIMARY KEY CHECK (length(btrim(setting_key)) BETWEEN 1 AND 120),
  setting_value jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(setting_value) = 'object'),
  updated_by_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS development_tasks_repository_idx
  ON developer_platform.development_tasks (repository_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS development_tasks_status_idx
  ON developer_platform.development_tasks (status, priority, updated_at DESC);
CREATE INDEX IF NOT EXISTS sandbox_sessions_repository_idx
  ON developer_platform.sandbox_sessions (repository_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sandbox_sessions_status_expiry_idx
  ON developer_platform.sandbox_sessions (status, expires_at);
CREATE INDEX IF NOT EXISTS agent_runs_repository_idx
  ON developer_platform.agent_runs (repository_id, created_at DESC);
CREATE INDEX IF NOT EXISTS agent_runs_task_idx
  ON developer_platform.agent_runs (task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS activity_events_created_idx
  ON developer_platform.activity_events (created_at DESC);
CREATE INDEX IF NOT EXISTS activity_events_actor_idx
  ON developer_platform.activity_events (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS activity_events_repository_idx
  ON developer_platform.activity_events (repository_id, created_at DESC);

COMMENT ON SCHEMA developer_platform IS
  'Shared internal control-plane data for Karacter Hub engineering infrastructure.';
COMMENT ON TABLE developer_platform.repositories IS
  'Central registry of Karacter Hub-owned repositories. Repository visibility is not per-user.';
COMMENT ON TABLE developer_platform.sandbox_sessions IS
  'Shared development sessions. created_by_user_id is audit attribution, not exclusive ownership.';
COMMENT ON TABLE developer_platform.preview_tickets IS
  'Short-lived capability tickets scoped to one shared sandbox session and port. Only token hashes are stored.';
COMMENT ON TABLE developer_platform.activity_events IS
  'Shared append-only activity history attributed to the authenticated team member.';
COMMENT ON TABLE developer_platform.otp_rate_limits IS 'Hashed rolling-window counters for OTP abuse prevention; no email address or IP is stored.';
COMMENT ON TABLE developer_platform.integration_connections IS
  'Platform-level integrations. Store secret-manager references, never raw credentials.';

COMMIT;

BEGIN;

CREATE SCHEMA IF NOT EXISTS devs;
COMMENT ON SCHEMA devs IS 'Karacter Hub Building Blocks shared engineering control-plane data.';

REVOKE ALL ON SCHEMA devs FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA devs TO authenticated, service_role;

CREATE TABLE devs.repositories (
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
  created_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, owner, name)
);

CREATE TABLE devs.development_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid REFERENCES devs.repositories(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 240),
  description text,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'in_progress', 'blocked', 'completed', 'cancelled')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  requested_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_to_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  external_issue_url text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE devs.sandbox_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid NOT NULL REFERENCES devs.repositories(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'e2b' CHECK (provider = 'e2b'),
  provider_sandbox_id text UNIQUE,
  status text NOT NULL DEFAULT 'provisioning' CHECK (status IN ('provisioning', 'running', 'paused', 'stopped', 'failed', 'expired')),
  created_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  started_at timestamptz,
  expires_at timestamptz,
  stopped_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devs.preview_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sandbox_session_id uuid NOT NULL REFERENCES devs.sandbox_sessions(id) ON DELETE CASCADE,
  issued_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  port integer NOT NULL CHECK (port BETWEEN 3000 AND 9999),
  token_hash text NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devs.agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid NOT NULL REFERENCES devs.repositories(id) ON DELETE CASCADE,
  sandbox_session_id uuid REFERENCES devs.sandbox_sessions(id) ON DELETE SET NULL,
  task_id uuid REFERENCES devs.development_tasks(id) ON DELETE SET NULL,
  requested_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  provider text NOT NULL DEFAULT 'google',
  model text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  prompt text,
  summary text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devs.integration_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('github', 'vercel', 'google')),
  external_account_id text,
  secret_reference text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'revoked', 'error')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, external_account_id)
);

CREATE TABLE devs.activity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  repository_id uuid REFERENCES devs.repositories(id) ON DELETE SET NULL,
  task_id uuid REFERENCES devs.development_tasks(id) ON DELETE SET NULL,
  sandbox_session_id uuid REFERENCES devs.sandbox_sessions(id) ON DELETE SET NULL,
  agent_run_id uuid REFERENCES devs.agent_runs(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (length(btrim(event_type)) BETWEEN 1 AND 120),
  resource_type text,
  resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devs.otp_rate_limits (
  key_hash text PRIMARY KEY CHECK (length(key_hash) = 64),
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devs.platform_settings (
  setting_key text PRIMARY KEY CHECK (length(btrim(setting_key)) BETWEEN 1 AND 120),
  setting_value jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(setting_value) = 'object'),
  updated_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX development_tasks_repository_idx ON devs.development_tasks (repository_id, updated_at DESC);
CREATE INDEX development_tasks_status_idx ON devs.development_tasks (status, priority, updated_at DESC);
CREATE INDEX sandbox_sessions_repository_idx ON devs.sandbox_sessions (repository_id, created_at DESC);
CREATE INDEX sandbox_sessions_status_expiry_idx ON devs.sandbox_sessions (status, expires_at);
CREATE INDEX agent_runs_repository_idx ON devs.agent_runs (repository_id, created_at DESC);
CREATE INDEX agent_runs_task_idx ON devs.agent_runs (task_id, created_at DESC);
CREATE INDEX activity_events_created_idx ON devs.activity_events (created_at DESC);
CREATE INDEX activity_events_actor_idx ON devs.activity_events (actor_user_id, created_at DESC);
CREATE INDEX activity_events_repository_idx ON devs.activity_events (repository_id, created_at DESC);
CREATE INDEX preview_tickets_session_port_expiry_idx ON devs.preview_tickets (sandbox_session_id, port, expires_at) WHERE revoked_at IS NULL;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'repositories','development_tasks','sandbox_sessions','preview_tickets',
    'agent_runs','integration_connections','activity_events','otp_rate_limits','platform_settings'
  ]
  LOOP
    EXECUTE format('ALTER TABLE devs.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON TABLE devs.%I FROM PUBLIC, anon', table_name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE devs.%I TO authenticated, service_role', table_name);
    EXECUTE format(
      'CREATE POLICY "moderators manage %1$I" ON devs.%1$I FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.role = ''moderator''::public.app_role)) WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.role = ''moderator''::public.app_role))',
      table_name
    );
  END LOOP;
END $$;

ALTER ROLE authenticator SET pgrst.db_schemas = 'public, devs, graphql_public';
NOTIFY pgrst, 'reload config';

COMMENT ON TABLE devs.repositories IS 'Shared registry of Karacter-web GitHub repositories.';
COMMENT ON TABLE devs.sandbox_sessions IS 'Shared E2B sessions; created_by_user_id is audit attribution, not private ownership.';
COMMENT ON TABLE devs.preview_tickets IS 'Short-lived preview capabilities; stores SHA-256 hashes only, never raw ticket values.';
COMMENT ON TABLE devs.activity_events IS 'Append-only shared Building Blocks activity, attributed to Supabase Auth users.';
COMMENT ON TABLE devs.integration_connections IS 'Platform integration metadata; secret_reference must point to a secret manager, never contain credentials.';

COMMIT;

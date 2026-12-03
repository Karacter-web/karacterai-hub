-- Initial operational schema for the separate Karacter Hub Admin AI Gateway.
-- Target: the existing Render PostgreSQL database karacter-agent-db (Oregon).
-- This file is staged in the application repository until the dedicated
-- karacter-hub-admin-ai repository is available. It is NOT a Supabase migration.
-- Do not store plaintext credentials, access tokens, private keys or secret values here.

CREATE SCHEMA IF NOT EXISTS agent_platform AUTHORIZATION CURRENT_USER;
REVOKE ALL ON SCHEMA agent_platform FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA agent_platform TO CURRENT_USER;

CREATE TABLE IF NOT EXISTS agent_platform.agents (
  agent_id text PRIMARY KEY,
  display_name text NOT NULL,
  role_description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'enabled'
    CHECK (status IN ('enabled', 'disabled', 'maintenance')),
  configuration jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_platform.workflows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_type text NOT NULL,
  render_workflow_id text UNIQUE,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'accepted', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled', 'requires_revision')),
  created_by uuid,
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb,
  error_code text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_platform.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id uuid REFERENCES agent_platform.workflows(id) ON DELETE SET NULL,
  parent_task_id uuid REFERENCES agent_platform.tasks(id) ON DELETE SET NULL,
  task_type text NOT NULL,
  agent_id text REFERENCES agent_platform.agents(agent_id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'accepted', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled', 'requires_revision')),
  priority smallint NOT NULL DEFAULT 0 CHECK (priority BETWEEN -10 AND 10),
  idempotency_key text UNIQUE,
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb,
  error_code text,
  error_message text,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_platform.approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES agent_platform.tasks(id) ON DELETE CASCADE,
  requested_by uuid,
  reviewed_by uuid,
  action_type text NOT NULL,
  action_summary text NOT NULL,
  action_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'cancelled')),
  decision_reason text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  CHECK (reviewed_by IS NULL OR reviewed_by <> requested_by)
);

CREATE TABLE IF NOT EXISTS agent_platform.execution_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  task_id uuid REFERENCES agent_platform.tasks(id) ON DELETE CASCADE,
  workflow_id uuid REFERENCES agent_platform.workflows(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  severity text NOT NULL DEFAULT 'info'
    CHECK (severity IN ('debug', 'info', 'warning', 'error', 'critical')),
  message text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (task_id IS NOT NULL OR workflow_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS agent_platform.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id uuid,
  actor_type text NOT NULL DEFAULT 'admin'
    CHECK (actor_type IN ('admin', 'agent', 'system', 'integration')),
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  outcome text NOT NULL DEFAULT 'success'
    CHECK (outcome IN ('success', 'denied', 'failure')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Only Vault UUIDs and explicit capability metadata are stored here.
-- The corresponding plaintext credential is resolved server-side on demand.
CREATE TABLE IF NOT EXISTS agent_platform.credential_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vault_secret_id uuid NOT NULL,
  agent_id text NOT NULL REFERENCES agent_platform.agents(agent_id) ON DELETE CASCADE,
  purpose text NOT NULL,
  resource_scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  granted_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (vault_secret_id, agent_id, purpose)
);

CREATE TABLE IF NOT EXISTS agent_platform.github_installations (
  installation_id bigint PRIMARY KEY,
  account_login text NOT NULL,
  account_type text NOT NULL CHECK (account_type IN ('User', 'Organization')),
  connected_by uuid,
  connected_at timestamptz NOT NULL DEFAULT now(),
  suspended_at timestamptz
);

CREATE TABLE IF NOT EXISTS agent_platform.github_repository_allowlist (
  installation_id bigint NOT NULL REFERENCES agent_platform.github_installations(installation_id) ON DELETE CASCADE,
  repository_id bigint NOT NULL,
  full_name text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (installation_id, repository_id)
);

CREATE TABLE IF NOT EXISTS agent_platform.artifacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid REFERENCES agent_platform.tasks(id) ON DELETE SET NULL,
  workflow_id uuid REFERENCES agent_platform.workflows(id) ON DELETE SET NULL,
  artifact_name text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  content_type text NOT NULL DEFAULT 'application/octet-stream',
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  sha256 text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);

CREATE INDEX IF NOT EXISTS workflows_status_created_idx
  ON agent_platform.workflows(status, created_at DESC);
CREATE INDEX IF NOT EXISTS tasks_status_priority_created_idx
  ON agent_platform.tasks(status, priority DESC, created_at);
CREATE INDEX IF NOT EXISTS tasks_workflow_created_idx
  ON agent_platform.tasks(workflow_id, created_at);
CREATE INDEX IF NOT EXISTS tasks_agent_status_idx
  ON agent_platform.tasks(agent_id, status);
CREATE INDEX IF NOT EXISTS approvals_pending_idx
  ON agent_platform.approvals(created_at)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS execution_events_task_created_idx
  ON agent_platform.execution_events(task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_resource_created_idx
  ON agent_platform.audit_events(resource_type, resource_id, created_at DESC);
CREATE INDEX IF NOT EXISTS credential_grants_agent_enabled_idx
  ON agent_platform.credential_grants(agent_id, enabled)
  WHERE enabled = true;
CREATE INDEX IF NOT EXISTS artifacts_task_created_idx
  ON agent_platform.artifacts(task_id, created_at DESC);

INSERT INTO agent_platform.agents (agent_id, display_name, role_description)
VALUES
  ('guardian', 'Guardian', 'Commander: validates requests, plans work, delegates and evaluates results.'),
  ('coding', 'Coding', 'Repository analysis, implementation, refactoring and tests.'),
  ('research', 'Research', 'Evidence-led research, audits and reports.'),
  ('executor', 'Executor', 'Performs explicitly approved operational actions.'),
  ('media', 'Media', 'Coordinates media-generation provider adapters.')
ON CONFLICT (agent_id) DO NOTHING;

REVOKE ALL ON ALL TABLES IN SCHEMA agent_platform FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA agent_platform FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA agent_platform
  REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA agent_platform
  REVOKE ALL ON SEQUENCES FROM PUBLIC;

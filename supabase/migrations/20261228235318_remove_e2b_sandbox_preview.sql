-- Retire E2B sandbox execution and browser preview infrastructure.
-- Applied to the connected Supabase project as migration 20261228235318.

DROP TABLE IF EXISTS devs.preview_tickets;
ALTER TABLE devs.agent_runs DROP COLUMN IF EXISTS sandbox_session_id;
ALTER TABLE devs.activity_events DROP COLUMN IF EXISTS sandbox_session_id;
DROP TABLE IF EXISTS devs.sandbox_sessions;

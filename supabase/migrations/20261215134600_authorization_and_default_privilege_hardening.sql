-- REVIEW-ONLY authorization hardening draft.
-- This file is intentionally not applied to any hosted database by this change.
-- Validate against a disposable/local database and obtain separate production
-- approval before applying it.
--
-- Product authorization boundary:
--   * Supabase Auth establishes identity.
--   * The user-facing application has no admin dashboard or admin API surface.
--   * Application roles remain user/moderator/admin in public.app_role.
--   * Role assignments are managed through the database owner's controlled
--     Supabase Studio/SQL workflow, not through browser-authenticated Data API.
--   * Supabase project/database ownership is infrastructure ownership, not an
--     application role and is never represented in frontend authorization.

-- 1. Remove client-callable role inspection and admin RPCs.
-- Keep the database functions and tables for infrastructure/database continuity,
-- but do not expose these administrative operations to application JWT roles.
-- Application admin is a product role stored in user_roles. It is not
-- Supabase project/database ownership and has no hard-coded owner identity.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin'
  );
$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  );
$;

REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_admin()
  FROM PUBLIC, anon, authenticated, service_role;

-- Remove the former hard-coded "sovereign primary admin" application-role
-- mechanism. Supabase project ownership remains exclusively in its control plane.
DROP TRIGGER IF EXISTS trg_protect_primary_admin ON public.user_roles;
DROP FUNCTION IF EXISTS public.protect_primary_admin();

ALTER FUNCTION public.get_admin_system_metrics() SET search_path = '';
REVOKE ALL ON FUNCTION public.get_admin_system_metrics()
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.admin_list_vault_secrets() SET search_path = '';
ALTER FUNCTION public.admin_create_vault_secret(text, text, text) SET search_path = '';
ALTER FUNCTION public.admin_update_vault_secret(uuid, text, text, text) SET search_path = '';
ALTER FUNCTION public.admin_delete_vault_secret(uuid) SET search_path = '';

REVOKE ALL ON FUNCTION public.admin_list_vault_secrets()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_create_vault_secret(text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_update_vault_secret(uuid, text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_delete_vault_secret(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

-- 2. Remove unnecessary anonymous and authenticated grants from the retired
-- administrative audit surface and stop browser role assignment.
REVOKE ALL ON TABLE public.admin_audit_logs FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.user_roles
  FROM PUBLIC, anon, authenticated;

-- Preserve service_role's trusted server/database access. It is not a browser
-- credential and is not exposed through the removed application admin APIs.
GRANT ALL ON TABLE public.admin_audit_logs, public.user_roles TO service_role;

-- Keep users able to read only their own assigned application role, if present.
REVOKE ALL ON TABLE public.user_roles FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.user_roles TO authenticated;

-- Admin audit records remain stored in the database, but are not exposed through
-- authenticated application clients after the admin API is retired.
DROP POLICY IF EXISTS "Admins can view audit logs" ON public.admin_audit_logs;
DROP POLICY IF EXISTS "Admins can append to audit logs" ON public.admin_audit_logs;

DROP POLICY IF EXISTS "Users can read their own roles" ON public.user_roles;
DROP POLICY IF EXISTS "Only sovereign admins can insert roles" ON public.user_roles;
DROP POLICY IF EXISTS "Only sovereign admins can update roles" ON public.user_roles;
DROP POLICY IF EXISTS "Only sovereign admins can delete roles" ON public.user_roles;
CREATE POLICY "Users can read their own roles"
  ON public.user_roles FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 3. Remove cross-account profile visibility previously granted to app admins.
-- Infrastructure owners retain direct database administration through Supabase.
DROP POLICY IF EXISTS "Profile owners can read their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can inspect all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users and admins can read profiles" ON public.profiles;
CREATE POLICY "Profile owners can read their own profile"
  ON public.profiles FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Profile owners can create their own profile" ON public.profiles;
CREATE POLICY "Profile owners can create their own profile"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Profile owners can update their own profile" ON public.profiles;
CREATE POLICY "Profile owners can update their own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 4. Preserve strict per-user ownership for conversations and messages.
DROP POLICY IF EXISTS "People can manage only their own conversations" ON public.conversations;
CREATE POLICY "People can manage only their own conversations"
  ON public.conversations FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "People can manage messages in their own conversations" ON public.messages;
CREATE POLICY "People can manage messages in their own conversations"
  ON public.messages FOR ALL TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.conversations AS conversation
      WHERE conversation.id = messages.conversation_id
        AND conversation.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.conversations AS conversation
      WHERE conversation.id = messages.conversation_id
        AND conversation.user_id = (SELECT auth.uid())
    )
  );

-- 5. Reconcile exposed table grants with the remaining user-facing application.
REVOKE ALL ON TABLE
  public.profiles,
  public.conversations,
  public.messages,
  public.user_roles,
  public.admin_audit_logs,
  public.voice_consent_events,
  public.voice_sessions
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO authenticated;
GRANT SELECT ON public.user_roles TO authenticated;
GRANT SELECT, INSERT ON public.voice_consent_events TO authenticated;
REVOKE UPDATE, DELETE ON public.voice_consent_events FROM authenticated;
GRANT SELECT, INSERT ON public.voice_sessions TO authenticated;
REVOKE UPDATE, DELETE ON public.voice_sessions FROM authenticated;

GRANT ALL ON public.profiles, public.conversations, public.messages,
  public.user_roles, public.admin_audit_logs,
  public.voice_consent_events, public.voice_sessions
TO service_role;

-- Explicitly remove stale authenticated write privileges from audit records.
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.admin_audit_logs FROM authenticated;
REVOKE ALL ON TABLE public.admin_audit_logs FROM anon;

-- 6. Add indexes for foreign keys identified by Supabase advisors.
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin_user_id
  ON public.admin_audit_logs (admin_user_id);
CREATE INDEX IF NOT EXISTS idx_voice_sessions_consent_event_id
  ON public.voice_sessions (consent_event_id);

-- Keep updated_at accurate for trusted server-side voice-session updates.
DROP TRIGGER IF EXISTS set_karacter_voice_sessions_updated_at ON public.voice_sessions;
CREATE TRIGGER set_karacter_voice_sessions_updated_at
  BEFORE UPDATE ON public.voice_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_karacter_updated_at();

-- 7. Restrict future objects created by the postgres migration owner.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- IMPORTANT: the current migration connection is postgres and is not a member
-- of supabase_admin. PostgreSQL therefore rejects ALTER DEFAULT PRIVILEGES FOR
-- ROLE supabase_admin from this migration. The live supabase_admin defaults
-- remain a separately tracked platform-owner-level issue; do not attempt SET
-- ROLE or silently claim those defaults have been hardened here.
--
-- Intentionally preserve all existing tables, enum types, Vault contents,
-- admin audit records, historical migrations, and the legacy auth-session
-- objects. Their cleanup is outside this non-destructive authorization repair.

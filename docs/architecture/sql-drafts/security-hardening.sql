-- Review-only authorization hardening migration draft.
-- Generate the migration filename with:
--   npx supabase migration new authorization_and_default_privilege_hardening
-- Validate against a local database before any remote application.

-- 1. Remove the arbitrary-user role oracle. No app route or RLS policy uses it.
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role)
  FROM PUBLIC, anon, authenticated, service_role;

-- 2. Keep required administrator RPCs callable only by authenticated users,
--    with their existing auth.uid()/is_admin() guards. Pin their search paths.
ALTER FUNCTION public.is_admin() SET search_path = '';
ALTER FUNCTION public.get_admin_system_metrics() SET search_path = '';
ALTER FUNCTION public.admin_list_vault_secrets() SET search_path = '';
ALTER FUNCTION public.admin_create_vault_secret(text, text, text) SET search_path = '';
ALTER FUNCTION public.admin_update_vault_secret(uuid, text, text, text) SET search_path = '';
ALTER FUNCTION public.admin_delete_vault_secret(uuid) SET search_path = '';

-- is_admin() is required by the application and RLS policies.
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- These SECURITY DEFINER functions intentionally remain authenticated RPCs.
-- Their function bodies independently require auth.uid() and is_admin().
REVOKE ALL ON FUNCTION public.get_admin_system_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_system_metrics() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_list_vault_secrets() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_create_vault_secret(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_update_vault_secret(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_delete_vault_secret(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_vault_secrets() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_create_vault_secret(text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_vault_secret(uuid, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_vault_secret(uuid) TO authenticated, service_role;

-- 3. Remove anonymous table grants. RLS remains enabled and authenticated
--    access is explicitly granted according to each table's application use.
REVOKE ALL ON TABLE
  public.profiles,
  public.conversations,
  public.messages,
  public.user_roles,
  public.admin_audit_logs,
  public.voice_consent_events,
  public.voice_sessions
FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT SELECT, INSERT ON public.admin_audit_logs TO authenticated;
GRANT SELECT, INSERT ON public.voice_consent_events TO authenticated;
REVOKE UPDATE, DELETE ON public.voice_consent_events FROM authenticated;
GRANT SELECT, INSERT ON public.voice_sessions TO authenticated;
REVOKE UPDATE, DELETE ON public.voice_sessions FROM authenticated;

GRANT ALL ON public.profiles, public.conversations, public.messages,
  public.user_roles, public.admin_audit_logs,
  public.voice_consent_events, public.voice_sessions
TO service_role;

-- 4. Reconcile RLS policy definitions and remove duplicate permissive profile reads.
DROP POLICY IF EXISTS "Profile owners can read their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can inspect all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users and admins can read profiles" ON public.profiles;
CREATE POLICY "Users and admins can read profiles"
  ON public.profiles FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id OR (SELECT public.is_admin()));

DROP POLICY IF EXISTS "Profile owners can create their own profile" ON public.profiles;
CREATE POLICY "Profile owners can create their own profile"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Profile owners can update their own profile" ON public.profiles;
CREATE POLICY "Profile owners can update their own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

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

DROP POLICY IF EXISTS "Users can read their own roles" ON public.user_roles;
CREATE POLICY "Users can read their own roles"
  ON public.user_roles FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id OR (SELECT public.is_admin()));

DROP POLICY IF EXISTS "Only sovereign admins can insert roles" ON public.user_roles;
CREATE POLICY "Only sovereign admins can insert roles"
  ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Only sovereign admins can update roles" ON public.user_roles;
CREATE POLICY "Only sovereign admins can update roles"
  ON public.user_roles FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Only sovereign admins can delete roles" ON public.user_roles;
CREATE POLICY "Only sovereign admins can delete roles"
  ON public.user_roles FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admins can view audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins can view audit logs"
  ON public.admin_audit_logs FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admins can append to audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins can append to audit logs"
  ON public.admin_audit_logs FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_admin())
    AND (SELECT auth.uid()) = admin_user_id
  );

-- Existing voice consent/session policies already bind to auth.uid().
-- Keep voice_sessions client writes insert-only; trusted server code updates them.

-- 5. Add indexes for foreign keys identified by Supabase advisors.
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin_user_id
  ON public.admin_audit_logs (admin_user_id);
CREATE INDEX IF NOT EXISTS idx_voice_sessions_consent_event_id
  ON public.voice_sessions (consent_event_id);

-- Keep updated_at accurate for trusted server-side voice-session updates.
DROP TRIGGER IF EXISTS set_karacter_voice_sessions_updated_at ON public.voice_sessions;
CREATE TRIGGER set_karacter_voice_sessions_updated_at
  BEFORE UPDATE ON public.voice_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_karacter_updated_at();

-- 6. Secure future objects created by the postgres migration owner.
-- Existing object grants above are unchanged; future migrations must grant
-- each required table/sequence/function privilege explicitly.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Intentionally not dropped: idx_admin_audit_logs_action. The advisor marks it
-- unused in its current observation window, which is not enough workload evidence.

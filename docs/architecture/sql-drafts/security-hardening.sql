-- Review-only SQL draft. Do not apply to the hosted project without approval.
-- Reconciles the current live schema's security/performance findings.

-- 1. has_role accepts an arbitrary user_id and is not referenced by application code
--    or current RLS policies. Remove Data API execution access.
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role)
  FROM PUBLIC, anon, authenticated, service_role;

-- 2. Consolidate duplicate permissive SELECT policies on profiles and cache
--    auth function results as statement-level init plans.
DROP POLICY IF EXISTS "Profile owners can read their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can inspect all profiles" ON public.profiles;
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
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id = messages.conversation_id
        AND conversation.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id = messages.conversation_id
        AND conversation.user_id = (SELECT auth.uid())
    )
  );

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

-- 3. Add indexes for foreign keys identified by Supabase's current advisors.
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin_user_id
  ON public.admin_audit_logs (admin_user_id);

CREATE INDEX IF NOT EXISTS idx_voice_sessions_consent_event_id_user_id
  ON public.voice_sessions (consent_event_id, user_id);

-- 4. Ensure voice session updated_at reflects server-side updates.
DROP TRIGGER IF EXISTS set_karacter_voice_sessions_updated_at ON public.voice_sessions;
CREATE TRIGGER set_karacter_voice_sessions_updated_at
  BEFORE UPDATE ON public.voice_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_karacter_updated_at();

-- Deliberately not included:
-- * The voice-session server-write policy change is kept as a separate pending
--   migration and needs integration testing before application.
-- * Do not drop idx_admin_audit_logs_action solely because it is currently unused;
--   review query workload first.
-- * MFA and leaked-password protection are Auth dashboard settings, not SQL.

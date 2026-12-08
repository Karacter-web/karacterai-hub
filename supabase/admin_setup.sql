-- ============================================================================
-- Karacter Hub: Admin Authorization & Audit Migration
-- External Supabase Instance
-- Primary Administrator: 4e6f2c54-eff3-445c-9739-5e3a240fece1
-- ============================================================================

-- 1. Create Role Enumeration (Idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
  END IF;
END $$;

-- 2. Dedicated User Roles Table
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL DEFAULT 'user',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_roles_user_role_unique UNIQUE (user_id, role)
);

-- Index for fast role lookups
CREATE INDEX IF NOT EXISTS idx_user_roles_lookup
  ON public.user_roles (user_id, role);

-- Attach standard updated_at trigger if present
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'set_karacter_updated_at') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE tgname = 'set_karacter_user_roles_updated_at'
    ) THEN
      CREATE TRIGGER set_karacter_user_roles_updated_at
        BEFORE UPDATE ON public.user_roles
        FOR EACH ROW EXECUTE FUNCTION public.set_karacter_updated_at();
    END IF;
  END IF;
END $$;

-- 3. Security Definer Role Verification Functions
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $
  SELECT (
    -- Direct invariant check for the sovereign primary admin
    auth.uid() = '4e6f2c54-eff3-445c-9739-5e3a240fece1'::uuid
    OR EXISTS (
      SELECT 1
      FROM public.user_roles
      WHERE user_id = auth.uid()
        AND role = 'admin'
    )
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    (_role = 'admin' AND _user_id = '4e6f2c54-eff3-445c-9739-5e3a240fece1'::uuid)
    OR EXISTS (
      SELECT 1
      FROM public.user_roles
      WHERE user_id = _user_id
        AND role = _role
    )
  );
$$;

-- No current application code or RLS policy uses this arbitrary-user role lookup.
-- Keep the function for controlled maintenance, but do not expose it through the Data API.
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated, service_role;

-- 4. Protection Trigger: Prevent Demoting or Deleting the Sovereign Primary Admin
CREATE OR REPLACE FUNCTION public.protect_primary_admin()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (TG_OP = 'DELETE' AND OLD.user_id = '4e6f2c54-eff3-445c-9739-5e3a240fece1'::uuid AND OLD.role = 'admin') THEN
    RAISE EXCEPTION 'Action refused: Cannot delete sovereign primary admin role.';
  END IF;

  IF (TG_OP = 'UPDATE' AND OLD.user_id = '4e6f2c54-eff3-445c-9739-5e3a240fece1'::uuid AND NEW.role <> 'admin') THEN
    RAISE EXCEPTION 'Action refused: Cannot demote sovereign primary admin.';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.protect_primary_admin() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_protect_primary_admin ON public.user_roles;
CREATE TRIGGER trg_protect_primary_admin
  BEFORE UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.protect_primary_admin();

-- 5. Seed Primary Administrator Role (Idempotent)
INSERT INTO public.user_roles (user_id, role)
VALUES ('4e6f2c54-eff3-445c-9739-5e3a240fece1'::uuid, 'admin')
ON CONFLICT (user_id, role) DO NOTHING;

-- 6. Row-Level Security on user_roles
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their own roles" ON public.user_roles;
CREATE POLICY "Users can read their own roles"
  ON public.user_roles FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id OR (select public.is_admin()));

DROP POLICY IF EXISTS "Only sovereign admins can insert roles" ON public.user_roles;
CREATE POLICY "Only sovereign admins can insert roles"
  ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK ((select public.is_admin()));

DROP POLICY IF EXISTS "Only sovereign admins can update roles" ON public.user_roles;
CREATE POLICY "Only sovereign admins can update roles"
  ON public.user_roles FOR UPDATE TO authenticated
  USING ((select public.is_admin()))
  WITH CHECK ((select public.is_admin()));

DROP POLICY IF EXISTS "Only sovereign admins can delete roles" ON public.user_roles;
CREATE POLICY "Only sovereign admins can delete roles"
  ON public.user_roles FOR DELETE TO authenticated
  USING ((select public.is_admin()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;

-- 7. Immutable Admin Audit Logs Table
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (length(action) BETWEEN 3 AND 100),
  target_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at
  ON public.admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin_user_id
  ON public.admin_audit_logs (admin_user_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action
  ON public.admin_audit_logs (action);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins can view audit logs"
  ON public.admin_audit_logs FOR SELECT TO authenticated
  USING ((select public.is_admin()));

DROP POLICY IF EXISTS "Admins can append to audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins can append to audit logs"
  ON public.admin_audit_logs FOR INSERT TO authenticated
  WITH CHECK ((select public.is_admin()) AND (select auth.uid()) = admin_user_id);

-- Explicitly disallow UPDATE and DELETE to keep audit logs immutable
GRANT SELECT, INSERT ON public.admin_audit_logs TO authenticated;
GRANT ALL ON public.admin_audit_logs TO service_role;

-- 8. Admin Oversight Policy on public.profiles
-- Allows administrators to view user profiles (display name, language preference, registration date)
DROP POLICY IF EXISTS "Profile owners can read their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can inspect all profiles" ON public.profiles;
CREATE POLICY "Users and admins can read profiles"
  ON public.profiles FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id OR (select public.is_admin()));

-- 9. Privacy-Preserving Admin Telemetry Function
-- Computes system aggregates without exposing private chat messages to the dashboard
CREATE OR REPLACE FUNCTION public.get_admin_system_metrics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _total_users bigint;
  _total_conversations bigint;
  _total_messages bigint;
  _language_distribution jsonb;
  _recent_24h_messages bigint;
BEGIN
  -- Strict permission guard inside function
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: requires administrator privileges';
  END IF;

  SELECT count(*) INTO _total_users FROM public.profiles;
  SELECT count(*) INTO _total_conversations FROM public.conversations;
  SELECT count(*) INTO _total_messages FROM public.messages;

  SELECT count(*) INTO _recent_24h_messages
  FROM public.messages
  WHERE created_at >= (now() - interval '24 hours');

  SELECT jsonb_object_agg(preferred_language, lang_count)
  INTO _language_distribution
  FROM (
    SELECT preferred_language, count(*) AS lang_count
    FROM public.profiles
    GROUP BY preferred_language
  ) sub;

  RETURN jsonb_build_object(
    'total_users', _total_users,
    'total_conversations', _total_conversations,
    'total_messages', _total_messages,
    'messages_24h', _recent_24h_messages,
    'language_distribution', COALESCE(_language_distribution, '{}'::jsonb),
    'generated_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_system_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_system_metrics() TO authenticated, service_role;

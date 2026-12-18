-- ============================================================================
-- Karacter Hub: Product Role and Audit Schema
-- Infrastructure ownership is managed by Supabase and is not an application role.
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

-- 3. Server/database-only role verification functions
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  );
$$;

-- No current application code or RLS policy uses this arbitrary-user role lookup.
-- Keep the function for controlled maintenance, but do not expose it through the Data API.
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated, service_role;

-- 4. Application role assignments are managed by the infrastructure owner
-- through Supabase Studio/SQL, never by browser-authenticated application clients.
-- Do not seed an application admin from a hard-coded Supabase owner identity.
DROP TRIGGER IF EXISTS trg_protect_primary_admin ON public.user_roles;
DROP FUNCTION IF EXISTS public.protect_primary_admin();

-- 5. Row-Level Security on user_roles
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their own roles" ON public.user_roles;
CREATE POLICY "Users can read their own roles"
  ON public.user_roles FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Only sovereign admins can insert roles" ON public.user_roles;
DROP POLICY IF EXISTS "Only sovereign admins can update roles" ON public.user_roles;
DROP POLICY IF EXISTS "Only sovereign admins can delete roles" ON public.user_roles;

REVOKE ALL ON public.user_roles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_roles TO authenticated;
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
DROP POLICY IF EXISTS "Admins can append to audit logs" ON public.admin_audit_logs;
REVOKE ALL ON public.admin_audit_logs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.admin_audit_logs TO service_role;

-- 7. Profiles remain private to their owning authenticated account.
DROP POLICY IF EXISTS "Profile owners can read their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can inspect all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users and admins can read profiles" ON public.profiles;
CREATE POLICY "Profile owners can read their own profile"
  ON public.profiles FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

-- 8. Retained database-only aggregate function (not exposed to application clients)
-- Computes system aggregates without exposing private chat messages to the dashboard
CREATE OR REPLACE FUNCTION public.get_admin_system_metrics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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

REVOKE ALL ON FUNCTION public.get_admin_system_metrics() FROM PUBLIC, anon, authenticated, service_role;

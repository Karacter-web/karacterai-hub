-- Database authorization regression tests.
-- Run with: npx supabase test db
BEGIN;

SELECT plan(23);

SELECT ok(
  to_regclass('public.user_roles') IS NOT NULL,
  'admin role table exists'
);
SELECT ok(
  to_regclass('public.admin_audit_logs') IS NOT NULL,
  'admin audit table exists'
);
SELECT ok(
  to_regclass('private.ai_rate_limit_policies') IS NOT NULL
  AND to_regclass('public.ai_rate_limit_buckets') IS NOT NULL
  AND to_regclass('public.ai_active_voice_sessions') IS NOT NULL,
  'private AI rate-limit tables exist'
);

SELECT ok(
  NOT has_function_privilege('authenticated', 'public.is_admin()', 'EXECUTE'),
  'application clients cannot call the retired admin role RPC'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.is_admin()', 'EXECUTE'),
  'anonymous users cannot call is_admin'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.has_role(uuid, public.app_role)', 'EXECUTE'),
  'authenticated users cannot query arbitrary users through has_role'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.has_role(uuid, public.app_role)', 'EXECUTE'),
  'anonymous users cannot query arbitrary users through has_role'
);
SELECT ok(
  NOT has_function_privilege('service_role', 'public.has_role(uuid, public.app_role)', 'EXECUTE'),
  'service role has no application need to call has_role'
);

SELECT ok(
  NOT has_function_privilege('authenticated', 'public.admin_list_vault_secrets()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.admin_create_vault_secret(text,text,text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.admin_update_vault_secret(uuid,text,text,text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.admin_delete_vault_secret(uuid)', 'EXECUTE'),
  'application clients cannot execute retained Vault administration RPCs'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.get_admin_system_metrics()', 'EXECUTE'),
  'application clients cannot execute retained admin metrics RPC'
);

SELECT ok(
  has_function_privilege('service_role', 'public.consume_ai_rate_limit(text,text,bigint)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.cleanup_ai_rate_limit_data()', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.acquire_ai_voice_session(text,text,integer)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.renew_ai_voice_session(text,text,integer)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.release_ai_voice_session(text,text)', 'EXECUTE'),
  'trusted server role can execute AI rate-limit and voice lease RPCs'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.consume_ai_rate_limit(text,text,bigint)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.consume_ai_rate_limit(text,text,bigint)', 'EXECUTE'),
  'browser roles cannot execute AI rate-limit RPCs'
);

SELECT ok(
  NOT has_table_privilege('anon', 'public.profiles', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.conversations', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.messages', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.user_roles', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.admin_audit_logs', 'SELECT'),
  'anonymous role has no public application table grants'
);
SELECT ok(
  has_table_privilege('authenticated', 'public.profiles', 'SELECT')
  AND has_table_privilege('authenticated', 'public.conversations', 'SELECT')
  AND has_table_privilege('authenticated', 'public.messages', 'SELECT')
  AND has_table_privilege('authenticated', 'public.user_roles', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.user_roles', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.user_roles', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.user_roles', 'DELETE')
  AND NOT has_table_privilege('authenticated', 'public.admin_audit_logs', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.admin_audit_logs', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.admin_audit_logs', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.admin_audit_logs', 'DELETE'),
  'authenticated role has user-data read grants but no role mutation or admin audit access'
);
SELECT ok(
  has_table_privilege('authenticated', 'public.voice_sessions', 'SELECT')
  AND has_table_privilege('authenticated', 'public.voice_sessions', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.voice_sessions', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.voice_sessions', 'DELETE'),
  'voice sessions remain client insert/read only'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname IN (
        'profiles', 'conversations', 'messages', 'user_roles',
        'admin_audit_logs', 'voice_consent_events', 'voice_sessions',
        'ai_rate_limit_buckets', 'ai_active_voice_sessions'
      )
      AND NOT c.relrowsecurity
  ),
  'RLS is enabled on every public application table'
);
SELECT is(
  (
    SELECT count(*)::integer
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND cmd = 'SELECT'
  ),
  1,
  'profiles has one consolidated SELECT policy'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE d.defaclrole = 'postgres'::regrole
      AND d.defaclnamespace = 'public'::regnamespace
      AND d.defaclobjtype = 'f'
      AND a.grantee IN (
        0,
        'anon'::regrole::oid,
        'authenticated'::regrole::oid,
        'service_role'::regrole::oid
      )
      AND a.privilege_type = 'EXECUTE'
  ),
  'future public functions do not receive browser/service execute grants by default'
);


SELECT ok(
  (
    SELECT bool_and(prosrc LIKE '%auth.uid()%' AND prosrc LIKE '%is_admin()%')
    FROM pg_proc
    WHERE oid IN (
      'public.admin_list_vault_secrets()'::regprocedure,
      'public.admin_create_vault_secret(text,text,text)'::regprocedure,
      'public.admin_update_vault_secret(uuid,text,text,text)'::regprocedure,
      'public.admin_delete_vault_secret(uuid)'::regprocedure
    )
  ),
  'every authenticated Vault RPC checks caller identity and administrator role'
);
SELECT ok(
  (
    SELECT prosrc LIKE '%is_admin()%'
    FROM pg_proc
    WHERE oid = 'public.get_admin_system_metrics()'::regprocedure
  ),
  'system metrics RPC checks administrator role internally'
);
SELECT ok(
  (
    SELECT bool_and(proconfig @> ARRAY['search_path=""'])
    FROM pg_proc
    WHERE oid IN (
      'public.is_admin()'::regprocedure,
      'public.get_admin_system_metrics()'::regprocedure,
      'public.admin_list_vault_secrets()'::regprocedure,
      'public.admin_create_vault_secret(text,text,text)'::regprocedure,
      'public.admin_update_vault_secret(uuid,text,text,text)'::regprocedure,
      'public.admin_delete_vault_secret(uuid)'::regprocedure
    )
  ),
  'administrator SECURITY DEFINER functions pin an empty search path'
);
SELECT ok(
  NOT has_table_privilege('anon', 'private.ai_rate_limit_policies', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'private.ai_rate_limit_policies', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.ai_rate_limit_buckets', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.ai_rate_limit_buckets', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.ai_active_voice_sessions', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.ai_active_voice_sessions', 'SELECT'),
  'browser roles cannot query private rate-limit tables directly'
);
SELECT ok(
  NOT has_schema_privilege('anon', 'private', 'USAGE')
  AND NOT has_schema_privilege('authenticated', 'private', 'USAGE'),
  'private schema is not exposed to browser roles'
);

SELECT ok(
  NOT has_function_privilege('authenticated', 'public.is_admin()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.has_role(uuid,public.app_role)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.is_admin()', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.has_role(uuid,public.app_role)', 'EXECUTE'),
  'application JWT roles cannot call product role-inspection functions'
);
SELECT ok(
  to_regprocedure('public.protect_primary_admin()') IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.user_roles'::regclass
      AND tgname = 'trg_protect_primary_admin'
      AND NOT tgisinternal
  ),
  'Supabase infrastructure ownership is not encoded as a protected application admin identity'
);
SELECT ok(
  NOT (
    SELECT pg_get_functiondef('public.is_admin()'::regprocedure) LIKE '%4e6f2c54-eff3-445c-9739-5e3a240fece1%'
  )
  AND NOT (
    SELECT pg_get_functiondef('public.has_role(uuid,public.app_role)'::regprocedure) LIKE '%4e6f2c54-eff3-445c-9739-5e3a240fece1%'
  ),
  'application role checks contain no hard-coded infrastructure-owner identity'
);
SELECT ok(
  (SELECT array_agg(e.enumlabel ORDER BY e.enumsortorder)
   FROM pg_type t
   JOIN pg_enum e ON e.enumtypid = t.oid
   JOIN pg_namespace n ON n.oid = t.typnamespace
   WHERE n.nspname = 'public' AND t.typname = 'app_role')
  = ARRAY['admin', 'moderator', 'user']::text[],
  'application role enum remains admin, moderator and user only'
);

SELECT * FROM finish();
ROLLBACK;

-- Destructive cleanup draft for the retired opaque BFF session store.
-- The application now uses native Supabase SSR sessions and has no runtime
-- references to this table or either refresh-lock RPC.
-- Production inspection on 2026-12-15 found zero rows and no external
-- dependencies beyond these two functions. Recheck before applying.
--
-- Generate the migration filename with:
--   npx supabase migration new drop_legacy_opaque_auth_sessions
-- Do not run until the owner explicitly approves removal from production.

DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM public.karacterhub_auth_sessions) THEN
    RAISE EXCEPTION
      'Refusing to drop karacterhub_auth_sessions: rows were added after the last inspection.';
  END IF;
END;
$guard$;

DROP FUNCTION IF EXISTS public.karacterhub_claim_auth_session_refresh(text, integer);
DROP FUNCTION IF EXISTS public.karacterhub_release_auth_session_refresh(text, uuid);
DROP TABLE IF EXISTS public.karacterhub_auth_sessions;

-- Move AI runtime coordination tables while retaining server-only access.
ALTER TABLE private.ai_active_voice_sessions SET SCHEMA public;
ALTER TABLE private.ai_rate_limit_buckets SET SCHEMA public;
ALTER TABLE public.ai_active_voice_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_rate_limit_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ai_active_voice_sessions, public.ai_rate_limit_buckets
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.consume_ai_rate_limit(
  p_policy_key text,
  p_subject_hash text,
  p_cost bigint DEFAULT 1
)
RETURNS TABLE (
  allowed boolean,
  used_units bigint,
  max_units bigint,
  remaining_units bigint,
  retry_after_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_policy private.ai_rate_limit_policies%ROWTYPE;
  v_window_start timestamptz;
  v_used bigint;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF p_policy_key IS NULL OR length(btrim(p_policy_key)) = 0 THEN
    RAISE EXCEPTION 'Invalid policy key';
  END IF;
  IF p_subject_hash IS NULL OR length(p_subject_hash) < 16 OR length(p_subject_hash) > 128 THEN
    RAISE EXCEPTION 'Invalid subject hash';
  END IF;
  IF p_cost IS NULL OR p_cost < 1 THEN
    RAISE EXCEPTION 'Cost must be positive';
  END IF;

  SELECT * INTO v_policy
  FROM private.ai_rate_limit_policies
  WHERE policy_key = p_policy_key;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown AI rate-limit policy';
  END IF;

  IF NOT v_policy.enabled OR v_policy.max_units IS NULL THEN
    RETURN QUERY SELECT true, 0::bigint, v_policy.max_units, NULL::bigint, 0;
    RETURN;
  END IF;

  v_window_start := to_timestamp(
    floor(extract(epoch FROM v_now) / v_policy.window_seconds) * v_policy.window_seconds
  );

  INSERT INTO public.ai_rate_limit_buckets AS existing
    (policy_key, subject_hash, window_start, used_units, updated_at)
  VALUES (
    p_policy_key,
    p_subject_hash,
    v_window_start,
    least(p_cost, v_policy.max_units + 1),
    v_now
  )
  ON CONFLICT (policy_key, subject_hash, window_start)
  DO UPDATE SET
    used_units = least(existing.used_units + EXCLUDED.used_units, v_policy.max_units + 1),
    updated_at = v_now
  RETURNING existing.used_units INTO v_used;

  RETURN QUERY SELECT
    v_used <= v_policy.max_units,
    v_used,
    v_policy.max_units,
    greatest(v_policy.max_units - v_used, 0),
    greatest(
      0,
      ceil(extract(epoch FROM (
        v_window_start + make_interval(secs => v_policy.window_seconds) - v_now
      )))::integer
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.cleanup_ai_rate_limit_data()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_deleted bigint;
BEGIN
  DELETE FROM public.ai_rate_limit_buckets
  WHERE window_start < clock_timestamp() - interval '8 days';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  DELETE FROM public.ai_active_voice_sessions
  WHERE expires_at < clock_timestamp();

  RETURN v_deleted;
END;
$function$;

CREATE OR REPLACE FUNCTION public.acquire_ai_voice_session(
  p_user_hash text,
  p_session_hash text,
  p_lease_seconds integer DEFAULT 900
)
RETURNS TABLE(acquired boolean, lease_expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_expiry timestamptz;
BEGIN
  IF p_user_hash IS NULL OR length(p_user_hash) NOT BETWEEN 16 AND 128
     OR p_session_hash IS NULL OR length(p_session_hash) NOT BETWEEN 16 AND 128 THEN
    RAISE EXCEPTION 'Invalid voice session identifiers';
  END IF;
  IF p_lease_seconds IS NULL OR p_lease_seconds NOT BETWEEN 60 AND 3600 THEN
    RAISE EXCEPTION 'Lease must be between 60 and 3600 seconds';
  END IF;

  v_expiry := clock_timestamp() + make_interval(secs => p_lease_seconds);

  RETURN QUERY
  WITH acquired_row AS (
    INSERT INTO public.ai_active_voice_sessions AS existing
      (user_hash, session_hash, acquired_at, expires_at)
    VALUES (p_user_hash, p_session_hash, clock_timestamp(), v_expiry)
    ON CONFLICT (user_hash) DO UPDATE
      SET session_hash = EXCLUDED.session_hash,
          acquired_at = clock_timestamp(),
          expires_at = EXCLUDED.expires_at
      WHERE existing.expires_at <= clock_timestamp()
         OR existing.session_hash = EXCLUDED.session_hash
    RETURNING existing.expires_at
  )
  SELECT EXISTS (SELECT 1 FROM acquired_row),
         (SELECT acquired_row.expires_at FROM acquired_row);
END;
$function$;

CREATE OR REPLACE FUNCTION public.renew_ai_voice_session(
  p_user_hash text,
  p_session_hash text,
  p_lease_seconds integer DEFAULT 900
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_updated integer;
BEGIN
  IF p_user_hash IS NULL OR length(p_user_hash) NOT BETWEEN 16 AND 128
     OR p_session_hash IS NULL OR length(p_session_hash) NOT BETWEEN 16 AND 128 THEN
    RAISE EXCEPTION 'Invalid voice session identifiers';
  END IF;
  IF p_lease_seconds IS NULL OR p_lease_seconds NOT BETWEEN 60 AND 3600 THEN
    RAISE EXCEPTION 'Lease must be between 60 and 3600 seconds';
  END IF;

  UPDATE public.ai_active_voice_sessions
  SET expires_at = clock_timestamp() + make_interval(secs => p_lease_seconds)
  WHERE user_hash = p_user_hash
    AND session_hash = p_session_hash
    AND expires_at > clock_timestamp();

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.release_ai_voice_session(
  p_user_hash text,
  p_session_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_deleted integer;
BEGIN
  IF p_user_hash IS NULL OR length(p_user_hash) NOT BETWEEN 16 AND 128
     OR p_session_hash IS NULL OR length(p_session_hash) NOT BETWEEN 16 AND 128 THEN
    RAISE EXCEPTION 'Invalid voice session identifiers';
  END IF;

  DELETE FROM public.ai_active_voice_sessions
  WHERE user_hash = p_user_hash
    AND session_hash = p_session_hash;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted = 1;
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_ai_rate_limit(text, text, bigint)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cleanup_ai_rate_limit_data()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.acquire_ai_voice_session(text, text, integer)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.renew_ai_voice_session(text, text, integer)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_ai_voice_session(text, text)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.consume_ai_rate_limit(text, text, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_ai_rate_limit_data() TO service_role;
GRANT EXECUTE ON FUNCTION public.acquire_ai_voice_session(text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.renew_ai_voice_session(text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_ai_voice_session(text, text) TO service_role;

COMMENT ON TABLE public.ai_active_voice_sessions IS
  'Internal Karacter Hub voice-session leases. Public schema placement does not grant browser access; use server-only RPCs.';
COMMENT ON TABLE public.ai_rate_limit_buckets IS
  'Internal Karacter Hub rate-limit counters keyed by HMAC subject hashes. Public schema placement does not grant browser access; use server-only RPCs.';

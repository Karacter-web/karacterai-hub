-- Review-only reconciliation draft for the live Vault function definitions.
-- Do not apply to the hosted project without explicit approval.
-- These definitions match the currently inspected live functions and preserve
-- the auth.uid() + is_admin() authorization guard used by the BFF Admin Secrets API.

CREATE OR REPLACE FUNCTION public.admin_create_vault_secret(
  p_name text,
  p_secret text,
  p_description text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Administrator access is required.' USING errcode = '42501';
  END IF;
  IF p_name IS NULL OR length(btrim(p_name)) = 0 OR length(p_name) > 100 THEN
    RAISE EXCEPTION 'Secret name must contain 1 to 100 characters.' USING errcode = '22023';
  END IF;
  IF p_secret IS NULL OR length(p_secret) = 0 OR length(p_secret) > 8192 THEN
    RAISE EXCEPTION 'Secret value must contain 1 to 8192 characters.' USING errcode = '22023';
  END IF;
  IF p_description IS NOT NULL AND length(p_description) > 500 THEN
    RAISE EXCEPTION 'Secret description must not exceed 500 characters.' USING errcode = '22023';
  END IF;

  v_id := vault.create_secret(p_secret, btrim(p_name), coalesce(btrim(p_description), ''), null);
  INSERT INTO public.admin_audit_logs(admin_user_id, action, target_id, details)
  VALUES (
    auth.uid(),
    'vault.secret.created',
    v_id::text,
    jsonb_build_object('name', btrim(p_name), 'description', coalesce(btrim(p_description), ''))
  );
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_delete_vault_secret(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_name text;
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Administrator access is required.' USING errcode = '42501';
  END IF;

  SELECT s.name INTO v_name FROM vault.secrets AS s WHERE s.id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Secret not found.' USING errcode = 'P0002';
  END IF;

  DELETE FROM vault.secrets WHERE id = p_id;
  INSERT INTO public.admin_audit_logs(admin_user_id, action, target_id, details)
  VALUES (auth.uid(), 'vault.secret.deleted', p_id::text, jsonb_build_object('name', v_name));
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_vault_secrets()
RETURNS TABLE(
  id uuid,
  name text,
  description text,
  created_at timestamp with time zone,
  updated_at timestamp with time zone
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Administrator access is required.' USING errcode = '42501';
  END IF;

  RETURN QUERY
  SELECT s.id, s.name, s.description, s.created_at, s.updated_at
  FROM vault.secrets AS s
  ORDER BY s.created_at DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_update_vault_secret(
  p_id uuid,
  p_name text,
  p_secret text,
  p_description text DEFAULT NULL::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Administrator access is required.' USING errcode = '42501';
  END IF;
  IF p_id IS NULL OR NOT EXISTS (SELECT 1 FROM vault.secrets WHERE id = p_id) THEN
    RAISE EXCEPTION 'Secret not found.' USING errcode = 'P0002';
  END IF;
  IF p_name IS NULL OR length(btrim(p_name)) = 0 OR length(p_name) > 100 THEN
    RAISE EXCEPTION 'Secret name must contain 1 to 100 characters.' USING errcode = '22023';
  END IF;
  IF p_secret IS NULL OR length(p_secret) = 0 OR length(p_secret) > 8192 THEN
    RAISE EXCEPTION 'Secret value must contain 1 to 8192 characters.' USING errcode = '22023';
  END IF;
  IF p_description IS NOT NULL AND length(p_description) > 500 THEN
    RAISE EXCEPTION 'Secret description must not exceed 500 characters.' USING errcode = '22023';
  END IF;

  PERFORM vault.update_secret(p_id, p_secret, btrim(p_name), coalesce(btrim(p_description), ''), null);
  INSERT INTO public.admin_audit_logs(admin_user_id, action, target_id, details)
  VALUES (
    auth.uid(),
    'vault.secret.rotated',
    p_id::text,
    jsonb_build_object('name', btrim(p_name), 'description', coalesce(btrim(p_description), ''))
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_create_vault_secret(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_delete_vault_secret(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_list_vault_secrets() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_vault_secret(uuid, text, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_create_vault_secret(text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_vault_secret(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_vault_secrets() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_vault_secret(uuid, text, text, text) TO authenticated, service_role;

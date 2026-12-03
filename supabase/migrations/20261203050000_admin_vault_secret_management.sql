DO $$
BEGIN
  IF to_regprocedure('vault.create_secret(text,text,text)') IS NULL
     OR to_regclass('vault.secrets') IS NULL THEN
    RAISE EXCEPTION 'Supabase Vault must be enabled before applying this migration';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_vault_secrets()
RETURNS TABLE (
  id uuid,
  name text,
  description text,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Administrator access is required';
  END IF;

  RETURN QUERY
  SELECT vault_secret.id, vault_secret.name, vault_secret.description,
         vault_secret.created_at, vault_secret.updated_at
  FROM vault.secrets AS vault_secret
  ORDER BY vault_secret.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_vault_secrets() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_vault_secrets() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_create_vault_secret(
  p_name text,
  p_secret text,
  p_description text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Administrator access is required';
  END IF;

  IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 100
     OR p_secret IS NULL OR length(p_secret) NOT BETWEEN 1 AND 8192
     OR (p_description IS NOT NULL AND length(p_description) > 500) THEN
    RAISE EXCEPTION 'Invalid Vault secret input';
  END IF;

  RETURN vault.create_secret(p_secret, btrim(p_name), COALESCE(p_description, ''));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_vault_secret(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_vault_secret(text, text, text) TO authenticated;

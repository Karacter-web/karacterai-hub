-- Server-only Vault management for the Karacter Hub Admin Panel.
-- The application API authenticates the administrator, then calls these RPCs
-- with a server-only Supabase service-role client. Audit records are written by
-- the authenticated application API, never with secret values in the payload.
-- Never grant these functions to anon/authenticated or expose decrypted_secrets.

DO $$
BEGIN
  IF to_regprocedure('vault.create_secret(text,text,text,uuid)') IS NULL
     OR to_regprocedure('vault.update_secret(uuid,text,text,text,uuid)') IS NULL
     OR to_regclass('vault.secrets') IS NULL THEN
    RAISE EXCEPTION 'Required Supabase Vault objects are not available';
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
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.id, s.name, s.description, s.created_at, s.updated_at
  FROM vault.secrets AS s
  ORDER BY s.created_at DESC;
$$;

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
  IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 100
     OR p_secret IS NULL OR length(p_secret) NOT BETWEEN 1 AND 8192
     OR (p_description IS NOT NULL AND length(p_description) > 500) THEN
    RAISE EXCEPTION 'Invalid Vault secret input';
  END IF;

  RETURN vault.create_secret(p_secret, btrim(p_name), COALESCE(p_description, ''), NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_vault_secret(
  p_id uuid,
  p_name text,
  p_secret text,
  p_description text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_id IS NULL OR p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 100
     OR p_secret IS NULL OR length(p_secret) NOT BETWEEN 1 AND 8192
     OR (p_description IS NOT NULL AND length(p_description) > 500) THEN
    RAISE EXCEPTION 'Invalid Vault secret input';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE id = p_id) THEN
    RAISE EXCEPTION 'Vault secret not found';
  END IF;

  PERFORM vault.update_secret(p_id, p_secret, btrim(p_name), COALESCE(p_description, ''), NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_vault_secret(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'A Vault secret ID is required';
  END IF;

  DELETE FROM vault.secrets WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vault secret not found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_vault_secrets() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_create_vault_secret(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_vault_secret(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_delete_vault_secret(uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_list_vault_secrets() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_create_vault_secret(text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_vault_secret(uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_vault_secret(uuid) TO service_role;

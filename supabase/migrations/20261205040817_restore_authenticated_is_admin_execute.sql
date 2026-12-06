-- Restore the intended permission for authenticated users to check their own admin role.
-- is_admin() derives identity from auth.uid(); it does not accept a caller-supplied user ID.
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

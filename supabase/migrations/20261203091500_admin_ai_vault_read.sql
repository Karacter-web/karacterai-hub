-- Private Credential Manager read path. This RPC returns plaintext only to
-- the server-side service-role client. It is not callable by browser roles.
create or replace function public.admin_ai_get_vault_secret(p_secret_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_secret text;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Credential Manager service identity required.' using errcode = '42501';
  end if;

  select ds.decrypted_secret
    into v_secret
    from vault.decrypted_secrets as ds
    where ds.id = p_secret_id;

  if v_secret is null then
    raise exception 'Vault secret not found.' using errcode = 'P0002';
  end if;
  return v_secret;
end;
$function$;

revoke all on function public.admin_ai_get_vault_secret(uuid) from public, anon, authenticated;
grant execute on function public.admin_ai_get_vault_secret(uuid) to service_role;

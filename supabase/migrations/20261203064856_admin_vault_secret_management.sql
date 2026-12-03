-- Admin-only, metadata-limited RPCs for Supabase Vault.
-- Secret values are never returned to the browser. These functions are callable
-- only by authenticated administrators and write metadata-only audit events.

create or replace function public.admin_list_vault_secrets()
returns table (
  id uuid,
  name text,
  description text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or public.is_admin() is distinct from true then
    raise exception 'Administrator access is required.' using errcode = '42501';
  end if;

  return query
    select s.id, s.name, s.description, s.created_at, s.updated_at
    from vault.secrets as s
    order by s.created_at desc;
end;
$function$;

create or replace function public.admin_create_vault_secret(
  p_name text,
  p_secret text,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
begin
  if auth.uid() is null or public.is_admin() is distinct from true then
    raise exception 'Administrator access is required.' using errcode = '42501';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 or length(p_name) > 100 then
    raise exception 'Secret name must contain 1 to 100 characters.' using errcode = '22023';
  end if;
  if p_secret is null or length(p_secret) = 0 or length(p_secret) > 8192 then
    raise exception 'Secret value must contain 1 to 8192 characters.' using errcode = '22023';
  end if;
  if p_description is not null and length(p_description) > 500 then
    raise exception 'Secret description must not exceed 500 characters.' using errcode = '22023';
  end if;

  v_id := vault.create_secret(p_secret, btrim(p_name), coalesce(btrim(p_description), ''), null);

  insert into public.admin_audit_logs (admin_user_id, action, target_id, details)
  values (auth.uid(), 'vault.secret.created', v_id::text,
    jsonb_build_object('name', btrim(p_name), 'description', coalesce(btrim(p_description), '')));

  return v_id;
end;
$function$;

create or replace function public.admin_update_vault_secret(
  p_id uuid,
  p_name text,
  p_secret text,
  p_description text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or public.is_admin() is distinct from true then
    raise exception 'Administrator access is required.' using errcode = '42501';
  end if;
  if p_id is null or not exists (select 1 from vault.secrets where id = p_id) then
    raise exception 'Secret not found.' using errcode = 'P0002';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 or length(p_name) > 100 then
    raise exception 'Secret name must contain 1 to 100 characters.' using errcode = '22023';
  end if;
  if p_secret is null or length(p_secret) = 0 or length(p_secret) > 8192 then
    raise exception 'Secret value must contain 1 to 8192 characters.' using errcode = '22023';
  end if;
  if p_description is not null and length(p_description) > 500 then
    raise exception 'Secret description must not exceed 500 characters.' using errcode = '22023';
  end if;

  perform vault.update_secret(p_id, p_secret, btrim(p_name), coalesce(btrim(p_description), ''), null);

  insert into public.admin_audit_logs (admin_user_id, action, target_id, details)
  values (auth.uid(), 'vault.secret.rotated', p_id::text,
    jsonb_build_object('name', btrim(p_name), 'description', coalesce(btrim(p_description), '')));
end;
$function$;

create or replace function public.admin_delete_vault_secret(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_name text;
begin
  if auth.uid() is null or public.is_admin() is distinct from true then
    raise exception 'Administrator access is required.' using errcode = '42501';
  end if;

  select s.name into v_name from vault.secrets as s where s.id = p_id;
  if not found then
    raise exception 'Secret not found.' using errcode = 'P0002';
  end if;

  delete from vault.secrets where id = p_id;

  insert into public.admin_audit_logs (admin_user_id, action, target_id, details)
  values (auth.uid(), 'vault.secret.deleted', p_id::text,
    jsonb_build_object('name', v_name));
end;
$function$;

revoke all on function public.admin_list_vault_secrets() from public, anon;
revoke all on function public.admin_create_vault_secret(text, text, text) from public, anon;
revoke all on function public.admin_update_vault_secret(uuid, text, text, text) from public, anon;
revoke all on function public.admin_delete_vault_secret(uuid) from public, anon;

grant execute on function public.admin_list_vault_secrets() to authenticated;
grant execute on function public.admin_create_vault_secret(text, text, text) to authenticated;
grant execute on function public.admin_update_vault_secret(uuid, text, text, text) to authenticated;
grant execute on function public.admin_delete_vault_secret(uuid) to authenticated;

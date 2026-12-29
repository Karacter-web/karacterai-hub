create schema if not exists integrations;
revoke all on schema integrations from public, anon, authenticated;
grant usage on schema integrations to service_role;

create table if not exists integrations.user_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider = 'github'),
  external_account_id text not null,
  external_login text not null,
  avatar_url text,
  scopes text[] not null default '{}',
  secret_id uuid not null,
  token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  status text not null default 'connected' check (status in ('connected','revoked')),
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);
alter table integrations.user_connections enable row level security;
revoke all on table integrations.user_connections from public, anon, authenticated;
grant select, insert, update, delete on table integrations.user_connections to service_role;

create or replace function public.integration_store_github_connection(
  p_user_id uuid, p_account_id text, p_login text, p_avatar_url text,
  p_scopes text[], p_token_payload jsonb, p_token_expires_at timestamptz,
  p_refresh_token_expires_at timestamptz
) returns void
language plpgsql security definer set search_path = ''
as $function$
declare v_secret_id uuid; v_name text;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  if p_user_id is null or p_account_id is null or p_login is null or p_token_payload is null then
    raise exception 'Required GitHub connection details are missing.' using errcode = '22023';
  end if;
  v_name := 'github-user-' || p_user_id::text;
  select secret_id into v_secret_id from integrations.user_connections
    where user_id = p_user_id and provider = 'github' for update;
  if v_secret_id is null then
    v_secret_id := vault.create_secret(p_token_payload::text, v_name, 'User-authorized GitHub App token for Karacter Hub', null);
  else
    perform vault.update_secret(v_secret_id, p_token_payload::text, v_name, 'User-authorized GitHub App token for Karacter Hub', null);
  end if;
  insert into integrations.user_connections (
    user_id, provider, external_account_id, external_login, avatar_url,
    scopes, secret_id, token_expires_at, refresh_token_expires_at, status, connected_at, updated_at
  ) values (
    p_user_id, 'github', p_account_id, p_login, p_avatar_url, coalesce(p_scopes, '{}'),
    v_secret_id, p_token_expires_at, p_refresh_token_expires_at, 'connected', now(), now()
  )
  on conflict (user_id, provider) do update set
    external_account_id = excluded.external_account_id,
    external_login = excluded.external_login,
    avatar_url = excluded.avatar_url,
    scopes = excluded.scopes,
    secret_id = excluded.secret_id,
    token_expires_at = excluded.token_expires_at,
    refresh_token_expires_at = excluded.refresh_token_expires_at,
    status = 'connected', connected_at = now(), updated_at = now();
end;
$function$;

create or replace function public.integration_get_github_token(p_user_id uuid)
returns text language plpgsql security definer set search_path = ''
as $function$
declare v_token text;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  select ds.decrypted_secret into v_token
  from integrations.user_connections c
  join vault.decrypted_secrets ds on ds.id = c.secret_id
  where c.user_id = p_user_id and c.provider = 'github' and c.status = 'connected';
  return v_token;
end;
$function$;

create or replace function public.integration_get_github_connection(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_connection jsonb;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'connected', true, 'provider', c.provider, 'account_id', c.external_account_id,
    'login', c.external_login, 'avatar_url', c.avatar_url, 'scopes', c.scopes,
    'connected_at', c.connected_at, 'token_expires_at', c.token_expires_at, 'status', c.status
  ) into v_connection
  from integrations.user_connections c
  where c.user_id = p_user_id and c.provider = 'github' and c.status = 'connected';
  return coalesce(v_connection, jsonb_build_object('connected', false));
end;
$function$;

create or replace function public.integration_delete_github_connection(p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_secret_id uuid;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  select secret_id into v_secret_id from integrations.user_connections
    where user_id = p_user_id and provider = 'github' for update;
  delete from integrations.user_connections where user_id = p_user_id and provider = 'github';
  if v_secret_id is not null then delete from vault.secrets where id = v_secret_id; end if;
end;
$function$;

revoke all on function public.integration_store_github_connection(uuid,text,text,text,text[],jsonb,timestamptz,timestamptz) from public, anon, authenticated;
revoke all on function public.integration_get_github_token(uuid) from public, anon, authenticated;
revoke all on function public.integration_get_github_connection(uuid) from public, anon, authenticated;
revoke all on function public.integration_delete_github_connection(uuid) from public, anon, authenticated;
grant execute on function public.integration_store_github_connection(uuid,text,text,text,text[],jsonb,timestamptz,timestamptz) to service_role;
grant execute on function public.integration_get_github_token(uuid) to service_role;
grant execute on function public.integration_get_github_connection(uuid) to service_role;
grant execute on function public.integration_delete_github_connection(uuid) to service_role;

-- Generalize the existing user-owned integration registry without changing
-- the existing GitHub connection records or repository grants.
alter table integrations.user_connections
  drop constraint if exists user_connections_provider_check;

alter table integrations.user_connections
  add constraint user_connections_provider_check
  check (provider in ('github', 'openai', 'vercel', 'supabase', 'apify', 'firecrawl', 'clerk', 'resend'));

alter table integrations.user_connections
  alter column external_account_id drop not null,
  alter column external_login drop not null,
  add column if not exists credential_type text not null default 'oauth2'
    check (credential_type in ('oauth2', 'api_key')),
  add column if not exists metadata jsonb not null default '{}'::jsonb;

create table if not exists integrations.provider_resource_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('vercel', 'supabase', 'apify', 'firecrawl', 'clerk', 'resend')),
  resource_id text not null,
  resource_name text not null,
  capabilities text[] not null default '{}',
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, provider, resource_id)
);
alter table integrations.provider_resource_grants enable row level security;
revoke all on table integrations.provider_resource_grants from public, anon, authenticated;
grant select, insert, update, delete on table integrations.provider_resource_grants to service_role;

create or replace function public.integration_store_provider_connection(
  p_user_id uuid,
  p_provider text,
  p_credential_type text,
  p_external_account_id text,
  p_external_login text,
  p_avatar_url text,
  p_scopes text[],
  p_secret_payload jsonb,
  p_token_expires_at timestamptz,
  p_refresh_token_expires_at timestamptz,
  p_metadata jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = ''
as $function$
declare
  v_secret_id uuid;
  v_name text;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  if p_user_id is null
    or p_provider is null
    or p_provider not in ('github', 'openai', 'vercel', 'supabase', 'apify', 'firecrawl', 'clerk', 'resend')
    or p_credential_type not in ('oauth2', 'api_key')
    or p_secret_payload is null then
    raise exception 'Required provider connection details are invalid.' using errcode = '22023';
  end if;

  v_name := p_provider || '-user-' || p_user_id::text;
  select secret_id into v_secret_id
  from integrations.user_connections
  where user_id = p_user_id and provider = p_provider
  for update;

  if v_secret_id is null then
    v_secret_id := vault.create_secret(
      p_secret_payload::text, v_name,
      'User-authorized ' || p_provider || ' credential for Karacter Hub', null
    );
  else
    perform vault.update_secret(
      v_secret_id, p_secret_payload::text, v_name,
      'User-authorized ' || p_provider || ' credential for Karacter Hub', null
    );
  end if;

  insert into integrations.user_connections (
    user_id, provider, external_account_id, external_login, avatar_url,
    scopes, secret_id, token_expires_at, refresh_token_expires_at,
    credential_type, metadata, status, connected_at, updated_at
  ) values (
    p_user_id, p_provider, p_external_account_id, p_external_login, p_avatar_url,
    coalesce(p_scopes, '{}'), v_secret_id, p_token_expires_at,
    p_refresh_token_expires_at, p_credential_type, coalesce(p_metadata, '{}'::jsonb),
    'connected', now(), now()
  )
  on conflict (user_id, provider) do update set
    external_account_id = excluded.external_account_id,
    external_login = excluded.external_login,
    avatar_url = excluded.avatar_url,
    scopes = excluded.scopes,
    secret_id = excluded.secret_id,
    token_expires_at = excluded.token_expires_at,
    refresh_token_expires_at = excluded.refresh_token_expires_at,
    credential_type = excluded.credential_type,
    metadata = excluded.metadata,
    status = 'connected',
    connected_at = now(),
    updated_at = now();
end;
$function$;

create or replace function public.integration_get_provider_connection(
  p_user_id uuid, p_provider text
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_connection jsonb;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'connected', true,
    'provider', c.provider,
    'credential_type', c.credential_type,
    'account_id', c.external_account_id,
    'login', c.external_login,
    'avatar_url', c.avatar_url,
    'scopes', c.scopes,
    'connected_at', c.connected_at,
    'token_expires_at', c.token_expires_at,
    'status', c.status,
    'metadata', c.metadata
  ) into v_connection
  from integrations.user_connections c
  where c.user_id = p_user_id and c.provider = p_provider and c.status = 'connected';
  return coalesce(v_connection, jsonb_build_object('connected', false, 'provider', p_provider));
end;
$function$;

create or replace function public.integration_get_provider_secret(
  p_user_id uuid, p_provider text
) returns text
language plpgsql security definer set search_path = ''
as $function$
declare v_secret text;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  select ds.decrypted_secret into v_secret
  from integrations.user_connections c
  join vault.decrypted_secrets ds on ds.id = c.secret_id
  where c.user_id = p_user_id and c.provider = p_provider and c.status = 'connected';
  return v_secret;
end;
$function$;

create or replace function public.integration_delete_provider_connection(
  p_user_id uuid, p_provider text
) returns void
language plpgsql security definer set search_path = ''
as $function$
declare v_secret_id uuid;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  select secret_id into v_secret_id
  from integrations.user_connections
  where user_id = p_user_id and provider = p_provider
  for update;
  delete from integrations.user_connections
  where user_id = p_user_id and provider = p_provider;
  if v_secret_id is not null then
    delete from vault.secrets where id = v_secret_id;
  end if;
  delete from integrations.provider_resource_grants
  where user_id = p_user_id and provider = p_provider;
end;
$function$;

revoke all on function public.integration_store_provider_connection(uuid,text,text,text,text,text,text[],jsonb,timestamptz,timestamptz,jsonb) from public, anon, authenticated;
revoke all on function public.integration_get_provider_connection(uuid,text) from public, anon, authenticated;
revoke all on function public.integration_get_provider_secret(uuid,text) from public, anon, authenticated;
revoke all on function public.integration_delete_provider_connection(uuid,text) from public, anon, authenticated;
grant execute on function public.integration_store_provider_connection(uuid,text,text,text,text,text,text[],jsonb,timestamptz,timestamptz,jsonb) to service_role;
grant execute on function public.integration_get_provider_connection(uuid,text) to service_role;
grant execute on function public.integration_get_provider_secret(uuid,text) to service_role;
grant execute on function public.integration_delete_provider_connection(uuid,text) to service_role;

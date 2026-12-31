-- Additive, service-role-only provider permission gateway.
-- This migration does not modify or delete existing provider connections or grants.

create table if not exists integrations.provider_action_audit (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('apify', 'firecrawl', 'clerk', 'resend')),
  resource_id text not null,
  capability text not null,
  status text not null check (status in ('started', 'succeeded', 'failed')),
  error_code text,
  created_at timestamptz not null default now()
);

create index if not exists provider_action_audit_user_created_idx
  on integrations.provider_action_audit (user_id, created_at desc);
create index if not exists provider_action_audit_request_idx
  on integrations.provider_action_audit (request_id);

alter table integrations.provider_action_audit enable row level security;
revoke all on table integrations.provider_action_audit from public, anon, authenticated;
grant select, insert on table integrations.provider_action_audit to service_role;

create or replace function public.integration_list_provider_resource_grants(
  p_user_id uuid,
  p_provider text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  if p_user_id is null or p_provider not in ('apify', 'firecrawl', 'clerk', 'resend') then
    raise exception 'Provider grant lookup arguments are invalid.' using errcode = '22023';
  end if;

  select coalesce(
    jsonb_agg(jsonb_build_object(
      'resource_id', g.resource_id,
      'resource_name', g.resource_name,
      'capabilities', g.capabilities,
      'enabled', g.enabled
    ) order by g.resource_name),
    '[]'::jsonb
  )
  into v_result
  from integrations.provider_resource_grants g
  where g.user_id = p_user_id and g.provider = p_provider;

  return v_result;
end;
$function$;

create or replace function public.integration_save_provider_resource_grants(
  p_user_id uuid,
  p_provider text,
  p_grants jsonb
) returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_grant jsonb;
  v_resource_id text;
  v_resource_name text;
  v_enabled boolean;
  v_capabilities text[];
  v_count integer := 0;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  if p_user_id is null
    or p_provider is null
    or p_provider not in ('apify', 'firecrawl', 'clerk', 'resend')
    or jsonb_typeof(p_grants) is distinct from 'array'
    or jsonb_array_length(p_grants) > 100 then
    raise exception 'Provider grant update arguments are invalid.' using errcode = '22023';
  end if;

  update integrations.provider_resource_grants
  set enabled = false, capabilities = '{}', updated_at = now()
  where user_id = p_user_id and provider = p_provider;

  for v_grant in select value from jsonb_array_elements(p_grants)
  loop
    v_resource_id := nullif(btrim(v_grant->>'resource_id'), '');
    v_resource_name := nullif(btrim(v_grant->>'resource_name'), '');
    v_enabled := coalesce((v_grant->>'enabled')::boolean, false);

    if v_resource_id is null or v_resource_name is null then
      raise exception 'Provider resource identity is required.' using errcode = '22023';
    end if;

    select coalesce(array_agg(distinct capability), '{}')
    into v_capabilities
    from jsonb_array_elements_text(coalesce(v_grant->'capabilities', '[]'::jsonb)) as caps(capability);

    if cardinality(v_capabilities) > 20 then
      raise exception 'Too many provider capabilities were supplied.' using errcode = '22023';
    end if;

    insert into integrations.provider_resource_grants (
      user_id, provider, resource_id, resource_name, capabilities, enabled, updated_at
    ) values (
      p_user_id, p_provider, v_resource_id, v_resource_name,
      case when v_enabled then v_capabilities else '{}' end,
      v_enabled, now()
    )
    on conflict (user_id, provider, resource_id) do update set
      resource_name = excluded.resource_name,
      capabilities = excluded.capabilities,
      enabled = excluded.enabled,
      updated_at = now();

    if v_enabled then v_count := v_count + 1; end if;
  end loop;

  return v_count;
end;
$function$;

create or replace function public.integration_authorize_provider_capability(
  p_user_id uuid,
  p_provider text,
  p_resource_id text,
  p_capability text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_allowed boolean;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  if p_user_id is null or p_provider is null
    or p_provider not in ('apify', 'firecrawl', 'clerk', 'resend')
    or nullif(btrim(p_resource_id), '') is null
    or nullif(btrim(p_capability), '') is null then
    raise exception 'Provider capability authorization arguments are invalid.' using errcode = '22023';
  end if;

  select exists (
    select 1
    from integrations.provider_resource_grants g
    where g.user_id = p_user_id
      and g.provider = p_provider
      and g.resource_id = p_resource_id
      and g.enabled = true
      and p_capability = any(g.capabilities)
  ) into v_allowed;

  return coalesce(v_allowed, false);
end;
$function$;

create or replace function public.integration_log_provider_action(
  p_request_id uuid,
  p_user_id uuid,
  p_provider text,
  p_resource_id text,
  p_capability text,
  p_status text,
  p_error_code text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  if p_request_id is null or p_user_id is null
    or p_provider is null
    or p_provider not in ('apify', 'firecrawl', 'clerk', 'resend')
    or nullif(btrim(p_resource_id), '') is null
    or nullif(btrim(p_capability), '') is null
    or p_status not in ('started', 'succeeded', 'failed') then
    raise exception 'Provider action audit arguments are invalid.' using errcode = '22023';
  end if;

  insert into integrations.provider_action_audit (
    request_id, user_id, provider, resource_id, capability, status, error_code
  ) values (
    p_request_id, p_user_id, p_provider, p_resource_id, p_capability, p_status, p_error_code
  );
end;
$function$;

revoke all on function public.integration_list_provider_resource_grants(uuid,text) from public, anon, authenticated;
revoke all on function public.integration_save_provider_resource_grants(uuid,text,jsonb) from public, anon, authenticated;
revoke all on function public.integration_authorize_provider_capability(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.integration_log_provider_action(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.integration_list_provider_resource_grants(uuid,text) to service_role;
grant execute on function public.integration_save_provider_resource_grants(uuid,text,jsonb) to service_role;
grant execute on function public.integration_authorize_provider_capability(uuid,text,text,text) to service_role;
grant execute on function public.integration_log_provider_action(uuid,uuid,text,text,text,text,text) to service_role;

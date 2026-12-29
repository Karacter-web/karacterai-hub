create table if not exists integrations.github_repository_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  repository_id bigint not null,
  repository_full_name text not null,
  capabilities text[] not null default '{}',
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, repository_id)
);
alter table integrations.github_repository_grants enable row level security;
revoke all on table integrations.github_repository_grants from public, anon, authenticated;
grant select, insert, update, delete on table integrations.github_repository_grants to service_role;

create or replace function public.integration_list_github_grants(p_user_id uuid)
returns jsonb language sql security definer set search_path = ''
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'repository_id', repository_id,
    'repository_full_name', repository_full_name,
    'capabilities', capabilities,
    'enabled', enabled
  ) order by repository_full_name), '[]'::jsonb)
  from integrations.github_repository_grants
  where user_id = p_user_id
    and coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') = 'service_role';
$function$;

create or replace function public.integration_save_github_grants(p_user_id uuid, p_grants jsonb)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_item jsonb;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_grants) <> 'array' or jsonb_array_length(p_grants) > 500 then
    raise exception 'Invalid repository grant list.' using errcode = '22023';
  end if;
  delete from integrations.github_repository_grants where user_id = p_user_id;
  for v_item in select value from jsonb_array_elements(p_grants)
  loop
    if jsonb_typeof(v_item->'repository_id') <> 'number'
      or jsonb_typeof(v_item->'repository_full_name') <> 'string'
      or jsonb_typeof(v_item->'capabilities') <> 'array'
      or jsonb_typeof(v_item->'enabled') <> 'boolean' then
      raise exception 'Invalid repository grant entry.' using errcode = '22023';
    end if;
    insert into integrations.github_repository_grants(
      user_id, repository_id, repository_full_name, capabilities, enabled
    ) values (
      p_user_id, (v_item->>'repository_id')::bigint, v_item->>'repository_full_name',
      array(select jsonb_array_elements_text(v_item->'capabilities')), (v_item->>'enabled')::boolean
    );
  end loop;
end;
$function$;

revoke all on function public.integration_list_github_grants(uuid) from public, anon, authenticated;
revoke all on function public.integration_save_github_grants(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.integration_list_github_grants(uuid) to service_role;
grant execute on function public.integration_save_github_grants(uuid,jsonb) to service_role;

ALTER TABLE integrations.user_connections
  DROP CONSTRAINT IF EXISTS user_connections_provider_check;
ALTER TABLE integrations.user_connections
  ADD CONSTRAINT user_connections_provider_check
  CHECK (provider IN ('github','openai','vercel','supabase','apify','firecrawl','clerk','resend'));

ALTER TABLE integrations.provider_resource_grants
  DROP CONSTRAINT IF EXISTS provider_resource_grants_provider_check;
ALTER TABLE integrations.provider_resource_grants
  ADD CONSTRAINT provider_resource_grants_provider_check
  CHECK (provider IN ('vercel','supabase','apify','firecrawl','clerk','resend'));

CREATE OR REPLACE FUNCTION public.integration_store_provider_connection(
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
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
declare v_secret_id uuid; v_name text;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Service role access is required.' using errcode = '42501';
  end if;
  if p_user_id is null or p_provider is null
    or p_provider not in ('github','openai','vercel','supabase','apify','firecrawl','clerk','resend')
    or p_credential_type not in ('oauth2','api_key') or p_secret_payload is null then
    raise exception 'Required provider connection details are invalid.' using errcode = '22023';
  end if;
  v_name := p_provider || '-user-' || p_user_id::text;
  select secret_id into v_secret_id from integrations.user_connections
    where user_id=p_user_id and provider=p_provider for update;
  if v_secret_id is null then
    v_secret_id := vault.create_secret(p_secret_payload::text,v_name,
      'User-authorized '||p_provider||' credential for Karacter Hub',null);
  else
    perform vault.update_secret(v_secret_id,p_secret_payload::text,v_name,
      'User-authorized '||p_provider||' credential for Karacter Hub',null);
  end if;
  insert into integrations.user_connections (
    user_id,provider,external_account_id,external_login,avatar_url,scopes,secret_id,
    token_expires_at,refresh_token_expires_at,credential_type,metadata,status,connected_at,updated_at
  ) values (
    p_user_id,p_provider,p_external_account_id,p_external_login,p_avatar_url,coalesce(p_scopes,'{}'),
    v_secret_id,p_token_expires_at,p_refresh_token_expires_at,p_credential_type,
    coalesce(p_metadata,'{}'::jsonb),'connected',now(),now()
  ) on conflict (user_id,provider) do update set
    external_account_id=excluded.external_account_id,external_login=excluded.external_login,
    avatar_url=excluded.avatar_url,scopes=excluded.scopes,secret_id=excluded.secret_id,
    token_expires_at=excluded.token_expires_at,refresh_token_expires_at=excluded.refresh_token_expires_at,
    credential_type=excluded.credential_type,metadata=excluded.metadata,status='connected',
    connected_at=now(),updated_at=now();
end;
$function$;
REVOKE ALL ON FUNCTION public.integration_store_provider_connection(uuid,text,text,text,text,text,text[],jsonb,timestamptz,timestamptz,jsonb)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.integration_store_provider_connection(uuid,text,text,text,text,text,text[],jsonb,timestamptz,timestamptz,jsonb)
 TO service_role;

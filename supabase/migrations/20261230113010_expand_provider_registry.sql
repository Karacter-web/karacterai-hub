ALTER TABLE integrations.user_connections
  DROP CONSTRAINT IF EXISTS user_connections_provider_check;
ALTER TABLE integrations.user_connections
  ADD CONSTRAINT user_connections_provider_check
  CHECK (provider IN ('github','openai','vercel','supabase','apify','firecrawl','clerk','resend'));

ALTER TABLE integrations.provider_resource_grants
  DROP CONSTRAINT IF EXISTS provider_resource_grants_provider_check;
ALTER TABLE integrations.provider_resource_grants
  ADD CONSTRAINT provider_resource_grants_provider_check
  CHECK (provider IN ('github','openai','vercel','supabase','apify','firecrawl','clerk','resend'));

COMMENT ON TABLE integrations.user_connections IS
  'Per-user external provider connections. Credentials live only in Supabase Vault; metadata contains references and non-secret identity data.';
COMMENT ON TABLE integrations.provider_resource_grants IS
  'Karacter Hub user-approved resource capabilities. These grants must be enforced by server-side provider tool gateways.';

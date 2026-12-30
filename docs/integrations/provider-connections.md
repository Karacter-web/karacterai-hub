# User-owned provider connections

Karacter Hub acts as a secure intermediary. Each authenticated Karacter Hub user connects their own external account. Provider credentials are never shared between Karacter Hub users and are never returned to browser code or model prompts.

## Providers and authentication methods

| Provider | Connection method | Callback / endpoint | Credential storage |
| --- | --- | --- | --- |
| GitHub | Existing GitHub App OAuth | `https://karacterhub.xyz/api/github/callback` | Supabase Vault |
| OpenAI | User-provided API key, validated against `GET https://api.openai.com/v1/models` | `POST /api/integrations/openai/key` | Supabase Vault |
| Vercel | Sign in with Vercel OAuth 2.0 + PKCE | `https://karacterhub.xyz/api/integrations/vercel/callback` | Supabase Vault |
| Supabase | Supabase OAuth 2.0 + PKCE / Management API | `https://karacterhub.xyz/api/integrations/supabase/callback` | Supabase Vault |

OpenAI does not provide a general OAuth flow for connecting a customer's API project in this use case. The UI therefore asks the user to provide their own API key. The key is validated server-side and only then persisted.

## Server environment variables

Configure these as server-only sensitive environment variables on the `karacter-hub` Vercel project:

| Variable | Purpose |
| --- | --- |
| `VERCEL_OAUTH_CLIENT_ID` | Sign in with Vercel application client ID |
| `VERCEL_OAUTH_CLIENT_SECRET` | Sign in with Vercel application client secret |
| `SUPABASE_OAUTH_CLIENT_ID` | Supabase OAuth application client ID |
| `SUPABASE_OAUTH_CLIENT_SECRET` | Supabase OAuth application client secret |

Existing server-only variables `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are also required by the Vault-backed integration service. Never prefix these values with `VITE_`, `NEXT_PUBLIC_`, or another browser-exposed prefix.

## Provider application setup

### Vercel

Create an application in the Vercel team settings under Apps. Register the callback URL exactly as shown above. Enable the scopes required by the application; the current sign-in flow requests `openid email profile offline_access`. Vercel documents its authorization, token, user-info and revocation endpoints in its Authorization Server API guide:

https://vercel.com/docs/sign-in-with-vercel/authorization-server-api

### Supabase

Publish an OAuth app from the Supabase organization settings and register the callback URL exactly as shown above. Configure the OAuth scopes in the Supabase app settings; scope configuration is managed in the app, rather than supplied as a deprecated `scope` query parameter. Enable scoped access and restrict project access where the feature is available for the app.

Official setup guide:

https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration

### OpenAI

Each user creates an API key in their own OpenAI project and pastes it into the Integrations page. Users should create project-scoped keys with only the permissions required by their intended workflows. Karacter Hub does not create keys in the user's OpenAI organization.

Official key guidance:

https://developers.openai.com/api/docs/guides/api-keys

## Security model

- Every connection is keyed by `(user_id, provider)`.
- OAuth state is signed, short-lived, bound to the initiating Karacter Hub user ID, and protected in an HttpOnly, Secure, SameSite=Lax cookie.
- Vercel and Supabase OAuth use PKCE with S256.
- OAuth tokens and API keys are stored as Supabase Vault secrets. The metadata table stores only a Vault secret ID and non-secret account metadata.
- Private integration tables have RLS enabled and no browser-role privileges.
- Credential read/write/delete RPCs require the service-role JWT claim and are not executable by `anon` or `authenticated`.
- Server endpoints derive the user ID from the authenticated Karacter Hub session; clients cannot choose an owner ID.
- Disconnect removes the local Vault secret and connection metadata. Where provider-side revocation is supported by the current adapter, it is attempted first. OpenAI API keys and Supabase OAuth grants may also need to be revoked in the provider dashboard.
- A connection is not an agent permission. Any future agent tool must authenticate the current user and independently enforce resource-level capabilities before making provider API calls. Raw credentials must never be passed to a model.

## Rollout checklist

1. Review and apply the additive migration `20261230000000_unified_provider_connections.sql` to the intended Karacter production Supabase project.
2. Create the Vercel and Supabase OAuth applications and register the exact callback URLs.
3. Add the four OAuth environment variables to the `karacter-hub` Vercel project as Sensitive server-only values.
4. Deploy the application only after the migration and OAuth app settings are ready.
5. Test with two separate Karacter Hub users and two separate provider accounts. Confirm that status, tokens, disconnection and resource access never cross user boundaries.
6. Run provider-specific integration tests and Supabase security advisors before enabling agent tools.

The migration file is prepared in the repository branch. It has not been applied to the live database, and no provider credentials have been configured or deployment triggered by this change.

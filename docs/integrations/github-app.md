# GitHub App integration

Karacter Hub uses a user-authorized GitHub App connection. The GitHub identity used to sign in to Karacter Hub is separate from the GitHub account connected here.

## Vercel configuration

Add these server-only environment variables to the **karacter-hub** Vercel project:

| Variable | Value from GitHub Developer Settings | Vercel type |
| --- | --- | --- |
| `GITHUB_APP_ID` | App ID | Sensitive |
| `GITHUB_CLIENT_ID` | Client ID | Sensitive |
| `GITHUB_CLIENT_SECRET` | Client Secret | Sensitive |

For the currently registered callback, add them to **Production**. Do not prefix them with `VITE_` or `NEXT_PUBLIC_`. Do not put them in browser configuration, a committed env file, or Supabase Edge Function secrets. The OAuth callback is served by the Vercel-hosted TanStack Start server.

The server also requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Those already exist in the current Vercel Production environment; the service-role key is used only by server code to call narrowly scoped database functions. It is never returned to the browser.

## GitHub App URLs

- Homepage / Site URL: `https://karacterhub.xyz`
- Callback URL: `https://karacterhub.xyz/api/github/callback`

The integration intentionally starts OAuth only from the canonical production domain because the registered callback is production-only. Preview deployments do not initiate GitHub authorization.

## Token lifecycle and storage

- Users connect their own GitHub account after signing in to Karacter Hub.
- The callback validates OAuth state and verifies the GitHub account through the GitHub API.
- User access and refresh tokens are stored as one encrypted Supabase Vault secret per Karacter Hub user.
- The private `integrations` schema stores connection metadata and Vault references. Browser roles have no schema/table/function access.
- A server-only Supabase service-role client calls database functions that enforce the service-role JWT claim.
- Disconnect attempts to revoke the GitHub authorization, then removes the Vault secret and connection metadata.

## Repository and agent capability grants

Repository discovery uses GitHub App installations visible to the connected GitHub user. A user must install the GitHub App on the relevant personal account or organization before its repositories appear.

Users explicitly enable repositories and select capability grants. These records are not themselves agent execution permissions: every future tool endpoint must independently authenticate the Karacter Hub user, load the user's grant, validate the repository and capability, and enforce it server-side. Tokens must never be passed to a model or browser.

## First-time setup checklist

1. Confirm GitHub App user authorization is enabled and the callback URL matches exactly.
2. In Vercel → `karacter-hub` → Settings → Environment Variables, create the three variables above as Sensitive, Production-only values.
3. Redeploy the production project so the runtime receives the new values.
4. Sign in to Karacter Hub, open Integrations, and connect GitHub.
5. Install the GitHub App on the account/organization containing the repositories to be connected.
6. Refresh the repository list, select repositories and capabilities, and save.

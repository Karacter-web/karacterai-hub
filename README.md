# Karacter Hub

Karacter Hub is a multilingual conversational workspace built with TanStack Start, React, Vercel, Supabase Auth/Postgres, and the Lovable AI Gateway.

## Requirements

- Node.js 22 or newer
- npm
- A Supabase project connected to this app
- A Lovable AI Gateway key for chat inference

## Local development

```sh
bun install
cp .env.example .env
bun run dev
```

Set the environment values in `.env` before opening the app. `VITE_` variables are public and must contain only the Supabase project URL, publishable key, and project ID. Never put a Supabase secret/service-role key or `LOVABLE_API_KEY` in a `VITE_` variable.

## Supabase setup

1. Use the connected external Supabase project for authentication and user data.
2. Enable email/password authentication and configure Google and GitHub OAuth providers and callback URLs in the Supabase dashboard.
3. Apply the Karacter Hub schema through the Lovable-managed database workflow. The schema creates profiles, conversations, messages, owner-scoped RLS policies, and a profile-creation trigger.
4. Configure the Supabase Auth site URL and redirect allowlist for local development and the production Vercel domain, including `/auth`.
5. Add the project URL and publishable key as `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY`. Set the project ID in the corresponding `*_SUPABASE_PROJECT_ID` variables.

Do not edit or apply files under `supabase/migrations/` manually; database schema changes are managed through Lovable.

## AI Gateway

Set `LOVABLE_API_KEY` as a server-side environment secret in local development and in Vercel. Chat requests are authenticated on the server and sent to the Lovable AI Gateway; the key is never sent to the browser. The app uses `google/gemini-3.8-flash` for text chat. `LOVABLE_AI_GATEWAY_URL` is optional for deployments using a non-default gateway.

## Vercel deployment

1. Import the repository into Vercel and select the connected Git branch.
2. Use Bun to install from the committed `bun.lock` and run `bun run build`. Nitro is configured with the Vercel preset.
3. Add the Supabase public/runtime variables and `LOVABLE_API_KEY` in Vercel Project Settings for Preview and Production as appropriate.
4. Add each Vercel deployment domain to Supabase Auth's site URL and redirect allowlist, then redeploy.
5. Confirm the production build and test email/OAuth sign-in, a streamed reply, conversation deletion, and RLS account isolation.

`vercel.json` adds baseline security headers. Its CSP permits the default Supabase and Lovable Gateway endpoints. If a custom Supabase or gateway host is configured, update the corresponding `connect-src` entries. The marketing home page is indexable; authentication and workspace routes use `noindex, nofollow`.

## Scripts

```sh
bun run dev
bun run test
bun run lint
bun run build
```

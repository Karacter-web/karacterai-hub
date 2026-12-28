# Karacter Hub architecture: current state and target boundaries

Updated 2026-12-18. This document distinguishes the current repository implementation from future capabilities that have not been built or approved.

## Authority and ownership

- GitHub is the source of truth for application source code and versioned database migrations.
- The external Supabase project configured for the application is the authority for Supabase Auth, PostgreSQL and related backend services.
- Vercel hosts the web application and Nitro server runtime.
- Supabase project ownership, organization ownership, database ownership and platform credentials are infrastructure control-plane authority. They are not application roles, are not represented in `public.app_role`, and must never be exposed to the browser.
- Application roles are separate product-level classifications stored in Supabase: `user`, `moderator`, and `admin`. There is no `developer` application role.
- Developer access to source code, CI, deployments, runtime diagnostics and development environments belongs to GitHub/Vercel and separately controlled development tooling, not Supabase end-user authentication.
- Lovable is an optional development/editor surface, not the owner of application runtime, production data or deployment configuration.
- Preserve the existing production-only hCaptcha policy exactly.

## Runtime architecture

| Concern | Current implementation |
|---|---|
| Web application | TanStack Start + React |
| Build/dev server | Vite |
| Server runtime | Nitro |
| Hosting | Vercel |
| Authentication | Supabase Auth with native `@supabase/ssr` |
| Database | External Supabase PostgreSQL |
| Global assistant | Direct Gemini Developer API |
| Voice | Existing ElevenLabs integration |
| Package manager | npm |

TanStack Start server routes are application backend services. Removing the in-app admin interface does not mean removing the backend routes required by ordinary users, such as authentication, workspace, chat and voice. The admin-specific UI, admin API handlers and admin data client have been removed from the active application surface.

## Authentication and authorization boundaries

Supabase Auth establishes identity. The request-scoped server client validates the caller with `auth.getUser()`. The general authenticated session response remains based on verified identity only. Building Blocks performs a separate server-side role lookup against the caller's own `public.user_roles` row.

The browser uses the Supabase SSR browser client. Server requests use a request-scoped Supabase SSR client and the signed-in user's JWT for normal user data access. Supabase owns session persistence, cookie refresh and revocation. There is no active custom opaque-cookie BFF session store.

Authentication and application authorization are separate decisions:

1. **Identity:** Is this request made by a valid Supabase Auth user?
2. **Resource authorization:** Does that user own the conversation, message, profile or voice session being accessed? RLS and server-side ownership checks enforce this.
3. **Application capability:** Does the operation require a product role such as moderator or admin? This is a separate check and must not be used as a prerequisite for ordinary authenticated workspace, Gemini or voice access.
4. **Infrastructure authority:** Does an operator have permission in Supabase, GitHub or Vercel to administer the platform? This is not a product role and is not granted by signing into Karacter Hub.

A failure in an application-role lookup must not invalidate an otherwise valid Supabase identity or block normal user functionality. Any future moderator/admin capability must enforce authorization on its own server endpoint and must fail closed if its role decision cannot be established.

## Product roles

The database enum remains `public.app_role = ('admin', 'moderator', 'user')`. The current product has no in-app admin dashboard or admin API surface.

| Role | Intended boundary |
|---|---|
| `user` | Own profile, preferences, conversations, messages, Gemini assistant and consent-based voice sessions. No cross-account access. |
| `moderator` | Grants entry to the internal Building Blocks dashboard at `/building-blocks/dashboard`. This is a narrowly scoped application route privilege only; it does not confer infrastructure ownership, database administration, secrets access or unrestricted deployment control. |
| `admin` | Reserved for future product-level administration if explicitly reintroduced. It is not Supabase project ownership and does not confer unrestricted access to private user content or infrastructure credentials. |

Role assignments are currently intended to be managed through controlled Supabase Studio/database-owner operations, not through the browser application. No role assignment UI or endpoint is part of the product. The existing application role records and schema are retained pending separately reviewed database work.

## Developer and environment boundary

Building Blocks entry is gated by the existing `moderator` role in `public.user_roles`. GitHub still controls repository/source access and CI permissions; Vercel controls project, deployment and environment access; Supabase controls database and Auth infrastructure access. The moderator role grants only the application-level Building Blocks entry point, not those external control-plane permissions.

The desired environment model is Development, Staging and Production, each with its own application deployment configuration and isolated Supabase project/data. Merely assigning Vercel environment-variable scopes is not enough if Development and Staging point to the Production Supabase project. The active repository configuration and connected project settings must be verified before declaring environment isolation complete.

Never copy production secrets or user data into Development/Staging. Keep hCaptcha's existing Production-only configuration unchanged. Do not alter Vercel or Supabase project settings as part of a source-code-only branch.

## Server-only service-role boundary

The module `src/lib/supabase/service-role.server.ts` creates a privileged server-only Supabase client using `SUPABASE_SECRET_KEY` or the legacy `SUPABASE_SERVICE_ROLE_KEY`. It bypasses RLS and is retained only for narrowly scoped trusted operations such as rate-limit RPCs and voice-session lifecycle coordination. It is not an in-app admin service, must not be imported by browser code, and must never be used as a shortcut for ordinary user-owned data access.

## Database and migration safety

- Preserve the existing database objects, role records, Vault data, Auth configuration and historical migration history unless a separate approved migration explicitly changes them.
- The pending authorization migration is review-only. It has not been applied to the hosted Supabase project.
- The tracked migration chain still requires reconciliation with the live schema. Validate proposed SQL against a disposable/local database before seeking approval for any hosted change.
- Do not assume that a successful TypeScript build proves RLS account isolation. Run the two-account integration suite with dedicated test accounts.
- Do not modify Supabase or Vercel project settings, secrets, domains, deployments or hCaptcha configuration in this source-code repair.
- Do not merge or deploy the repair branch without explicit approval.

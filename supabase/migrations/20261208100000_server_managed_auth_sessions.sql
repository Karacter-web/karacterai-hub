-- Server-managed BFF sessions. This migration is prepared for review only;
-- do not apply it to the hosted project without explicit approval.

create table if not exists public.karacterhub_auth_sessions (
  session_hash text primary key
    check (session_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_ciphertext text not null,
  session_iv text not null,
  session_tag text not null,
  csrf_hash text not null
    check (csrf_hash ~ '^[0-9a-f]{64}$'),
  access_token_expires_at timestamptz not null,
  expires_at timestamptz not null,
  refresh_lock_until timestamptz,
  user_agent_hash text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint karacterhub_auth_sessions_expiry_check
    check (expires_at > created_at)
);

create index if not exists karacterhub_auth_sessions_user_active_idx
  on public.karacterhub_auth_sessions (user_id, expires_at desc)
  where revoked_at is null;

create index if not exists karacterhub_auth_sessions_expiry_idx
  on public.karacterhub_auth_sessions (expires_at)
  where revoked_at is null;

alter table public.karacterhub_auth_sessions enable row level security;

revoke all on table public.karacterhub_auth_sessions from public, anon, authenticated;
grant all on table public.karacterhub_auth_sessions to service_role;

comment on table public.karacterhub_auth_sessions is
  'Server-only opaque BFF sessions. Supabase access and refresh tokens are AES-256-GCM encrypted; browser receives only a random session cookie.';

create or replace function public.karacterhub_claim_auth_session_refresh(
  p_session_hash text,
  p_lock_seconds integer default 30
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimed_count integer;
begin
  if p_session_hash !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  update public.karacterhub_auth_sessions
  set refresh_lock_until = now() + make_interval(secs => greatest(5, least(p_lock_seconds, 60)))
  where session_hash = p_session_hash
    and revoked_at is null
    and expires_at > now()
    and (refresh_lock_until is null or refresh_lock_until < now());

  get diagnostics claimed_count = row_count;
  return claimed_count = 1;
end;
$$;

create or replace function public.karacterhub_release_auth_session_refresh(
  p_session_hash text
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.karacterhub_auth_sessions
  set refresh_lock_until = null
  where session_hash = p_session_hash
    and revoked_at is null;
$$;

revoke all on function public.karacterhub_claim_auth_session_refresh(text, integer) from public, anon, authenticated;
revoke all on function public.karacterhub_release_auth_session_refresh(text) from public, anon, authenticated;
grant execute on function public.karacterhub_claim_auth_session_refresh(text, integer) to service_role;
grant execute on function public.karacterhub_release_auth_session_refresh(text) to service_role;

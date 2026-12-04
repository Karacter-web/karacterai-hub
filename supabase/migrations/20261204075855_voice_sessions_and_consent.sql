create table public.voice_consent_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  policy_version text not null check (length(policy_version) between 1 and 40),
  event_type text not null check (event_type in ('accepted', 'revoked')),
  created_at timestamptz not null default now(),
  constraint voice_consent_events_id_user_key unique (id, user_id)
);
create index voice_consent_events_user_created_idx on public.voice_consent_events (user_id, created_at desc);
alter table public.voice_consent_events enable row level security;
revoke all on public.voice_consent_events from anon, authenticated;
grant select, insert on public.voice_consent_events to authenticated;
create policy "Users can read their own voice consent events"
  on public.voice_consent_events for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can record their own voice consent events"
  on public.voice_consent_events for insert to authenticated
  with check ((select auth.uid()) = user_id);

create table public.voice_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  consent_event_id uuid not null,
  provider text not null default 'elevenlabs' check (provider = 'elevenlabs'),
  status text not null default 'created' check (status in ('created', 'active', 'completed', 'interrupted', 'failed')),
  started_at timestamptz,
  ended_at timestamptz,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint voice_sessions_consent_owner_fkey
    foreign key (consent_event_id, user_id)
    references public.voice_consent_events (id, user_id),
  constraint voice_sessions_time_check
    check (ended_at is null or started_at is null or ended_at >= started_at)
);
create index voice_sessions_user_created_idx on public.voice_sessions (user_id, created_at desc);
create index voice_sessions_conversation_idx on public.voice_sessions (conversation_id);
alter table public.voice_sessions enable row level security;
revoke all on public.voice_sessions from anon, authenticated;
grant select, insert, update on public.voice_sessions to authenticated;
create policy "Users can read their own voice sessions"
  on public.voice_sessions for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can create their own voice sessions"
  on public.voice_sessions for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.voice_consent_events consent
      where consent.id = consent_event_id
        and consent.user_id = (select auth.uid())
        and consent.event_type = 'accepted'
        and not exists (
          select 1 from public.voice_consent_events revoked
          where revoked.user_id = consent.user_id
            and revoked.event_type = 'revoked'
            and revoked.created_at >= consent.created_at
        )
    )
  );
create policy "Users can update their own voice sessions"
  on public.voice_sessions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

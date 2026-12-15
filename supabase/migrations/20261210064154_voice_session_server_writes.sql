revoke update on public.voice_sessions from authenticated;

drop policy if exists "Users can update their own voice sessions" on public.voice_sessions;
drop policy if exists "Users can create their own voice sessions" on public.voice_sessions;

create policy "Users can create their own voice sessions"
  on public.voice_sessions for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and metadata = '{}'::jsonb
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

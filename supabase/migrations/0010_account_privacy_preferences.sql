-- Current, independent account preferences, not proof of legal consent.
-- No rows are seeded; missing choices are interpreted as off.
-- Apply only to isolated protected staging before the matching app.
begin;
create table if not exists public.retain_privacy_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  purpose text not null,
  choice text not null,
  updated_at timestamptz not null default now(),
  primary key(user_id,purpose),
  check (
    (purpose in ('written_answers','learning_patterns') and choice in ('off','on'))
    or (purpose='recall_checks' and choice in ('off','rare','adaptive'))
  )
);
alter table public.retain_privacy_preferences enable row level security;
revoke all on public.retain_privacy_preferences from public, anon, authenticated;
grant select on public.retain_privacy_preferences to authenticated;
drop policy if exists retain_privacy_read on public.retain_privacy_preferences;
create policy retain_privacy_read on public.retain_privacy_preferences for select to authenticated
  using(user_id=(select auth.uid()));

-- Narrow server-controlled update: never accept an owner or timestamp from a client.
-- Per-purpose upserts prevent one device overwriting a different choice from another device.
create or replace function public.retain_set_privacy_choice(p_purpose text,p_choice text)
returns void language plpgsql security definer set search_path='' as $$
declare caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Authentication required'; end if;
  insert into public.retain_privacy_preferences(user_id,purpose,choice)
    values(caller,p_purpose,p_choice)
    on conflict(user_id,purpose) do update set choice=excluded.choice,updated_at=now()
    where retain_privacy_preferences.choice is distinct from excluded.choice;
end;
$$;
revoke all on function public.retain_set_privacy_choice(text,text) from public, anon, authenticated;
grant execute on function public.retain_set_privacy_choice(text,text) to authenticated;
commit;

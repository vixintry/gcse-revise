-- Terms evidence is separate from privacy preferences and consent.
-- No terms are seeded. Only the authorised operator can publish reviewed text.
begin;
create table if not exists public.retain_terms_versions (
  version text primary key check(version ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$'),
  body text not null check(char_length(body) between 1 and 30000),
  published_at timestamptz not null default now(),
  active boolean not null default false
);
create unique index if not exists retain_one_active_terms on public.retain_terms_versions(active) where active;
alter table public.retain_terms_versions enable row level security;
revoke all on public.retain_terms_versions from public, anon, authenticated;
grant select on public.retain_terms_versions to anon, authenticated;
drop policy if exists retain_terms_read on public.retain_terms_versions;
create policy retain_terms_read on public.retain_terms_versions for select to anon, authenticated using(published_at<=now());
create table if not exists public.retain_terms_acceptances (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  version text not null references public.retain_terms_versions(version),
  accepted_at timestamptz not null default now(),
  primary key(user_id,version)
);
alter table public.retain_terms_acceptances enable row level security;
revoke all on public.retain_terms_acceptances from public, anon, authenticated;
grant select on public.retain_terms_acceptances to authenticated;
grant insert(version) on public.retain_terms_acceptances to authenticated;
drop policy if exists retain_acceptance_read on public.retain_terms_acceptances;
drop policy if exists retain_acceptance_write on public.retain_terms_acceptances;
create policy retain_acceptance_read on public.retain_terms_acceptances for select to authenticated using(user_id=(select auth.uid()));
create policy retain_acceptance_write on public.retain_terms_acceptances for insert to authenticated with check(
  user_id=(select auth.uid()) and exists(select 1 from public.retain_terms_versions t where t.version=retain_terms_acceptances.version and t.active and t.published_at<=now())
);
-- Published text and timestamps cannot be rewritten, including by an ordinary operator update.
-- Activate a reviewed new version rather than editing an existing version.
create or replace function public.retain_terms_immutable() returns trigger language plpgsql set search_path='' as $$
begin
  if new.version is distinct from old.version or new.body is distinct from old.body or new.published_at is distinct from old.published_at then
    raise exception 'Published terms text and version are immutable';
  end if;
  return new;
end;
$$;
drop trigger if exists retain_terms_immutable_trigger on public.retain_terms_versions;
create trigger retain_terms_immutable_trigger before update on public.retain_terms_versions for each row execute function public.retain_terms_immutable();
commit;

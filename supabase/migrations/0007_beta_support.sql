-- Private support queue. No student can read other students' requests.
-- Operator reviews requests in Supabase; this is not automatic account deletion.
create table if not exists public.retain_support (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check(kind in ('feedback','deletion')),
  request_day date not null default (now() at time zone 'UTC')::date,
  message text not null check(char_length(message) between 1 and 1000),
  created_at timestamptz not null default now(),
  primary key(user_id,kind,request_day),
  constraint retain_support_current_day check(request_day = (created_at at time zone 'UTC')::date)
);
alter table public.retain_support enable row level security;
revoke all on public.retain_support from public, anon, authenticated;
grant select on public.retain_support to authenticated;
grant insert(kind,message) on public.retain_support to authenticated;
drop policy if exists retain_support_own_select on public.retain_support;
drop policy if exists retain_support_own_insert on public.retain_support;
create policy retain_support_own_select on public.retain_support for select to authenticated using(user_id=(select auth.uid()));
create policy retain_support_own_insert on public.retain_support for insert to authenticated with check(user_id=(select auth.uid()));

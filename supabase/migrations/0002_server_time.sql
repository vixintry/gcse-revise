-- Retain: lets each device measure how far its clock is from the cloud's, so a phone with a wrong clock
-- cannot win edit conflicts by accident. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to run again.

create or replace function public.server_time() returns bigint
language sql
stable
set search_path = public
as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint
$$;

revoke all on function public.server_time() from public, anon;
grant execute on function public.server_time() to authenticated;

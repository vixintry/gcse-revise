-- Server-only durable quota. Apply to a separate beta project first.
create table if not exists public.retain_request_quota (
  bucket text primary key,
  used integer not null check (used >= 0),
  expires_at timestamptz not null
);
alter table public.retain_request_quota enable row level security;
revoke all on public.retain_request_quota from public, anon, authenticated;
grant select, insert, update, delete on public.retain_request_quota to service_role;

create or replace function public.retain_consume_quota(p_user uuid, p_minute integer, p_day integer, p_global integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  stamp timestamptz := clock_timestamp();
  m timestamptz := date_trunc('minute', stamp);
  d timestamptz := date_trunc('day', stamp at time zone 'UTC') at time zone 'UTC';
  keys text[] := array['global:' || extract(epoch from d)::bigint::text,
    p_user::text || ':day:' || extract(epoch from d)::bigint::text,
    p_user::text || ':minute:' || extract(epoch from m)::bigint::text];
  limits integer[] := array[p_global,p_day,p_minute];
  expiry timestamptz[] := array[d+interval '1 day',d+interval '1 day',m+interval '1 minute'];
  i integer;
begin
  if p_user is null or p_minute not between 1 and 1000 or p_day not between 1 and 10000 or p_global not between 1 and 100000 then
    return false;
  end if;
  -- Serialise admissions across server instances; no quota overshoot.
  perform pg_catalog.pg_advisory_xact_lock(170264936, 6);
  delete from public.retain_request_quota where expires_at <= stamp;
  for i in 1..3 loop
    if coalesce((select used from public.retain_request_quota where bucket=keys[i]),0) >= limits[i] then
      return false;
    end if;
  end loop;
  for i in 1..3 loop
    insert into public.retain_request_quota(bucket, used, expires_at) values(keys[i],1,expiry[i])
    on conflict(bucket) do update set used=retain_request_quota.used+1;
  end loop;
  return true;
end;
$$;
revoke all on function public.retain_consume_quota(uuid,integer,integer,integer) from public, anon, authenticated;
grant execute on function public.retain_consume_quota(uuid,integer,integer,integer) to service_role;

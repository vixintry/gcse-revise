-- Explicit account-wide erasure of historical typed responses without removing ratings.
-- Review on disposable staging before applying to the hosted beta.
begin;
alter table public.retain_privacy_preferences add column if not exists erase_before bigint
  check (erase_before is null or (purpose='written_answers' and erase_before>=0));

-- Keep a monotonic erasure marker on a review, including when an older device syncs.
-- The account cutoff also covers previously unsynced historical review attempts.
create or replace function public.retain_guard_written_answer()
returns trigger language plpgsql security invoker set search_path='' as $$
declare preference text; cutoff bigint;
begin
  if new.deleted_at is not null then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text,12012));
  select choice,erase_before into preference,cutoff
    from public.retain_privacy_preferences where user_id=new.user_id and purpose='written_answers';
  if (tg_op='UPDATE' and old.data->>'writtenAnswerErased'='true')
      or new.data->>'writtenAnswerErased'='true'
      or (cutoff is not null and new.updated_at<=cutoff)
      or (new.data ? 'typedAnswer' and preference is distinct from 'on') then
    new.data := (new.data-'typedAnswer') || '{"writtenAnswerErased":true}'::jsonb;
  end if;
  return new;
end;
$$;
drop trigger if exists retain_guard_written_answer on public.reviews;
create trigger retain_guard_written_answer before insert or update on public.reviews
  for each row execute function public.retain_guard_written_answer();
revoke all on function public.retain_guard_written_answer() from public,anon,authenticated;

create or replace function public.retain_erase_written_answers()
returns bigint language plpgsql security definer set search_path='' as $$
declare caller uuid:=auth.uid(); cutoff bigint; affected bigint;
begin
  if caller is null then raise exception 'Authentication required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller::text,12012));
  cutoff := floor(extract(epoch from clock_timestamp())*1000)::bigint;
  insert into public.retain_privacy_preferences(user_id,purpose,choice,erase_before)
    values(caller,'written_answers','off',cutoff)
    on conflict(user_id,purpose) do update set choice='off',updated_at=now(),
      erase_before=greatest(retain_privacy_preferences.erase_before,excluded.erase_before);
  update public.reviews set data=(data-'typedAnswer')||'{"writtenAnswerErased":true}'::jsonb
    where user_id=caller and deleted_at is null and data ? 'typedAnswer';
  get diagnostics affected=row_count;
  return affected;
end;
$$;
revoke all on function public.retain_erase_written_answers() from public,anon,authenticated;
grant execute on function public.retain_erase_written_answers() to authenticated;
commit;

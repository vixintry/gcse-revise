-- Account-owned cloud records only. No service-role credentials or auth secrets.
-- Stable, security-invoker function uses the caller's RLS and one statement snapshot.
-- Oversized exports fail explicitly; operator-assisted access remains available.
begin;
create or replace function public.retain_export_my_data()
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare caller uuid := auth.uid();
  table_name text;
  row_count bigint;
  byte_count bigint;
  total_rows bigint := 0;
  total_bytes bigint := 0;
  records jsonb;
  result jsonb := '{}'::jsonb;
begin
  if caller is null then raise exception 'Authentication required'; end if;
  foreach table_name in array array['folders','decks','cards','reviews','misconceptions','memories','planner_records','retain_support','retain_terms_acceptances','retain_privacy_preferences'] loop
    execute format('select count(*),coalesce(sum(octet_length(to_jsonb(t)::text)),0) from public.%I t where user_id=$1',table_name)
      into row_count,byte_count using caller;
    total_rows := total_rows+row_count;
    total_bytes := total_bytes+byte_count;
    if total_rows>50000 or total_bytes>25000000 then
      raise exception 'Export too large; contact the privacy operator for access';
    end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(t)),''[]''::jsonb) from public.%I t where user_id=$1',table_name)
      into records using caller;
    result := result || jsonb_build_object(table_name,records);
  end loop;
  return jsonb_build_object('owner',caller,'exported_at',statement_timestamp(),'records',result);
end;
$$;
revoke all on function public.retain_export_my_data() from public,anon,authenticated;
grant execute on function public.retain_export_my_data() to authenticated;
commit;

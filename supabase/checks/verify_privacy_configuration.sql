-- Read-only metadata checks for the isolated, migrated staging project.
-- Expected: every listed table exists with RLS enabled; anon has no study/support/receipt access;
-- authenticated has access only through reviewed grants and owner policies.
-- Inspect policies and then independently verify with two disposable accounts.
select n.nspname as schema_name,c.relname,c.relrowsecurity,
  has_table_privilege('anon',c.oid,'SELECT') as anon_select,
  has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_select
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('folders','decks','cards','reviews','misconceptions','memories','planner_records','retain_support','retain_terms_acceptances','retain_privacy_preferences') order by c.relname;
select tablename,policyname,roles,cmd,qual,with_check from pg_policies
where schemaname='public' and tablename in ('folders','decks','cards','reviews','misconceptions','memories','planner_records','retain_support','retain_terms_acceptances','retain_privacy_preferences') order by tablename,policyname;
select p.proname,p.prosecdef,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('retain_export_my_data','retain_set_privacy_choice','retain_consume_quota') order by p.proname;

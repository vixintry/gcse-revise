-- READ ONLY. Run only in the intended isolated staging project as an authorised operator.
-- Replace the synthetic UUID with the verified disposable test account UUID.
-- Run before and after approved provider-admin deletion. All counts must be zero afterward.
-- Never paste real identifiers, results, tokens or case records into GitHub.
-- This does not check provider backups, logs, local copies or legal retention exceptions.
with target as (select 'cccccccc-0000-0000-0000-000000000003'::uuid as id)
select 'auth.users' as category,count(*) as remaining from auth.users,target where users.id=target.id
union all select 'folders',count(*) from public.folders,target where folders.user_id=target.id
union all select 'decks',count(*) from public.decks,target where decks.user_id=target.id
union all select 'cards',count(*) from public.cards,target where cards.user_id=target.id
union all select 'reviews',count(*) from public.reviews,target where reviews.user_id=target.id
union all select 'misconceptions',count(*) from public.misconceptions,target where misconceptions.user_id=target.id
union all select 'memories',count(*) from public.memories,target where memories.user_id=target.id
union all select 'planner_records',count(*) from public.planner_records,target where planner_records.user_id=target.id
union all select 'retain_support',count(*) from public.retain_support,target where retain_support.user_id=target.id
union all select 'retain_terms_acceptances',count(*) from public.retain_terms_acceptances,target where retain_terms_acceptances.user_id=target.id
union all select 'retain_privacy_preferences',count(*) from public.retain_privacy_preferences,target where retain_privacy_preferences.user_id=target.id
order by category;

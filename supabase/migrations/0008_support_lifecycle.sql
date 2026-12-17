-- Apply only to a reviewed beta project before deploying the new support UI.
-- No data is removed. Users can submit and read their own requests, not change their status.
begin;
alter table public.retain_support drop constraint if exists retain_support_kind_check;
alter table public.retain_support add constraint retain_support_kind_check
  check(kind in ('feedback','deletion','privacy_rights','privacy_complaint'));
alter table public.retain_support add column if not exists status text not null default 'received';
alter table public.retain_support add column if not exists acknowledged_at timestamptz;
alter table public.retain_support add column if not exists resolved_at timestamptz;
alter table public.retain_support drop constraint if exists retain_support_lifecycle_check;
alter table public.retain_support add constraint retain_support_lifecycle_check check (
  (status='received' and acknowledged_at is null and resolved_at is null)
  or (status='acknowledged' and acknowledged_at is not null and acknowledged_at>=created_at and resolved_at is null)
  or (status='closed' and acknowledged_at is not null and acknowledged_at>=created_at and resolved_at is not null and resolved_at>=acknowledged_at)
);
revoke all on public.retain_support from public, anon, authenticated;
grant select on public.retain_support to authenticated;
grant insert(kind,message) on public.retain_support to authenticated;
-- Existing RLS policies remain in force. No learner UPDATE or DELETE grants.
commit;

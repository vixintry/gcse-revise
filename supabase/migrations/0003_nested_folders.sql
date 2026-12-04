-- Retain: nested folder support.
-- Run after 0001_cloud_sync.sql (and 0002_server_time.sql if cloud sync is enabled).
-- Existing decks remain at the root because folder_id is optional in their JSON data.

create table if not exists public.folders (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  updated_at bigint not null,
  deleted_at bigint,
  data jsonb not null,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  constraint folders_id_len check (char_length(id) between 1 and 100),
  constraint folders_data_size check (pg_column_size(data) < 200000)
);

create index if not exists folders_pull_idx on public.folders (user_id, server_updated_at, id);
alter table public.folders enable row level security;
revoke all on table public.folders from anon;
grant select, insert, update, delete on table public.folders to authenticated;

drop policy if exists folders_select_own on public.folders;
drop policy if exists folders_insert_own on public.folders;
drop policy if exists folders_update_own on public.folders;
drop policy if exists folders_delete_own on public.folders;
create policy folders_select_own on public.folders for select to authenticated using (user_id = (select auth.uid()));
create policy folders_insert_own on public.folders for insert to authenticated with check (user_id = (select auth.uid()));
create policy folders_update_own on public.folders for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy folders_delete_own on public.folders for delete to authenticated using (user_id = (select auth.uid()));

drop trigger if exists folders_touch on public.folders;
create trigger folders_touch before insert or update on public.folders for each row execute function public.retain_touch();

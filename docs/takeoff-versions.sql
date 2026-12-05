-- =====================================================================================================================
-- Alpha Operations: saved takeoff versions (like a PlanSwift job file you "Save as")
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   Adds one table, takeoff_versions. Each row is a frozen copy of a job's whole takeoff (items, marks, scales) with a
--   name like "As bid 12/5", who saved it and when. The app's Takeoff menu -> Versions & job file saves, lists, views,
--   restores and deletes them.
--   * Frozen: there is NO update rule, so nobody (not even the office) can change a saved version. It can only be
--     looked at, restored (copied back over the current takeoff) or deleted.
--   * Office only: only office users (the admins table) can see, save or delete versions, the same people who can open a
--     takeoff. Foremen and crew never see them. Claude connector tokens are refused (versions are saved from the app).
--   * Deleting a job deletes its versions.
--   Nothing else changes: the takeoffs table, the files bucket and every other table stay as they are.
--
--   Until this is run, the app still works: Save version says it needs this one-time setup, and the job file
--   download / load (a file on your computer) works without it.
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again.
--   Check: open a takeoff -> ☰ Takeoff menu -> Versions & job file -> Save a version. It shows in the list.
--   To undo: run the ROLLBACK lines at the bottom (this deletes every saved version).
--
-- ASSUMED (not visible from the repo): jobs.id is uuid; admins has user_id (the office logins). Tested on a local
--   Postgres 16 with stand-ins (supabase/tests/takeoff-versions-test.sql).
-- =====================================================================================================================

begin;

create table if not exists public.takeoff_versions (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.jobs (id) on delete cascade,
  name        text not null check (length(btrim(name)) between 1 and 80),
  data        jsonb not null check (jsonb_typeof(data) = 'object'),
  items       integer not null default 0,     -- counts for the list, so it doesn't load every copy
  marks       integer not null default 0,
  created_at  timestamptz not null default now(),
  created_by  text
);
create index if not exists takeoff_versions_job_idx on public.takeoff_versions (job_id, created_at desc);

-- office login from the app (not a Claude connector token)
create or replace function public.tkver_ok() returns boolean
  language sql stable security definer
  set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'client_id', '') = ''
     and exists (select 1 from public.admins a where a.user_id = auth.uid())
$$;

alter table public.takeoff_versions enable row level security;
drop policy if exists tkver_read on public.takeoff_versions;
drop policy if exists tkver_add on public.takeoff_versions;
drop policy if exists tkver_delete on public.takeoff_versions;
create policy tkver_read   on public.takeoff_versions for select to authenticated using (public.tkver_ok());
create policy tkver_add    on public.takeoff_versions for insert to authenticated with check (public.tkver_ok());
create policy tkver_delete on public.takeoff_versions for delete to authenticated using (public.tkver_ok());
-- no update policy, and no update grant: a saved version can't be changed
revoke all on public.takeoff_versions from anon, authenticated;
grant select, insert, delete on public.takeoff_versions to authenticated;

commit;

-- ---------------------------------------------------------------- ROLLBACK (deletes every saved version)
-- drop table if exists public.takeoff_versions;
-- drop function if exists public.tkver_ok();

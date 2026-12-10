-- =====================================================================================================================
-- Alpha Operations: log of "Unlock to fix" on Complete takeoff progress (Ken, Dec 10)
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   A wall piece or area whose every stage is done shows as "✓ Complete" and is locked against taps.
--   The office and the job's foremen can unlock it from the hold menu to fix a mistake. This adds one table,
--   takeoff_unlocks, that records each unlock: which piece, who, when. The hold menu lists them.
--   * See: office, and anyone on the job.  * Add: office and the job's foremen (from the app).
--   * Nobody can change or delete a row: it is a log.  * Deleting a job deletes its rows.
--   Needs docs/takeoff-progress.sql (already run Dec 8) for tprog_can_read / tprog_can_write.
--   Until this is run, Unlock still works; it just isn't logged (the office sees a note).
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again.
--   Check: hold a ✓ Complete wall -> Unlock to fix -> hold it again: "Unlocked by <you>" shows.
-- =====================================================================================================================

begin;

create table if not exists public.takeoff_unlocks (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.jobs (id) on delete cascade,
  sheet_id    text not null,
  shape       text not null,
  seg         integer check (seg is null or seg >= 0),
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  by_name     text check (by_name is null or length(by_name) <= 80)
);
create index if not exists takeoff_unlocks_job_idx on public.takeoff_unlocks (job_id, shape);

alter table public.takeoff_unlocks enable row level security;
drop policy if exists tunl_read on public.takeoff_unlocks;
drop policy if exists tunl_add on public.takeoff_unlocks;
create policy tunl_read on public.takeoff_unlocks for select to authenticated using (public.tprog_can_read(job_id));
create policy tunl_add  on public.takeoff_unlocks for insert to authenticated
  with check (public.tprog_can_write(job_id) and created_by = auth.uid());
revoke all on public.takeoff_unlocks from anon, authenticated;
grant select, insert on public.takeoff_unlocks to authenticated;

commit;

-- ---------------------------------------------------------------- ROLLBACK
-- drop table if exists public.takeoff_unlocks;

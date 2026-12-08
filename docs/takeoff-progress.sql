-- =====================================================================================================================
-- Alpha Operations: job progress marked on the takeoff (Progress tab -> a sheet -> "Takeoff" mode)
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   Adds one table, takeoff_progress, and one read function, takeoff_progress_base.
--   * takeoff_progress: one row per piece of the takeoff marked done for one stage (framing, board, tape...):
--     which takeoff shape, which segment of it (a wall run is split at its corners), how far along it (a..b, 0..1),
--     who marked it and when. A row with a period is locked (Progress tab -> Lock progress) and stays as history.
--     The takeoff itself is never changed by marking progress.
--   * takeoff_progress_base(job): a read-only copy of the job's takeoff lines, areas and counts (positions, item
--     number / code / description / unit / height / color, sheet scales) so a foreman's phone can draw them and add
--     up footage. Nothing else from the takeoff (no bid sheet links), and no dollar amounts (the takeoff has none).
--   Who can do what:
--   * See: office users, and anyone on the job (foremen and view-only crew).
--   * Mark / change / remove: office users and the job's foremen (editor access). View-only crew can only look.
--   * Claude connector tokens can look but never mark (progress is marked in the app).
--   * Locked rows (Lock progress) can't be removed; only the office can change or unlock them.
--   * Deleting a job deletes its progress rows.
--   Nothing else changes: the takeoffs, marks and every other table and rule stay as they are.
--
--   Until this is run the app still works: the sheet's Takeoff button says it needs this one-time setup.
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again.
--   Check: open a job with a takeoff -> Progress -> a sheet -> Takeoff -> tap a wall. It turns the stage color.
--   To undo: run the ROLLBACK lines at the bottom (this deletes all progress marked on takeoffs).
--
-- ASSUMED (not visible from the repo): jobs.id is uuid; takeoffs has job_id (uuid) and data (jsonb); admins has
--   user_id (the office logins); members has job_id, user_id and role ('editor' / 'viewer').
--   Tested on a local Postgres 16 with stand-ins (supabase/tests/takeoff-progress-test.sql).
-- =====================================================================================================================

begin;

create table if not exists public.takeoff_progress (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.jobs (id) on delete cascade,
  sheet_id    text not null,
  shape       text not null,                       -- takeoff shape id
  item        text,                                -- takeoff item id (for totals when the shape is later removed)
  stage       text not null check (length(stage) between 1 and 40),
  seg         integer check (seg is null or seg >= 0),   -- segment of a wall run; null = the whole area / count
  a           real not null default 0 check (a >= 0 and a <= 1),
  b           real not null default 1 check (b >= 0 and b <= 1 and b > a),
  period      text check (period is null or length(period) <= 120),   -- 'YYYY-MM-DD|note' once locked
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  by_name     text check (by_name is null or length(by_name) <= 80)
);
create index if not exists takeoff_progress_job_idx on public.takeoff_progress (job_id, sheet_id);

-- may see a job's progress: office, or anyone on the job
create or replace function public.tprog_can_read(j uuid) returns boolean
  language sql stable security definer
  set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
      or exists (select 1 from public.members m where m.job_id = j and m.user_id = auth.uid())
$$;

-- office login (locked rows can only be changed or unlocked by the office)
create or replace function public.tprog_office() returns boolean
  language sql stable security definer
  set search_path = ''
as $$ select exists (select 1 from public.admins a where a.user_id = auth.uid()) $$;

-- may mark: office or the job's foremen (editor), from the app (not a Claude connector token)
create or replace function public.tprog_can_write(j uuid) returns boolean
  language sql stable security definer
  set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'client_id', '') = ''
     and (exists (select 1 from public.admins a where a.user_id = auth.uid())
       or exists (select 1 from public.members m where m.job_id = j and m.user_id = auth.uid() and m.role = 'editor'))
$$;

alter table public.takeoff_progress enable row level security;
drop policy if exists tprog_read on public.takeoff_progress;
drop policy if exists tprog_add on public.takeoff_progress;
drop policy if exists tprog_change on public.takeoff_progress;
drop policy if exists tprog_delete on public.takeoff_progress;
create policy tprog_read   on public.takeoff_progress for select to authenticated using (public.tprog_can_read(job_id));
create policy tprog_add    on public.takeoff_progress for insert to authenticated with check (public.tprog_can_write(job_id));
create policy tprog_change on public.takeoff_progress for update to authenticated
  using (public.tprog_can_write(job_id) and (period is null or public.tprog_office()))
  with check (public.tprog_can_write(job_id) and (period is null or public.tprog_office()));
create policy tprog_delete on public.takeoff_progress for delete to authenticated using (public.tprog_can_write(job_id) and period is null);
revoke all on public.takeoff_progress from anon, authenticated;
grant select, insert, update, delete on public.takeoff_progress to authenticated;

-- the takeoff's shapes for drawing and adding up progress (read only; office or anyone on the job)
create or replace function public.takeoff_progress_base(j uuid) returns jsonb
  language plpgsql stable security definer
  set search_path = ''
as $$
declare d jsonb;
begin
  if not public.tprog_can_read(j) then raise exception 'Only the office and people on this job can see its takeoff' using errcode = '42501'; end if;
  select t.data into d from public.takeoffs t where t.job_id = j;
  if d is null or jsonb_typeof(d) <> 'object' then return jsonb_build_object('items', '[]'::jsonb, 'shapes', '[]'::jsonb, 'scales', '{}'::jsonb); end if;
  return jsonb_build_object(
    'items',  coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', i -> 'id', 'n', i -> 'n', 'code', i -> 'code', 'desc', i -> 'desc',
                 'unit', i -> 'unit', 'h', i -> 'h', 'color', i -> 'color', 'sec', i -> 'sec')))
               from jsonb_array_elements(case when jsonb_typeof(d -> 'items') = 'array' then d -> 'items' else '[]'::jsonb end) i), '[]'::jsonb),
    'shapes', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', s -> 'id', 'item', s -> 'item', 'sheet', s -> 'sheet', 'k', s -> 'k',
                 'p', s -> 'p', 'arc', s -> 'arc', 'deduct', s -> 'deduct', 'h', s -> 'h')))
               from jsonb_array_elements(case when jsonb_typeof(d -> 'shapes') = 'array' then d -> 'shapes' else '[]'::jsonb end) s
               where s ->> 'k' in ('line', 'poly', 'count')), '[]'::jsonb),
    'scales', case when jsonb_typeof(d -> 'scales') = 'object' then d -> 'scales' else '{}'::jsonb end);
end $$;

revoke all on function public.tprog_office() from public;
grant execute on function public.tprog_office() to authenticated;
revoke all on function public.tprog_can_read(uuid) from public;
revoke all on function public.tprog_can_write(uuid) from public;
revoke all on function public.takeoff_progress_base(uuid) from public;
grant execute on function public.tprog_can_read(uuid) to authenticated;
grant execute on function public.tprog_can_write(uuid) to authenticated;
grant execute on function public.takeoff_progress_base(uuid) to authenticated;

commit;

-- ---------------------------------------------------------------- ROLLBACK (deletes all progress marked on takeoffs)
-- drop table if exists public.takeoff_progress;
-- drop function if exists public.takeoff_progress_base(uuid);
-- drop function if exists public.tprog_can_write(uuid);
-- drop function if exists public.tprog_can_read(uuid);
-- drop function if exists public.tprog_office();

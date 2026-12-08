-- =====================================================================================================================
-- Alpha Operations: Job results (Jobs page -> Results), office only
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   Adds two tables. Nothing else changes.
--   * job_results: one row per job number with where the job ended up (or stands, if still open): contract, billed,
--     bid cost vs final cost, labor / material / travel / other bid vs actual, each cost code bid vs actual, and the
--     job's type, size, GC, location, PM / estimator, start / finish and the year it counts in. Filled from each job's
--     QuickBooks Job Cost sheet (newest dated tab).
--   * job_overhead: one row per year with the office overhead rate used for "profit after overhead".
--   Who can do what:
--   * Only office logins (public.admins) can see or change these rows. Foremen and view-only crew never can.
--   * Claude connector tokens can look but never change them.
--   This file holds NO job data. The one-time load of past jobs is a separate private file kept in SharePoint.
--
--   Until this is run the app still works: Jobs -> Results says it needs this one-time setup.
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again (keeps rows already loaded).
--   Check: Jobs -> Results shows "No job results loaded yet" instead of the setup message.
--   To undo: run the ROLLBACK lines at the bottom (this deletes the loaded results; the job cost sheets are untouched).
--
-- ASSUMED (not visible from the repo): admins has user_id (the office logins).
--   Tested on a local Postgres 16 with stand-ins (supabase/tests/job-results-test.sql).
-- =====================================================================================================================

begin;

create table if not exists public.job_results (
  job_no      text primary key check (job_no ~ '^[0-9]{1,6}$'),
  name        text not null check (length(name) between 1 and 160),
  status      text not null default 'done' check (status in ('done', 'open')),
  year        integer check (year is null or year between 2000 and 2100),   -- year most of the cost was spent
  type        text check (type is null or length(type) <= 60),
  size        text check (size is null or length(size) <= 40),
  gc          text check (gc is null or length(gc) <= 120),
  loc         text check (loc is null or length(loc) <= 120),
  pm          text check (pm is null or length(pm) <= 80),                -- PM / estimator (Job Start Form)
  start_date  date,
  finish_date date,
  as_of       text check (as_of is null or length(as_of) <= 60),          -- job cost tab the numbers came from
  contract    numeric(14,2) not null default 0,
  billed      numeric(14,2) not null default 0,
  bid_cost    numeric(14,2),
  cost        numeric(14,2) not null default 0,
  bid_labor   numeric(14,2) not null default 0,
  labor       numeric(14,2) not null default 0,
  bid_mat     numeric(14,2) not null default 0,
  mat         numeric(14,2) not null default 0,
  bid_travel  numeric(14,2) not null default 0,
  travel      numeric(14,2) not null default 0,
  bid_other   numeric(14,2) not null default 0,
  other       numeric(14,2) not null default 0,
  codes       jsonb not null default '{}'::jsonb check (jsonb_typeof(codes) = 'object'),  -- {"112": [bid, actual], ...}
  note        text check (note is null or length(note) <= 500),
  source      text not null default 'job cost sheet' check (length(source) <= 40),
  updated_at  timestamptz not null default now()
);

create table if not exists public.job_overhead (
  year        integer primary key check (year between 2000 and 2100),
  rate        numeric(6,4) not null check (rate >= 0 and rate < 1),       -- 0.235 = 23.5% of contract
  note        text check (note is null or length(note) <= 300),
  updated_at  timestamptz not null default now()
);

-- office login, from the app (not a Claude connector token) for changes
create or replace function public.jres_office() returns boolean
  language sql stable security definer
  set search_path = ''
as $$ select exists (select 1 from public.admins a where a.user_id = auth.uid()) $$;

create or replace function public.jres_can_write() returns boolean
  language sql stable security definer
  set search_path = ''
as $$ select coalesce(auth.jwt() ->> 'client_id', '') = '' and exists (select 1 from public.admins a where a.user_id = auth.uid()) $$;

alter table public.job_results enable row level security;
alter table public.job_overhead enable row level security;
drop policy if exists jres_read   on public.job_results;
drop policy if exists jres_add    on public.job_results;
drop policy if exists jres_change on public.job_results;
drop policy if exists jres_delete on public.job_results;
create policy jres_read   on public.job_results for select to authenticated using (public.jres_office());
create policy jres_add    on public.job_results for insert to authenticated with check (public.jres_can_write());
create policy jres_change on public.job_results for update to authenticated using (public.jres_can_write()) with check (public.jres_can_write());
create policy jres_delete on public.job_results for delete to authenticated using (public.jres_can_write());
drop policy if exists johd_read   on public.job_overhead;
drop policy if exists johd_add    on public.job_overhead;
drop policy if exists johd_change on public.job_overhead;
drop policy if exists johd_delete on public.job_overhead;
create policy johd_read   on public.job_overhead for select to authenticated using (public.jres_office());
create policy johd_add    on public.job_overhead for insert to authenticated with check (public.jres_can_write());
create policy johd_change on public.job_overhead for update to authenticated using (public.jres_can_write()) with check (public.jres_can_write());
create policy johd_delete on public.job_overhead for delete to authenticated using (public.jres_can_write());
revoke all on public.job_results, public.job_overhead from anon, authenticated;
grant select, insert, update, delete on public.job_results, public.job_overhead to authenticated;

revoke all on function public.jres_office() from public;
revoke all on function public.jres_can_write() from public;
grant execute on function public.jres_office() to authenticated;
grant execute on function public.jres_can_write() to authenticated;

commit;

-- ---------------------------------------------------------------- ROLLBACK (deletes the loaded job results)
-- drop table if exists public.job_results;
-- drop table if exists public.job_overhead;
-- drop function if exists public.jres_can_write();
-- drop function if exists public.jres_office();

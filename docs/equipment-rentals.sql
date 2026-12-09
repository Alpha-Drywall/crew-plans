-- =====================================================================================================================
-- Alpha Operations: equipment rentals (Materials tab -> Rentals)
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   Adds two tables:
--   * equipment_rentals: one row per lift / piece of equipment on rent on a job (what, vendor, rep email, contract #,
--     on-rent date, called-off date and who called it off, note).
--   * equipment_rental_rates: the day / week / 4-week rates for a rental. Office only, so foremen never see $.
--   Who can do what:
--   * See rentals: office users, and the job's foremen (editor access).
--   * Add a rental: office users and the job's foremen.
--   * Call off: office users and the job's foremen, only through rental_call_off() (sets the off date once).
--   * Change or delete a rental: office only.
--   * Rates: office only (see, add, change, delete).
--   * Deleting a job deletes its rentals; deleting a rental deletes its rates.
--   Nothing else changes. Until this is run the app still works: the Rentals card says it needs a one-time setup.
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again.
--   To undo: run the ROLLBACK lines at the bottom (deletes every saved rental).
--
-- ASSUMED (same as docs/toolbox-talks.sql): jobs.id is uuid; admins has user_id; members has job_id, user_id and role.
--   Tested on a local Postgres 16 with stand-ins (supabase/tests/equipment-rentals-test.sql).
-- =====================================================================================================================

begin;

create table if not exists public.equipment_rentals (
  id           uuid primary key default gen_random_uuid(),
  job_id       uuid not null references public.jobs (id) on delete cascade,
  item         text not null check (length(item) between 1 and 80),
  vendor       text check (vendor is null or length(vendor) <= 60),
  rep_email    text check (rep_email is null or length(rep_email) <= 120),
  contract_no  text check (contract_no is null or length(contract_no) <= 40),
  on_date      date not null,
  off_date     date,
  off_by       uuid,
  off_name     text check (off_name is null or length(off_name) <= 60),
  note         text check (note is null or length(note) <= 300),
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  updated_at   timestamptz not null default now(),
  constraint equipment_rentals_dates check (off_date is null or off_date >= on_date)
);
create index if not exists equipment_rentals_job_idx on public.equipment_rentals (job_id, on_date desc);
create index if not exists equipment_rentals_open_idx on public.equipment_rentals (on_date) where off_date is null;

create table if not exists public.equipment_rental_rates (
  rental_id  uuid primary key references public.equipment_rentals (id) on delete cascade,
  day        numeric check (day is null or day >= 0),
  week       numeric check (week is null or week >= 0),
  month      numeric check (month is null or month >= 0),
  updated_at timestamptz not null default now()
);

create or replace function public.rent_office() returns boolean
  language sql stable security definer
  set search_path = ''
as $$ select exists (select 1 from public.admins a where a.user_id = auth.uid()) $$;

create or replace function public.rent_can(j uuid) returns boolean
  language sql stable security definer
  set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
      or exists (select 1 from public.members m where m.job_id = j and m.user_id = auth.uid() and m.role = 'editor')
$$;

-- call off: office or the job's foremen; sets the off date once (office can change it later with a normal update)
create or replace function public.rental_call_off(p_id uuid, p_date date, p_name text default null) returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare r public.equipment_rentals;
begin
  select * into r from public.equipment_rentals where id = p_id;
  if not found or not public.rent_can(r.job_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if r.off_date is not null then raise exception 'already called off' using errcode = '22023'; end if;
  if p_date is null or p_date < r.on_date or p_date > current_date + 7 then raise exception 'bad date' using errcode = '22023'; end if;
  update public.equipment_rentals
     set off_date = p_date, off_by = auth.uid(), off_name = left(nullif(trim(p_name), ''), 60), updated_at = now()
   where id = p_id;
end $$;
revoke all on function public.rental_call_off(uuid, date, text) from public, anon;
grant execute on function public.rental_call_off(uuid, date, text) to authenticated;

alter table public.equipment_rentals enable row level security;
alter table public.equipment_rental_rates enable row level security;
drop policy if exists rent_read on public.equipment_rentals;
drop policy if exists rent_add on public.equipment_rentals;
drop policy if exists rent_change on public.equipment_rentals;
drop policy if exists rent_delete on public.equipment_rentals;
create policy rent_read   on public.equipment_rentals for select to authenticated using (public.rent_can(job_id));
create policy rent_add    on public.equipment_rentals for insert to authenticated
  with check (public.rent_can(job_id) and off_date is null and off_by is null and off_name is null);
create policy rent_change on public.equipment_rentals for update to authenticated using (public.rent_office()) with check (public.rent_office());
create policy rent_delete on public.equipment_rentals for delete to authenticated using (public.rent_office());
drop policy if exists rent_rates on public.equipment_rental_rates;
create policy rent_rates on public.equipment_rental_rates for all to authenticated using (public.rent_office()) with check (public.rent_office());
revoke all on public.equipment_rentals, public.equipment_rental_rates from anon, authenticated;
grant select, insert, update, delete on public.equipment_rentals, public.equipment_rental_rates to authenticated;

commit;

-- ROLLBACK (only to undo):
-- drop table if exists public.equipment_rental_rates; drop table if exists public.equipment_rentals;
-- drop function if exists public.rental_call_off(uuid, date, text); drop function if exists public.rent_can(uuid); drop function if exists public.rent_office();

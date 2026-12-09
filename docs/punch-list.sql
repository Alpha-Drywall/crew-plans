-- =====================================================================================================================
-- Alpha Operations: punch list (Plans tab -> Punch list; a pin of type Punch on a sheet)
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   Adds four columns to the existing pins table so a pin can be a punch item:
--     punch        true for a punch item (its kind stays 'issue', so anything that reads pins today still works)
--     punch_no     the GC's item number, if the GC numbered it (text, e.g. 14 or A-3)
--     punch_for    whose work it is (Alpha, Painter, Electrician...)
--     done_photos  photos of the fixed work, taken when it is marked done
--   Nothing else changes: who can see, add, change and delete pins stays exactly as it is today, and every pin
--   already saved stays the same (punch = false, no number, no done photos).
--
--   Until this is run the app still works: picking Punch on a pin or opening the Punch list says it needs a
--   one-time setup by the office.
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again.
--   Check: open a sheet -> add a pin -> Punch -> Save. Plans tab -> Punch list shows it.
--   To undo: run the ROLLBACK lines at the bottom (punch items turn back into plain Issue pins).
--
-- Tested on a local Postgres 16 with a stand-in pins table (supabase/tests/punch-list-test.sql).
-- =====================================================================================================================

begin;
alter table public.pins add column if not exists punch boolean not null default false;
alter table public.pins add column if not exists punch_no text;
alter table public.pins add column if not exists punch_for text;
alter table public.pins add column if not exists done_photos jsonb not null default '[]'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'pins_punch_no_len') then
    alter table public.pins add constraint pins_punch_no_len check (punch_no is null or length(punch_no) <= 20);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pins_punch_for_len') then
    alter table public.pins add constraint pins_punch_for_len check (punch_for is null or length(punch_for) <= 40);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'pins_done_photos_arr') then
    alter table public.pins add constraint pins_done_photos_arr check (jsonb_typeof(done_photos) = 'array' and jsonb_array_length(done_photos) <= 20);
  end if;
end $$;
create index if not exists pins_punch_idx on public.pins (job_id) where punch;
commit;

-- ---------------------------------------------------------------- ROLLBACK
-- alter table public.pins drop column if exists punch, drop column if exists punch_no, drop column if exists punch_for, drop column if exists done_photos;

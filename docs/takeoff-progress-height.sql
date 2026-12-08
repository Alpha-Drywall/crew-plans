-- Partial-height progress (Ken, Dec 8 2026): a done piece can cover only part of a wall's height, e.g. fire tape 0-10 ft on Dalling's walls
-- and level 4 finish from 10 ft to the top. Run ONCE in the Supabase SQL editor, after docs/takeoff-progress.sql. Safe to run again.
--   z0 = feet from the floor where the done part starts, z1 = where it ends. Both empty = full height (every piece marked so far).
--   The app counts a piece by area: 0-10 ft of a 17 ft wall = 10/17 of that wall.
-- Nothing else changes: the same rules decide who can see, mark and change pieces.
alter table public.takeoff_progress add column if not exists z0 real;
alter table public.takeoff_progress add column if not exists z1 real;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'takeoff_progress_z_ok') then
    alter table public.takeoff_progress add constraint takeoff_progress_z_ok
      check ((z0 is null or z0 >= 0) and (z1 is null or z1 > 0) and (z0 is null or z1 is null or z1 > z0));
  end if;
end $$;
-- To undo: alter table public.takeoff_progress drop constraint if exists takeoff_progress_z_ok, drop column if exists z0, drop column if exists z1;

-- Alpha Operations: mark one side of a wall done (Progress -> Takeoff mode -> Sides: One). Run once in Supabase SQL Editor.
-- Adds takeoff_progress.side: null = both sides (every mark saved before this), 1 / 2 = one face of the wall (left / right of the way it was drawn).
-- Nothing else changes: the same row rules (who can see / mark / lock) apply. Safe to run twice.
alter table public.takeoff_progress add column if not exists side smallint;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'takeoff_progress_side_ok') then
    alter table public.takeoff_progress add constraint takeoff_progress_side_ok check (side is null or side in (1, 2));
  end if;
end $$;
notify pgrst, 'reload schema';
-- To undo: alter table public.takeoff_progress drop constraint if exists takeoff_progress_side_ok, drop column if exists side;

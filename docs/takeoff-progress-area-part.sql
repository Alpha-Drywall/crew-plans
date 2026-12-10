-- Part of an area done (Ken, Dec 10 2026): a ceiling is often one huge takeoff area, so crews drag a box over just the part that is done.
-- Run ONCE in the Supabase SQL editor, after docs/takeoff-progress.sql. Safe to run again.
--   clip = the box as [x0, y0, x1, y1], fractions (0..1) of the sheet. Empty = the whole area (every area marked so far).
--   The app trims the box to the area's outline and counts the share of the area's SF inside it; overlapping boxes count once.
-- Nothing else changes: the same rules decide who can see, mark and change pieces.
alter table public.takeoff_progress add column if not exists clip jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'takeoff_progress_clip_ok') then
    alter table public.takeoff_progress add constraint takeoff_progress_clip_ok
      check (clip is null or (jsonb_typeof(clip) = 'array' and jsonb_array_length(clip) = 4));
  end if;
end $$;
-- To undo: alter table public.takeoff_progress drop constraint if exists takeoff_progress_clip_ok, drop column if exists clip;

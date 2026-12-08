-- Works for: which company each crew member works for (blank = Alpha, or a sub such as Alvarez Construction).
-- Set once per worker on Time cards > Crew list & rates (office). Time cards fill it in; a card can change it for one worker.
-- Run once in the Supabase SQL editor. Safe to run twice. Nothing else changes: existing rows stay blank (Alpha).
alter table public.crew_roster add column if not exists works_for text check (works_for is null or char_length(works_for) <= 60);
-- CHECK: select column_name from information_schema.columns where table_name = 'crew_roster' and column_name = 'works_for';

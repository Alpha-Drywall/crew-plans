-- =====================================================================================================================
-- Alpha Operations: pins reach the office (Plans tab -> 📍 Pin; Ken + Josh, Dec 10)
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   Adds four columns to the existing pins table:
--     replies    the answers under a pin, oldest first: [{by, n (name), o (true = office), at, t (text)}], at most 50
--     teams_at   when the server sent (or started sending) the Teams note for an Issue / Question / Extra work pin
--     teams_to   who got that Teams note (emails)
--     teams_err  why it could not be sent, if it could not
--   Nothing else changes: who can see, add, change and delete pins stays exactly as it is today. Every pin already saved
--   gets no replies, and every pin older than this file is marked as already pinged (teams_at = its own created_at), so
--   running this never sends a flood of Teams notes for old pins.
--
--   Until this is run the app still works: pins save as before, Reply says it needs a one-time setup, and the server's
--   pin pings say "Pin pings need docs/pin-replies.sql run once".
--
-- OPTIONAL SETTINGS (office_settings key 'pin_ping'): {"to": ["josh@alpha-drywall.com"], "cc": [], "off": false}
--   to  = who gets the note when the job has no PM (default Josh); cc = always added; off = true stops the notes.
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again.
--   Check: open a sheet on a job with a PM -> 📍 Pin -> Question -> Save. Within a minute the PM gets a Teams note, and the
--   pin says "Sent to the office on Teams". Open the pin as office -> Reply.
--   To undo: run the ROLLBACK lines at the bottom (replies and Teams stamps are dropped; pins stay).
-- =====================================================================================================================

begin;
alter table public.pins add column if not exists replies jsonb not null default '[]'::jsonb;
alter table public.pins add column if not exists teams_at timestamptz;
alter table public.pins add column if not exists teams_to text;
alter table public.pins add column if not exists teams_err text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'pins_replies_arr') then
    alter table public.pins add constraint pins_replies_arr check (jsonb_typeof(replies) = 'array' and jsonb_array_length(replies) <= 50);
  end if;
end $$;
-- pins made before this file never get a Teams note (only new ones do)
update public.pins set teams_at = created_at where teams_at is null and created_at < now() - interval '1 minute';
create index if not exists pins_teams_todo on public.pins (created_at) where teams_at is null;
commit;

-- ROLLBACK (only if you want to take it out again):
-- begin;
-- drop index if exists public.pins_teams_todo;
-- alter table public.pins drop constraint if exists pins_replies_arr;
-- alter table public.pins drop column if exists replies, drop column if exists teams_at, drop column if exists teams_to, drop column if exists teams_err;
-- commit;

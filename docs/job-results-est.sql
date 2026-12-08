-- =====================================================================================================================
-- Alpha Operations: Job results, "Bid by" (estimator) column
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   Adds one empty column, job_results.est = who bid the job, for the Jobs -> Results "Bid by | Ran by" switch.
--   Blank means the PM bid it too (true on ~99% of jobs), so nothing needs filling in.
--   Fill it only on jobs where someone else bid it: open the job on Jobs -> Results and pick "Bid by".
--   Same rules as the rest of the table (office logins only); no data is changed.
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again.
--   Until it is run the app still works; only saving a "Bid by" name says it needs this.
--   To undo: alter table public.job_results drop column if exists est;
-- =====================================================================================================================

begin;
alter table public.job_results add column if not exists est text check (est is null or length(est) <= 80);
comment on column public.job_results.est is 'Who bid the job (estimator), when not the PM. Blank = the PM bid it.';
commit;

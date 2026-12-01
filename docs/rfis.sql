-- =====================================================================================================================
-- Alpha Operations: RFIs from the field (Draft RFI)
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   Each job's RFI log lives in job_budget.labor.rfis (RFI 001, 002, ...). The office already saves it straight to
--   job_budget from the app. Foremen can't write job_budget (it also holds the budget, billing and pay rates), so this
--   adds two small database functions they use instead:
--     * rfi_list(job)       -> the job's RFIs (only the RFI list, never the rest of the budget row)
--     * rfi_save(job, rfi)  -> adds a new RFI with the next number, or changes one already there (its number, who started
--                              it and when stay as they were). Returns the whole RFI list.
--     * rfi_pm_email(job)   -> the job's PM's email, so a foreman's Email RFI can copy (CC) the PM
--   All three work only for the office and for the job's foremen (job members with editor access). View-only crew, people on
--   other jobs and Claude connector tokens are refused. Saving locks the job's budget row for that moment, so two people
--   saving at once can't take the same number or lose each other's RFI. Nothing else on job_budget is touched.
--
--   Until this is run, the office can use RFIs fully; a foreman who tries to save one gets "RFIs from the field need a
--   one-time setup by the office first".
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again (it replaces its functions).
--   Check: signed in to the app as a foreman on a job, + Draft RFI on the Plans tab saves RFI 001.
--   To undo: run the ROLLBACK lines at the bottom.
--
-- ASSUMED (not visible from the repo): job_budget has job_id (unique), labor jsonb and updated_at; members has job_id,
--   user_id and role ('editor' / 'viewer'); admins has user_id and email; jobs.pm is the PM's admins id. Tested on a local Postgres 16 with stand-ins
--   (supabase/tests/connector-guard-test.sql loads this file).
-- =====================================================================================================================

begin;

-- who may see and save RFIs on a job: office users, or a member of that job with editor access
create or replace function public.rfi_can(j uuid) returns boolean
  language sql stable security definer
  set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
      or exists (select 1 from public.members m where m.job_id = j and m.user_id = auth.uid() and m.role = 'editor')
$$;

create or replace function public.rfi_list(j uuid) returns jsonb
  language plpgsql stable security definer
  set search_path = ''
as $$
declare L jsonb;
begin
  if not public.rfi_can(j) then raise exception 'Only the office and the job''s foremen can see its RFIs' using errcode = '42501'; end if;
  select b.labor -> 'rfis' into L from public.job_budget b where b.job_id = j;
  return case when jsonb_typeof(L) = 'array' then L else '[]'::jsonb end;
end $$;

create or replace function public.rfi_save(j uuid, r jsonb) returns jsonb
  language plpgsql volatile security definer
  set search_path = ''
as $$
declare L jsonb; list jsonb; rec jsonb; nmax int; i int; found boolean := false;
        now_t text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if coalesce(auth.jwt() ->> 'client_id', '') <> '' then raise exception 'RFIs are saved from the app, not through the Claude connector' using errcode = '42501'; end if;
  if not public.rfi_can(j) then raise exception 'Only the office and the job''s foremen can save its RFIs' using errcode = '42501'; end if;
  if r is null or jsonb_typeof(r) <> 'object' or coalesce(r ->> 'id', '') = '' or length(r::text) > 20000 then
    raise exception 'That RFI is not complete' using errcode = '22023';
  end if;
  if r ? 'status' and coalesce(r ->> 'status', '') not in ('draft', 'sent', 'answered', 'closed') then
    raise exception 'Unknown RFI status: %', r ->> 'status' using errcode = '22023';
  end if;
  insert into public.job_budget (job_id, labor) values (j, '{}'::jsonb) on conflict (job_id) do nothing;
  select coalesce(b.labor, '{}'::jsonb) into L from public.job_budget b where b.job_id = j for update;
  list := case when jsonb_typeof(L -> 'rfis') = 'array' then L -> 'rfis' else '[]'::jsonb end;
  for i in 0 .. jsonb_array_length(list) - 1 loop
    if list -> i ->> 'id' = r ->> 'id' then
      -- an RFI already there: keep its number, id and who / when it was started
      rec := (list -> i) || (r - 'n' - 'id' - 'at' - 'by' - 'by_id') || jsonb_build_object('upd_at', now_t);
      list := jsonb_set(list, array[i::text], rec);
      found := true;
      exit;
    end if;
  end loop;
  if not found then
    select coalesce(max((e ->> 'n')::int), 0) into nmax from jsonb_array_elements(list) e where (e ->> 'n') ~ '^[0-9]{1,6}$';
    rec := jsonb_build_object('status', 'draft') || r || jsonb_build_object('n', nmax + 1, 'at', coalesce(nullif(r ->> 'at', ''), now_t), 'by_id', auth.uid(), 'upd_at', now_t);
    list := list || jsonb_build_array(rec);
  end if;
  update public.job_budget set labor = L || jsonb_build_object('rfis', list), updated_at = now() where job_id = j;
  return list;
end $$;

create or replace function public.rfi_pm_email(j uuid) returns text
  language plpgsql stable security definer
  set search_path = ''
as $$
declare e text;
begin
  if not public.rfi_can(j) then raise exception 'Only the office and the job''s foremen can see this' using errcode = '42501'; end if;
  select a.email into e from public.jobs jb join public.admins a on a.id = jb.pm where jb.id = j;
  return e;
end $$;

revoke all on function public.rfi_can(uuid) from public;
revoke all on function public.rfi_pm_email(uuid) from public;
grant execute on function public.rfi_pm_email(uuid) to authenticated;
revoke all on function public.rfi_list(uuid) from public;
revoke all on function public.rfi_save(uuid, jsonb) from public;
grant execute on function public.rfi_can(uuid) to authenticated;
grant execute on function public.rfi_list(uuid) to authenticated;
grant execute on function public.rfi_save(uuid, jsonb) to authenticated;

commit;

-- =====================================================================================================================
-- ROLLBACK (removes the functions; the RFIs already saved stay in job_budget.labor.rfis). Copy, uncomment, run.
-- =====================================================================================================================
-- drop function if exists public.rfi_save(uuid, jsonb);
-- drop function if exists public.rfi_list(uuid);
-- drop function if exists public.rfi_pm_email(uuid);
-- drop function if exists public.rfi_can(uuid);

-- Local test of docs/takeoff-progress-height.sql on a plain Postgres 16, on top of the takeoff progress test database:
--   createdb tphtest && psql -d tphtest -v ON_ERROR_STOP=1 -qtA -f supabase/tests/takeoff-progress-test.sql && psql -d tphtest -v ON_ERROR_STOP=1 -qtA -f supabase/tests/takeoff-progress-height-test.sql
-- Loads the file twice (re-run safe); a foreman can mark 0-10 ft; bad bands are refused; old rows stay full height.
reset role;
insert into public.jobs values ('11111111-1111-1111-1111-111111111111', 'TEST JOB') on conflict do nothing;
insert into public.takeoff_progress (job_id, sheet_id, shape, item, stage, seg, a, b) values ('11111111-1111-1111-1111-111111111111', 'sh1', 's1', 'i1', 'framing', 0, 0, 1);
\i docs/takeoff-progress-height.sql
\i docs/takeoff-progress-height.sql
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1"}', false);
insert into public.takeoff_progress (job_id, sheet_id, shape, item, stage, seg, a, b, z0, z1)
  values ('11111111-1111-1111-1111-111111111111', 'sh1', 's1', 'i1', 'tape', 0, 0, 1, 0, 10);
do $$ begin
  if (select count(*) from public.takeoff_progress where stage = 'tape' and z0 = 0 and z1 = 10) <> 1 then raise exception 'foreman 0-10 ft not saved'; end if;
  begin insert into public.takeoff_progress (job_id, sheet_id, shape, item, stage, seg, a, b, z0, z1)
    values ('11111111-1111-1111-1111-111111111111', 'sh1', 's1', 'i1', 'tape', 0, 0, 1, 10, 5); raise exception 'upside-down band was saved';
  exception when check_violation then null; end;
  begin insert into public.takeoff_progress (job_id, sheet_id, shape, item, stage, seg, a, b, z0, z1)
    values ('11111111-1111-1111-1111-111111111111', 'sh1', 's1', 'i1', 'tape', 0, 0, 1, -1, 5); raise exception 'below-floor band was saved';
  exception when check_violation then null; end;
  if exists (select 1 from public.takeoff_progress where stage <> 'tape' and (z0 is not null or z1 is not null)) then raise exception 'old rows changed'; end if;
end $$;
select 'ALL TAKEOFF PROGRESS HEIGHT CHECKS PASSED';

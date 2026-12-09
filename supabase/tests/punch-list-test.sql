-- Local test of docs/punch-list.sql on a plain Postgres 16 with a stand-in pins table.
--   createdb punchtest && psql -d punchtest -v ON_ERROR_STOP=1 -qtA -f supabase/tests/punch-list-test.sql
create table public.pins (id uuid primary key default gen_random_uuid(), job_id uuid, sheet_id text, layer text, x real, y real, kind text, text text, photos jsonb default '[]', status text default 'open');
insert into public.pins (job_id, sheet_id, layer, kind, text) values (gen_random_uuid(), 's1', 'plans', 'issue', 'old pin');
\i docs/punch-list.sql
\i docs/punch-list.sql
do $$ begin
  if (select punch from public.pins) is not false or (select done_photos from public.pins) <> '[]'::jsonb then raise exception 'old pin changed'; end if;
  insert into public.pins (job_id, sheet_id, layer, kind, text, punch, punch_no, punch_for) values (gen_random_uuid(), 's1', 'plans', 'issue', 'patch', true, '14', 'Alpha');
  if (select count(*) from public.pins where punch) <> 1 then raise exception 'punch insert'; end if;
  begin insert into public.pins (kind, punch_no) values ('issue', repeat('x', 21)); raise exception 'long number allowed'; exception when check_violation then null; end;
  begin insert into public.pins (kind, done_photos) values ('issue', '{}'); raise exception 'non-array allowed'; exception when check_violation then null; end;
end $$;
select 'ALL PUNCH LIST CHECKS PASSED';

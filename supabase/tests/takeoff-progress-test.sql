-- Local test of docs/takeoff-progress.sql on a plain Postgres 16 (NOT Supabase): auth.jwt() / auth.uid() and roles are stand-ins.
-- Run on an EMPTY scratch database:
--   createdb tprogtest && psql -d tprogtest -v ON_ERROR_STOP=1 -qtA -f supabase/tests/takeoff-progress-test.sql
-- Loads the file twice (re-run safe), then checks as an office login, a foreman, view-only crew, someone not on the job
-- and a Claude connector token. Ends with "ALL TAKEOFF PROGRESS CHECKS PASSED".
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; end $$;
create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant usage on schema auth to anon, authenticated;
create table public.admins (id text primary key, name text, user_id uuid, email text);
create table public.jobs (id uuid primary key default gen_random_uuid(), name text);
create table public.members (job_id uuid, user_id uuid, role text);
create table public.takeoffs (job_id uuid primary key, data jsonb, rev int);
insert into public.admins values ('o1', 'Ken', '00000000-0000-0000-0000-0000000000a1', 'ken@example.com');
insert into public.jobs values ('11111111-1111-1111-1111-111111111111', 'TEST JOB'), ('22222222-2222-2222-2222-222222222222', 'OTHER JOB');
insert into public.members values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000f1', 'editor'),
                                  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', 'viewer');
insert into public.takeoffs values ('11111111-1111-1111-1111-111111111111',
  '{"v":1,"items":[{"id":"i1","n":1,"code":"A1","desc":"Wall","unit":"LF","h":10,"color":"#f00","fr":{"x":1},"note":"secret"}],
    "shapes":[{"id":"s1","item":"i1","sheet":"sh1","k":"line","p":[0,0,0.5,0,0.5,0.5]},{"id":"s2","item":"i1","sheet":"sh1","k":"frame","p":[0,0]},{"id":"s3","item":"i1","sheet":"sh1","k":"poly","p":[0,0,1,0,1,1],"deduct":true}],
    "scales":{"sh1":{"fpp":0.1}},"sent":{"i1":"row 4"}}', 3);

\i docs/takeoff-progress.sql
\i docs/takeoff-progress.sql

set role authenticated;

-- office: base has lines/areas/counts only, item fields trimmed, no bid sheet links
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', false);
do $$ declare b jsonb := public.takeoff_progress_base('11111111-1111-1111-1111-111111111111'); begin
  if jsonb_array_length(b -> 'shapes') <> 2 then raise exception 'base should have the line and the area only, got %', b -> 'shapes'; end if;
  if b ? 'sent' or (b -> 'items' -> 0) ? 'fr' or (b -> 'items' -> 0) ? 'note' then raise exception 'base leaked extra takeoff fields: %', b; end if;
  if (b -> 'items' -> 0 ->> 'h') <> '10' or (b -> 'scales' -> 'sh1' ->> 'fpp') <> '0.1' then raise exception 'base lost height or scale: %', b; end if;
  if (b -> 'shapes' -> 1 ->> 'deduct') <> 'true' then raise exception 'base lost deduct'; end if;
end $$;
do $$ declare b jsonb := public.takeoff_progress_base('22222222-2222-2222-2222-222222222222'); begin
  if jsonb_array_length(b -> 'shapes') <> 0 then raise exception 'job with no takeoff should give an empty base'; end if; end $$;
insert into public.takeoff_progress (job_id, sheet_id, shape, item, stage, seg, by_name) values ('11111111-1111-1111-1111-111111111111', 'sh1', 's1', 'i1', 'framing', 0, 'Ken');
do $$ begin if (select created_by from public.takeoff_progress limit 1) <> '00000000-0000-0000-0000-0000000000a1' then raise exception 'created_by should default to the login'; end if; end $$;
do $$ begin
  begin insert into public.takeoff_progress (job_id, sheet_id, shape, stage, a, b) values ('11111111-1111-1111-1111-111111111111', 'sh1', 's1', 'board', 0.6, 0.4);
    raise exception 'b before a should be refused'; exception when check_violation then null; end;
end $$;

-- foreman (editor): sees, marks, removes own job's progress; not another job's
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1"}', false);
do $$ begin if (select count(*) from public.takeoff_progress) <> 1 then raise exception 'foreman should see the job progress'; end if; end $$;
do $$ declare b jsonb := public.takeoff_progress_base('11111111-1111-1111-1111-111111111111'); begin
  if jsonb_array_length(b -> 'shapes') <> 2 then raise exception 'foreman should read the base'; end if; end $$;
insert into public.takeoff_progress (job_id, sheet_id, shape, item, stage, seg) values ('11111111-1111-1111-1111-111111111111', 'sh1', 's1', 'i1', 'framing', 1);
insert into public.takeoff_progress (job_id, sheet_id, shape, item, stage) values ('11111111-1111-1111-1111-111111111111', 'sh1', 's3', 'i1', 'board');
delete from public.takeoff_progress where stage = 'board';
do $$ begin if (select count(*) from public.takeoff_progress) <> 2 then raise exception 'foreman should add and remove'; end if; end $$;
do $$ begin
  begin insert into public.takeoff_progress (job_id, sheet_id, shape, stage) values ('22222222-2222-2222-2222-222222222222', 'sh9', 'x', 'framing');
    raise exception 'foreman marked a job he is not on'; exception when insufficient_privilege then null; end;
  begin perform public.takeoff_progress_base('22222222-2222-2222-2222-222222222222'); raise exception 'foreman read another job takeoff';
    exception when insufficient_privilege then null; end;
end $$;

-- office locks a period; foreman can't remove or unlock locked rows
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', false);
update public.takeoff_progress set period = '2026-12-01|per Pepe' where period is null and seg = 0;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1"}', false);
delete from public.takeoff_progress where seg = 0;
update public.takeoff_progress set period = null where seg = 0;
do $$ begin if (select period from public.takeoff_progress where seg = 0) is distinct from '2026-12-01|per Pepe' then raise exception 'foreman changed a locked row'; end if; end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', false);
update public.takeoff_progress set period = null where seg = 0;
do $$ begin if (select period from public.takeoff_progress where seg = 0) is not null then raise exception 'office should unlock'; end if; end $$;

-- view-only crew: sees, can't mark
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1"}', false);
do $$ begin if (select count(*) from public.takeoff_progress) <> 2 then raise exception 'crew should see progress'; end if;
  begin insert into public.takeoff_progress (job_id, sheet_id, shape, stage) values ('11111111-1111-1111-1111-111111111111', 'sh1', 's1', 'tape');
    raise exception 'view-only crew marked progress'; exception when insufficient_privilege then null; end;
end $$;
delete from public.takeoff_progress;
do $$ begin if (select count(*) from public.takeoff_progress) <> 2 then raise exception 'view-only crew deleted progress'; end if; end $$;

-- someone not on the job: sees nothing
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d9"}', false);
do $$ begin if (select count(*) from public.takeoff_progress) <> 0 then raise exception 'outsider saw progress'; end if;
  begin perform public.takeoff_progress_base('11111111-1111-1111-1111-111111111111'); raise exception 'outsider read the takeoff';
    exception when insufficient_privilege then null; end;
end $$;

-- Claude connector token (office user): can look, never mark
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","client_id":"claude"}', false);
do $$ begin if (select count(*) from public.takeoff_progress) <> 2 then raise exception 'connector should read'; end if;
  begin insert into public.takeoff_progress (job_id, sheet_id, shape, stage) values ('11111111-1111-1111-1111-111111111111', 'sh1', 's1', 'tape');
    raise exception 'connector marked progress'; exception when insufficient_privilege then null; end;
end $$;

reset role;
delete from public.jobs where id = '11111111-1111-1111-1111-111111111111';
do $$ begin if (select count(*) from public.takeoff_progress) <> 0 then raise exception 'deleting the job should delete its progress'; end if; end $$;
select 'ALL TAKEOFF PROGRESS CHECKS PASSED';

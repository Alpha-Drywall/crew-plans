-- Local test of docs/takeoff-versions.sql on a plain Postgres 16 (NOT Supabase): auth.jwt() / auth.uid() and roles are stand-ins.
-- Run on an EMPTY scratch database:
--   createdb tkvertest && psql -d tkvertest -v ON_ERROR_STOP=1 -qtA -f supabase/tests/takeoff-versions-test.sql
-- Loads the file twice (re-run safe), then checks as an office login, a foreman and a Claude connector token. Ends with "ALL TAKEOFF VERSION CHECKS PASSED".
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; end $$;
create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant usage on schema auth to anon, authenticated;
create table public.admins (id text primary key, name text, user_id uuid, email text);
create table public.jobs (id uuid primary key default gen_random_uuid(), name text);
insert into public.admins values ('o1', 'Ken', '00000000-0000-0000-0000-0000000000a1', 'ken@example.com');
insert into public.jobs values ('11111111-1111-1111-1111-111111111111', 'TEST JOB');

\i docs/takeoff-versions.sql
\i docs/takeoff-versions.sql

set role authenticated;
-- office login
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', false);
insert into public.takeoff_versions (job_id, name, data, items, marks, created_by)
  values ('11111111-1111-1111-1111-111111111111', 'As bid 12/5', '{"v":1,"items":[{"id":"i1"}],"shapes":[],"scales":{}}', 1, 0, 'Ken');
do $$ begin if (select count(*) from public.takeoff_versions) <> 1 then raise exception 'office should see its version'; end if; end $$;
-- frozen: an update changes nothing (no policy) or is refused (no grant)
do $$ begin
  begin update public.takeoff_versions set name = 'changed'; raise exception 'update should be refused';
  exception when insufficient_privilege then null; end;
end $$;
do $$ begin if exists (select 1 from public.takeoff_versions where name = 'changed') then raise exception 'version was changed'; end if; end $$;
-- a blank name is refused
do $$ begin
  begin insert into public.takeoff_versions (job_id, name, data) values ('11111111-1111-1111-1111-111111111111', '  ', '{}'); raise exception 'blank name should be refused';
  exception when check_violation then null; end;
end $$;

-- foreman (not in admins): sees nothing, can't add or delete
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1"}', false);
do $$ begin if (select count(*) from public.takeoff_versions) <> 0 then raise exception 'foreman should see no versions'; end if; end $$;
do $$ begin
  begin insert into public.takeoff_versions (job_id, name, data) values ('11111111-1111-1111-1111-111111111111', 'x', '{}'); raise exception 'foreman insert should be refused';
  exception when insufficient_privilege then null; end;
end $$;
delete from public.takeoff_versions;

-- Claude connector token for the office login: refused
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","client_id":"claude"}', false);
do $$ begin if (select count(*) from public.takeoff_versions) <> 0 then raise exception 'connector should see no versions'; end if; end $$;

-- office deletes
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', false);
do $$ begin if (select count(*) from public.takeoff_versions) <> 1 then raise exception 'foreman delete should have done nothing'; end if; end $$;
delete from public.takeoff_versions;
do $$ begin if (select count(*) from public.takeoff_versions) <> 0 then raise exception 'office delete failed'; end if; end $$;
reset role;
select 'ALL TAKEOFF VERSION CHECKS PASSED';

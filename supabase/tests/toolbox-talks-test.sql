-- Local test of docs/toolbox-talks.sql on a plain Postgres 16 (NOT Supabase): auth.jwt() / auth.uid() and roles are stand-ins.
-- Run on an EMPTY scratch database:
--   createdb talktest && psql -d talktest -v ON_ERROR_STOP=1 -qtA -f supabase/tests/toolbox-talks-test.sql
-- Loads the file twice (re-run safe), then checks as an office login, a foreman, view-only crew, someone not on the job
-- and a Claude connector token. Ends with "ALL TOOLBOX TALK CHECKS PASSED".
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; end $$;
create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant usage on schema auth to anon, authenticated;
create table public.admins (id text primary key, name text, user_id uuid, email text);
create table public.jobs (id uuid primary key default gen_random_uuid(), name text);
create table public.members (job_id uuid, user_id uuid, role text);
insert into public.admins values ('o1', 'Office', '00000000-0000-0000-0000-0000000000a1', 'office@example.com');
insert into public.jobs values ('11111111-1111-1111-1111-111111111111', 'TEST JOB'), ('22222222-2222-2222-2222-222222222222', 'OTHER JOB');
insert into public.members values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000f1', 'editor'),
                                  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', 'viewer');

\i docs/toolbox-talks.sql
\i docs/toolbox-talks.sql

grant all on public.jobs, public.admins, public.members to authenticated;
set role authenticated;

-- foreman: gives a talk on their job, sees it, can't change / delete it, can't give one on another job or pre-mark it filed
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000f1"}';
insert into public.safety_talks (id, job_id, date, topic, lang, leader, crew, send_gc, pdf_path)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '2026-12-09', 'ladders', 'es', 'Foreman', '[{"name":"A","sig":null}]', true, 'x/talks/a.pdf');
do $$ begin if (select count(*) from public.safety_talks) <> 1 then raise exception 'foreman should see the talk'; end if; end $$;
update public.safety_talks set notes = 'x';
do $$ begin if (select notes from public.safety_talks) is not null then raise exception 'foreman must not change a talk'; end if; end $$;
delete from public.safety_talks;
do $$ begin if (select count(*) from public.safety_talks) <> 1 then raise exception 'foreman must not delete a talk'; end if; end $$;
do $$ begin
  begin insert into public.safety_talks (job_id, date, topic) values ('22222222-2222-2222-2222-222222222222', '2026-12-09', 'ladders'); raise exception 'other job allowed';
  exception when insufficient_privilege then null; end;
  begin insert into public.safety_talks (job_id, date, topic, filed_at) values ('11111111-1111-1111-1111-111111111111', '2026-12-09', 'ladders', now()); raise exception 'pre-filed allowed';
  exception when insufficient_privilege then null; end;
  begin insert into public.safety_talks (job_id, date, topic, lang) values ('11111111-1111-1111-1111-111111111111', '2026-12-09', 'ladders', 'fr'); raise exception 'bad language allowed';
  exception when check_violation then null; end;
end $$;

-- view-only crew and someone not on the job see nothing and can't add
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1"}';
do $$ begin if (select count(*) from public.safety_talks) <> 0 then raise exception 'viewer must not see talks'; end if;
  begin insert into public.safety_talks (job_id, date, topic) values ('11111111-1111-1111-1111-111111111111', '2026-12-09', 'ladders'); raise exception 'viewer add allowed';
  exception when insufficient_privilege then null; end; end $$;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e9"}';
do $$ begin if (select count(*) from public.safety_talks) <> 0 then raise exception 'outsider must not see talks'; end if; end $$;

-- Claude connector token (office user): can read, can't add
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","client_id":"claude"}';
do $$ begin if (select count(*) from public.safety_talks) <> 1 then raise exception 'connector read'; end if;
  begin insert into public.safety_talks (job_id, date, topic) values ('11111111-1111-1111-1111-111111111111', '2026-12-09', 'ladders'); raise exception 'connector add allowed';
  exception when insufficient_privilege then null; end; end $$;

-- office: change and delete
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
update public.safety_talks set notes = 'office';
do $$ begin if (select notes from public.safety_talks) <> 'office' then raise exception 'office change'; end if; end $$;
delete from public.safety_talks;
do $$ begin if (select count(*) from public.safety_talks) <> 0 then raise exception 'office delete'; end if; end $$;

reset role;
-- deleting a job deletes its talks
insert into public.safety_talks (job_id, date, topic) values ('22222222-2222-2222-2222-222222222222', '2026-12-09', 'ppe');
delete from public.jobs where id = '22222222-2222-2222-2222-222222222222';
do $$ begin if (select count(*) from public.safety_talks) <> 0 then raise exception 'cascade'; end if; end $$;
select 'ALL TOOLBOX TALK CHECKS PASSED';

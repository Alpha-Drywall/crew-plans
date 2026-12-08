-- Local test of docs/job-results.sql on a plain Postgres 16 (NOT Supabase): auth.jwt() / auth.uid() and roles are stand-ins.
-- Run on an EMPTY scratch database:
--   createdb jrestest && psql -d jrestest -v ON_ERROR_STOP=1 -qtA -f supabase/tests/job-results-test.sql
-- Loads the file twice (re-run safe, keeps rows), then checks as an office login, a foreman and a Claude connector token.
-- Made-up numbers only. Ends with "ALL JOB RESULTS CHECKS PASSED".
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; end $$;
create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant usage on schema auth to anon, authenticated;
create table public.admins (id text primary key, name text, user_id uuid, email text);
insert into public.admins values ('o1', 'Office', '00000000-0000-0000-0000-0000000000a1', 'office@example.com');

\i docs/job-results.sql

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', false);
insert into public.job_results (job_no, name, year, contract, cost, bid_cost, codes) values ('901', 'TEST JOB', 2025, 1000, 900, 800, '{"112":[100,150]}');
insert into public.job_overhead (year, rate) values (2025, 0.2);
reset role;

\i docs/job-results.sql

set role authenticated;
-- office: rows kept after re-run, can read and change
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', false);
do $$ begin
  if (select count(*) from public.job_results) <> 1 or (select count(*) from public.job_overhead) <> 1 then raise exception 'rows lost on re-run'; end if;
end $$;
update public.job_results set cost = 950 where job_no = '901';
do $$ begin if (select cost from public.job_results where job_no = '901') <> 950 then raise exception 'office update failed'; end if; end $$;
-- bad values are refused
do $$ begin
  begin insert into public.job_results (job_no, name) values ('9A1', 'BAD'); raise exception 'non-number job_no accepted'; exception when check_violation then null; end;
  begin insert into public.job_overhead (year, rate) values (2024, 1.5); raise exception 'rate over 100%% accepted'; exception when check_violation then null; end;
  begin insert into public.job_results (job_no, name, status) values ('902', 'X', 'maybe'); raise exception 'bad status accepted'; exception when check_violation then null; end;
end $$;

-- foreman (not office): sees nothing, can't add
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1"}', false);
do $$ begin
  if (select count(*) from public.job_results) <> 0 or (select count(*) from public.job_overhead) <> 0 then raise exception 'foreman can see job results'; end if;
  begin insert into public.job_results (job_no, name) values ('903', 'X'); raise exception 'foreman could add'; exception when insufficient_privilege then null; end;
end $$;
update public.job_results set cost = 1 where job_no = '901';
delete from public.job_overhead;

-- Claude connector token for the office login: can read, can't change
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","client_id":"claude"}', false);
do $$ begin
  if (select count(*) from public.job_results) <> 1 then raise exception 'connector should read'; end if;
  begin insert into public.job_overhead (year, rate) values (2023, 0.2); raise exception 'connector could add'; exception when insufficient_privilege then null; end;
end $$;
update public.job_results set cost = 2 where job_no = '901';
delete from public.job_results;

-- anon: no access at all
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', false);
do $$ begin
  if (select cost from public.job_results where job_no = '901') <> 950 then raise exception 'foreman or connector changed a row'; end if;
  if (select count(*) from public.job_overhead) <> 1 then raise exception 'foreman deleted overhead'; end if;
end $$;
reset role;
set role anon;
do $$ begin begin perform 1 from public.job_results; raise exception 'anon can read'; exception when insufficient_privilege then null; end; end $$;
reset role;
select 'ALL JOB RESULTS CHECKS PASSED';

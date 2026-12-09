-- Local test of docs/insurance-certs.sql on a plain Postgres 16 (NOT Supabase): auth.uid() and roles are stand-ins.
--   createdb instest && psql -d instest -v ON_ERROR_STOP=1 -qtA -f supabase/tests/insurance-certs-test.sql
-- Ends with "ALL INSURANCE CHECKS PASSED".
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; end $$;
create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant usage on schema auth to anon, authenticated;
create table public.admins (id text primary key, name text, user_id uuid, email text);
insert into public.admins values ('o1', 'Office', '00000000-0000-0000-0000-0000000000a1', 'office@example.com');
\i docs/insurance-certs.sql
\i docs/insurance-certs.sql
grant all on public.admins to authenticated;
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
insert into public.compliance_docs (kind, who, what, expires, file_url) values ('alpha', 'Alpha Drywall', 'COI (all)', '2027-06-01', 'https://x.sharepoint.com/a.pdf');
update public.compliance_docs set note = 'renewed';
do $$ begin if (select note from public.compliance_docs) <> 'renewed' then raise exception 'office update failed'; end if;
  begin insert into public.compliance_docs (kind, who, what, file_url) values ('alpha', 'A', 'B', 'javascript:alert(1)'); raise exception 'bad link allowed';
  exception when check_violation then null; end;
  begin insert into public.compliance_docs (kind, who, what) values ('other', 'A', 'B'); raise exception 'bad kind allowed';
  exception when check_violation then null; end; end $$;
-- foreman / anyone else: sees nothing, can't add, change or delete
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000f1"}';
do $$ begin if (select count(*) from public.compliance_docs) <> 0 then raise exception 'foreman sees rows'; end if;
  begin insert into public.compliance_docs (kind, who, what) values ('cert', 'Juan', 'OSHA 10'); raise exception 'foreman added';
  exception when insufficient_privilege then null; end; end $$;
update public.compliance_docs set note = 'x';
delete from public.compliance_docs;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$ begin if (select count(*) from public.compliance_docs) <> 1 or (select note from public.compliance_docs) <> 'renewed' then raise exception 'foreman changed rows'; end if; end $$;
reset role;
select 'ALL INSURANCE CHECKS PASSED';

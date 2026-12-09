-- Local test of docs/equipment-rentals.sql on a plain Postgres 16 (NOT Supabase): auth.jwt() / auth.uid() and roles are stand-ins.
-- Run on an EMPTY scratch database:
--   createdb renttest && psql -d renttest -v ON_ERROR_STOP=1 -qtA -f supabase/tests/equipment-rentals-test.sql
-- Ends with "ALL RENTAL CHECKS PASSED".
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

\i docs/equipment-rentals.sql
\i docs/equipment-rentals.sql

grant all on public.jobs, public.admins, public.members to authenticated;
set role authenticated;

-- foreman: adds a lift on their job, sees it, can't change / delete it, can't add on another job or pre-call it off
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000f1"}';
insert into public.equipment_rentals (id, job_id, item, vendor, on_date)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '19'' scissor lift', 'United Rentals', current_date - 10);
do $$ begin if (select count(*) from public.equipment_rentals) <> 1 then raise exception 'foreman should see the rental'; end if; end $$;
update public.equipment_rentals set note = 'x';
do $$ begin if (select note from public.equipment_rentals) is not null then raise exception 'foreman must not change a rental'; end if; end $$;
delete from public.equipment_rentals;
do $$ begin if (select count(*) from public.equipment_rentals) <> 1 then raise exception 'foreman must not delete'; end if; end $$;
do $$ begin
  begin insert into public.equipment_rentals (job_id, item, on_date) values ('22222222-2222-2222-2222-222222222222', 'lift', current_date); raise exception 'other job allowed';
  exception when insufficient_privilege then null; end;
  begin insert into public.equipment_rentals (job_id, item, on_date, off_date) values ('11111111-1111-1111-1111-111111111111', 'lift', current_date, current_date); raise exception 'pre-called-off allowed';
  exception when insufficient_privilege then null; end;
  begin insert into public.equipment_rental_rates (rental_id, day) values ('aaaaaaaa-0000-0000-0000-000000000001', 100); raise exception 'foreman wrote a rate';
  exception when insufficient_privilege then null; end;
end $$;

-- office: enters a rate; foreman can't see it
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
insert into public.equipment_rental_rates (rental_id, day, week, month) values ('aaaaaaaa-0000-0000-0000-000000000001', 150, 400, 900);
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000f1"}';
do $$ begin if (select count(*) from public.equipment_rental_rates) <> 0 then raise exception 'foreman sees rates'; end if; end $$;

-- view-only crew and an outsider see nothing and can't call off
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1"}';
do $$ begin if (select count(*) from public.equipment_rentals) <> 0 then raise exception 'viewer sees rentals'; end if;
  begin perform public.rental_call_off('aaaaaaaa-0000-0000-0000-000000000001', current_date, 'x'); raise exception 'viewer called off';
  exception when insufficient_privilege then null; end; end $$;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e1"}';
do $$ begin if (select count(*) from public.equipment_rentals) <> 0 then raise exception 'outsider sees rentals'; end if; end $$;

-- foreman calls off once; a bad date and a second call-off are refused
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000f1"}';
do $$ begin
  begin perform public.rental_call_off('aaaaaaaa-0000-0000-0000-000000000001', current_date - 30, 'Pepe'); raise exception 'date before on-rent allowed';
  exception when invalid_parameter_value then null; end; end $$;
select public.rental_call_off('aaaaaaaa-0000-0000-0000-000000000001', current_date, 'Pepe');
do $$ begin if (select off_name from public.equipment_rentals) <> 'Pepe' or (select off_by from public.equipment_rentals) <> '00000000-0000-0000-0000-0000000000f1'
  then raise exception 'call off not saved'; end if;
  begin perform public.rental_call_off('aaaaaaaa-0000-0000-0000-000000000001', current_date, 'Pepe'); raise exception 'second call off allowed';
  exception when invalid_parameter_value then null; end; end $$;

-- office can undo the call off and delete; rates go with it
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
update public.equipment_rentals set off_date = null, off_by = null, off_name = null;
do $$ begin if (select off_date from public.equipment_rentals) is not null then raise exception 'office undo failed'; end if; end $$;
delete from public.equipment_rentals;
do $$ begin if (select count(*) from public.equipment_rental_rates) <> 0 then raise exception 'rates left behind'; end if; end $$;
reset role;
select 'ALL RENTAL CHECKS PASSED';

-- Local test of docs/connector-guard.sql on a plain Postgres 16 (NOT Supabase): auth.jwt() / auth.uid(), roles and storage.objects
-- are stand-ins, and the app's real policies are replaced by simple ones (office = everything, others = their own rows).
-- Run on an EMPTY scratch database:
--   createdb guardtest && psql -d guardtest -v ON_ERROR_STOP=1 -qtA -f supabase/tests/connector-guard-test.sql
-- It loads the guard twice (to prove it can be re-run), runs the checks as an app login and as a Claude (client_id) token,
-- then runs the rollback and checks the app still works. Ends with "ALL CONNECTOR GUARD CHECKS PASSED" or an error.

-- ---------- stand-ins for Supabase ----------
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; end $$;
create schema auth; create schema storage;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant usage on schema auth, storage to anon, authenticated;
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create policy files_all on storage.objects for all to authenticated using (bucket_id = 'files') with check (bucket_id = 'files');
grant all on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create function storage.extension(name text) returns text language sql immutable as $$ select split_part(name, '.', -1) $$;

-- ---------- stand-in app tables and policies ----------
create table public.admins (id text primary key, name text, user_id uuid, email text);
create table public.jobs (id uuid primary key default gen_random_uuid(), name text, stage text default 'job', pm text, bid_amount numeric, bid_notes jsonb, updated_at timestamptz);
create table public.sheets (id uuid primary key default gen_random_uuid(), job_id uuid, name text, is_current boolean default true, sort int);
create table public.takeoffs (job_id uuid primary key, data jsonb, rev int, updated_at timestamptz, updated_by text);
create table public.logs (id uuid primary key default gen_random_uuid(), job_id uuid, user_id uuid, date date, work text, send_gc boolean default false, materials jsonb, updated_at timestamptz);
create table public.job_budget (job_id uuid primary key, labor jsonb, amounts jsonb, updated_at timestamptz);
create table public.pins (id uuid primary key default gen_random_uuid(), job_id uuid, text text);
create table public.timecards (id uuid primary key default gen_random_uuid(), owner uuid, workers jsonb);
create table public.members (job_id uuid, user_id uuid, role text);
create table public.no_rls_table (id int);   -- RLS off: the check query must list it
create function public.is_office() returns boolean language sql stable security definer as $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;
do $$ declare t text; begin
  foreach t in array array['admins','jobs','sheets','takeoffs','logs','pins','timecards','members','job_budget'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy office_all on public.%I for all to authenticated using (public.is_office()) with check (public.is_office())', t);
    execute format('grant all on public.%I to authenticated', t);
  end loop; end $$;
create policy own_logs on public.logs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());   -- foremen write their own reports

insert into public.admins values ('o1', 'Ken', '00000000-0000-4000-8000-00000000000a', 'ken@x.com');
-- the app's real Expenses setup (table, stamp trigger, policies, storage rules) from main
\ir ../../docs/expenses.sql
-- Turn in for (a foreman enters a receipt for a crew member): the new columns and the stricter own-row policies; loaded twice to prove it re-runs
\ir ../../docs/expenses-on-behalf.sql
\ir ../../docs/expenses-on-behalf.sql
-- optional Cost code on a receipt; loaded twice to prove it re-runs
\ir ../../docs/expenses-cost-code.sql
\ir ../../docs/expenses-cost-code.sql
-- material orders (office-only table, connector drafts only); loaded twice to prove it re-runs
\ir ../../docs/material-orders.sql
\ir ../../docs/material-orders.sql
-- office logins may fill the blanks of anyone's receipt (fill_receipt); loaded twice to prove it re-runs
\ir ../../docs/expenses-office-fill.sql
\ir ../../docs/expenses-office-fill.sql
grant all on public.material_orders to authenticated;
-- RFIs from the field (rfi_list / rfi_save for the office and the job's foremen); loaded twice to prove it re-runs
\ir ../../docs/rfis.sql
\ir ../../docs/rfis.sql
insert into public.jobs (id, name, stage, bid_notes) values ('11111111-1111-4111-8111-111111111111', '330 - U OF U OR5', 'job', '[{"text":"Night work only"}]'),
  ('22222222-2222-4222-8222-222222222222', 'Spare job', 'job', null);
insert into public.sheets (id, job_id, name, sort) values ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'A101', 1);
insert into public.takeoffs values ('11111111-1111-4111-8111-111111111111', '{"items":[{"id":"i1"}],"shapes":[{"id":"a"}],"scales":{"s":{"fpp":0.1}},"sent":{}}', 1, now(), 'ken');
insert into public.pins (job_id, text) values ('11111111-1111-4111-8111-111111111111', 'question');
update public.jobs set pm = 'o1' where id = '11111111-1111-4111-8111-111111111111';
insert into public.members values ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-00000000000b', 'editor'), ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-00000000000c', 'viewer');
insert into public.job_budget values ('11111111-1111-4111-8111-111111111111', '{"budget":{"hours":500},"rfis":[{"n":1,"id":"r1","status":"sent","title":"Shaft board"}],"rate":40,"materials":{"lines":[{"id":"a1","po":"330-001","item":"Studs","qty":400}],"pos":{"330001":{"tickets":[{"path":"t1.jpg","status":"needs check"}]}}}}', '{"total":1}', now());
insert into public.logs (id, job_id, user_id, date, work, materials) values ('55555555-5555-4555-8555-555555555555', '11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-00000000000a', '2026-11-20', 'w', '[{"text":"Studs","qty":100,"line":"a1"}]'),
  ('66666666-6666-4666-8666-666666666666', '11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-00000000000b', '2026-11-20', 'fm', '[]');
insert into public.expenses (id, user_id, user_name, date, amount, vendor, category, note, receipt_path, job_id, cost_code) values
  ('77777777-7777-4777-8777-777777777777', '00000000-0000-4000-8000-00000000000b', 'Fred', '2026-11-25', null, '', 'Other', 'screws', 'expenses/00000000-0000-4000-8000-00000000000b/r.jpg', '11111111-1111-4111-8111-111111111111', '161'),
  ('88888888-8888-4888-8888-888888888888', '00000000-0000-4000-8000-00000000000b', 'Fred', '2026-11-25', 40, 'Maverik', 'Gas', '', 'expenses/00000000-0000-4000-8000-00000000000b/g.jpg', null, '171');
insert into public.timecards (owner, workers) values ('00000000-0000-4000-8000-00000000000a', '[]');
insert into storage.objects (bucket_id, name) values ('files', '11111111-1111-4111-8111-111111111111/sheets/33333333-3333-4333-8333-333333333333.jpg');

-- ---------- load the guard twice (idempotent) ----------
\ir ../../docs/connector-guard.sql
\ir ../../docs/connector-guard.sql

-- ---------- check helper: run a statement as the current role; 'ok' = it changed rows, 'blocked' = error or 0 rows ----------
create table public.results (label text, want text, got text);
grant all on public.results to authenticated;
create function public.chk(label text, stmt text, want text) returns void language plpgsql as $$
declare n int; got text;
begin
  begin execute stmt; get diagnostics n = row_count; got := case when n > 0 then 'ok' else 'blocked' end;
  exception when others then got := 'blocked'; raise notice '  (% : %)', label, sqlerrm; end;
  insert into public.results values (label, want, got);
end $$;
grant execute on function public.chk(text, text, text) to authenticated;
-- results is written by the checker; let both sessions write it
alter table public.results disable row level security;

-- ---------- 1) the app login (no client_id): everything works as today ----------
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated","email":"ken@x.com"}';
begin;
select public.chk('app: is_connector_session false', $q$select 1 where not public.is_connector_session()$q$, 'ok');
select public.chk('app: insert numbered job', $q$insert into public.jobs (name, stage) values ('331 - NORDIC', 'job')$q$, 'ok');
select public.chk('app: rename job', $q$update public.jobs set name = '330 - U OF U OR5 HYBRID' where id = '11111111-1111-4111-8111-111111111111'$q$, 'ok');
select public.chk('app: rewrite notes', $q$update public.jobs set bid_notes = '[]' where id = '11111111-1111-4111-8111-111111111111'$q$, 'ok');
select public.chk('app: remove takeoff items', $q$update public.takeoffs set data = '{"items":[],"shapes":[],"scales":{}}' where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'ok');
select public.chk('app: update sheet', $q$update public.sheets set name = 'A101 PLAN' where id = '33333333-3333-4333-8333-333333333333'$q$, 'ok');
select public.chk('app: insert pin', $q$insert into public.pins (job_id, text) values ('11111111-1111-4111-8111-111111111111', 'x')$q$, 'ok');
select public.chk('app: update time card', $q$update public.timecards set workers = '[{"name":"a"}]'$q$, 'ok');
select public.chk('app: report with send_gc', $q$insert into public.logs (job_id, user_id, date, work, send_gc) values ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-00000000000a', '2026-11-28', 'w', true)$q$, 'ok');
select public.chk('app: turn in an expense', $q$insert into public.expenses (date, amount, vendor, category) values ('2026-11-28', 12.5, 'Maverik', 'Gas')$q$, 'ok');
select public.chk('app: change own expense', $q$update public.expenses set note = 'fuel'$q$, 'ok');
select public.chk('app: expense entered for a crew member', $q$insert into public.expenses (date, amount, vendor, category, user_name, payee_name, entered_by, entered_by_name) values ('2026-11-28', 20, 'Maverik', 'Gas', 'Mike', 'Mike', '00000000-0000-4000-8000-00000000000a', 'Ken')$q$, 'ok');
select public.chk('app: cannot enter an expense as someone else''s login', $q$insert into public.expenses (date, amount, vendor, category, user_name, payee_name, entered_by) values ('2026-11-28', 20, 'Maverik', 'Gas', 'Mike', 'Mike', '00000000-0000-4000-8000-00000000000b')$q$, 'blocked');
select public.chk('app: a payee needs entered_by', $q$insert into public.expenses (date, amount, vendor, category, user_name, payee_name) values ('2026-11-28', 20, 'Maverik', 'Gas', 'Mike', 'Mike')$q$, 'blocked');
select public.chk('app: change the entered-for expense', $q$update public.expenses set note = 'fuel', payee_name = 'Dan', user_name = 'Dan' where payee_name = 'Mike'$q$, 'ok');
select public.chk('app: cannot switch entered_by to another login', $q$update public.expenses set entered_by = '00000000-0000-4000-8000-00000000000b' where payee_name = 'Dan'$q$, 'blocked');
select public.chk('app: expense with a cost code', $q$insert into public.expenses (date, amount, vendor, category, cost_code) values ('2026-11-28', 9.5, 'Home Depot', 'Materials', '141')$q$, 'ok');
select public.chk('app: change the cost code', $q$update public.expenses set cost_code = '111' where cost_code = '141'$q$, 'ok');
select public.chk('app: clear the cost code', $q$update public.expenses set cost_code = null where cost_code = '111'$q$, 'ok');
select public.chk('app: only a listed cost code', $q$insert into public.expenses (date, amount, vendor, category, cost_code) values ('2026-11-28', 9.5, 'Home Depot', 'Materials', '999')$q$, 'blocked');
select public.chk('app: a labor code is not a receipt code', $q$insert into public.expenses (date, amount, vendor, category, cost_code) values ('2026-11-28', 9.5, 'Home Depot', 'Materials', '112')$q$, 'blocked');
select public.chk('app: turn an entered-for expense back into my own', $q$update public.expenses set payee_name = null, entered_by = null, entered_by_name = null where payee_name = 'Dan'$q$, 'ok');
select public.chk('app: save a material order draft', $q$insert into public.material_orders (job_id, po_no, status, vendor) values ('11111111-1111-4111-8111-111111111111', '330-001', 'draft', 'LKL')$q$, 'ok');
select public.chk('app: mark a material order sent', $q$update public.material_orders set status = 'sent', sent_at = now() where po_no = '330-001'$q$, 'ok');
select public.chk('app: no one deletes a material order', $q$delete from public.material_orders$q$, 'blocked');
select public.chk('app: office changes the budget row', $q$update public.job_budget set labor = labor || '{"budget":{"hours":600}}' where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'ok');
select public.chk('app: office rfi_save adds RFI 002', $q$select public.rfi_save('11111111-1111-4111-8111-111111111111', '{"id":"r2","title":"Soffit","question":"How high?"}')$q$, 'ok');
select public.chk('app: RFI 002 numbered after RFI 001, budget kept', $q$select 1 from public.job_budget where job_id = '11111111-1111-4111-8111-111111111111' and labor -> 'rfis' -> 1 ->> 'n' = '2' and labor -> 'rfis' -> 1 ->> 'status' = 'draft' and labor -> 'budget' ->> 'hours' = '600'$q$, 'ok');
select public.chk('app: office edits any job_budget', $q$update public.job_budget set labor = '{}' , amounts = '{}'$q$, 'ok');
select public.chk('app: office fills a blank amount on a crew receipt', $q$update public.expenses set amount = 12.5, vendor = 'Fastenal', category = 'Materials', note = 'read' where id = '77777777-7777-4777-8777-777777777777'$q$, 'ok');
select public.chk('app: office cannot change a typed amount on a crew receipt', $q$update public.expenses set amount = 41 where id = '88888888-8888-4888-8888-888888888888'$q$, 'blocked');
select public.chk('app: office cannot change the job / cost code on a crew receipt', $q$update public.expenses set cost_code = '151' where id = '88888888-8888-4888-8888-888888888888'$q$, 'blocked');
select public.chk('app: office cannot delete a crew receipt (app delete)', $q$update public.expenses set deleted_at = now() where id = '88888888-8888-4888-8888-888888888888'$q$, 'blocked');
select public.chk('app: delete pin', $q$delete from public.pins where text = 'x'$q$, 'ok');
select public.chk('app: delete job', $q$delete from public.jobs where id = '22222222-2222-4222-8222-222222222222'$q$, 'ok');
select public.chk('app: upload anywhere in files', $q$insert into storage.objects (bucket_id, name) values ('files', 'x/reports/r.pdf')$q$, 'ok');
select public.chk('app: delete a file', $q$delete from storage.objects where name = 'x/reports/r.pdf'$q$, 'ok');
do $$ declare bad text; n int; begin
  select string_agg(label, '; '), (select count(*) from public.results) into bad, n from public.results where want <> got;
  if bad is not null then raise exception 'app login checks FAILED: %', bad; end if;
  raise notice 'app login checks passed (%)', n; end $$;
rollback;  -- put the data back for the Claude checks (the app results above are checked before this)

-- ---------- 1b) RFIs from the field (docs/rfis.sql): a foreman on the job, view-only crew, someone on no job ----------
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated","email":"juan@x.com"}';
begin;
select public.chk('foreman: rfi_list reads the job''s RFIs', $q$select 1 where jsonb_array_length(public.rfi_list('11111111-1111-4111-8111-111111111111')) = 1$q$, 'ok');
select public.chk('foreman: rfi_save adds RFI 002', $q$select public.rfi_save('11111111-1111-4111-8111-111111111111', '{"id":"f2","title":"Fire tape","question":"Above the ceiling?","n":99,"by":"Juan"}')$q$, 'ok');
select public.chk('foreman: rfi_save edits it, number kept', $q$select public.rfi_save('11111111-1111-4111-8111-111111111111', '{"id":"f2","status":"sent","n":7,"by":"Someone"}')$q$, 'ok');
select public.chk('foreman: numbers 1, 2; RFI 002 sent, still by Juan (read back with rfi_list)', $q$select 1 from (select public.rfi_list('11111111-1111-4111-8111-111111111111') as l) x
  where (select jsonb_agg(e -> 'n') from jsonb_array_elements(x.l) e) = '[1,2]' and x.l -> 1 ->> 'status' = 'sent' and x.l -> 1 ->> 'by' = 'Juan' and x.l -> 1 ->> 'by_id' = '00000000-0000-4000-8000-00000000000b'$q$, 'ok');
select public.chk('foreman: cannot read the budget row itself', $q$select 1 from public.job_budget$q$, 'blocked');
select public.chk('foreman: rfi_pm_email gives the PM''s email for CC', $q$select 1 where public.rfi_pm_email('11111111-1111-4111-8111-111111111111') = 'ken@x.com'$q$, 'ok');
select public.chk('foreman: a bad status is refused', $q$select public.rfi_save('11111111-1111-4111-8111-111111111111', '{"id":"f3","status":"paid"}')$q$, 'blocked');
select public.chk('foreman: cannot write job_budget directly', $q$update public.job_budget set labor = '{}' where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('foreman: no RFIs on a job he is not on', $q$select public.rfi_save('22222222-2222-4222-8222-222222222222', '{"id":"x"}')$q$, 'blocked');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select public.chk('view-only crew: rfi_list refused', $q$select public.rfi_list('11111111-1111-4111-8111-111111111111')$q$, 'blocked');
select public.chk('view-only crew: rfi_pm_email refused', $q$select public.rfi_pm_email('11111111-1111-4111-8111-111111111111')$q$, 'blocked');
select public.chk('view-only crew: rfi_save refused', $q$select public.rfi_save('11111111-1111-4111-8111-111111111111', '{"id":"v1"}')$q$, 'blocked');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated","client_id":"9d5b1c7e-claude"}';
select public.chk('claude token: rfi_save refused (the connector writes drafts only, checked by the guard)', $q$select public.rfi_save('11111111-1111-4111-8111-111111111111', '{"id":"c1"}')$q$, 'blocked');
do $$ declare bad text; n int; begin
  select string_agg(label, '; '), (select count(*) from public.results) into bad, n from public.results where want <> got;
  if bad is not null then raise exception 'RFI (field) checks FAILED: %', bad; end if;
  raise notice 'RFI (field) checks passed (%)', n; end $$;
rollback;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated","email":"ken@x.com"}';

-- ---------- 2) a Claude connector token for the same office user (client_id claim) ----------
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated","email":"ken@x.com","client_id":"9d5b1c7e-claude"}';
begin;
select public.chk('claude: is_connector_session true', $q$select 1 where public.is_connector_session()$q$, 'ok');
-- allowed writes (the Phase 2 tools)
select public.chk('claude: create_bid', $q$insert into public.jobs (name, stage, bid_notes) values ('Bridger Elementary', 'bid', '[{"text":"invite"}]')$q$, 'ok');
select public.chk('claude: append a note', $q$update public.jobs set bid_notes = bid_notes || '[{"text":"Change order #3"}]'::jsonb where id = '11111111-1111-4111-8111-111111111111'$q$, 'ok');
select public.chk('claude: first note on empty notes', $q$update public.jobs set bid_notes = '[{"text":"CO 1"}]' where id = '22222222-2222-4222-8222-222222222222'$q$, 'ok');
select public.chk('claude: add sheet', $q$insert into public.sheets (job_id, name, sort) values ('11111111-1111-4111-8111-111111111111', 'A102', 2)$q$, 'ok');
select public.chk('claude: add to takeoff', $q$update public.takeoffs set data = jsonb_set(data, '{shapes}', data->'shapes' || '[{"id":"c","by":"Claude"}]'), rev = rev + 1, updated_by = 'ken' where job_id = '11111111-1111-4111-8111-111111111111' and rev = 1$q$, 'ok');
select public.chk('claude: new takeoff', $q$insert into public.takeoffs values ('22222222-2222-4222-8222-222222222222', '{"items":[{"id":"x"}]}', 1, now(), 'ken')$q$, 'ok');
select public.chk('claude: own daily report', $q$insert into public.logs (job_id, user_id, date, work) values ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-00000000000a', '2026-11-27', 'w')$q$, 'ok');
select public.chk('claude: expense', $q$insert into public.expenses (user_name, date, amount, vendor, category, paid_with, job_id, job_name, note) values ('Ken', '2026-11-27', 84.17, 'Home Depot', 'Tools', 'own', '11111111-1111-4111-8111-111111111111', '330 - U OF U OR5', 'Blades')$q$, 'ok');
select public.chk('claude: draft_material_order (draft row)', $q$insert into public.material_orders (job_id, po_no, status, vendor, note) values ('11111111-1111-4111-8111-111111111111', '330-002', 'draft', 'LKL', 'Ken (Claude)')$q$, 'ok');
select public.chk('claude: edit a draft order, still a draft', $q$update public.material_orders set note = 'Ken (Claude) - revised' where po_no = '330-002'$q$, 'ok');
select public.chk('claude: draft_rfi (a draft RFI added at the end)', $q$update public.job_budget set labor = jsonb_set(labor, '{rfis}', (labor -> 'rfis') || '[{"n":2,"id":"c2","status":"draft","title":"From Claude"}]'), updated_at = now() where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'ok');
select public.chk('claude: draft_rfi on a job with no budget row', $q$insert into public.job_budget (job_id, labor, updated_at) values ('22222222-2222-4222-8222-222222222222', '{"rfis":[{"n":1,"id":"c1","status":"draft"}]}', now())$q$, 'ok');
select public.chk('claude: upload sheet image', $q$insert into storage.objects (bucket_id, name) values ('files', '11111111-1111-4111-8111-111111111111/sheets/44444444-4444-4444-8444-444444444444.jpg')$q$, 'ok');
select public.chk('claude: upload thumbnail', $q$insert into storage.objects (bucket_id, name) values ('files', '11111111-1111-4111-8111-111111111111/sheets/44444444-4444-4444-8444-444444444444_t.jpg')$q$, 'ok');
select public.chk('claude: check_in_po_ticket adds rows to own report', $q$update public.logs set materials = materials || '[{"text":"Studs","qty":300,"line":"a1","photo":"t1.jpg"}]'::jsonb, updated_at = now() where id = '55555555-5555-4555-8555-555555555555'$q$, 'ok');
select public.chk('claude: check_in_po_ticket marks the ticket checked', $q$update public.job_budget set labor = jsonb_set(jsonb_set(labor, '{materials,pos,330001,tickets,0,status}', '"checked"'), '{materials,updated_at}', '"2026-11-30"') where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'ok');
select public.chk('claude: fill_receipt fills blanks with the marker', $q$update public.expenses set amount = 12.5, vendor = 'Fastenal', category = 'Materials', note = 'Filled by Claude – check: screws' where id = '77777777-7777-4777-8777-777777777777'$q$, 'ok');
select public.chk('claude: change a report''s rows', $q$update public.logs set materials = '[]' where id = '55555555-5555-4555-8555-555555555555'$q$, 'blocked');
select public.chk('claude: rewrite a delivery row', $q$update public.logs set materials = '[{"text":"Studs","qty":400,"line":"a1"}]' where id = '55555555-5555-4555-8555-555555555555'$q$, 'blocked');
select public.chk('claude: add rows to someone else''s report', $q$update public.logs set materials = '[{"text":"x","qty":1}]' where id = '66666666-6666-4666-8666-666666666666'$q$, 'blocked');
select public.chk('claude: report turned to email the GC', $q$update public.logs set send_gc = true where id = '55555555-5555-4555-8555-555555555555'$q$, 'blocked');
select public.chk('claude: change PO order lines', $q$update public.job_budget set labor = jsonb_set(labor, '{materials,lines}', '[]') where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: change other labor keys', $q$update public.job_budget set labor = jsonb_set(labor, '{rate}', '1') where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: change budget amounts', $q$update public.job_budget set amounts = '{}' where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: insert a job_budget row with budget keys', $q$insert into public.job_budget (job_id, labor) values ('33333333-3333-4333-8333-333333333335', '{"rate":40}')$q$, 'blocked');
select public.chk('claude: fill_receipt over a typed amount', $q$update public.expenses set amount = 41, note = 'Filled by Claude – check' where id = '88888888-8888-4888-8888-888888888888'$q$, 'blocked');
select public.chk('claude: fill_receipt over a typed store', $q$update public.expenses set vendor = 'Chevron', note = 'Filled by Claude – check' where id = '88888888-8888-4888-8888-888888888888'$q$, 'blocked');
select public.chk('claude: fill_receipt changes the cost code', $q$update public.expenses set cost_code = '151' where id = '88888888-8888-4888-8888-888888888888'$q$, 'blocked');
select public.chk('claude: fill_receipt changes the job', $q$update public.expenses set job_id = '11111111-1111-4111-8111-111111111111' where id = '88888888-8888-4888-8888-888888888888'$q$, 'blocked');
select public.chk('claude: fill_receipt changes the date', $q$update public.expenses set date = '2026-11-01' where id = '88888888-8888-4888-8888-888888888888'$q$, 'blocked');
select public.chk('claude: note without the marker', $q$update public.expenses set note = 'hi' where id = '88888888-8888-4888-8888-888888888888'$q$, 'blocked');
-- never deletes
select public.chk('claude: delete job', $q$delete from public.jobs$q$, 'blocked');
select public.chk('claude: delete sheet', $q$delete from public.sheets$q$, 'blocked');
select public.chk('claude: delete takeoff', $q$delete from public.takeoffs$q$, 'blocked');
select public.chk('claude: delete report', $q$delete from public.logs$q$, 'blocked');
select public.chk('claude: delete pin', $q$delete from public.pins$q$, 'blocked');
select public.chk('claude: delete time card', $q$delete from public.timecards$q$, 'blocked');
select public.chk('claude: delete office user', $q$delete from public.admins$q$, 'blocked');
select public.chk('claude: delete expense', $q$delete from public.expenses$q$, 'blocked');
select public.chk('claude: delete file', $q$delete from storage.objects$q$, 'blocked');
select public.chk('claude: delete a material order', $q$delete from public.material_orders$q$, 'blocked');
select public.chk('claude: delete a job budget row', $q$delete from public.job_budget$q$, 'blocked');
select public.chk('claude: change budget hours', $q$update public.job_budget set labor = labor || '{"budget":{"hours":1}}' where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: change amounts', $q$update public.job_budget set amounts = '{"x":1}' where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: mark an RFI sent', $q$update public.job_budget set labor = jsonb_set(labor, '{rfis,0,status}', '"answered"') where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: remove an RFI', $q$update public.job_budget set labor = jsonb_set(labor, '{rfis}', '[]') where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: add an RFI already sent', $q$update public.job_budget set labor = jsonb_set(labor, '{rfis}', (labor -> 'rfis') || '[{"n":9,"id":"c9","status":"sent"}]') where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: start a budget row with more than RFIs', $q$insert into public.job_budget (job_id, labor) values ('33333333-3333-4333-8333-333333333334', '{"rfis":[],"budget":{"hours":1}}')$q$, 'blocked');
select public.chk('claude: add an order already sent', $q$insert into public.material_orders (job_id, po_no, status) values ('11111111-1111-4111-8111-111111111111', '330-003', 'sent')$q$, 'blocked');
select public.chk('claude: mark a draft order sent', $q$update public.material_orders set status = 'sent' where po_no = '330-002'$q$, 'blocked');
-- only the allowed writes
select public.chk('claude: insert numbered job', $q$insert into public.jobs (name, stage) values ('332 - X', 'job')$q$, 'blocked');
select public.chk('claude: rename job', $q$update public.jobs set name = 'renamed' where id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: change bid amount', $q$update public.jobs set bid_amount = 1 where id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: rewrite notes', $q$update public.jobs set bid_notes = '[{"text":"changed"}]' where id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: drop a note', $q$update public.jobs set bid_notes = '[]' where id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: remove takeoff items', $q$update public.takeoffs set data = jsonb_set(data, '{items}', '[]') where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: remove marks', $q$update public.takeoffs set data = jsonb_set(data, '{shapes}', '[]') where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: remove a scale', $q$update public.takeoffs set data = jsonb_set(data, '{scales}', '{}') where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: send to bid sheet', $q$update public.takeoffs set data = jsonb_set(data, '{sent}', '{"at":"now"}') where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: move takeoff to another job', $q$update public.takeoffs set job_id = '22222222-2222-4222-8222-222222222223' where job_id = '11111111-1111-4111-8111-111111111111'$q$, 'blocked');
select public.chk('claude: edit sheet', $q$update public.sheets set name = 'x'$q$, 'blocked');
select public.chk('claude: superseded sheet', $q$insert into public.sheets (job_id, name, is_current) values ('11111111-1111-4111-8111-111111111111', 'old', false)$q$, 'blocked');
select public.chk('claude: report for someone else', $q$insert into public.logs (job_id, user_id, date, work) values ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-00000000000b', '2026-11-27', 'w')$q$, 'blocked');
select public.chk('claude: report emailed to GC', $q$insert into public.logs (job_id, user_id, date, work, send_gc) values ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-00000000000a', '2026-11-26', 'w', true)$q$, 'blocked');
select public.chk('claude: edit a report', $q$update public.logs set work = 'changed'$q$, 'blocked');
select public.chk('claude: edit an expense', $q$update public.expenses set amount = 1 where amount > 0$q$, 'blocked');
select public.chk('claude: app-style delete of an expense', $q$update public.expenses set deleted_at = now()$q$, 'blocked');
select public.chk('claude: upload a receipt photo', $q$insert into storage.objects (bucket_id, name) values ('files', 'expenses/00000000-0000-4000-8000-00000000000a/r1.jpg')$q$, 'blocked');
select public.chk('claude: insert pin', $q$insert into public.pins (job_id, text) values ('11111111-1111-4111-8111-111111111111', 'x')$q$, 'blocked');
select public.chk('claude: edit time card', $q$update public.timecards set workers = '[{"name":"a"}]'$q$, 'blocked');
select public.chk('claude: add office user', $q$insert into public.admins values ('o9', 'Eve', null)$q$, 'blocked');
select public.chk('claude: add member', $q$insert into public.members values ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-00000000000b', 'editor')$q$, 'blocked');
select public.chk('claude: upload elsewhere', $q$insert into storage.objects (bucket_id, name) values ('files', '11111111-1111-4111-8111-111111111111/reports/r.pdf')$q$, 'blocked');
select public.chk('claude: upload a pdf as sheet', $q$insert into storage.objects (bucket_id, name) values ('files', '11111111-1111-4111-8111-111111111111/sheets/44444444-4444-4444-8444-444444444444.pdf')$q$, 'blocked');
select public.chk('claude: overwrite a file', $q$update storage.objects set name = name$q$, 'blocked');
commit;

-- ---------- 3) the rollback section removes everything; the app is unchanged ----------
reset role; reset request.jwt.claims;
do $$ declare p record; begin
  for p in select schemaname, tablename, policyname from pg_policies where policyname like 'connector_guard%' loop
    execute format('drop policy if exists %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop; end $$;
drop trigger if exists connector_guard_jobs_update on public.jobs;
drop trigger if exists connector_guard_takeoffs_update on public.takeoffs;
drop trigger if exists connector_guard_logs_update on public.logs;
drop trigger if exists connector_guard_job_budget_update on public.job_budget;
drop trigger if exists connector_guard_expenses_update on public.expenses;
drop function if exists public.connector_guard_jobs_update();
drop function if exists public.connector_guard_takeoffs_update();
drop function if exists public.connector_guard_logs_update();
drop function if exists public.connector_guard_job_budget_update();
drop function if exists public.connector_guard_expenses_update();
drop function if exists public.is_connector_session();
insert into public.results select 'rollback: no guard policies left', 'ok', case when (select count(*) from pg_policies where policyname like 'connector_guard%') = 0 then 'ok' else 'blocked' end;
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated","client_id":"9d5b1c7e-claude"}';
select public.chk('rollback: a client_id token is back to the app''s rules', $q$delete from public.pins$q$, 'ok');
reset role;

-- ---------- result ----------
\echo 'Check query: public tables with RLS off (expect no_rls_table and results):'
select c.relname as table_without_rls from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity order by 1;
select label, want, got from public.results where want <> got;
do $$ declare bad int; total int; begin
  select count(*) filter (where want <> got), count(*) into bad, total from public.results;
  if bad > 0 then raise exception '% of % connector guard checks FAILED (listed above)', bad, total; end if;
  raise notice 'ALL CONNECTOR GUARD CHECKS PASSED (% checks)', total;
end $$;

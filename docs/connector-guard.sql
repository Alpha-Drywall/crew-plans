-- =====================================================================================================================
-- Alpha Operations: database guard for the Claude connector (Phase 2)
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   When someone connects Claude to Alpha Operations, Claude gets a sign-in token for that person from Supabase.
--   That token is marked with an OAuth "client_id". This script tells the database:
--     * A token from Claude can NEVER delete anything, in any table or in file storage.
--     * A token from Claude can only add or change the few things the connector's tools do:
--         - add a bid                       (jobs: insert, only stage = 'bid')
--         - add a note to a job or bid      (jobs: update, only the bid_notes list, and only by adding to the end)
--         - add plan sheets                 (sheets: insert; file storage bucket 'files': upload <job>/sheets/<id>.jpg)
--         - add to a takeoff                (takeoffs: insert, or update data / rev / updated_at / updated_by,
--                                            never fewer items, marks or scales than before)
--         - add a daily report as yourself  (logs: insert, own user_id, never "send to GC")
--         - add an expense                  (expenses: insert, only if that table exists)
--         - save a DRAFT material order     (material_orders: insert or edit a row only while status = 'draft', only if that
--                                            table exists; see docs/material-orders.sql. Never marks one sent, never deletes)
--         - save a DRAFT RFI                (job_budget: only labor.rfis may change, and only by adding new RFIs with
--                                            status 'draft' at the end; every other column and labor key stays as it was)
--       Anything else (time cards, pins, members, office users, sheets edits, ...) is refused for Claude tokens.
--     * Normal app sign-ins (no client_id) are NOT affected at all: every rule below is "allowed unless it is a Claude token".
--
--   It only ADDS "restrictive" policies and three small triggers. It does not change or remove any existing policy.
--   Restrictive policies are ANDed with the existing ones, so they can only take access away, and only from Claude tokens.
--   Run it again any time (it drops and re-creates its own pieces). To undo it, run the ROLLBACK section at the bottom.
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Then run the CHECK query at the bottom.
--   Before relying on it, connect Claude once and confirm the token really has the claim (see docs/CONNECTOR.md).
--
-- NOT VERIFIED AGAINST THE LIVE PROJECT (tested on a local Postgres 16 with stand-ins plus the real docs/expenses.sql;
--   see supabase/tests/connector-guard-test.sql)
--   * The project's existing policies, column types and triggers were not visible from here. Assumed: bid_notes and
--     takeoffs.data are jsonb, logs has user_id and send_gc, jobs has stage. The script skips a table that doesn't exist.
--   * A table with row level security turned OFF ignores policies; the CHECK query lists any such public table.
--   * That Supabase OAuth access tokens carry "client_id" and normal sessions do not (Supabase docs say so).
--   * That storage signed upload URLs are checked against storage.objects INSERT policies for the caller.
-- =====================================================================================================================

begin;

-- 1. "Is this request using a token from an OAuth app (Claude)?"  true only when the JWT has a non-empty client_id claim.
create or replace function public.is_connector_session() returns boolean
  language sql stable
  set search_path = ''
as $$ select coalesce(nullif(auth.jwt() ->> 'client_id', ''), '') <> '' $$;
comment on function public.is_connector_session() is 'Alpha Operations connector guard: true when the request uses an OAuth (Claude connector) token.';

-- 2. Every public table: Claude tokens can never DELETE; and, except the tables handled in step 3, never INSERT or UPDATE.
do $$
declare t record;
  allow_write constant text[] := array['jobs','sheets','takeoffs','logs','expenses','material_orders','job_budget'];
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r','p') loop
    execute format('drop policy if exists connector_guard_no_delete on public.%I', t.relname);
    execute format('drop policy if exists connector_guard_no_insert on public.%I', t.relname);
    execute format('drop policy if exists connector_guard_no_update on public.%I', t.relname);
    execute format('drop policy if exists connector_guard_insert on public.%I', t.relname);
    execute format('drop policy if exists connector_guard_update on public.%I', t.relname);
    execute format('create policy connector_guard_no_delete on public.%I as restrictive for delete to public using (not public.is_connector_session())', t.relname);
    if not (t.relname = any (allow_write)) then
      execute format('create policy connector_guard_no_insert on public.%I as restrictive for insert to public with check (not public.is_connector_session())', t.relname);
      execute format('create policy connector_guard_no_update on public.%I as restrictive for update to public using (not public.is_connector_session()) with check (not public.is_connector_session())', t.relname);
    end if;
  end loop;
end $$;

-- 3. The tables the connector writes. Each rule: "not a Claude token, OR the write is one the tools make".
do $$
begin
  -- jobs: insert only new bids; update only bid_notes (append-only, enforced by the trigger below)
  if to_regclass('public.jobs') is not null then
    create policy connector_guard_insert on public.jobs as restrictive for insert to public
      with check (not public.is_connector_session() or stage = 'bid');
    -- update stays allowed here (the existing policies still decide which rows); the trigger limits the columns
  end if;

  -- sheets: insert new current sheets; never update
  if to_regclass('public.sheets') is not null then
    create policy connector_guard_insert on public.sheets as restrictive for insert to public
      with check (not public.is_connector_session() or coalesce(is_current, true));
    create policy connector_guard_no_update on public.sheets as restrictive for update to public
      using (not public.is_connector_session()) with check (not public.is_connector_session());
  end if;

  -- takeoffs: insert / update allowed; the trigger keeps the columns and "never fewer items, marks or scales"
  -- (nothing to add here: no restrictive insert / update policy means the existing ones decide)

  -- logs (daily reports): only your own report, never marked to email the GC; never update
  if to_regclass('public.logs') is not null then
    create policy connector_guard_insert on public.logs as restrictive for insert to public
      with check (not public.is_connector_session() or (user_id = auth.uid() and coalesce(send_gc, false) = false));
    create policy connector_guard_no_update on public.logs as restrictive for update to public
      using (not public.is_connector_session()) with check (not public.is_connector_session());
  end if;

  -- expenses (when the Expenses feature exists): insert only; never update
  if to_regclass('public.expenses') is not null then
    create policy connector_guard_no_update on public.expenses as restrictive for update to public
      using (not public.is_connector_session()) with check (not public.is_connector_session());
  end if;

  -- material_orders (when docs/material-orders.sql has been run): drafts only. Same two policies that file makes, re-made here so
  -- running this script again (in either order) never leaves the table blocked for the connector or open past 'draft'.
  if to_regclass('public.material_orders') is not null then
    drop policy if exists connector_guard_mo_insert on public.material_orders;
    drop policy if exists connector_guard_mo_update on public.material_orders;
    create policy connector_guard_mo_insert on public.material_orders as restrictive for insert to public
      with check (not public.is_connector_session() or status = 'draft');
    create policy connector_guard_mo_update on public.material_orders as restrictive for update to public
      using (not public.is_connector_session() or status = 'draft')
      with check (not public.is_connector_session() or status = 'draft');
  end if;
end $$;

-- 4. Column guards (row level security can't limit columns, so two small triggers do it, for Claude tokens only).
create or replace function public.connector_guard_jobs_update() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare oldn jsonb; newn jsonb; n int;
begin
  if not public.is_connector_session() then return new; end if;
  if (to_jsonb(new) - 'bid_notes' - 'updated_at') is distinct from (to_jsonb(old) - 'bid_notes' - 'updated_at') then
    raise exception 'Claude connector may only add notes to a job (bid_notes)' using errcode = '42501';
  end if;
  oldn := coalesce(to_jsonb(old) -> 'bid_notes', '[]'::jsonb);
  newn := coalesce(to_jsonb(new) -> 'bid_notes', '[]'::jsonb);
  if jsonb_typeof(oldn) <> 'array' then oldn := '[]'::jsonb; end if;
  n := jsonb_array_length(oldn);
  if jsonb_typeof(newn) <> 'array' or jsonb_array_length(newn) < n
     or (select coalesce(jsonb_agg(x.e order by x.i), '[]'::jsonb) from jsonb_array_elements(newn) with ordinality as x(e, i) where x.i <= n) <> oldn then
    raise exception 'Claude connector may only add notes at the end, never change or remove them' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.connector_guard_takeoffs_update() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare len int;
begin
  if not public.is_connector_session() then return new; end if;
  if (to_jsonb(new) - 'data' - 'rev' - 'updated_at' - 'updated_by') is distinct from (to_jsonb(old) - 'data' - 'rev' - 'updated_at' - 'updated_by') then
    raise exception 'Claude connector may only change takeoff data' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(new.data -> 'items', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data -> 'items', '[]'::jsonb))
     or jsonb_array_length(coalesce(new.data -> 'shapes', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data -> 'shapes', '[]'::jsonb))
     or (select count(*) from jsonb_object_keys(coalesce(new.data -> 'scales', '{}'::jsonb))) < (select count(*) from jsonb_object_keys(coalesce(old.data -> 'scales', '{}'::jsonb)))
     or coalesce(new.data -> 'sent', '{}'::jsonb) is distinct from coalesce(old.data -> 'sent', '{}'::jsonb) then
    raise exception 'Claude connector may add to a takeoff but never remove items, marks or scales, or send it to the bid sheet' using errcode = '42501';
  end if;
  return new;
end $$;

-- job_budget (draft_rfi): only labor.rfis may change, only by adding new DRAFT RFIs at the end. Nothing else on the row (budget, billing,
-- lookahead, materials, amounts...) can be added, changed or removed by a Claude token. A new row may hold nothing but labor.rfis.
create or replace function public.connector_guard_job_budget() returns trigger
  language plpgsql
  set search_path = ''
as $$
declare o jsonb; nw jsonb; n int;
begin
  if not public.is_connector_session() then return new; end if;
  nw := coalesce(new.labor -> 'rfis', '[]'::jsonb);
  if jsonb_typeof(nw) <> 'array' then raise exception 'Claude connector: labor.rfis must be a list' using errcode = '42501'; end if;
  if tg_op = 'INSERT' then
    o := '[]'::jsonb;
    if (coalesce(new.labor, '{}'::jsonb) - 'rfis') <> '{}'::jsonb or coalesce(to_jsonb(new) -> 'amounts', 'null'::jsonb) <> 'null'::jsonb then
      raise exception 'Claude connector may only start a job budget row with RFIs in it' using errcode = '42501';
    end if;
  else
    if (to_jsonb(new) - 'labor' - 'updated_at') is distinct from (to_jsonb(old) - 'labor' - 'updated_at')
       or (coalesce(new.labor, '{}'::jsonb) - 'rfis') is distinct from (coalesce(old.labor, '{}'::jsonb) - 'rfis') then
      raise exception 'Claude connector may only add RFIs to a job (labor.rfis)' using errcode = '42501';
    end if;
    o := coalesce(old.labor -> 'rfis', '[]'::jsonb);
    if jsonb_typeof(o) <> 'array' then o := '[]'::jsonb; end if;
  end if;
  n := jsonb_array_length(o);
  if jsonb_array_length(nw) < n
     or (select coalesce(jsonb_agg(x.e order by x.i), '[]'::jsonb) from jsonb_array_elements(nw) with ordinality as x(e, i) where x.i <= n) <> o
     or exists (select 1 from jsonb_array_elements(nw) with ordinality as x(e, i) where x.i > n and coalesce(x.e ->> 'status', '') <> 'draft') then
    raise exception 'Claude connector may only add DRAFT RFIs at the end, never change or remove one' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
begin
  if to_regclass('public.jobs') is not null then
    drop trigger if exists connector_guard_jobs_update on public.jobs;
    create trigger connector_guard_jobs_update before update on public.jobs for each row execute function public.connector_guard_jobs_update();
  end if;
  if to_regclass('public.takeoffs') is not null then
    drop trigger if exists connector_guard_takeoffs_update on public.takeoffs;
    create trigger connector_guard_takeoffs_update before update on public.takeoffs for each row execute function public.connector_guard_takeoffs_update();
  end if;
  if to_regclass('public.job_budget') is not null then
    drop trigger if exists connector_guard_job_budget on public.job_budget;
    create trigger connector_guard_job_budget before insert or update on public.job_budget for each row execute function public.connector_guard_job_budget();
  end if;
end $$;

-- 5. File storage: Claude tokens may only upload new sheet images to the 'files' bucket (<job id>/sheets/<id>.jpg or _t.jpg);
--    never overwrite (update), never delete, nothing anywhere else.
drop policy if exists connector_guard_storage_insert on storage.objects;
drop policy if exists connector_guard_storage_no_update on storage.objects;
drop policy if exists connector_guard_storage_no_delete on storage.objects;
create policy connector_guard_storage_insert on storage.objects as restrictive for insert to public
  with check (not public.is_connector_session()
              or (bucket_id = 'files' and name ~ '^[0-9a-f-]{36}/sheets/[0-9a-f-]{36}(_t)?\.jpg$'));
create policy connector_guard_storage_no_update on storage.objects as restrictive for update to public
  using (not public.is_connector_session()) with check (not public.is_connector_session());
create policy connector_guard_storage_no_delete on storage.objects as restrictive for delete to public
  using (not public.is_connector_session());

commit;

-- =====================================================================================================================
-- CHECK (run after the script): every guard policy, and any public table where row level security is OFF
-- (policies, including these, do nothing on such a table; tell the developer if one shows up).
-- =====================================================================================================================
-- select schemaname, tablename, policyname, cmd, permissive
--   from pg_policies where policyname like 'connector_guard%' order by schemaname, tablename, policyname;
-- select c.relname as table_without_rls from pg_class c join pg_namespace n on n.oid = c.relnamespace
--   where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity;
-- select tgname, tgrelid::regclass from pg_trigger where tgname like 'connector_guard%';
--
-- And, signed in to the app (not through Claude), this must say false:   select public.is_connector_session();

-- =====================================================================================================================
-- ROLLBACK (removes everything this script added; existing policies are untouched). Copy, uncomment, run.
-- =====================================================================================================================
-- begin;
-- do $$ declare p record; begin
--   for p in select schemaname, tablename, policyname from pg_policies where policyname like 'connector_guard%' loop
--     execute format('drop policy if exists %I on %I.%I', p.policyname, p.schemaname, p.tablename);
--   end loop;
-- end $$;
-- drop trigger if exists connector_guard_jobs_update on public.jobs;
-- drop trigger if exists connector_guard_takeoffs_update on public.takeoffs;
-- drop trigger if exists connector_guard_job_budget on public.job_budget;
-- drop function if exists public.connector_guard_jobs_update();
-- drop function if exists public.connector_guard_takeoffs_update();
-- drop function if exists public.connector_guard_job_budget();
-- drop function if exists public.is_connector_session();
-- commit;

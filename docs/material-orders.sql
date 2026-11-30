-- =====================================================================================================================
-- Alpha Operations: material orders built from the takeoff  (PROPOSED - docs only, NOT run anywhere yet)
-- =====================================================================================================================
--
-- WHAT THIS ADDS, IN PLAIN ENGLISH
--   One new table, public.material_orders: one row per purchase order (PO 331-001, 331-002, ...).
--   It holds the full order WITH PRICES, so only office users (public.admins) can read or write it.
--   Foremen never read this table. When the office marks an order Sent, the app copies the lines WITHOUT prices
--   into job_budget.labor.materials (the Materials tab foremen already use), exactly like Upload PO PDF does today.
--   Nothing else changes: jobs, takeoffs, job_budget, logs keep their columns.
--   The lines are what lib/matorder.js makes (moBuild / moSplit); docs/MATERIAL-ORDERS.md has the line shape.
--
-- WHY A TABLE AND NOT job_budget.labor.materials
--   job_budget.labor is readable by everyone on the job (the app strips dollars on the client: laborBudgetRead()).
--   Order prices must never be readable by a foreman token, so they live behind office-only row level security.
--
-- THE CLAUDE CONNECTOR
--   May add a DRAFT order and edit a draft. It can never move an order past draft, never touch a sent order, never delete.
--   (No one deletes: there is no delete policy at all. A wrong order is set to 'cancelled', so its PO number stays used.)
--
-- HOW TO RUN (later, after PR 1 is merged and Ken says go): Supabase dashboard -> SQL Editor -> paste -> Run,
--   then the CHECK at the bottom. Safe to run again (every step replaces itself).
--   If docs/connector-guard.sql is run again later, add 'material_orders' to its allow_write list first (PR 2 does this),
--   otherwise it adds its own "no insert / no update" guard to this table and the connector can't save drafts (safe, but blocked).
--
-- CHANGES FROM THE DESIGN DRAFT (2026-11-29)
--   * po_no allows a revision suffix ("331-001 REV", "331-001 REV2"): Revise makes a new row with the same PO # + REV,
--     which the draft's check and unique (job_id, po_no) refused.
--   * the 35-line check no longer calls jsonb_array_length on a non-array (that raised an error instead of failing the check).
--   * the connector guard is split into insert and update policies: the draft's "for all" one also limited SELECT,
--     so get_material_orders could not have read sent orders. Names don't clash with connector-guard.sql's per-table loop.
--   * is_connector_session() is created here too (same body as docs/connector-guard.sql), so this runs on its own.
--   * a trigger stamps updated_at / updated_by and keeps id, job_id, created_by, created_at from changing.
-- =====================================================================================================================

begin;

-- 1. Office check (same shape as docs/expenses.sql)
create or replace function public.mo_is_office()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.admins a where a.user_id = auth.uid()); $$;
revoke all on function public.mo_is_office() from public;
grant execute on function public.mo_is_office() to authenticated;

-- "Is this request using a token from an OAuth app (Claude)?" Identical to docs/connector-guard.sql step 1.
create or replace function public.is_connector_session() returns boolean
  language sql stable
  set search_path = ''
as $$ select coalesce(nullif(auth.jwt() ->> 'client_id', ''), '') <> '' $$;

-- 2. The table
create table if not exists public.material_orders (
  id            uuid primary key default gen_random_uuid(),
  job_id        uuid not null references public.jobs(id) on delete cascade,
  po_no         text not null check (po_no ~ '^[0-9]{1,6}-[0-9]{3}( REV[0-9]*)?$'), -- job# - tab#, e.g. 331-001 (matches the PO template tab and matPO()); REV = a revision
  rev           integer not null default 0,                                         -- optimistic lock, like takeoffs.rev
  status        text not null default 'draft'
                check (status in ('draft','sent','confirmed','partial','delivered','cancelled')),
  vendor        text not null default '' check (char_length(vendor) <= 60),         -- FBM, LKL, L&W Supply ... (office_settings 'vendors')
  vendor_contact text not null default '' check (char_length(vendor_contact) <= 120),
  ship_to       text not null default '' check (char_length(ship_to) <= 240),       -- defaults to the job address (jobs.addr)
  ship_via      text not null default 'Jobsite' check (ship_via in ('Jobsite','Will call','Shop')),
  date_ordered  date,
  date_wanted   date,
  time_needed   text not null default '' check (char_length(time_needed) <= 20),   -- "7AM", "AM", "PM"
  site_contact  text not null default '' check (char_length(site_contact) <= 60),
  site_phone    text not null default '' check (char_length(site_phone) <= 30),
  requested_by  text not null default '' check (char_length(requested_by) <= 60),
  ordered_by    text not null default '' check (char_length(ordered_by) <= 60),
  note          text not null default '' check (char_length(note) <= 1000),         -- B50 "Notes:" on the PO
  -- lines (lib/matorder.js moBuild, one PO tab of moSplit): [{id, grp, kind, part, item, desc, len, cut, qty, unit, cost_code, price, price_per,
  --          loc, alt, scope, off, src:[takeoff row ids], calc:{basis, rule, waste}, flags:['CHECK: ...'], co:'CO-03' or null, lenKeys}]   max 35 per PO tab
  lines         jsonb not null default '[]'::jsonb
                check (case when jsonb_typeof(lines) = 'array' then jsonb_array_length(lines) <= 35 else false end),
  -- settings used to build it (moBuild opts): {sp, studWaste, trackWaste, boardWaste, boardStock, trackLen, mil, ...,
  --          scope:{insul, batts, act, wood, alt}, codeMap:{}, lenOverride:{}}
  settings      jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  -- where the quantities came from: {takeoff_job, takeoff_rev, built_at, mo_version, rows:[{id,code,qty,unit}]} so "takeoff changed since" can be shown
  source        jsonb not null default '{}'::jsonb check (jsonb_typeof(source) = 'object'),
  co_no         text check (co_no is null or char_length(co_no) <= 20),            -- set when the order is for a change order
  supersedes    uuid references public.material_orders(id),                         -- a REV of a sent PO (331-001 REV)
  pdf_path      text,                                                               -- storage files/<job>/po/<random>-<name>.pdf (same place Upload PO PDF uses)
  xlsx_path     text,
  sp_url        text,                                                               -- SharePoint web URL once filed in the job's MATERIAL folder
  email_draft_id text,                                                              -- Outlook draft id; the app never sends
  sent_at       timestamptz,
  confirmed_at  timestamptz,
  created_by    uuid default auth.uid(),
  updated_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (job_id, po_no)
);
create index if not exists material_orders_job on public.material_orders(job_id, po_no);

-- 3. The server stamps who / when; id, job, creator and created time never change
create or replace function public.material_orders_stamp()
returns trigger language plpgsql set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
  else
    new.id := old.id;
    new.job_id := old.job_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  return new;
end
$$;
drop trigger if exists material_orders_stamp on public.material_orders;
create trigger material_orders_stamp before insert or update on public.material_orders
  for each row execute function public.material_orders_stamp();

-- 4. Office only. No policy for anyone else = no access (RLS default deny). No delete policy for anyone.
alter table public.material_orders enable row level security;
drop policy if exists "material orders office read"   on public.material_orders;
drop policy if exists "material orders office add"    on public.material_orders;
drop policy if exists "material orders office change" on public.material_orders;
create policy "material orders office read"   on public.material_orders for select using (public.mo_is_office());
create policy "material orders office add"    on public.material_orders for insert with check (public.mo_is_office());
create policy "material orders office change" on public.material_orders for update using (public.mo_is_office()) with check (public.mo_is_office());
-- no delete policy: a wrong order is set to 'cancelled' (keeps the PO number used, like the template's Index tab)

-- 5. The Claude connector: drafts only (restrictive = ANDed with the office policies above; normal app sign-ins are not affected).
--    It may read every order (office token), add a draft, and edit a draft while it stays a draft. Never delete.
drop policy if exists connector_guard_mo on public.material_orders;            -- the design draft's single "for all" policy
drop policy if exists connector_guard_mo_insert on public.material_orders;
drop policy if exists connector_guard_mo_update on public.material_orders;
drop policy if exists connector_guard_no_delete on public.material_orders;
create policy connector_guard_mo_insert on public.material_orders as restrictive for insert to public
  with check (not public.is_connector_session() or status = 'draft');
create policy connector_guard_mo_update on public.material_orders as restrictive for update to public
  using (not public.is_connector_session() or status = 'draft')
  with check (not public.is_connector_session() or status = 'draft');
create policy connector_guard_no_delete on public.material_orders as restrictive for delete to public
  using (not public.is_connector_session());

-- 6. Vendors list (no new table): office_settings key 'vendors' = [{name, addr1, city, phone, contact, email}]
--    seeded from the PO template's Vendors tab (LKL, FBM, L&W Supply, L&W Supply (Idaho Falls), Western States Equipment,
--    Wasatch Supply, Ahern, Grabber, Forest Products, Swanson Building Materials, Service Partners).

commit;

-- =====================================================================================================================
-- CHECK (run after the script)
-- =====================================================================================================================
-- select policyname, cmd, permissive from pg_policies where tablename = 'material_orders' order by policyname;
--   expect: 3 permissive office policies (SELECT, INSERT, UPDATE), 3 restrictive connector_guard policies, nothing permissive for DELETE
-- select relrowsecurity from pg_class where oid = 'public.material_orders'::regclass;   -- true
-- And, signed in to the app (not through Claude), this must say false:   select public.is_connector_session();

-- =====================================================================================================================
-- ROLLBACK (removes this table and its functions; is_connector_session() stays, connector-guard.sql owns it)
-- =====================================================================================================================
-- begin;
-- drop table if exists public.material_orders;
-- drop function if exists public.material_orders_stamp();
-- drop function if exists public.mo_is_office();
-- commit;

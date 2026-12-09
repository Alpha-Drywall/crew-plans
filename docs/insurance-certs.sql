-- =====================================================================================================================
-- Alpha Operations: insurance & certs (☰ → Admin tools → Insurance & certs)
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   Adds one table, compliance_docs: one row per insurance certificate or worker card, with who (Alpha Drywall, a sub,
--   or a worker), what (General liability, COI, Lift / MEWP, OSHA 10…), the expiry date, a link to the PDF in SharePoint
--   and a note. Office logins only: see, add, change, remove. Foremen and crew can't see it at all.
--   Nothing else changes. Until this is run the page says it needs a one-time setup.
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again.
--   To undo: run the ROLLBACK lines at the bottom (deletes every saved row; the PDFs in SharePoint stay).
--
-- ASSUMED: admins has user_id (the office logins). Tested on a local Postgres 16 (supabase/tests/insurance-certs-test.sql).
-- =====================================================================================================================

begin;

create table if not exists public.compliance_docs (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('alpha', 'sub', 'cert')),
  who         text not null check (length(who) between 1 and 80),
  what        text not null check (length(what) between 1 and 60),
  expires     date,
  file_url    text check (file_url is null or (length(file_url) <= 600 and file_url like 'https://%')),
  note        text check (note is null or length(note) <= 200),
  retired     boolean not null default false,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now()
);
create index if not exists compliance_docs_exp_idx on public.compliance_docs (expires);

create or replace function public.cdoc_office() returns boolean
  language sql stable security definer
  set search_path = ''
as $$ select exists (select 1 from public.admins a where a.user_id = auth.uid()) $$;

alter table public.compliance_docs enable row level security;
drop policy if exists cdoc_office on public.compliance_docs;
create policy cdoc_office on public.compliance_docs for all to authenticated using (public.cdoc_office()) with check (public.cdoc_office());
revoke all on public.compliance_docs from anon, authenticated;
grant select, insert, update, delete on public.compliance_docs to authenticated;

commit;

-- ROLLBACK (only to undo):
-- drop table if exists public.compliance_docs; drop function if exists public.cdoc_office();

-- =====================================================================================================================
-- Alpha Operations: toolbox talks (Daily Report tab -> Toolbox talk)
-- =====================================================================================================================
--
-- WHAT THIS DOES, IN PLAIN ENGLISH
--   Adds one table, safety_talks: one row per safety talk given on a job. It keeps which talk, the language, who gave it,
--   job notes, the crew's names and finger signatures, the signed PDF's place in storage, and the filing status
--   (crew-sync files the PDF to <job folder>/Safety/Toolbox Talks and emails the GC when "Send to GC" is Yes).
--   Who can do what:
--   * See: office users, and the job's foremen (editor access). View-only crew don't see the Daily Report tab.
--   * Give a talk (add a row): office users and the job's foremen, from the app (not a Claude connector token).
--   * Change a talk: office only (crew-sync uses the service key to mark it filed / sent).
--   * Delete: office only. The PDF already filed in the job folder stays.
--   * Deleting a job deletes its talks.
--   Nothing else changes.
--
--   Until this is run the app still works: the Toolbox talk card says it needs a one-time setup by the office.
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again.
--   Check: as a foreman, open a job -> Daily Report -> + Give talk -> sign -> Save talk. It shows under Toolbox talk.
--   To undo: run the ROLLBACK lines at the bottom (this deletes every saved talk; filed PDFs stay in SharePoint).
--
-- ASSUMED (not visible from the repo): jobs.id is uuid; admins has user_id (the office logins); members has job_id,
--   user_id and role ('editor' / 'viewer'). Tested on a local Postgres 16 with stand-ins (supabase/tests/toolbox-talks-test.sql).
-- =====================================================================================================================

begin;

create table if not exists public.safety_talks (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.jobs (id) on delete cascade,
  date        date not null,
  topic       text not null check (length(topic) between 1 and 40),
  lang        text not null default 'en' check (lang in ('en', 'es')),
  title       text check (title is null or length(title) <= 120),       -- only for a typed-in talk (not used yet)
  body        text check (body is null or length(body) <= 4000),
  leader      text check (leader is null or length(leader) <= 60),
  notes       text check (notes is null or length(notes) <= 1500),
  crew        jsonb not null default '[]'::jsonb check (jsonb_typeof(crew) = 'array' and jsonb_array_length(crew) <= 60),
  send_gc     boolean not null default false,
  pdf_path    text,
  filed_at    timestamptz,
  sent_at     timestamptz,
  file_error  text,
  file_tries  integer not null default 0,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now()
);
create index if not exists safety_talks_job_idx on public.safety_talks (job_id, date desc);
create index if not exists safety_talks_pending_idx on public.safety_talks (updated_at) where pdf_path is not null and (filed_at is null or (send_gc and sent_at is null));

-- office login
create or replace function public.stalk_office() returns boolean
  language sql stable security definer
  set search_path = ''
as $$ select exists (select 1 from public.admins a where a.user_id = auth.uid()) $$;

-- may see / give talks on a job: office or the job's foremen (editor)
create or replace function public.stalk_can(j uuid) returns boolean
  language sql stable security definer
  set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
      or exists (select 1 from public.members m where m.job_id = j and m.user_id = auth.uid() and m.role = 'editor')
$$;

alter table public.safety_talks enable row level security;
drop policy if exists stalk_read on public.safety_talks;
drop policy if exists stalk_add on public.safety_talks;
drop policy if exists stalk_change on public.safety_talks;
drop policy if exists stalk_delete on public.safety_talks;
create policy stalk_read   on public.safety_talks for select to authenticated using (public.stalk_can(job_id));
create policy stalk_add    on public.safety_talks for insert to authenticated
  with check (coalesce(auth.jwt() ->> 'client_id', '') = '' and public.stalk_can(job_id)
              and filed_at is null and sent_at is null and file_error is null and file_tries = 0);
create policy stalk_change on public.safety_talks for update to authenticated using (public.stalk_office()) with check (public.stalk_office());
create policy stalk_delete on public.safety_talks for delete to authenticated using (public.stalk_office());
revoke all on public.safety_talks from anon, authenticated;
grant select, insert, update, delete on public.safety_talks to authenticated;

revoke all on function public.stalk_office() from public;
revoke all on function public.stalk_can(uuid) from public;
grant execute on function public.stalk_office() to authenticated;
grant execute on function public.stalk_can(uuid) to authenticated;

commit;

-- ---------------------------------------------------------------- ROLLBACK (deletes every saved talk)
-- drop table if exists public.safety_talks;
-- drop function if exists public.stalk_can(uuid);
-- drop function if exists public.stalk_office();

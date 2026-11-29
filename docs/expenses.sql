-- Expenses (receipts) for Alpha Operations.
-- Run ONCE in Supabase: Dashboard > SQL Editor > New query > paste this whole file > Run.
-- Safe to run again: every step checks first or replaces itself.
--
-- What it makes:
--   * table public.expenses: one row per receipt turned in (never hard-deleted; "Delete" in the app sets deleted_at)
--   * row level security: everyone signed in (office, foreman, crew invite logins) adds their own receipts,
--     sees their own, and can change their own for 7 days after turning it in; office users (public.admins) see everyone's
--   * storage rules for the private bucket "files": photos at files/expenses/<user id>/<receipt id>.jpg,
--     uploaded only into your own folder, readable by you and the office (the app uses signed links; nothing is public)

-- 1. Office check (an office user = a row in public.admins tied to the login)
create or replace function public.expenses_is_office()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;
revoke all on function public.expenses_is_office() from public;
grant execute on function public.expenses_is_office() to authenticated;

-- 2. The table
create table if not exists public.expenses (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid(),
  user_name    text not null default '' check (char_length(user_name) <= 60),
  date         date not null,
  amount       numeric(10,2) check (amount is null or (amount > 0 and amount <= 50000)),
  vendor       text not null default '' check (char_length(vendor) <= 80),
  category     text not null default 'Other' check (category in ('Gas','Materials','Meals','Lodging','Tools','Other')),
  paid_with    text not null default 'card' check (paid_with in ('card','own')),
  job_id       uuid,
  job_name     text not null default '' check (char_length(job_name) <= 160),
  note         text not null default '' check (char_length(note) <= 500),
  receipt_path text check (receipt_path is null or receipt_path like 'expenses/' || user_id::text || '/%'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz
);
create index if not exists expenses_user_date on public.expenses (user_id, date desc);
create index if not exists expenses_date on public.expenses (date desc);

-- 3. The server sets who / when: a receipt can't be moved to another person or back-dated past the 7-day edit window
create or replace function public.expenses_stamp()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := coalesce(auth.uid(), new.user_id);
    new.created_at := now();
    new.deleted_at := null;
  else
    new.id := old.id;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end
$$;
drop trigger if exists expenses_stamp on public.expenses;
create trigger expenses_stamp before insert or update on public.expenses
  for each row execute function public.expenses_stamp();

-- 4. Row level security
alter table public.expenses enable row level security;
revoke all on public.expenses from anon;
revoke delete, truncate on public.expenses from authenticated;
grant select, insert, update on public.expenses to authenticated;

drop policy if exists "expenses read own or office" on public.expenses;
create policy "expenses read own or office" on public.expenses
  for select to authenticated
  using (user_id = auth.uid() or public.expenses_is_office());

drop policy if exists "expenses add own" on public.expenses;
create policy "expenses add own" on public.expenses
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "expenses change own for 7 days" on public.expenses;
create policy "expenses change own for 7 days" on public.expenses
  for update to authenticated
  using (user_id = auth.uid() and created_at > now() - interval '7 days')
  with check (user_id = auth.uid());

-- 5. Receipt photos in the private "files" bucket: files/expenses/<user id>/<receipt id>.jpg
drop policy if exists "expenses photos upload own" on storage.objects;
create policy "expenses photos upload own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'files'
    and (storage.foldername(name))[1] = 'expenses'
    and (storage.foldername(name))[2] = auth.uid()::text
    and lower(storage.extension(name)) = 'jpg'
  );

drop policy if exists "expenses photos read own or office" on storage.objects;
create policy "expenses photos read own or office" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'files'
    and (storage.foldername(name))[1] = 'expenses'
    and ((storage.foldername(name))[2] = auth.uid()::text or public.expenses_is_office())
  );

-- 6. Check (optional): should list the table and the 5 rules above
-- select tablename, policyname, cmd from pg_policies
--  where (schemaname = 'public' and tablename = 'expenses')
--     or (schemaname = 'storage' and tablename = 'objects' and policyname like 'expenses%');

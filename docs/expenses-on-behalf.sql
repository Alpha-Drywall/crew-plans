-- Expenses: "Turn in for" (a foreman enters a receipt on behalf of a crew member).
-- Run ONCE in Supabase: Dashboard > SQL Editor > New query > paste this whole file > Run.
-- Needs docs/expenses.sql to have been run first. Safe to run again: every step checks first or replaces itself.
--
-- What it adds to public.expenses:
--   * payee_name      text  - the crew member the receipt is for (null = the person who turned it in, as before)
--   * entered_by      uuid  - the login that entered it for them (null = not entered for someone else)
--   * entered_by_name text  - that person's name, so the office list and exports can say "Entered by <name>"
-- The row still belongs to the login that entered it (user_id), so its photo folder, the 7-day edit window and
-- "see your own / office sees all" work exactly as before. user_name is the crew member's name, so the office list,
-- QuickBooks CSV, Excel and PDF show the receipt under that name.
-- Rules: entered_by can only ever be your own login (a foreman can't enter a row "as" someone else's login), and
-- payee_name is only allowed together with entered_by.

-- 1. Columns
alter table public.expenses add column if not exists payee_name text;
alter table public.expenses add column if not exists entered_by uuid;
alter table public.expenses add column if not exists entered_by_name text;

-- 2. Checks (added only if missing)
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.expenses'::regclass and conname = 'expenses_payee_name_len') then
    alter table public.expenses add constraint expenses_payee_name_len
      check (payee_name is null or (char_length(payee_name) between 1 and 60));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.expenses'::regclass and conname = 'expenses_entered_by_name_len') then
    alter table public.expenses add constraint expenses_entered_by_name_len
      check (entered_by_name is null or char_length(entered_by_name) <= 60);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.expenses'::regclass and conname = 'expenses_payee_needs_entered_by') then
    alter table public.expenses add constraint expenses_payee_needs_entered_by
      check (payee_name is null or entered_by is not null);
  end if;
end $$;

-- 3. Row level security: same own-rows rules as before, plus entered_by must be your own login (or empty)
drop policy if exists "expenses add own" on public.expenses;
create policy "expenses add own" on public.expenses
  for insert to authenticated
  with check (user_id = auth.uid() and (entered_by is null or entered_by = auth.uid()));

drop policy if exists "expenses change own for 7 days" on public.expenses;
create policy "expenses change own for 7 days" on public.expenses
  for update to authenticated
  using (user_id = auth.uid() and created_at > now() - interval '7 days')
  with check (user_id = auth.uid() and (entered_by is null or entered_by = auth.uid()));

-- 4. Check (optional): should list the 3 new columns
-- select column_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'expenses' and column_name in ('payee_name','entered_by','entered_by_name');

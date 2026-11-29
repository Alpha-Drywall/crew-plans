-- Expenses: optional Cost code on a receipt (the time card codes: 001, 112, 122, 132, 142, 152, 162, 172).
-- Ken runs this ONCE in Supabase: Dashboard > SQL Editor > New query > paste the SQL text below (the text itself,
-- not this file's name) > Run.
-- Needs docs/expenses.sql to have been run first. Safe to run again: every step checks first.
--
-- What it adds to public.expenses:
--   * cost_code text - the job cost code the receipt goes to (null = none picked; it's optional)
-- Only these codes are allowed: 001 Office, 112 Framing, 122 Hanging, 132 Finishing, 142 Misc / Clean / Sup,
-- 152 Acoustical, 162 Insulation, 172 Extra work (the same list as the time cards).
-- Row level security is not touched: the same "your own receipts / office sees all / 7-day edit window" rules apply.
-- Until this is run the app still turns in receipts without a cost code; picking one shows a "needs setup" message.

-- 1. Column
alter table public.expenses add column if not exists cost_code text;

-- 2. Check (added only if missing)
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.expenses'::regclass and conname = 'expenses_cost_code_ok') then
    alter table public.expenses add constraint expenses_cost_code_ok
      check (cost_code is null or cost_code in ('001','112','122','132','142','152','162','172'));
  end if;
end $$;

-- 3. Tell the API about the new column right away
notify pgrst, 'reload schema';

-- 4. Check (optional): should list cost_code
-- select column_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'expenses' and column_name = 'cost_code';

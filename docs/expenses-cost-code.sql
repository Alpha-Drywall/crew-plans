-- Expenses: optional Cost code on a receipt (the MATERIAL codes: 001, 111, 121, 131, 141, 151, 161, 171).
-- Ken runs this ONCE in Supabase: Dashboard > SQL Editor > New query > paste the SQL text below (the text itself,
-- not this file's name) > Run.
-- Needs docs/expenses.sql to have been run first. Safe to run again: every step checks first.
--
-- What it adds to public.expenses:
--   * cost_code text - the job cost code the receipt goes to (null = none picked; it's optional)
-- Only these codes are allowed: 001 Office, 111 Framing, 121 Hanging / Board, 131 Finishing, 141 Misc / Clean / Sup,
-- 151 Acoustical, 161 Insulation, 171 Extra work. Receipts are purchases, so they take the material codes (the labor
-- code minus 1), not the time card labor codes (112, 122, ...). One shared code: 124 Travel (gas, hotel), added Dec 9.
-- ALREADY RAN THE OLD VERSION (it allowed the labor codes 112, 122, ...)? Run this again: step 2 swaps the check
-- for the material codes. Older receipts already saved with a labor code are left as they are ("not valid" skips them).
-- Row level security is not touched: the same "your own receipts / office sees all / 7-day edit window" rules apply.
-- Until this is run the app still turns in receipts without a cost code; picking one shows a "needs setup" message.

-- 1. Column
alter table public.expenses add column if not exists cost_code text;

-- 2. Check: the material codes (dropped and added again, so running this again swaps an older labor-code check)
alter table public.expenses drop constraint if exists expenses_cost_code_ok;
alter table public.expenses add constraint expenses_cost_code_ok
  check (cost_code is null or cost_code in ('001','111','121','124','131','141','151','161','171')) not valid;

-- 3. Tell the API about the new column right away
notify pgrst, 'reload schema';

-- 4. Check (optional): should list cost_code
-- select column_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'expenses' and column_name = 'cost_code';

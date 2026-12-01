-- =====================================================================================================================
-- Alpha Operations: office logins may fill the BLANK fields of anyone's receipt  (OPTIONAL - not run yet; Ken runs it once)
-- =====================================================================================================================
--
-- WHY
--   Receipts can now be turned in with just the photo (amount and store / vendor left blank, category left as Other).
--   Claude's fill_receipt tool (and anyone in the office) then reads the photo and fills those blanks in.
--   Today's rule (docs/expenses.sql) only lets the person who turned a receipt in change it, for 7 days, so an office login
--   can fill only its own receipts. This adds one more update rule for office logins, limited by a trigger to filling blanks.
--
-- WHAT AN OFFICE LOGIN MAY CHANGE ON SOMEONE ELSE'S RECEIPT (after this runs)
--   * amount, only when it is empty
--   * store / vendor, only when it is empty
--   * category, only when it was left as Other and the amount is empty (a receipt turned in to be read from the photo)
--   * the note
--   Nothing else: never the job, cost code, date, who it is for, how it was paid, the photo, or deleting it.
--   Your own receipts work exactly as before (any field for 7 days).
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again. Needs docs/expenses.sql run first.
--   ROLLBACK at the bottom.
-- =====================================================================================================================

begin;

drop policy if exists "expenses office fills blanks" on public.expenses;
create policy "expenses office fills blanks" on public.expenses
  for update to authenticated
  using (public.expenses_is_office() and user_id <> auth.uid())
  with check (public.expenses_is_office() and user_id <> auth.uid());

create or replace function public.expenses_office_fill_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare keep constant text[] := array['amount','vendor','category','note','updated_at'];
begin
  -- your own receipt (or one you entered for a crew member): the normal 7-day rule decides, nothing more here
  if old.user_id = auth.uid() or (to_jsonb(old) ->> 'entered_by') = auth.uid()::text then return new; end if;
  if (to_jsonb(new) - keep) is distinct from (to_jsonb(old) - keep)
     or (new.amount is distinct from old.amount and coalesce(old.amount, 0) > 0)
     or (new.vendor is distinct from old.vendor and coalesce(btrim(old.vendor), '') <> '')
     or (new.category is distinct from old.category and not (coalesce(old.category, 'Other') = 'Other' and coalesce(old.amount, 0) = 0)) then
    raise exception 'On someone else''s receipt the office may only fill a blank amount, store or category (and the note)' using errcode = '42501';
  end if;
  return new;
end
$$;
drop trigger if exists expenses_office_fill_guard on public.expenses;
create trigger expenses_office_fill_guard before update on public.expenses
  for each row execute function public.expenses_office_fill_guard();

commit;

-- CHECK:  select policyname from pg_policies where tablename = 'expenses';   -- lists "expenses office fills blanks"
-- ROLLBACK (copy, uncomment, run):
-- begin;
-- drop policy if exists "expenses office fills blanks" on public.expenses;
-- drop trigger if exists expenses_office_fill_guard on public.expenses;
-- drop function if exists public.expenses_office_fill_guard();
-- commit;

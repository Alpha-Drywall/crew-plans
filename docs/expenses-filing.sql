-- Receipt filing: every receipt photo is copied to SharePoint OFFICE FOLDERS/Receipts/<year> and the office gets a Teams note for it
-- (who turned it in, job, cost code, store, amount, the photo and a link to the filed copy). The server (crew-sync, action 'receipts') does it.
-- Run ONCE in Supabase: Dashboard > SQL Editor > New query > paste this whole file > Run. Needs docs/expenses.sql first. Safe to run again.
--
-- What it adds:
--   * table public.expense_filing: one row per receipt with what the server did (filed where, sent in Teams when, any error).
--     Kept apart from public.expenses so filing never changes what people typed (and never moves its updated_at / 7-day edit window).
--     Read: the receipt's owner and the office. Write: only the server (service role); nobody signed in can change it.
--   * office_settings 'receipts' = {teams_to, since}: where the Teams note goes (office@alpha-drywall.com, the same chat Ken's time card PDF goes to)
--     and when sending started. Receipts turned in before "since" are filed but not sent in Teams (the office already has them).
--     Change teams_to in the app: Office > Microsoft connection > "Send receipts in Teams to".
begin;

create table if not exists public.expense_filing (
  expense_id       uuid primary key references public.expenses(id) on delete cascade,
  filed_at         timestamptz,
  filed_ver        timestamptz,            -- the receipt's updated_at that was filed (an edit after it refiles)
  file_item        text,                   -- SharePoint item id (an edit replaces / renames the same file)
  file_folder      text,
  file_name        text,
  file_url         text,
  file_error       text,
  file_tries       int not null default 0,
  teams_to         text,
  teams_sent_at    timestamptz,
  teams_ver        timestamptz,            -- the receipt's updated_at that was sent (an edit after it sends one "Updated" note)
  teams_deleted_at timestamptz,            -- "Deleted" note sent
  teams_error      text,
  teams_tries      int not null default 0,
  updated_at       timestamptz not null default now()
);

alter table public.expense_filing enable row level security;
revoke all on public.expense_filing from anon;
revoke insert, update, delete, truncate on public.expense_filing from authenticated;
grant select on public.expense_filing to authenticated;

drop policy if exists "expense filing read own or office" on public.expense_filing;
create policy "expense filing read own or office" on public.expense_filing
  for select to authenticated
  using (public.expenses_is_office() or exists (select 1 from public.expenses e where e.id = expense_id and e.user_id = auth.uid()));

-- where the Teams note goes, and from when (now): older receipts are filed only
insert into public.office_settings (key, value, updated_at)
values ('receipts', jsonb_build_object('teams_to', 'office@alpha-drywall.com', 'since', now()), now())
on conflict (key) do nothing;

commit;
-- CHECK: select * from public.office_settings where key = 'receipts';
--        select count(*) from public.expense_filing;

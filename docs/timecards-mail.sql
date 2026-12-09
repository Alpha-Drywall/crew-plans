-- Alpha Time Cards mailbox: every submitted time card and every receipt is emailed to timecards@alpha-drywall.com (a shared mailbox),
-- on top of the filing that already happens (Excel in Timecards/<foreman>, receipts in OFFICE FOLDERS/Receipts/<year>).
-- The server (crew-sync, actions 'timecards' / 'receipts' and the nightly 'all') does it; rules in supabase/functions/crew-sync/tcmail.js.
-- Run ONCE in Supabase: Dashboard > SQL Editor > New query > paste this whole file > Run. Needs docs/expenses-filing.sql first. Safe to run again.
--
-- What it adds:
--   * timecards.mail_sent_at / mail_error / mail_tries / mail_tried_at: when the card's email went (a submit after it sends one "Updated" email).
--   * expense_filing.mail_sent_at / mail_ver / mail_error / mail_tries / mail_tried_ver: the same for each receipt.
--     Only the server writes these (the app never sends them), so nothing a foreman saves can fail before this file is run.
--   * office_settings 'tc_mail' = {to, since}: where the emails go and from when (now). Cards and receipts turned in before "since" are
--     not emailed, so turning this on doesn't send the whole history. Until this row exists nothing is emailed.
--     The emails are sent as timecards@ (the Microsoft login connected in the app needs Send As on that mailbox); without that right they are
--     sent from the connected login with replies going to timecards@.
--   * office_settings 'tc_packet': the print packet built for each pay period (written by the server; nothing to set up).
begin;

alter table public.timecards add column if not exists mail_sent_at  timestamptz;
alter table public.timecards add column if not exists mail_error    text;
alter table public.timecards add column if not exists mail_tries    int not null default 0;
alter table public.timecards add column if not exists mail_tried_at timestamptz;

alter table public.expense_filing add column if not exists mail_sent_at   timestamptz;
alter table public.expense_filing add column if not exists mail_ver       timestamptz;
alter table public.expense_filing add column if not exists mail_error     text;
alter table public.expense_filing add column if not exists mail_tries     int not null default 0;
alter table public.expense_filing add column if not exists mail_tried_ver timestamptz;

insert into public.office_settings (key, value, updated_at)
values ('tc_mail', jsonb_build_object('to', 'timecards@alpha-drywall.com', 'since', now()), now())
on conflict (key) do nothing;

commit;
-- CHECK: select * from public.office_settings where key in ('tc_mail', 'tc_packet');
--        select id, foreman, submitted_at, mail_sent_at, mail_error from public.timecards order by submitted_at desc limit 10;

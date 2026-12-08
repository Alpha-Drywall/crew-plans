-- Online now (Estimating page): only office logins may join or read the private Realtime channel 'office-online'.
-- Run once in Supabase > SQL editor. Safe to run again. Nothing is stored; this only lets office logins use presence on that one channel.
-- Uses public.expenses_is_office() (from docs/expenses.sql): true when the login is in public.admins.
drop policy if exists "office online read" on realtime.messages;
create policy "office online read" on realtime.messages for select to authenticated
  using (realtime.topic() = 'office-online' and realtime.messages.extension = 'presence' and public.expenses_is_office());
drop policy if exists "office online join" on realtime.messages;
create policy "office online join" on realtime.messages for insert to authenticated
  with check (realtime.topic() = 'office-online' and realtime.messages.extension = 'presence' and public.expenses_is_office());

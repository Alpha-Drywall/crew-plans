-- Vendors list readable by every signed-in login (foremen too), so a foreman's "Email vendor about shortage" fills in the To line.
-- Only the 'vendors' row of office_settings: supply-house names, reps, phones and emails. Everything else in office_settings stays office only
-- (office_settings_admin). Writes are unchanged: office only, and the Claude connector can't insert/delete there (connector_guard_*).
begin;
drop policy if exists office_settings_vendors_read on public.office_settings;
create policy office_settings_vendors_read on public.office_settings for select to authenticated using (key = 'vendors');
commit;
-- CHECK: select policyname, cmd, roles::text, qual from pg_policies where tablename = 'office_settings';

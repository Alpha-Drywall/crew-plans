-- Receipts: let the receipt photo path the app uses (<user id>/expenses/<receipt id>.jpg) save.
-- Run once in the Supabase SQL editor. Safe to run again: every step replaces itself.
--
-- Why: on Dec 1 the app moved receipt photos from expenses/<user id>/... to <user id>/expenses/...
-- (the old path could never upload: the general files rules read the first folder as a job id).
-- But the database was never told about the new path:
--   * the expenses table's check (expenses_check) only allowed receipt_path = 'expenses/<user id>/...',
--     so every receipt with a photo was refused after the photo uploaded;
--   * no upload rule let a foreman or crew member put a file under <their id>/expenses/, so their photo was refused first;
--   * no read rule let the office open those photos.
-- The app showed "Turned in" right away (the save goes through the phone's outbox), so it looked saved but wasn't.

-- 1. The table: accept the new path (and the old one, for rows already saved)
alter table public.expenses drop constraint if exists expenses_check;
alter table public.expenses drop constraint if exists expenses_receipt_path_ok;
alter table public.expenses add constraint expenses_receipt_path_ok check (
  receipt_path is null
  or receipt_path like 'expenses/' || user_id::text || '/%'
  or receipt_path like user_id::text || '/expenses/%'
);

-- 2. Upload: anyone signed in can add a .jpg under their own <user id>/expenses/ folder (same shape as the time card rule)
drop policy if exists "expenses photos upload own folder" on storage.objects;
create policy "expenses photos upload own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'files'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (storage.foldername(name))[2] = 'expenses'
    and lower(storage.extension(name)) = 'jpg'
  );

-- 3. Read: your own receipt photos, and the office reads all of them
drop policy if exists "expenses photos read own folder or office" on storage.objects;
create policy "expenses photos read own folder or office" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'files'
    and (storage.foldername(name))[2] = 'expenses'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.expenses_is_office())
  );

-- 4. Receipts already saved: nothing to change. The rows saved before Dec 1 point at expenses/<user id>/... photos that never
--    uploaded (that path was always refused), so they show "No photo". Their check still passes (the old path is allowed above).
--    No receipt saved after Dec 1. Photos uploaded since then without a row are left in storage untouched.

-- 5. Check (optional): should list the new check and both new rules
-- select conname from pg_constraint where conrelid = 'public.expenses'::regclass and conname = 'expenses_receipt_path_ok';
-- select policyname, cmd from pg_policies where schemaname = 'storage' and policyname like 'expenses photos%folder%';

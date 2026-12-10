-- =====================================================================================================================
-- Change orders on the takeoff (Dec 10, 2026)
--   Changes one read function, takeoff_progress_base, so the 📐 Progress sheets can tell change order work apart:
--   * each takeoff item now also passes 'co' (this item is that CO's work) and 'out' (base work that CO removed or changed);
--   * a new 'cos' list: each change order's number, description and status (pending / approved / void) from
--     job_budget.labor.cos. NO amounts: field users (foremen, view-only crew) see "CO 3" and "pending", never dollars.
--   Same rules as before: office users and people on the job can read it; nothing else changes (no new table, no new rule).
--   Until this is run the app still works: CO work just shows on the progress sheets like base work, and the field
--   doesn't see which CO it belongs to. Billing (office) needs it too, for the CO lines' own % from takeoff.
--
-- HOW TO RUN
--   Supabase dashboard -> SQL Editor -> paste this whole file -> Run. Safe to run again.
--   Check: Billing -> + Change order (CO 1, pending); takeoff -> an item's ⋯ -> Change order: CO 1 work;
--   then Progress -> that sheet -> 📐 -> hold on the item: the title says "CO 1 pending".
--   To undo: run docs/takeoff-progress.sql again (it puts the function back as it was).
-- =====================================================================================================================

begin;

create or replace function public.takeoff_progress_base(j uuid) returns jsonb
  language plpgsql stable security definer
  set search_path = ''
as $$
declare d jsonb; c jsonb;
begin
  if not public.tprog_can_read(j) then raise exception 'Only the office and people on this job can see its takeoff' using errcode = '42501'; end if;
  select t.data into d from public.takeoffs t where t.job_id = j;
  select b.labor -> 'cos' into c from public.job_budget b where b.job_id = j;
  if d is null or jsonb_typeof(d) <> 'object' then return jsonb_build_object('items', '[]'::jsonb, 'shapes', '[]'::jsonb, 'scales', '{}'::jsonb, 'cos', '[]'::jsonb); end if;
  return jsonb_build_object(
    'items',  coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', i -> 'id', 'n', i -> 'n', 'code', i -> 'code', 'desc', i -> 'desc',
                 'unit', i -> 'unit', 'h', i -> 'h', 'color', i -> 'color', 'sec', i -> 'sec', 'co', i -> 'co', 'out', i -> 'out')))
               from jsonb_array_elements(case when jsonb_typeof(d -> 'items') = 'array' then d -> 'items' else '[]'::jsonb end) i), '[]'::jsonb),
    'shapes', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', s -> 'id', 'item', s -> 'item', 'sheet', s -> 'sheet', 'k', s -> 'k',
                 'p', s -> 'p', 'arc', s -> 'arc', 'deduct', s -> 'deduct', 'h', s -> 'h')))
               from jsonb_array_elements(case when jsonb_typeof(d -> 'shapes') = 'array' then d -> 'shapes' else '[]'::jsonb end) s
               where s ->> 'k' in ('line', 'poly', 'count')), '[]'::jsonb),
    'scales', case when jsonb_typeof(d -> 'scales') = 'object' then d -> 'scales' else '{}'::jsonb end,
    -- change orders: number, description, status only (never the amount)
    'cos',    coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('no', x -> 'no', 'd', x -> 'd', 'st', x -> 'st')))
               from jsonb_array_elements(case when jsonb_typeof(c) = 'array' then c else '[]'::jsonb end) x), '[]'::jsonb));
end $$;

revoke all on function public.takeoff_progress_base(uuid) from public;
grant execute on function public.takeoff_progress_base(uuid) to authenticated;

commit;

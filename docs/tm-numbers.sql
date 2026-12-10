-- T&M ticket numbers, one count for the whole company (Ken, Dec 10 2026).
-- New tickets start at 5000 so they never match a number in the paper T&M books (highest seen: 3369).
-- The app asks tm_top_no() for the highest ticket number on ANY job (foremen can only read their own jobs, so
-- they can't work it out themselves). Until this is run, the app numbers from the job's own tickets (still 5000 and up).
-- Run once in Supabase > SQL editor. Safe to run again.

create or replace function public.tm_top_no()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(max((t->>'no')::numeric)::integer, 0)
  from public.logs l,
       jsonb_array_elements(case when jsonb_typeof(to_jsonb(l.extra_work)) = 'array' then to_jsonb(l.extra_work) else '[]'::jsonb end) t
  where coalesce(t->>'tm', '') not in ('', '0', 'false')
    and (t->>'no') ~ '^\d+(\.\d+)?$';
$$;

revoke all on function public.tm_top_no() from public;
grant execute on function public.tm_top_no() to authenticated;

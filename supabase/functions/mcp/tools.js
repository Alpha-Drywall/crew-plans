// The connector's tools. The read tools here only select. The Phase 2 write tools live in writes.js: each one previews by default
// and only writes with confirm=true; none of them deletes anything.
// ctx = { db (supabase-js client carrying the caller's own token, so RLS applies), user, office ({id,name}), today (YYYY-MM-DD) }
import * as A from './app_lib.js';
import { MatOrder } from './matorder_lib.js';
import { registerWrites } from './writes.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE = 1000;
const STATUS_LABEL = Object.fromEntries(A.BID_ST.concat([['noword', 'Lost (no word 90+ days)']]));

async function rows(q) { const r = await q; if (r.error) throw new Error(r.error.message || String(r.error)); return r.data || []; }
/** every row of a query, 1000 at a time (make() builds a fresh query each time, with its own order).
 * The server sends at most 1000 rows per request and pages by offset, so the order must be unique or a page boundary inside a group of equal
 * values (e.g. ~1400 imported jobs sharing a created_at) can repeat or skip rows: always add .order('id') after the caller's order as a
 * tie-break, and drop any row whose id was already read (a row added or moved between pages). The select must include id. */
async function allRows(make, max = 20000) {
  const out = [], seen = new Set();
  for (let i = 0; i < max; i += PAGE) {
    const d = await rows(make().order('id', { ascending: true }).range(i, i + PAGE - 1));
    for (const r of d) { const k = r && r.id; if (k != null) { if (seen.has(k)) continue; seen.add(k); } out.push(r); }
    if (d.length < PAGE) break;
  }
  return out;
}
const str = (v, n = 2000) => { const s = v == null ? '' : String(v); return s.length > n ? s.slice(0, n) + '…' : s; };
const clean = o => { const r = {}; for (const k of Object.keys(o)) { const v = o[k]; if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue; r[k] = v; } return r; };
const lim = (v, d, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : d; };
function day(v, name) { if (v == null || v === '') return null; const s = String(v).trim(); if (!DATE.test(s) || isNaN(Date.parse(s + 'T12:00:00Z'))) throw new Error(name + ' must be a date like 2026-11-29.'); return s; }
const words = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const hit = (j, search) => { const w = words(search); if (!w.length) return true; const hay = words([j.name, j.gc_name, j.addr].join(' ')).join(' '); return w.every(x => hay.includes(x)); };

async function officeList(ctx) {
  if (ctx._office) return ctx._office;
  let L = [];
  try { L = await rows(ctx.db.rpc('office_names')); } catch (e) { try { L = await rows(ctx.db.from('admins').select('id,name,user_id')); } catch (e2) { L = []; } }
  ctx._office = Array.isArray(L) ? L : [];
  return ctx._office;
}
const pmName = (pm, office) => { if (!pm) return ''; const o = office.find(x => x.id === pm); return o ? o.name : String(pm); };
async function allJobs(ctx) {
  if (!ctx._jobs) ctx._jobs = await allRows(() => ctx.db.from('jobs').select('*').order('created_at', { ascending: false }));
  return ctx._jobs;
}
/** a job or bid from what someone typed: its id, a job number ("330"), or part of its name. kind 'job' | 'bid' | 'any' */
async function findJob(ctx, ref, kind) {
  const t = String(ref == null ? '' : ref).trim();
  if (!t) throw new Error('Say which ' + (kind === 'bid' ? 'bid' : 'job') + ': its id, job number or part of its name.');
  const all = await allJobs(ctx);
  const ok = j => kind === 'any' || (kind === 'bid' ? j.stage === 'bid' : j.stage !== 'bid');
  if (UUID.test(t)) { const j = all.find(x => x.id === t); if (j) return j; throw new Error('No job or bid with id ' + t + ' (or you cannot see it).'); }
  const live = all.filter(j => ok(j) && !A.bidDeleted(j));
  let m = [];
  if (/^\d{3,}$/.test(t)) m = live.filter(j => A.tcJobNo(j.name) === t);
  if (!m.length) { const k = t.toLowerCase(); m = live.filter(j => String(j.name || '').trim().toLowerCase() === k); }
  if (!m.length) m = live.filter(j => hit({ name: j.name }, t));
  if (!m.length) throw new Error('Nothing matches "' + t + '". Use ' + (kind === 'bid' ? 'list_bids' : 'list_jobs') + ' to find it.');
  if (m.length > 1) {
    const nums = m.filter(j => j.stage !== 'bid');
    if (kind === 'any' && nums.length === 1) return nums[0];
    throw new Error(m.length + ' match "' + t + '". Use the id of one of these: ' + JSON.stringify(m.slice(0, 12).map(j => ({ id: j.id, name: j.name, stage: j.stage, bid_date: j.bid_date || undefined }))));
  }
  return m[0];
}
const gcs = j => A.bidGcs(j).map(g => g.name).filter(Boolean).join(', ');
const notesOf = j => A.bidPlainNotes(j.bid_notes).map(n => clean({ text: str(n.text, 1000), by: n.by, at: n.at || n.ts })).filter(n => n.text);
const scopeOf = j => (Array.isArray(j.scope) && j.scope.length ? j.scope : []).map(x => x && (x.n || x.k)).filter(Boolean);
function claudeOf(j) { const c = A.bidClaude(j.bid_notes); return c ? clean({ status: c.label, request: c.ask, note: c.note }) : undefined; }
const jobRef = j => clean({ id: j.id, number: A.tcJobNo(j.name) || undefined, name: j.name, stage: j.stage === 'bid' ? 'bid' : 'job' });

/* ---------------- tools ---------------- */
const T = [];
// opts.write = changes data (needs confirm=true), opts.destructive = can change something that already exists
const tool = (name, title, description, properties, required, run, opts) => T.push({ name, title, description, inputSchema: { type: 'object', properties, required: required || [], additionalProperties: false }, run,
  annotations: { title, readOnlyHint: !(opts && opts.write), destructiveHint: !!(opts && opts.destructive), idempotentHint: !(opts && opts.write), openWorldHint: false } });
const JOB_ARG = { type: 'string', description: 'The job: its id, its job number (e.g. "330") or part of its name.' };
const ANY_ARG = { type: 'string', description: 'The job or bid: its id, job number (e.g. "330") or part of its name. A bid\'s takeoff lives on the bid; a numbered job\'s on the job.' };

tool('list_jobs', 'List jobs',
  'List Alpha Drywall\'s numbered jobs (awarded work, not bids), newest first: id, job number, name, address, PM, GC and contract amount. Use search to narrow by words in the name, GC or address.',
  { search: { type: 'string', description: 'Words to look for in the job name, GC or address (optional).' }, limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Most jobs to return (default 100).' } }, [],
  async (a, ctx) => {
    const [all, office] = [await allJobs(ctx), await officeList(ctx)];
    const L = all.filter(j => j.stage !== 'bid' && hit(j, a.search));
    const n = lim(a.limit, 100, 200);
    return { count: L.length, shown: Math.min(n, L.length), jobs: L.slice(0, n).map(j => clean({ id: j.id, number: A.tcJobNo(j.name), name: j.name, address: j.addr, pm: pmName(j.pm, office), gc: gcs(j), amount: A.awardAmt(j), created: String(j.created_at || '').slice(0, 10) })) };
  });

tool('get_job', 'Get a job',
  'Details for one numbered job: number, name, address, PM, GC, amount, scope phases, notes, crew on the job (names and roles), how many plan sheets it has, whether it has a takeoff, and the date of the latest daily report.',
  { job: JOB_ARG }, ['job'],
  async (a, ctx) => {
    const j = await findJob(ctx, a.job, 'any'), office = await officeList(ctx);
    const [sheets, members, tk, last] = await Promise.all([
      jobSheets(ctx, j.id, 'id,is_current').catch(() => null),
      rows(ctx.db.from('members').select('name,role').eq('job_id', j.id)).catch(() => null),
      rows(ctx.db.from('takeoffs').select('job_id,updated_at').eq('job_id', j.id).limit(1)).catch(() => null),
      rows(ctx.db.from('logs').select('date').eq('job_id', j.id).order('date', { ascending: false }).limit(1)).catch(() => null)]);
    return clean({ ...jobRef(j), address: j.addr, pm: pmName(j.pm, office), gc: gcs(j), gc_email: j.gc_email, amount: A.awardAmt(j), bid_date: j.bid_date, result_date: j.result_date,
      status: STATUS_LABEL[A.bidStat(j, ctx.today)], scope: scopeOf(j), notes: notesOf(j),
      crew: members ? members.map(m => clean({ name: m.name, role: m.role === 'editor' ? 'foreman' : m.role === 'viewer' ? 'crew (view only)' : m.role })) : undefined,
      sheets: sheets ? { current: sheets.filter(s => s.is_current !== false).length, all_revisions: sheets.length } : undefined,
      takeoff: tk ? (tk.length ? { saved: true, updated: tk[0].updated_at } : { saved: false }) : undefined,
      latest_daily_report: last && last[0] ? last[0].date : undefined, created: String(j.created_at || '').slice(0, 10) });
  });

tool('list_bids', 'List bids',
  'List bids (jobs not yet awarded / numbered) with GC, bid date, status, amount and estimator, sorted by bid date (newest first). Status is the app\'s: Open, Submitted, Won, Lost, No bid, Re-bid, or Lost (no word 90+ days). Deleted bids are left out.',
  { status: { type: 'string', enum: ['open', 'submitted', 'won', 'lost', 'noword', 'nobid', 'rebid'], description: 'Only bids with this status (optional).' },
    search: { type: 'string', description: 'Words in the bid name, GC or address (optional).' },
    estimator: { type: 'string', description: 'Only bids for this estimator (office name, e.g. Ken) (optional).' },
    from: { type: 'string', description: 'Bid date on or after, YYYY-MM-DD (optional).' }, to: { type: 'string', description: 'Bid date on or before, YYYY-MM-DD (optional).' },
    limit: { type: 'integer', minimum: 1, maximum: 300, description: 'Most bids to return (default 100).' } }, [],
  async (a, ctx) => {
    const from = day(a.from, 'from'), to = day(a.to, 'to');
    const [all, office] = [await allJobs(ctx), await officeList(ctx)];
    const est = String(a.estimator || '').trim().toLowerCase();
    let L = all.filter(j => j.stage === 'bid' && !A.bidDeleted(j) && hit(j, a.search)).map(j => ({ j, st: A.bidStat(j, ctx.today), d: String(j.bid_date || '').slice(0, 10) }));
    if (a.status) L = L.filter(x => x.st === a.status);
    if (est) L = L.filter(x => { const n = pmName(x.j.pm, office).toLowerCase(); return n === est || n.split(/\s+/)[0] === est || n.startsWith(est); });
    if (from) L = L.filter(x => x.d && x.d >= from);
    if (to) L = L.filter(x => x.d && x.d <= to);
    L.sort((x, y) => y.d.localeCompare(x.d) || String(x.j.name).localeCompare(String(y.j.name)));
    const n = lim(a.limit, 100, 300);
    return { count: L.length, shown: Math.min(n, L.length), bids: L.slice(0, n).map(({ j, st }) => clean({ id: j.id, name: j.name, gc: gcs(j), bid_date: j.bid_date, status: STATUS_LABEL[st] || st, amount: A.awardAmt(j), estimator: pmName(j.pm, office), folder: j.bid_folder, claude: claudeOf(j) })) };
  });

tool('get_bid', 'Get a bid',
  'Details for one bid: GCs (with emails when saved), bid date, status, amount, estimator, plans folder, address, notes, the Send to Claude request and its status, and whether it was re-bid or linked to a numbered job.',
  { bid: { type: 'string', description: 'The bid: its id or part of its name.' } }, ['bid'],
  async (a, ctx) => {
    const j = await findJob(ctx, a.bid, 'bid'), office = await officeList(ctx), all = await allJobs(ctx);
    const link = A.bidLink(j.bid_notes), lj = link && all.find(x => x.id === link.job), rev = j.revision_of && all.find(x => x.id === j.revision_of);
    return clean({ ...jobRef(j), gcs: A.bidGcs(j).map(g => clean({ name: g.name, email: g.email })), bid_date: j.bid_date, status: STATUS_LABEL[A.bidStat(j, ctx.today)], result_date: j.result_date,
      amount: A.awardAmt(j), estimator: pmName(j.pm, office), folder: j.bid_folder, address: j.addr, source: j.bid_source, scope: scopeOf(j), notes: notesOf(j), claude: claudeOf(j),
      revision_of: rev ? { id: rev.id, name: rev.name } : undefined, counted_under: lj ? { id: lj.id, name: lj.name } : undefined, created: String(j.created_at || '').slice(0, 10) });
  });

/** every sheet of a job (a big plan set passes the server's 1000-row page), in the app's order: sort, then id */
const jobSheets = (ctx, jid, cols) => allRows(() => ctx.db.from('sheets').select(cols).eq('job_id', jid).order('sort'));
async function currentSheets(ctx, jid) { return (await jobSheets(ctx, jid, 'id,name,w,h,pw,ph,is_current,sort')).filter(s => s.is_current !== false); }
async function takeoffData(ctx, jid) { const r = await rows(ctx.db.from('takeoffs').select('data,updated_at').eq('job_id', jid).limit(1)); return { data: A.tkApply(r[0] ? r[0].data : {}, []), updated: r[0] && r[0].updated_at }; }

tool('get_takeoff_rows', 'Get takeoff rows',
  'The takeoff of a job or bid rolled up per item, exactly as the app\'s bid sheet rows: section (INTERIOR, EXTERIOR, CEILINGS, HMDFS, ALTERNATES), item code, description, unit (LF, SF, EA), quantity and wall height. LF and SF are rounded up to whole units; heights to the next even foot. Framing layouts (joists, ACT grid, CRC, RC, drywall suspension) give one row per member. "unscaled_marks" counts marks on sheets with no scale, which are NOT in the quantity.',
  { job_or_bid: ANY_ARG, section: { type: 'string', enum: A.TK_SECS, description: 'Only this section (optional).' } }, ['job_or_bid'],
  async (a, ctx) => {
    const j = await findJob(ctx, a.job_or_bid, 'any');
    const [tk, sheets] = await Promise.all([takeoffData(ctx, j.id), currentSheets(ctx, j.id)]);
    let R = A.tkRows(tk.data, sheets);
    if (a.section) R = R.filter(r => r.sec === a.section);
    const tot = A.tkTotals(tk.data, sheets), keep = new Set(R.map(r => String(r.id).split('@')[0]));
    const un = Object.keys(tot).filter(id => !a.section || keep.has(id) || (tk.data.items || []).some(it => it.id === id && it.sec === a.section)).reduce((s, id) => s + (tot[id].unscaled || 0), 0);
    return clean({ ...jobRef(j), takeoff_updated: tk.updated, items: (tk.data.items || []).length, rows: R.map(r => clean({ section: r.sec, code: r.code, desc: r.desc, unit: r.unit, qty: r.qty, height_ft: r.h, unscaled_marks: r.unscaled || undefined, note: r.note })),
      warning: un ? un + ' mark(s) are on sheets with no scale and are not counted. Set the scale on those sheets in the app.' : undefined,
      empty: R.length ? undefined : (tk.data.items || []).length ? 'Items exist but nothing is measured yet.' : 'No takeoff on this ' + (j.stage === 'bid' ? 'bid' : 'job') + ' yet.' });
  });

tool('list_sheets', 'List plan sheets',
  'The plan sheets uploaded to a job or bid, in the app\'s order: sheet id, name (number and title), whether it is the current revision, whether it is on the Progress tab, paper size, and the takeoff scale.',
  { job_or_bid: ANY_ARG, include_old: { type: 'boolean', description: 'Also list superseded (old) revisions (default false).' } }, ['job_or_bid'],
  async (a, ctx) => {
    const j = await findJob(ctx, a.job_or_bid, 'any');
    const S = await jobSheets(ctx, j.id, '*');
    let scales = {};
    try { scales = (await takeoffData(ctx, j.id)).data.scales || {}; } catch (e) { scales = {}; }
    const L = S.filter(s => a.include_old || s.is_current !== false);
    return { ...jobRef(j), count: L.length, sheets: L.map(s => clean({ id: s.id, name: s.name, current: s.is_current !== false, on_progress: !!s.on_progress || undefined,
      paper_in: +s.pw > 0 && +s.ph > 0 ? s.pw + ' x ' + s.ph : undefined, scale: A.tkScaleTag(scales[s.id], s.scale_text) })) };
  });

tool('get_daily_reports', 'Get daily reports',
  'Foremen\'s daily reports for one job, newest first: date, who wrote it, crew, weather, work done, problems, subs\' progress, trade damage, workforce, equipment, materials, deliveries, extra work (T&M) and hours by labor code. Defaults to the last 14 days.',
  { job: JOB_ARG, from: { type: 'string', description: 'First date, YYYY-MM-DD (default 14 days ago).' }, to: { type: 'string', description: 'Last date, YYYY-MM-DD (default today).' },
    limit: { type: 'integer', minimum: 1, maximum: 60, description: 'Most reports to return (default 20).' } }, ['job'],
  async (a, ctx) => {
    const to = day(a.to, 'to') || ctx.today, from = day(a.from, 'from') || A.isoAddD(to, -13);
    if (from > to) throw new Error('from is after to.');
    const j = await findJob(ctx, a.job, 'any');
    const n = lim(a.limit, 20, 60);
    const L = await rows(ctx.db.from('logs').select('*').eq('job_id', j.id).gte('date', from).lte('date', to).order('date', { ascending: false }).limit(n));
    const rowsOf = v => Array.isArray(v) ? v.slice(0, 50) : v || undefined;
    return { ...jobRef(j), from, to, count: L.length, reports: L.map(l => clean({ date: l.date, by: l.name, crew: l.crew, weather: str(l.weather, 200), work: str(l.work), problems: str(l.problems), sub_progress: str(l.sub_progress),
      trade_damage: str(l.trade_damage), workforce: rowsOf(l.workforce), equipment: rowsOf(l.equipment), materials: rowsOf(l.materials), deliveries: rowsOf(l.deliveries), extra_work: rowsOf(l.extra_work),
      hours: l.hours, hours_by_code: l.hours_by_code })) };
  });

tool('time_card_summary', 'Time card hours summary',
  'Hours from the foremen\'s time cards, totaled by person, by job, by labor code and by day, for a job and/or a person over a date range (default: the current two-week pay period). Hours only; pay rates are not included. Draft cards count and are flagged.',
  { job: { type: 'string', description: 'Only hours on this job: id, job number (e.g. "330") or part of the name (optional).' },
    person: { type: 'string', description: 'Only this worker (part of the name is fine) (optional).' },
    from: { type: 'string', description: 'First date, YYYY-MM-DD (default: start of the current pay period).' }, to: { type: 'string', description: 'Last date, YYYY-MM-DD (default: end of that pay period).' } }, [],
  async (a, ctx) => {
    let from = day(a.from, 'from'), to = day(a.to, 'to');
    if (!from && !to) { from = A.tcPeriodOf(ctx.today); to = A.isoAddD(from, 13); }
    else if (!from) from = A.tcPeriodOf(to); else if (!to) to = A.isoAddD(A.tcPeriodOf(from), 13);
    if (from > to) throw new Error('from is after to.');
    if (Date.parse(to) - Date.parse(from) > 186 * 864e5) throw new Error('Use a range of 6 months or less.');
    const j = a.job ? await findJob(ctx, a.job, 'any') : null;
    const no = j ? A.tcJobNo(j.name) : '', nm = j ? (A.tcJobShort(j.name) || j.name) : '';
    const pk = A.tcKey(a.person);
    const cards = await allRows(() => ctx.db.from('timecards').select('id,foreman,period_start,status,workers').gte('period_start', A.tcPeriodOf(from)).lte('period_start', to).order('period_start'));
    const byNo = {}; // time card lines name a job by its number: total them under the app's job name
    for (const x of await allJobs(ctx)) { const k = A.tcJobNo(x.name); if (k && x.stage !== 'bid' && !byNo[k]) byNo[k] = x.name; }
    const byP = {}, byJ = {}, byC = {}, byD = {}, used = [];
    let total = 0, vac = 0;
    for (const c of cards) {
      if (!c || !c.period_start) continue; let any = false;
      for (const w of (c.workers || [])) {
        if (pk && !A.tcKey(w.name).includes(pk)) continue;
        for (let d = 0; d < 12; d++) {
          const iso = A.isoAddD(c.period_start, A.TC_OFF[d]); if (iso < from || iso > to) continue;
          for (const l of ((w.days && w.days[d]) || [])) {
            const h = A.tcHrs(l); if (!h) continue;
            if (l.kind === 'vac') { if (!j) { vac += h; any = true; const P = byP[w.name] || (byP[w.name] = { hours: 0, vacation: 0, by_code: {} }); P.vacation = r2(P.vacation + h); } continue; }
            if (j && !A.tcIsJob(l, no, nm)) continue;
            any = true; total += h;
            const code = A.tcOfficeCode(l.code) ? '001 Office' : String(l.code || '').trim() || 'no code';
            const ln = A.tcLineNo(l), job = A.tcOfficeCode(l.code) ? 'Office' : (ln && byNo[ln]) || String(l.job || '').trim() || 'no job';
            const P = byP[w.name] || (byP[w.name] = { hours: 0, vacation: 0, by_code: {} });
            P.hours = r2(P.hours + h); P.by_code[code] = r2((P.by_code[code] || 0) + h);
            byJ[job] = r2((byJ[job] || 0) + h); byC[code] = r2((byC[code] || 0) + h); byD[iso] = r2((byD[iso] || 0) + h);
          }
        }
      }
      if (any) used.push(clean({ foreman: c.foreman, period_start: c.period_start, status: c.status === 'submitted' ? 'submitted' : 'draft' }));
    }
    const sortObj = o => Object.keys(o).sort((x, y) => o[y] - o[x]).map(k => [k, o[k]]);
    return clean({ from, to, job: j ? jobRef(j) : undefined, person: a.person || undefined, total_hours: r2(total), vacation_hours: vac ? r2(vac) : undefined,
      by_person: Object.keys(byP).sort((x, y) => byP[y].hours - byP[x].hours).map(k => clean({ name: k, hours: byP[k].hours, vacation: byP[k].vacation || undefined, by_code: byP[k].by_code })),
      by_job: j ? undefined : sortObj(byJ).map(([k, v]) => ({ job: k, hours: v })), by_code: sortObj(byC).map(([k, v]) => ({ code: k, hours: v })),
      by_day: Object.keys(byD).sort().map(k => ({ date: k, hours: byD[k] })), cards: used,
      note: used.some(c => c.status === 'draft') ? 'Some cards are still drafts (not submitted); their hours can change.' : undefined });
  });
const r2 = n => Math.round(n * 100) / 100;

tool('awarded_jobs_scoreboard', 'Awarded jobs and estimator scoreboard',
  'The app\'s Awarded card and estimator scoreboard: awarded jobs (numbered jobs and bids marked Won, duplicates and re-bids left out the same way the app does), their total value, and each estimator\'s credited amount and job count, for a year or all time.',
  { year: { type: ['integer', 'string'], description: 'A year like 2026, or "all" for all time (default: this year).' },
    estimator: { type: 'string', description: 'Only list the jobs credited to this estimator (the scoreboard still shows everyone) (optional).' } }, [],
  async (a, ctx) => {
    const y = a.year == null || a.year === '' ? +ctx.today.slice(0, 4) : String(a.year).toLowerCase() === 'all' ? null : Math.floor(Number(a.year));
    if (y !== null && !(y > 1990 && y < 2200)) throw new Error('year must be a year like 2026, or "all".');
    const [all, office] = [await allJobs(ctx), await officeList(ctx)];
    const AW = A.awardedAll(all, ctx.today, office, null);
    const V = A.awardedView(AW.rows, y, a.estimator || '');
    const inP = r => y === null || r.year === y;
    return clean({ period: y === null ? 'all time' : String(y), awarded_jobs: V.n, total_value: r2(V.total), jobs_missing_amount: V.missing || undefined,
      scoreboard: V.est.map(e => clean({ estimator: e.name, jobs: e.n, credited: r2(e.amt), jobs_missing_amount: e.miss || undefined })),
      jobs: V.list.map(r => clean({ id: r.id, name: r.name, gc: r.gc, amount: r.amt, awarded: r.date || undefined, credit: r.lines.map(l => clean({ estimator: l.name, amount: l.amount })), possible_duplicate: r.dup || undefined })),
      not_counted_duplicates: AW.excluded.filter(x => inP(x.row)).length || undefined });
  });

/* ---------------- material orders (table public.material_orders, docs/material-orders.sql; office only, prices included) ---------------- */
const MO_STATUS = ['draft', 'sent', 'confirmed', 'partial', 'delivered', 'cancelled'];
const moMissing = e => /material_orders/.test(String(e && e.message || e)) && /exist|schema cache|not find/i.test(String(e && e.message || e));
const MO_NOT_SET_UP = 'Material orders are not set up in the database yet (docs/material-orders.sql has not been run). Nothing to read.';
function moLineOut(l) { return clean({ qty: l.qty, unit: l.unit, desc: l.desc, len: l.len, cut: l.cut > 1 ? l.cut : undefined, cost_code: l.cost_code, price: l.price, price_per: l.price_per, location: l.loc, flags: l.flags, co: l.co }); }
tool('get_material_orders', 'Get material orders',
  'Material orders (purchase orders built from the takeoff) for a job, or for all jobs: PO number (e.g. 331-001), status (draft, sent, confirmed, partial, delivered, cancelled), vendor, vendor contact, dates ordered and wanted, ship to / ship via, ' +
  'site contact, note, who started it, and with lines=true (or a po) every line: qty, unit, description, stick length, cost code, quote price, location and CHECK flags. Office only; prices come from the vendor quote and are never multiplied out here.',
  { job: { type: 'string', description: 'The job: its id, its job number (e.g. "331") or part of its name (optional: all jobs when left out).' },
    po: { type: 'string', description: 'One PO number, e.g. "331-001" (optional; shows its lines).', maxLength: 30 },
    status: { type: 'string', enum: MO_STATUS, description: 'Only orders with this status (optional).' },
    lines: { type: 'boolean', description: 'Include every line of each order (default false: line counts only).' },
    limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Most orders to return (default 50).' } }, [],
  async (a, ctx) => {
    const j = a.job ? await findJob(ctx, a.job, 'job') : null;
    let L;
    try {
      L = await allRows(() => { let q = ctx.db.from('material_orders').select('*'); if (j) q = q.eq('job_id', j.id); if (a.status) q = q.eq('status', a.status); if (a.po) q = q.eq('po_no', String(a.po).trim()); return q.order('po_no'); }, 2000);
    } catch (e) { if (moMissing(e)) return { set_up: false, note: MO_NOT_SET_UP }; throw e; }
    const all = await allJobs(ctx), byId = new Map(all.map(x => [x.id, x]));
    L.sort((x, y) => String(x.po_no).localeCompare(String(y.po_no), 'en', { numeric: true }));
    const n = lim(a.limit, 50, 200), full = !!a.lines || !!a.po;
    return clean({ job: j ? jobRef(j) : undefined, count: L.length, shown: Math.min(n, L.length),
      orders: L.slice(0, n).map(o => { const ln = Array.isArray(o.lines) ? o.lines : [], jj = byId.get(o.job_id);
        return clean({ id: o.id, po: o.po_no, job: jj ? jj.name : o.job_id, status: o.status, vendor: o.vendor, vendor_contact: o.vendor_contact, date_ordered: o.date_ordered, date_wanted: o.date_wanted,
          time_needed: o.time_needed, ship_to: o.ship_to, ship_via: o.ship_via, site_contact: o.site_contact, site_phone: o.site_phone, requested_by: o.requested_by, ordered_by: o.ordered_by, note: str(o.note, 1000),
          co: o.co_no, started_by: o.source && o.source.by, built_from: o.source && o.source.takeoff_job ? clean({ takeoff_of: o.source.takeoff_name || o.source.takeoff_job, takeoff_saved: o.source.takeoff_updated, rules_version: o.source.mo_version }) : undefined,
          line_count: ln.length, check_lines: ln.filter(l => (l.flags || []).some(f => /^CHECK:/.test(f))).length || undefined,
          lines: full ? ln.map(moLineOut) : undefined, sent_at: o.sent_at, updated: o.updated_at ? String(o.updated_at).slice(0, 10) : undefined }); }),
      empty: L.length ? undefined : 'No material orders' + (j ? ' on ' + j.name : '') + (a.status ? ' with status ' + a.status : '') + ' yet.' });
  });

/* ---------------- RFIs (job_budget.labor.rfis, the app's Draft RFI log; numbering by the app's own rfiNo / rfiNext) ---------------- */
const rfiOut = (r, sheets) => { const sh = r.sheet_id && sheets.find(s => s.id === r.sheet_id), ash = r.answer_sheet_id && sheets.find(s => s.id === r.answer_sheet_id);
  return clean({ number: A.rfiNo(r.n), n: r.n, title: r.title, status: r.status || 'draft', open: A.rfiIsOpen(r), question: str(r.question, 4000), answer_suggested: str(r.answer_suggested, 2000), sheet: r.sheet_name || (sh && sh.name), location: r.loc,
    needed_by: r.needed_by, started_by: r.by, started: r.at ? String(r.at).slice(0, 10) : undefined, on_a_pin: r.pin_id ? true : undefined, photos: Array.isArray(r.photos) && r.photos.length ? r.photos.length : undefined, sheet_picture: r.snapshot_path ? true : undefined,
    sent: r.sent_at ? String(r.sent_at).slice(0, 10) : undefined, sent_by: r.sent_by, emailed_to: r.emailed_to, answer: str(r.answer, 4000), answered: r.answered_at ? String(r.answered_at).slice(0, 10) : undefined, revised_sheet: ash ? ash.name : undefined }); };
tool('list_rfis', 'List RFIs on a job',
  'The job\'s RFI log from the app (Plans tab → RFIs): each RFI\'s number (RFI 001, 002…), title, status (draft, sent, answered, closed), question, suggested answer, sheet, location, needed-by date, who started it, when it was emailed and to whom, ' +
  'and the GC\'s answer with the revised sheet. Also the next RFI number. Read only.',
  { job: JOB_ARG, status: { type: 'string', enum: ['draft', 'sent', 'answered', 'closed', 'open'], description: 'Only RFIs with this status; "open" = draft or sent (optional).' } }, ['job'],
  async (a, ctx) => {
    const j = await findJob(ctx, a.job, 'job');
    const b = (await rows(ctx.db.from('job_budget').select('labor').eq('job_id', j.id).limit(1)))[0];
    const L = A.rfiClean(b && b.labor && b.labor.rfis), sheets = L.length ? await jobSheets(ctx, j.id, 'id,name,is_current').catch(() => []) : [];
    const shown = L.filter(r => !a.status || (a.status === 'open' ? A.rfiIsOpen(r) : (r.status || 'draft') === a.status)).sort((x, y) => y.n - x.n);
    return clean({ job: jobRef(j), count: L.length, open: L.filter(A.rfiIsOpen).length, next_number: A.rfiNo(A.rfiNext(L)), rfis: shown.map(r => rfiOut(r, sheets)),
      empty: shown.length ? undefined : 'No RFIs' + (a.status ? ' with status ' + a.status : '') + ' on ' + j.name + ' yet.' });
  });

registerWrites(tool, { A, MatOrder, rfiOut, moMissing, moLineOut, rows, allRows, jobSheets, findJob, officeList, pmName, allJobs, jobRef, currentSheets, takeoffData, str, clean, day, hit, gcs, JOB_ARG, ANY_ARG });
export const TOOLS = T.map(({ run, ...t }) => t);
/** run one tool. Unknown arguments are refused so a typo doesn't silently widen a query. */
export async function callTool(name, args, ctx) {
  const t = T.find(x => x.name === name);
  if (!t) throw new Error('Unknown tool: ' + name);
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Arguments must be an object.');
  const props = t.inputSchema.properties;
  for (const k of Object.keys(args)) if (!props[k]) throw new Error('Unknown argument "' + k + '". ' + name + ' takes: ' + (Object.keys(props).join(', ') || 'nothing'));
  for (const k of t.inputSchema.required) if (args[k] == null || args[k] === '') throw new Error('Missing ' + k + '.');
  for (const k of Object.keys(args)) {
    const p = props[k], v = args[k]; if (v == null) continue;
    const types = [].concat(p.type);
    const ok = types.some(ty => ty === 'string' ? typeof v === 'string' : ty === 'integer' ? Number.isInteger(v) || (typeof v === 'string' && /^\d+$/.test(v)) : ty === 'boolean' ? typeof v === 'boolean' : ty === 'number' ? typeof v === 'number' && Number.isFinite(v) : ty === 'array' ? Array.isArray(v) : ty === 'object' ? !!v && typeof v === 'object' && !Array.isArray(v) : true);
    if (!ok) throw new Error(k + ' must be ' + types.join(' or ') + '.');
    if (p.enum && !p.enum.includes(v)) throw new Error(k + ' must be one of: ' + p.enum.join(', '));
    if (typeof v === 'string' && v.length > (p.maxLength || 300)) throw new Error(k + ' is too long.');
  }
  return t.run(args, ctx);
}

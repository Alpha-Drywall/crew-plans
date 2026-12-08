// Tests that the app reads every row past the server's limits: Supabase sends at most 1000 rows per request, and a very long
// .in(ids) URL is refused with HTTP 400. Each converted read runs the real code from index.html against a fake back end that
// caps every request at 1000 rows, refuses URLs over 8 KB, and breaks ties in a different random order on every request
// (like Postgres can), so a read without a unique tie-break column would skip or repeat rows between pages.
// Regression: the takeoff picker asked for takeoffs .in('job_id', <1441 bid ids>) -> HTTP 400 (swallowed), so no bid showed as having a takeoff.
const fs = require('fs');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
// the text between two markers in the app source (for a read inside a big function)
function between(a, b) { const i = src.indexOf(a); if (i < 0) throw new Error('not found: ' + a); const j = src.indexOf(b, i + a.length); if (j < 0) throw new Error('not found after ' + a + ': ' + b); return src.slice(i + a.length, j); }

const CAP = 1000, URL_MAX = 8192;
// --- fake Supabase: from(table).select().eq()...order().range() like postgrest-js (a builder re-sends when awaited again) ---
function fakeDb(tables, opts) {
  opts = opts || {};
  const reqs = [], removed = [];
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const enc = v => encodeURIComponent(String(v));
  const proj = (cols, r) => {
    if (cols === '*') return Object.assign({}, r);
    const o = {}; cols.split(',').forEach(c => { const m = c.match(/^(\w+):(\w+)->(\w+)$/); if (m) o[m[1]] = r[m[2]] ? r[m[2]][m[3]] : null; else o[c] = r[c]; }); return o;
  };
  const cmp = (a, b) => a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : a < b ? -1 : a > b ? 1 : 0;
  function from(table) {
    const st = { cols: '*', f: [], ord: [], lo: null, hi: null, lim: null };
    const b = {
      select(c) { st.cols = c || '*'; return b },
      eq(c, v) { st.f.push([c, 'eq', v]); return b }, gte(c, v) { st.f.push([c, 'gte', v]); return b }, lte(c, v) { st.f.push([c, 'lte', v]); return b },
      lt(c, v) { st.f.push([c, 'lt', v]); return b }, is(c, v) { st.f.push([c, 'is', v]); return b }, in(c, v) { st.f.push([c, 'in', v.slice()]); return b },
      order(c, o) { st.ord.push([c, !(o && o.ascending === false)]); return b },
      range(a, z) { st.lo = a; st.hi = z; return b }, limit(n) { st.lim = n; return b }, maybeSingle() { st.one = true; return b },
      then(res, rej) {
        let url = 'https://abcdefghijklmnopqrst.supabase.co/rest/v1/' + table + '?select=' + enc(st.cols);
        st.f.forEach(([c, op, v]) => { url += '&' + c + '=' + (op === 'in' ? enc('in.(' + v.join(',') + ')') : op + '.' + enc(v)) });
        if (st.ord.length) url += '&order=' + enc(st.ord.map(o => o[0] + '.' + (o[1] ? 'asc' : 'desc')).join(','));
        if (st.lo != null) url += '&offset=' + st.lo + '&limit=' + (st.hi - st.lo + 1); else if (st.lim != null) url += '&limit=' + st.lim;
        const R = { table, url: url.length, ord: st.ord.map(o => o[0]), ranged: st.lo != null, ins: st.f.filter(x => x[1] === 'in').map(x => x[2].length) }; reqs.push(R);
        if (url.length > URL_MAX) return Promise.resolve({ data: null, error: { message: 'Bad Request', code: '400', status: 400 } }).then(res, rej);
        let rows = (tables[table] || []).filter(r => st.f.every(([c, op, v]) => op === 'eq' ? r[c] === v : op === 'gte' ? r[c] >= v : op === 'lte' ? r[c] <= v : op === 'lt' ? r[c] < v : op === 'is' ? r[c] === v || (v === null && r[c] == null) : op === 'in' ? v.includes(r[c]) : true));
        rows = rows.map(r => [r, rnd()]).sort((x, y) => { for (const [c, asc] of st.ord) { const d = cmp(x[0][c], y[0][c]); if (d) return asc ? d : -d } return x[1] - y[1] }).map(x => x[0]);
        const lo = st.lo || 0, n = Math.min(CAP, st.lo != null ? st.hi - st.lo + 1 : st.lim != null ? st.lim : CAP);
        const out = rows.slice(lo, lo + n).map(r => proj(st.cols, r));
        return Promise.resolve({ data: st.one ? out[0] || null : out, error: null }).then(res, rej);
      }
    };
    return b;
  }
  const storage = { from: () => ({
    list: async (prefix, o) => { const all = (opts.files || {})[prefix] || []; const off = (o && o.offset) || 0; return { data: all.slice(off, off + Math.min(CAP, (o && o.limit) || 100)).map(name => ({ name })), error: null } },
    remove: async paths => { removed.push(paths.slice()); return { data: [], error: null } } }) };
  return { sb: { from, rpc: () => Promise.resolve({ data: [], error: null }), storage }, reqs, removed };
}

// --- run real app functions with only the globals they need: unknown names become no-op functions ---
function load(names, env, extra) {
  const code = names.map(grab).join('\n') + '\n' + (extra || '') + '\n;return {' + names.filter(n => !/^\W/.test(n)).join(',') + '};';
  const E = Object.assign({}, env);
  const noop = () => undefined;
  const P = new Proxy(E, {
    has: (t, k) => k !== '__P',
    get: (t, k) => { if (k === Symbol.unscopables) return undefined; if (k in t) return t[k]; if (k in globalThis) return globalThis[k]; return noop },
    set: (t, k, v) => { t[k] = v; return true }
  });
  return Object.assign(new Function('__P', 'with(__P){return (function(){' + code + '\n})()}')(P), { env: E });
}
const BASE = ['Q_PAGE', 'q', 'qAll', 'Q_IN', 'qAllIn', 'tcAllRead', 'isoAddD'];
const uuid = (p, i) => (p + String(i).padStart(8, '0')).slice(0, 8) + '-0000-4000-8000-' + String(i).padStart(12, '0');
const day = i => new Date(Date.UTC(2026, 0, 1) + (i % 330) * 864e5).toISOString().slice(0, 10);
const sortedBy = (a, f) => a.every((x, i) => i === 0 || f(a[i - 1], x) <= 0);
const allUnique = a => new Set(a).size === a.length;

let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

(async () => {
  // ---------- (a) takeoff picker / Continue takeoff with 1441 bids ----------
  const BIDS = Array.from({ length: 1441 }, (_, i) => ({ id: uuid('b', i), stage: 'bid', name: 'BID ' + i }));
  const TKS = BIDS.filter((_, i) => i % 5 !== 1).map((b, i) => ({ job_id: b.id, updated_at: '2026-11-' + String(1 + i % 28).padStart(2, '0') + 'T10:00:00Z', updated_by: 'ken@alpha-drywall.com', data: {}, rev: 1 }))
    .concat(Array.from({ length: 60 }, (_, i) => ({ job_id: uuid('j', i), updated_at: '2026-10-01T00:00:00Z', updated_by: 'x', data: {}, rev: 1 })));
  const HAS = new Set(BIDS.filter((_, i) => i % 5 !== 1).map(b => b.id));

  await t('the old read (.in(job_id, every bid id)) gets HTTP 400 from the fake back end: the bug this fixes', async () => {
    const db = fakeDb({ takeoffs: TKS });
    const r = await db.sb.from('takeoffs').select('job_id,updated_at,updated_by').in('job_id', BIDS.map(b => b.id));
    assert.ok(r.error && r.error.status === 400 && r.data === null);
    assert.ok(db.reqs[0].url > 50000, 'the 1441-id URL is about ' + db.reqs[0].url + ' characters');
    assert.ok(!/from\('takeoffs'\)[^;]*\.in\('job_id',ids\)/.test(src), 'no takeoffs read by .in(job_id, ids) left');
  });
  await t('tkRowsRead: reads the whole takeoffs table in pages (1 row per job) and keeps only the asked-for bids', async () => {
    const db = fakeDb({ takeoffs: TKS });
    const T = load(BASE.concat(['tkRowsRead']), { sb: db.sb });
    const r = await T.tkRowsRead(BIDS.map(b => b.id));
    assert.strictEqual(r.length, HAS.size); assert.ok(r.length > CAP);
    assert.ok(r.every(x => HAS.has(x.job_id)) && allUnique(r.map(x => x.job_id)));
    assert.ok(sortedBy(r, (a, b) => a.job_id.localeCompare(b.job_id)), 'ordered by job_id (the primary key)');
    assert.ok(db.reqs.every(x => x.ranged && x.ins.length === 0 && x.url < URL_MAX && x.ord.join() === 'job_id'));
    assert.deepStrictEqual(Object.keys(r[0]).sort(), ['job_id', 'updated_at', 'updated_by']);
    assert.deepStrictEqual(await T.tkRowsRead([]), []);
  });
  await t('tkRowsRead: the picker fallback re-reads job_id only when the first read fails; without a fallback the error is thrown', async () => {
    const db = fakeDb({ takeoffs: TKS }); const sb0 = db.sb;
    const sb = { from: tb => { const b = sb0.from(tb); const sel = b.select; b.select = c => (c.includes('updated_by') ? Object.assign(b, { then: (res) => res({ data: null, error: { message: 'column takeoffs.updated_by does not exist' } }) }) : sel(c)); return b } };
    const T = load(BASE.concat(['tkRowsRead']), { sb });
    const r = await T.tkRowsRead(BIDS.map(b => b.id), 'job_id');
    assert.strictEqual(r.length, HAS.size); assert.deepStrictEqual(Object.keys(r[0]), ['job_id']);
    await assert.rejects(T.tkRowsRead(BIDS.map(b => b.id)));
  });
  await t('takeoff picker (tkPickBind): with 1441 bid ids every bid with a takeoff shows as having one', async () => {
    const db = fakeDb({ takeoffs: TKS });
    const S = { bids: BIDS };
    const el = { innerHTML: '' }; let painted = 0;
    const T = load(BASE.concat(['tkRowsRead', 'tkPickBind']), { sb: db.sb, S, $: sel => (sel === '#tkPick' ? el : null), $$: () => [], tkPickRows: () => { painted++; return '' } });
    T.tkPickBind();
    assert.strictEqual(S.tkHasLoading, true);
    for (let i = 0; i < 50 && S.tkHasLoading; i++) await new Promise(r => setTimeout(r, 5));
    assert.strictEqual(S.tkHasLoading, false); assert.ok(S.tkHasAt > 0);
    assert.strictEqual(S.tkHas.size, HAS.size, 'S.tkHas has every bid with a takeoff (was 0 with the 400)');
    assert.ok([...HAS].every(id => S.tkHas.has(id)));
    assert.strictEqual(S.tkRows.length, HAS.size); assert.ok(painted >= 1, 'the list repaints after the read');
    assert.ok(db.reqs.every(x => x.url < URL_MAX));
  });
  await t('Continue takeoff (tkContBind): loads every takeoff row for the fallback with 1441 bids', async () => {
    const db = fakeDb({ takeoffs: TKS });
    const S = { bids: BIDS, jobsLoaded: true };
    const nav = { insertAdjacentHTML() { } };
    const T = load(BASE.concat(['tkRowsRead', 'tkContBind']), { sb: db.sb, S, $: sel => (/^\.hsec/.test(sel) ? nav : null), tkContOk: () => true, tkLastGet: () => null, tkContHtml: () => '' });
    T.tkContBind({});
    for (let i = 0; i < 50 && S.tkRowsBusy; i++) await new Promise(r => setTimeout(r, 5));
    assert.strictEqual(S.tkRowsBusy, false); assert.strictEqual(S.tkRows.length, HAS.size);
  });

  // ---------- (b) Dashboard ----------
  const JOBS = Array.from({ length: 1200 }, (_, i) => ({ id: uuid('j', i), name: (300 + i) + ' - JOB', stage: 'job' }));
  const COST = { cost: { as_of: '2026-06-01', history: [{ date: '2026-06-01' }] } };
  const BUD = JOBS.map((j, i) => ({ job_id: j.id, labor: i < 400 ? COST : {} }));
  const LOGS = Array.from({ length: 3600 }, (_, i) => ({ id: uuid('l', i), job_id: JOBS[400 + (i % 800)].id, user_id: 'u' + (i % 7), date: day(i % 90 + 200), hours: 8, hours_by_code: {}, materials: null, deliveries: null, name: 'Daily ' + i }));
  const TCS = Array.from({ length: 2600 }, (_, i) => ({ id: uuid('t', i), owner: 'u' + (i % 40), foreman: 'F' + (i % 40), period_start: day(i % 26 * 14), workers: [] }));
  const SHEETS = Array.from({ length: 2300 }, (_, i) => ({ id: uuid('s', i), job_id: JOBS[i % 1200].id, on_progress: i % 2 === 0, is_current: i % 5 !== 0, sort: i % 37, name: 'A' + i }));
  await t('loadDash: job_budget, progress sheets, every time card and the logs for every job without a job cost sheet (ids in slices, short URLs)', async () => {
    const db = fakeDb({ job_budget: BUD, logs: LOGS, timecards: TCS, sheets: SHEETS });
    const S = { jobs: JOBS }; let split = 0;
    const T = load(BASE.concat(['laborCost', 'laborCut', 'billCut', 'loadDash']), { sb: db.sb, S, dashOk: () => true, render: () => { }, tcJobKey: () => ['', ''], tcJobSplit: c => { split = c.length; return { n: c.length } }, dashBill: () => ({ contract: 0 }), loadNudges: async () => { } });
    await T.loadDash();
    assert.strictEqual(S.dashErr, ''); const D = S.dash; assert.ok(D);
    assert.strictEqual(Object.keys(D.L).length, 1200, 'every job_budget row');
    assert.strictEqual(split, 2600, 'every time card');
    const want = new Set(SHEETS.filter(s => s.on_progress && s.is_current).map(s => s.job_id)); assert.strictEqual(D.prog.size, want.size);
    const got = [].concat(...Object.values(D.G)); assert.strictEqual(got.length, 3600, 'every log of the 800 jobs without a job cost sheet');
    assert.ok(allUnique(got.map(l => l.id)));
    Object.values(D.G).forEach(a => assert.ok(sortedBy(a, (x, y) => x.date.localeCompare(y.date)), 'each job\'s logs by date'));
    const lg = db.reqs.filter(r => r.table === 'logs');
    assert.ok(lg.every(r => r.url < URL_MAX && r.ins[0] <= 150 && r.ranged && r.ord.join() === 'date,id'), 'logs ids sent 150 at a time, paged by date then id');
    assert.ok(db.reqs.filter(r => r.table === 'timecards').every(r => r.ord.join() === 'period_start,id' && r.ranged));
  });
  await t('qAllIn: slices of Q_IN ids, every row once, slice order kept; empty list sends nothing', async () => {
    const db = fakeDb({ logs: LOGS });
    const T = load(BASE, { sb: db.sb });
    const ids = JOBS.slice(400).map(j => j.id);
    const r = await T.qAllIn(ids, part => db.sb.from('logs').select('id,job_id,date').in('job_id', part).order('date').order('id'));
    assert.strictEqual(r.length, 3600); assert.strictEqual(T.Q_IN, 150);
    assert.strictEqual(db.reqs.filter(x => x.ins.length).length >= Math.ceil(800 / 150), true);
    assert.deepStrictEqual(await T.qAllIn([], () => { throw new Error('no read') }), []);
  });

  // ---------- (c) progress reminders ----------
  await t('loadNudges: logs and progress marks of the last 60 days, every area and progress sheet (the newest row is past the first 1000)', async () => {
    const now = Date.now(), iso = d => new Date(now - d * 864e5).toISOString();
    const J = JOBS.slice(0, 3);
    const marks = Array.from({ length: 2400 }, (_, i) => ({ id: uuid('m', i), job_id: J[i % 2].id, layer: 'progress', created_at: iso(30 + (i % 20)) }));
    marks.push({ id: uuid('m', 99999), job_id: J[0].id, layer: 'progress', created_at: iso(1) });
    const areas = Array.from({ length: 1500 }, (_, i) => ({ id: uuid('a', i), job_id: J[2].id, updated_at: iso(40) })).concat([{ id: uuid('a', 99999), job_id: J[2].id, updated_at: iso(2) }]);
    const logs = Array.from({ length: 2100 }, (_, i) => ({ id: uuid('n', i), job_id: J[1].id, date: iso(5 + i % 3).slice(0, 10), hours: 8 }));
    const sheets = Array.from({ length: 1300 }, (_, i) => ({ id: uuid('p', i), job_id: J[i % 3].id, on_progress: true, is_current: true }));
    const db = fakeDb({ marks, areas, logs, sheets, timecards: TCS });
    const S = { jobs: J };
    const T = load(BASE.concat(['loadNudges']), { sb: db.sb, S, NUDGE_DAYS: 2, num: Number, tcPeriodOf: d => d, tcToday: () => '2099-01-01', tcJobKey: () => ['', ''], tcJobLive: () => ({ days: [] }), render: () => { } });
    await T.loadNudges();
    assert.ok(S.jobAct, 'loaded'); assert.strictEqual(S.jobAct[J[0].id], iso(1), 'newest progress mark seen');
    assert.strictEqual(S.jobAct[J[2].id], iso(2), 'newest area seen');
    assert.ok(S.nudges[J[1].id] && S.nudges[J[1].id].days === 3, 'job 2: 3 days of hours since its last mark');
    ['logs', 'marks', 'areas', 'sheets', 'timecards'].forEach(tb => { const r = db.reqs.filter(x => x.table === tb); assert.ok(r.length >= (tb === 'timecards' ? 1 : 2) && r.every(x => x.ranged && x.ord[x.ord.length - 1] === 'id'), tb + ' paged with id last') });
  });

  await t('loadNudges: a takeoff progress piece (📐 Takeoff) counts as marking progress, so the reminder goes away', async () => {
    const now = Date.now(), iso = d => new Date(now - d * 864e5).toISOString();
    const J = JOBS.slice(0, 2);
    const logs = [5, 6, 7].map((d, i) => ({ id: uuid('n', i), job_id: J[1].id, date: iso(d).slice(0, 10), hours: 8 }));
    const sheets = [{ id: uuid('p', 1), job_id: J[1].id, on_progress: true, is_current: true }];
    const run = async tp => { const db = fakeDb(Object.assign({ marks: [], areas: [], logs, sheets, timecards: TCS }, tp ? { takeoff_progress: tp } : {})); const S = { jobs: J };
      const T = load(BASE.concat(['loadNudges']), { sb: db.sb, S, NUDGE_DAYS: 2, num: Number, tcPeriodOf: d => d, tcToday: () => '2099-01-01', tcJobKey: () => ['', ''], tcJobLive: () => ({ days: [] }), render: () => { } });
      await T.loadNudges(); return S };
    assert.ok((await run(null)).nudges[J[1].id], 'no pieces: reminder');
    const S = await run([{ id: uuid('t', 1), job_id: J[1].id, created_at: iso(1) }]);
    assert.ok(!S.nudges[J[1].id], 'piece marked after the hours: no reminder'); assert.strictEqual(S.jobAct[J[1].id], iso(1));
  });

  // ---------- (d) time cards ----------
  await t('billTcRead and laborTcRead: every time card (laborTcRead keeps its job cost date cut)', async () => {
    const db = fakeDb({ timecards: TCS });
    let seen = 0;
    const S = { job: { id: 'J' }, isAdmin: true, me: { id: 'u1' } };
    const T = load(BASE.concat(['laborCost', 'laborCut', 'billCut', 'billTcRead', 'laborTcRead', 'TC_ANCHOR', 'tcPeriodOf']), { sb: db.sb, S, tcJobKey: () => ['', ''], tcJobSplit: c => ({ n: c.length }), tcJobLive: c => { seen = c.length; return { by: {}, hours: c.length } }, LABOR_CODES: [] });
    assert.strictEqual((await T.billTcRead(COST)).n, 2600);
    await T.laborTcRead({}, []); assert.strictEqual(seen, 2600, 'no job cost sheet: every card');
    const cut = T.tcPeriodOf('2026-06-01');
    await T.laborTcRead(COST, []); assert.strictEqual(seen, TCS.filter(c => c.period_start >= cut).length, 'cards from the job cost period on'); assert.ok(seen > CAP);
    assert.ok(db.reqs.every(r => r.ranged && r.ord.join() === 'period_start,id'));
  });

  // ---------- (e) expenses ----------
  await t('expLoad All receipts: every receipt of the last 731 days (was capped at 1000), newest first; My receipts keeps its limit', async () => {
    const T0 = load(['today', 'isoAddD'], {}); const td = T0.today();
    const rows = Array.from({ length: 2500 }, (_, i) => ({ id: uuid('e', i), user_id: i % 4 ? 'o' : 'me', date: T0.isoAddD(td, -(i % 800)), deleted_at: null, amount: 1 }));
    const db = fakeDb({ expenses: rows, crew_roster: [] });
    const EXP = {}; const S = { me: { id: 'me' } };
    const T = load(BASE.concat(['today', 'expLoad']), { sb: db.sb, S, EXP, expAccess: () => ({ mine: true, all: true }), crewOnly: x => x, expSeeCols: () => { }, expRepaint: () => { } });
    await T.expLoad();
    const want = rows.filter(r => r.date >= T0.isoAddD(td, -731));
    assert.strictEqual(EXP.all.length, want.length); assert.ok(EXP.all.length > CAP);
    assert.ok(allUnique(EXP.all.map(r => r.id)) && sortedBy(EXP.all, (a, b) => b.date.localeCompare(a.date)), 'newest first, no repeats');
    assert.strictEqual(EXP.rows.length, 625, 'My receipts unchanged');
    const all = db.reqs.filter(r => r.table === 'expenses' && r.ranged); assert.ok(all.length >= 2 && all.every(r => r.ord.join() === 'date,id'));
  });

  // ---------- (f) per-job logs ----------
  const JL = Array.from({ length: 2300 }, (_, i) => ({ id: uuid('k', i), job_id: 'J1', user_id: 'u' + (i % 5), date: day(i % 40), hours: 8, hours_by_code: {}, materials: null, deliveries: null, name: 'n' }));
  await t('loadLabor and loadMat: every daily report of the job, by date', async () => {
    const db = fakeDb({ logs: JL, timecards: [] });
    const S = { tab: 'x', loaded: {}, isAdmin: true, me: { id: 'u1' }, job: { id: 'J1' } };
    const T = load(BASE.concat(['loadLabor', 'loadMat']), { sb: db.sb, S, jobId: () => 'J1', laborBudgetRead: async () => ({}), laborTcRead: async () => ({}), canLog: () => true, matClean: () => ({}), isAdminRole: () => true, render: () => { }, matPaint: () => { }, $: () => null });
    await T.loadLabor(); await T.loadMat();
    assert.strictEqual(S.laborLogs.length, 2300); assert.strictEqual(S.mat.logs.length, 2300);
    [S.laborLogs, S.mat.logs].forEach(a => { assert.ok(allUnique(a.map(l => l.id))); assert.ok(sortedBy(a, (x, y) => x.date.localeCompare(y.date))) });
  });
  await t('loadLogs still reads only the newest 300 (intended)', async () => {
    assert.ok(/async function loadLogs\(\)\{[^\n]*\.order\('date',\{ascending:false\}\)\.limit\(300\)/.test(src));
  });

  // ---------- (g) marks and pins, (h) sheets ----------
  const MK = Array.from({ length: 2200 }, (_, i) => ({ id: uuid('q', i), job_id: 'J1', sheet_id: 'S1', layer: i % 4 ? 'plans' : 'progress', created_at: '2026-11-0' + (1 + i % 3) + 'T00:00:00Z', photos: [] }));
  const PN = MK.map((m, i) => Object.assign({}, m, { id: uuid('r', i), photos: i % 2 ? ['x' + i] : [] }));
  const JS = Array.from({ length: 1700 }, (_, i) => ({ id: uuid('h', i), job_id: 'J1', is_current: i % 4 !== 0, sort: i % 50, name: 'A' + i }));
  await t('loadSheetData: every mark and pin of the open sheet, by created_at', async () => {
    const db = fakeDb({ marks: MK, pins: PN });
    const V = { id: 'S1', layer: 'plans' };
    const T = load(BASE.concat(['marksQ', 'pinsQ', 'loadSheetData']), { sb: db.sb, V });
    await T.loadSheetData();
    const want = MK.filter(m => m.layer === 'plans').length;
    assert.strictEqual(V.marks.length, want); assert.strictEqual(V.pins.length, want); assert.ok(want > CAP);
    assert.ok(sortedBy(V.marks, (a, b) => a.created_at.localeCompare(b.created_at)) && allUnique(V.marks.map(m => m.id)) && allUnique(V.pins.map(m => m.id)));
    assert.ok(db.reqs.every(r => r.ranged && r.ord.join() === 'created_at,id'));
  });
  await t('loadSheets: every sheet row of the job by sort (q(builder, \'id\') pages the same builder)', async () => {
    const db = fakeDb({ sheets: JS });
    const S = { loaded: {} };
    const T = load(BASE.concat(['loadSheets']), { sb: db.sb, S, jobId: () => 'J1', sheetsSeq: 0, sheetsRepaint: () => { }, fnSheetOpen: () => { } });
    await T.loadSheets();
    assert.strictEqual(S.sheets.length, 1700); assert.ok(allUnique(S.sheets.map(s => s.id)) && sortedBy(S.sheets, (a, b) => a.sort - b.sort));
    assert.ok(db.reqs.length === 2 && db.reqs.every(r => r.ranged && r.ord.join() === 'sort,id'));
  });
  await t('q(p) without a tie-break is one plain request (unchanged); q(p, tie) on a non-builder just awaits it', async () => {
    const db = fakeDb({ sheets: JS }); const T = load(BASE, { sb: db.sb });
    assert.strictEqual((await T.q(db.sb.from('sheets').select('id').order('sort'))).length, CAP); assert.strictEqual(db.reqs.length, 1);
    assert.deepStrictEqual(await T.q(Promise.resolve({ data: [1], error: null }), 'id'), [1]);
  });
  // reads inside bigger functions: run the real read text against the fake back end
  // reads inside bigger functions: run the real read text from index.html against the fake back end
  await t('downloadJob (zip of the job): every current sheet, plan mark and pin, area, daily report and member', async () => {
    const areas = Array.from({ length: 1100 }, (_, i) => ({ id: uuid('a', i), job_id: 'J1', created_at: day(i) }));
    const members = Array.from({ length: 1050 }, (_, i) => ({ job_id: 'J1', user_id: 'u' + String(i).padStart(5, '0'), name: 'M' + i }));
    const db = fakeDb({ sheets: JS, marks: MK, pins: PN, areas, logs: JL, members });
    const expr = between('const [sheets,marks,pins,areas,logs,members]=await Promise.all(', ');\n    members.forEach');
    let got; await new Promise(res => { load(BASE.concat(['marksQ', 'pinsQ']), { sb: db.sb, job: { id: 'J1' }, __set: p => p.then(v => { got = v; res() }) }, '__set(Promise.all(' + expr + '));') });
    const [sh, mk, pn, ar, lg, mb] = got;
    assert.strictEqual(sh.length, JS.filter(s => s.is_current).length); assert.strictEqual(mk.length, MK.filter(m => m.layer === 'plans').length); assert.strictEqual(pn.length, mk.length);
    assert.strictEqual(ar.length, 1100); assert.strictEqual(lg.length, 2300); assert.strictEqual(mb.length, 1050);
    assert.ok(sortedBy(sh, (a, b) => a.sort - b.sort) && sortedBy(lg, (a, b) => a.date.localeCompare(b.date)) && allUnique(mk.map(m => m.id)));
  });
  await t('Copy markups (progCopyPicker), sheet photo list and the takeoff pop-out fallback read every row', async () => {
    const db = fakeDb({ marks: MK, pins: PN, sheets: JS, takeoffs: [] });
    const S = { job: { id: 'J1' } };
    const pc = between('try{[mk,pn]=await Promise.all(', ');mk=mk||[]');
    let got; await new Promise(res => load(BASE, { sb: db.sb, S, __set: p => p.then(v => { got = v; res() }) }, '__set(Promise.all(' + pc + '));'));
    assert.strictEqual(got[0].length, MK.filter(m => m.layer === 'plans').length); assert.strictEqual(got[1].length, got[0].length); assert.ok(allUnique(got[0].map(m => m.id)));
    const ph = between('const rs=await Promise.all(', ');rs.filter');
    await new Promise(res => load(BASE.concat(['marksQ', 'pinsQ']), { sb: db.sb, s: { id: 'S1' }, ls: ['plans', 'progress'], __set: p => p.then(v => { got = v; res() }) }, '__set(Promise.all(' + ph + '));'));
    assert.strictEqual(got[1].length + got[3].length, PN.length, 'every pin on both layers');
    const po = between('const [rows,row]=await Promise.all(', ');');
    await new Promise(res => load(BASE, { sb: db.sb, jid: 'J1', __set: p => p.then(v => { got = v; res() }) }, '__set(Promise.all(' + po + '));'));
    assert.strictEqual(got[0].length, 1700); assert.ok(sortedBy(got[0], (a, b) => a.sort - b.sort));
  });

  // ---------- LOW ----------
  await t('loadJobSizes, View as people and the lookahead read every job_budget / member / time card row', async () => {
    const mem = Array.from({ length: 1300 }, (_, i) => ({ job_id: JOBS[i % 50].id, user_id: 'u' + String(i).padStart(5, '0'), name: 'P' + i, role: 'viewer' }));
    const bud = BUD.map((r, i) => Object.assign({}, r, { labor: { billing: { lines: [{ v: i + 1 }] }, lookahead: { a: i } } }));
    const db = fakeDb({ job_budget: bud, members: mem, timecards: TCS, crew_roster: [] });
    const S = { isAdmin: true };
    const T = load(BASE.concat(['loadJobSizes']), { sb: db.sb, S, num: Number, render: () => { } });
    await T.loadJobSizes(); assert.strictEqual(Object.keys(S.jobSize).length, 1200);
    let got; const va = between('const pb=progressBox(\'Loading people…\');let fa=[],mem=[],cards=[];\n  await Promise.all(', ');pb.close();');
    await new Promise(res => load(BASE.concat(['TC_ANCHOR', 'tcPeriodOf', 'tcToday']), { sb: db.sb, __set: p => p.then(v => { got = v; res() }) }, 'let fa=[],mem=[],cards=[];__set(Promise.all(' + va + ').then(()=>[mem,cards]));'));
    assert.strictEqual(got[0].length, 1300); assert.ok(allUnique(got[0].map(m => m.job_id + m.user_id)));
    const lk = between('const [bud,ro,cards,fms]=await Promise.all(', ');\n    const ids=');
    await new Promise(res => load(BASE, { sb: db.sb, since: '2025-01-01', __set: p => p.then(v => { got = v; res() }) }, '__set(Promise.all(' + lk + '));'));
    assert.strictEqual(got[0].length, 1200); assert.strictEqual(got[0][1199].lookahead.a, bud.find(r => r.job_id === got[0][1199].job_id).labor.lookahead.a);
    assert.strictEqual(got[2].length, TCS.filter(c => c.period_start >= '2025-01-01').length);
  });
  await t('jobFilesRemove: lists every file past 1000 per folder (offset) and removes them in batches of 1000', async () => {
    const files = { 'J1/sheets': Array.from({ length: 2345 }, (_, i) => 'f' + i + '.png'), 'J1/photos': Array.from({ length: 1000 }, (_, i) => 'p' + i + '.jpg'), 'J1/po': ['a.pdf'] };
    const db = fakeDb({}, { files });
    const T = load(['jobFilesRemove'], { sb: db.sb, BUCKET: 'files' });
    await T.jobFilesRemove('J1');
    const all = [].concat(...db.removed); assert.strictEqual(all.length, 3346); assert.strictEqual(new Set(all).size, 3346);
    assert.ok(db.removed.every(b => b.length <= 1000));
    assert.ok(all.includes('J1/sheets/f2344.png') && all.includes('J1/photos/p999.jpg') && all.includes('J1/po/a.pdf'));
  });

  await t('no capped read of these tables left: every converted read pages, with a unique tie-break last', async () => {
    const bad = [
      /q\(sb\.from\('takeoffs'\)\.select\('job_id/, /q\(sb\.from\('timecards'\)\.select\('owner,foreman,period_start,workers'\)\)/,
      /q\(sb\.from\('logs'\)\.select\('[^']*'\)\.eq\('job_id',(id|job\.id)\)\.order\('date'\)\)/, /\.in\('job_id',need\)/,
      /q\(sb\.from\('job_budget'\)\.select\('job_id,/, /q\(sb\.from\('sheets'\)\.select\('job_id'\)/, /q\(sb\.from\('areas'\)\.select\('job_id,updated_at'\)\)/,
      /q\(sb\.from\('(marks|pins)'\)\.select\('\*'\)\.eq\('job_id'/, /q\(marksQ|q\(pinsQ/, /\.limit\(5000\)/, /list\(id\+'\/'\+f,\{limit:1000\}\)/];
    bad.forEach(re => assert.ok(!re.test(src), 'still in index.html: ' + re));
    assert.ok(/const marksQ=[^\n]*\.order\('created_at'\)\.order\('id'\);/.test(src) && /const pinsQ=[^\n]*\.order\('created_at'\)\.order\('id'\);/.test(src));
  });
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

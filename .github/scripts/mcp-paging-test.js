// Tests that the Claude connector (supabase/functions/mcp) reads EVERY row past the server's 1000-row page.
// The fake backend below behaves like Supabase / PostgREST: at most 1000 rows per request whatever range is asked, each order() adds a sort key,
// and rows that tie on every sort key come back in a different order on each request (Postgres gives no order for ties). The jobs table has
// over 1500 rows with big groups sharing one created_at (like the bid tracker imports), so a page boundary falls inside a group.
// Regression: allRows paged jobs by created_at alone, so pages repeated or skipped jobs (list_jobs / list_bids counts, get_bid, findJob
// "not found" or a false "2 match", scoreboard totals, time card job names); sheets reads and the add_sheets storage check stopped at 1000.
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { extract } = require('./build-mcp-lib.js');

const root = path.join(__dirname, '..', '..');
const fnDir = path.join(root, 'supabase', 'functions', 'mcp');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-paging-'));
for (const f of ['handler.js', 'tools.js', 'writes.js', 'matorder_lib.js']) fs.copyFileSync(path.join(fnDir, f), path.join(tmp, f));
fs.writeFileSync(path.join(tmp, 'app_lib.js'), extract(fs.readFileSync(path.join(root, 'index.html'), 'utf8')));
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');

const CAP = 1000;
const hex = (n, w) => n.toString(16).padStart(w, '0');
const uid = (k, i) => hex(k, 8) + '-' + hex(i, 4) + '-4000-8000-' + hex(i, 12);
let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

/* ---------- data ---------- */
const DB = { admins: [{ id: 'o1', name: 'Ken', user_id: 'u-ken' }, { id: 'o2', name: 'Josh', user_id: 'u-josh' }], jobs: [], sheets: [], timecards: [], material_orders: [], pins: [], takeoffs: [], members: [], logs: [] };
// 1560 jobs: 23 groups of 67 sharing a created_at (the 1000 boundary lands inside group 15), plus a few with their own time
const WORDS = ['ALDER', 'BIRCH', 'CEDAR', 'DOGWOOD', 'ELM', 'FIR', 'GINKGO', 'HAZEL', 'IRONWOOD', 'JUNIPER', 'KAPOK', 'LARCH', 'MAPLE', 'NUTMEG', 'OAK', 'PINE', 'QUINCE', 'REDWOOD', 'SPRUCE', 'TEAK', 'UMBRA', 'VINE', 'WILLOW', 'YEW', 'ZELKOVA'];
const nameOf = i => WORDS[i % 25] + ' ' + WORDS[Math.floor(i / 25) % 25] + ' ' + WORDS[Math.floor(i / 625) % 25] + ' PROJECT';
let jobNo = 1000;
for (let i = 0; i < 1560; i++) {
  const g = Math.floor(i / 67), at = i >= 1541 ? '2026-11-3' + (i % 2) + 'T0' + (i % 9) + ':00:00Z' : '2026-' + String(1 + (g % 11)).padStart(2, '0') + '-15T10:00:00Z';
  const numbered = i % 3 === 0;
  DB.jobs.push(numbered
    ? { id: uid(1, i), name: (jobNo++) + ' - ' + nameOf(i), stage: 'job', pm: i % 2 ? 'o1' : 'o2', bid_amount: 1000 + i, result_date: '2026-0' + (1 + i % 9) + '-10', created_at: at }
    : { id: uid(1, i), name: nameOf(i), stage: 'bid', pm: i % 2 ? 'o1' : 'o2', bid_status: ['lost', 'nobid', 'submitted', 'won'][i % 4], bid_amount: 500 + i, bid_date: '2026-0' + (1 + i % 9) + '-01', result_date: '2026-0' + (1 + i % 9) + '-20', created_at: at,
      bid_notes: i % 41 === 1 ? [{ kind: 'deleted', by: 'Ken', at: '2026-10-02' }] : undefined });
}
const groups = {}; for (const j of DB.jobs) groups[j.created_at] = (groups[j.created_at] || 0) + 1;
const BIG = DB.jobs[0], BIG_ID = BIG.id, BIG_NO = BIG.name.split(' ')[0];
// 1500 sheets on one job (sort 1..1500, some ties), all images in storage plus 1100 other files sorted before them
for (let i = 0; i < 1500; i++) DB.sheets.push({ id: uid(2, i), job_id: BIG_ID, name: 'A' + (100 + i) + ' SHEET', w: 1000, h: 800, is_current: i % 10 !== 0, sort: 1 + Math.floor(i / 3) });
DB.sheets.push({ id: uid(2, 0x9999), job_id: BIG_ID, name: 'Z999 LAST SHEET', w: 1000, h: 800, is_current: true, sort: 9000 }); // highest sort, last of 1501
const STORE = new Set();
for (let i = 0; i < 1100; i++) STORE.add(BIG_ID + '/sheets/' + '0' + hex(i, 7) + '-old.jpg');
// 1600 time cards in one pay period (same period_start): one hour each on BIG's job number
for (let i = 0; i < 1600; i++) DB.timecards.push({ id: uid(3, i), foreman: 'F' + i, period_start: '2026-11-25', status: 'submitted', workers: [{ name: 'W' + (i % 7), days: { 0: [{ job: BIG_NO, code: '112', hrs: 1 }] } }] });
// 1300 material orders, many with the same po_no
for (let i = 0; i < 1300; i++) DB.material_orders.push({ id: uid(4, i), job_id: BIG_ID, po_no: BIG_NO + '-' + String(1 + (i % 9)).padStart(3, '0'), status: 'sent', vendor: 'LKL', lines: [] });
// 2400 pins on BIG, most with the same created_at, one to find (the newest)
for (let i = 0; i < 2400; i++) DB.pins.push({ id: uid(5, i), job_id: BIG_ID, sheet_id: DB.sheets[1].id, kind: 'question', text: i === 2350 ? 'Where does the rated shaft wall stop?' : 'Pin ' + i, status: 'open', created_at: i === 2350 ? '2026-11-27T15:00:00Z' : '2026-11-26T15:00:00Z' });

/* ---------- fake Supabase ---------- */
let reqs = 0; const writes = [];
function builder(table) {
  const f = [], ord = []; let lo = 0, hi = Infinity, lim = Infinity, single = false, op = 'select', pay = null;
  const b = {
    select: () => b, eq: (c, v) => (f.push(r => r[c] === v), b), gte: (c, v) => (f.push(r => r[c] != null && r[c] >= v), b), lte: (c, v) => (f.push(r => r[c] != null && r[c] <= v), b),
    order: (c, o) => (ord.push([c, o && o.ascending === false ? -1 : 1]), b), limit: n => (lim = n, b), range: (a, z) => (lo = a, hi = z, b), single: () => (single = true, b), maybeSingle: () => (single = true, b),
    insert: p => (op = 'insert', pay = p, b), update: () => { throw new Error('update not expected'); }, delete: () => { throw new Error('delete attempted'); }, upsert: () => { throw new Error('upsert attempted'); },
    then(res, rej) {
      reqs++;
      if (op === 'insert') { const L = [].concat(pay).map(r => JSON.parse(JSON.stringify(r))); writes.push({ table, rows: L }); DB[table].push(...L); return Promise.resolve({ data: single ? L[0] : L, error: null }).then(res, rej); }
      const tie = new Map(); // a new order for ties on every request, like Postgres
      let d = (DB[table] || []).filter(r => f.every(x => x(r)));
      d.forEach(r => tie.set(r, rnd()));
      d.sort((x, y) => { for (const [c, dir] of ord) { const a = x[c], z = y[c]; const v = (typeof a === 'number' && typeof z === 'number' ? a - z : String(a) < String(z) ? -1 : String(a) > String(z) ? 1 : 0) * dir; if (v) return v; } return tie.get(x) - tie.get(y); });
      d = d.slice(lo, Math.min(hi + 1, lo + CAP, d.length)).slice(0, Math.min(lim, CAP)).map(r => JSON.parse(JSON.stringify(r)));
      return Promise.resolve({ data: single ? d[0] || null : d, error: null }).then(res, rej);
    } };
  return b;
}
const storage = { from: () => ({
  createSignedUploadUrl: async p => ({ data: { signedUrl: 'https://x/' + p }, error: null }),
  list: async (dir, o = {}) => { // like Supabase storage: default 100, at most 1000 per call, offset, sorted by name
    const L = [...STORE].filter(x => x.startsWith(dir + '/')).map(x => x.slice(dir.length + 1)).sort();
    const off = o.offset || 0, n = Math.min(o.limit || 100, CAP);
    return { data: L.slice(off, off + n).map(name => ({ name, metadata: { mimetype: 'image/jpeg', size: 1000 } })), error: null }; } }) };
const db = { from: builder, storage, rpc: () => Promise.resolve({ data: DB.admins.map(a => ({ id: a.id, name: a.name, user_id: a.user_id })), error: null }) };
const ctx = () => ({ db, user: { id: 'u-ken' }, office: { id: 'o1', name: 'Ken' }, today: '2026-11-30' });

let n = 0; const t = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('ok - ' + name); });

(async () => {
  const { callTool } = await import(path.join(tmp, 'tools.js'));
  const A = await import(path.join(tmp, 'app_lib.js'));
  const call = (name, args, c = ctx()) => callTool(name, args, c);

  await t('the fake is a fair test: over 1500 jobs, big created_at groups, and paging by created_at alone (the old way) repeats or skips jobs', async () => {
    assert(DB.jobs.length > 1500); assert(Math.max(...Object.values(groups)) >= 67);
    let bad = 0;
    for (let k = 0; k < 5; k++) {
      const out = [];
      for (let i = 0; ; i += CAP) { const d = await builder('jobs').select('*').order('created_at', { ascending: false }).range(i, i + CAP - 1); out.push(...d.data); if (d.data.length < CAP) break; }
      const ids = new Set(out.map(r => r.id)); if (ids.size !== DB.jobs.length) bad++;
    }
    assert(bad >= 4, 'old paging should lose rows on (almost) every run, lost on ' + bad + ' of 5');
  });

  await t('list_jobs and list_bids: every row once (counts match the table, ids unique), several runs', async () => {
    const jobs = DB.jobs.filter(j => j.stage !== 'bid'), bids = DB.jobs.filter(j => j.stage === 'bid' && !A.bidDeleted(j));
    for (let k = 0; k < 5; k++) {
      const L = await call('list_jobs', { limit: 200 });
      assert.strictEqual(L.count, jobs.length);
      const B = await call('list_bids', { limit: 300 });
      assert.strictEqual(B.count, bids.length);
      assert.strictEqual(new Set(B.bids.map(b => b.id)).size, B.bids.length);
      for (const st of ['lost', 'submitted', 'won', 'nobid']) assert.strictEqual((await call('list_bids', { status: st })).count, bids.filter(j => A.bidStat(j, '2026-11-30') === st).length, st);
    }
  });

  await t('findJob (get_job / get_bid by number, exact name and id) finds every job in the boundary group exactly once: never "Nothing matches" or a false "2 match"', async () => {
    const boundary = DB.jobs.filter(j => j.created_at === DB.jobs[1000].created_at || j.created_at === DB.jobs[999].created_at);
    assert(boundary.length >= 67);
    for (const j of boundary) {
      if (j.stage !== 'bid') assert.strictEqual((await call('get_job', { job: A.tcJobNo(j.name) })).id, j.id);
      else if (!A.bidDeleted(j)) { assert.strictEqual((await call('get_bid', { bid: j.name })).id, j.id); assert.strictEqual((await call('get_bid', { bid: j.id })).id, j.id); }
    }
  });

  await t('awarded_jobs_scoreboard: totals and per-estimator credit match the app math on the whole table', async () => {
    const all = DB.jobs.map(j => JSON.parse(JSON.stringify(j))), office = DB.admins.map(a => ({ id: a.id, name: a.name, user_id: a.user_id }));
    const V = A.awardedView(A.awardedAll(all, '2026-11-30', office, null).rows, null, '');
    for (let k = 0; k < 3; k++) {
      const S = await call('awarded_jobs_scoreboard', { year: 'all' });
      assert.strictEqual(S.awarded_jobs, V.n); assert.strictEqual(S.total_value, Math.round(V.total * 100) / 100);
      assert.deepStrictEqual(S.scoreboard.map(e => [e.estimator, e.jobs]), V.est.map(e => [e.name, e.n]));
      assert.strictEqual(new Set(S.jobs.map(x => x.id)).size, S.jobs.length);
    }
  });

  await t('time_card_summary: all 1600 cards sharing a period_start counted once, hours under the app job name', async () => {
    const S = await call('time_card_summary', { from: '2026-11-25', to: '2026-11-25' });
    assert.strictEqual(S.total_hours, 1600); assert.strictEqual(S.cards.length, 1600);
    assert.deepStrictEqual(S.by_job, [{ job: BIG.name, hours: 1600 }]);
  });

  await t('get_material_orders: all 1300 orders (many with the same PO #), each once', async () => {
    const M = await call('get_material_orders', { limit: 200 });
    assert.strictEqual(M.count, 1300); assert.strictEqual(new Set(M.orders.map(o => o.id)).size, M.orders.length);
  });

  await t('sheets past 1000: list_sheets, get_job sheet counts and get_takeoff_rows see every sheet, in sort order', async () => {
    const all = DB.sheets.filter(s => s.job_id === BIG_ID), cur = all.filter(s => s.is_current !== false);
    const L = await call('list_sheets', { job_or_bid: BIG_ID, include_old: true });
    assert.strictEqual(L.count, all.length); assert.strictEqual(new Set(L.sheets.map(s => s.id)).size, all.length);
    assert.strictEqual(L.sheets[L.sheets.length - 1].name, 'Z999 LAST SHEET');
    assert.strictEqual((await call('list_sheets', { job_or_bid: BIG_ID })).count, cur.length);
    assert.deepStrictEqual((await call('get_job', { job: BIG_NO })).sheets, { current: cur.length, all_revisions: all.length });
  });

  await t('draft_rfi_from_pin finds a pin past the first 1000', async () => {
    const r = await call('draft_rfi_from_pin', { job_or_bid: BIG_ID, pin: 'rated shaft wall' });
    assert.match(JSON.stringify(r), /rated shaft wall/);
  });

  await t('add_sheets register: storage listed page by page (images sorted after 1100 other files are found), sort after the highest of all 1501 sheets, duplicate check sees sheets past 1000', async () => {
    const id = 'ffffffff-0000-4000-8000-000000000001';
    STORE.add(BIG_ID + '/sheets/' + id + '.jpg'); STORE.add(BIG_ID + '/sheets/' + id + '_t.jpg');
    const sh = [{ id, name: 'A999 NEW SHEET', width_px: 1000, height_px: 800 }];
    const p = await call('add_sheets', { job_or_bid: BIG_ID, step: 'register', sheets: sh });
    assert.strictEqual(p.preview, true); assert(!p.missing_uploads, JSON.stringify(p.missing_uploads));
    assert.match(p.would, /after the 1501 already there/); assert.strictEqual(p.rows[0].sort, 9001);
    const d = await call('add_sheets', { job_or_bid: BIG_ID, step: 'register', sheets: sh, confirm: true });
    assert.strictEqual(writes.length, 1); assert.strictEqual(writes[0].rows[0].sort, 9001, 'after the highest sort (9000, on a sheet past the first 1000)');
    assert.strictEqual(d.done, true);
    // a sheet id that is already there, but sorted past the first 1000 rows: refused
    const old = DB.sheets.find(s => s.name === 'Z999 LAST SHEET');
    STORE.add(BIG_ID + '/sheets/' + old.id + '.jpg'); STORE.add(BIG_ID + '/sheets/' + old.id + '_t.jpg');
    await assert.rejects(call('add_sheets', { job_or_bid: BIG_ID, step: 'register', sheets: [{ id: old.id, name: 'Z999 AGAIN', width_px: 1000, height_px: 800 }], confirm: true }), /Already added/);
    assert.strictEqual(writes.length, 1, 'nothing else written');
  });

  await t('tools.js: allRows always adds the id tie-break and drops repeated ids; no sheets read is a single unpaged request', async () => {
    const src = fs.readFileSync(path.join(fnDir, 'tools.js'), 'utf8'), w = fs.readFileSync(path.join(fnDir, 'writes.js'), 'utf8');
    assert.match(src, /make\(\)\.order\('id'/);
    assert.match(src, /seen\.has\(k\)/);
    for (const s of [src, w]) assert(!/rows\(ctx\.db\.from\('sheets'\)\.select\([^)]*\)\.eq\('job_id'/.test(s), 'sheets by job read without paging');
    assert(!/limit: 10000/.test(w), 'storage list must page');
  });

  console.log('\n' + n + ' connector paging tests passed (' + reqs + ' fake requests).');
})().catch(e => { console.error(e); process.exit(1); });

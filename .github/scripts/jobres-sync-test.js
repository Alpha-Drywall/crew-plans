// Tests for crew-sync/jobresults.js: the labor sync keeps Jobs > Results (job_results) up to date from the QuickBooks Job Cost sheet.
// Made-up jobs and numbers only. Checks: tab reading (labels in column B or C, TOTAL row, empty TOTAL -> code rows added, No item),
// labor / material / travel / other split, contract = larger revenue, year most of the cost was spent, status from Retention,
// a finished hand-loaded row is never overwritten, an existing row keeps the office's name / type / GC / PM, and index.ts wires it in.
const fs = require('fs');
const assert = require('assert');
const R = require('../../supabase/functions/crew-sync/jobresults.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const H = ['', '', '', 'Est. Cost', '', 'Act. Cost', '', '($) Diff.', '', 'Est. Revenue', '', 'Act. Revenue'];
const tab = (rows, total) => [H, ['', 'Service']].concat(rows.map(([l, e, a, er, ar]) => ['', '', l, e, '', a, '', 0, '', er, '', ar]))
  .concat(total ? [['TOTAL', '', '', total[0], '', total[1], '', 0, '', total[2], '', total[3]]] : []);
const T1 = tab([['111-Framing Material', 1000, 1200, 1500, 600], ['112-Framing Labor', 2000, 2600, 2500, 1000], ['124-Travel', 300, 100, 0, 0],
  ['171-Extra Material', 50, 0, 0, 0], ['No item', 0, 40, 0, 0]], [3350, 3940, 4000, 1600]);

t('one tab: codes added up, TOTAL row read, labels in column C or B, 3-digit numbers in amount cells are not labels', () => {
  const p = R.parseTab(T1);
  assert.deepStrictEqual(p.codes['112'], [2000, 2600, 2500, 1000]); assert.deepStrictEqual(p.codes.none, [0, 40, 0, 0]);
  assert.deepStrictEqual(p.total, [3350, 3940, 4000, 1600]);
  const b = [H, ['', '121-Drywall Material', '', 500, '', '250', '', 0, '', 600, '', 0], ['', '', 250, 1, '', 2]];
  assert.deepStrictEqual(Object.keys(R.parseTab(b).codes), ['121'], 'column B label read; a 250 amount is not a code');
  assert.strictEqual(R.parseTab([['nothing here']]), null);
});
t('empty TOTAL row -> code rows added up', () => {
  const p = R.parseTab(tab([['111-Framing Material', 100, 0, 150, 0], ['112-Framing Labor', 200, 0, 250, 0]], [0, 0, 0, 0]));
  assert.deepStrictEqual(R.totals(p), [300, 0, 400, 0]);
});
t('year most of the cost was spent (cumulative tabs), ties to the later year', () => {
  assert.strictEqual(R.yearOf([{ date: '2023-11-01', act: 10 }, { date: '2024-03-01', act: 100 }, { date: '2025-01-15', act: 120 }]), 2024);
  assert.strictEqual(R.yearOf([{ date: '2023-12-31', act: 87 }, { date: '2024-11-22', act: 130 }]), 2023, 'like a job that ends the next year');
  assert.strictEqual(R.yearOf([{ date: '2025-06-01', act: 50 }, { date: '2026-06-01', act: 100 }]), 2026);
  assert.strictEqual(R.yearOf([]), null);
});
t('build: numbers, split, contract = larger revenue, status from Retention, new row gets name / GC / location / size', () => {
  const sheets = [{ name: '10.01.25', date: '2025-10-01', values: tab([['112-Framing Labor', 2000, 500, 2500, 0]], [2000, 500, 2500, 0]) }, { name: '02.01.26', date: '2026-02-01', values: T1 }];
  const r = R.build(sheets, { name: '905 - TEST SHOP', gc_name: 'GC One', addr: 'Town A' }, { board: {} }, null);
  assert.strictEqual(r.insert, true); const w = r.row;
  assert.strictEqual(w.job_no, '905'); assert.strictEqual(w.name, 'TEST SHOP'); assert.strictEqual(w.gc, 'GC One'); assert.strictEqual(w.loc, 'Town A');
  assert.strictEqual(w.status, 'open'); assert.strictEqual(w.year, 2026, '500 in 2025, 3,440 in 2026');
  assert.strictEqual(w.contract, 4000); assert.strictEqual(w.billed, 1600); assert.strictEqual(w.bid_cost, 3350); assert.strictEqual(w.cost, 3940);
  assert.deepStrictEqual([w.bid_labor, w.labor, w.bid_mat, w.mat, w.bid_travel, w.travel, w.bid_other, w.other], [2000, 2600, 1000, 1200, 300, 100, 50, 40]);
  assert.deepStrictEqual(w.codes['111'], [1000, 1200]); assert.strictEqual(w.size, 'Under $50k'); assert.strictEqual(w.source, 'crew-sync');
  assert.strictEqual(w.start_date, '2025-10-01'); assert.strictEqual(w.finish_date, '2026-02-01'); assert.strictEqual(w.as_of, '02.01.26');
  assert.strictEqual(R.build(sheets, { name: '905 - TEST SHOP' }, { board: { retention: { on: true } } }, null).row.status, 'done', 'Retention = finished');
});
t('existing rows: a finished hand-loaded row is never touched; open or synced rows update numbers only (office fields kept)', () => {
  const sheets = [{ name: '02.01.26', date: '2026-02-01', values: T1 }], job = { name: '905 - TEST SHOP', gc_name: 'X' };
  assert.strictEqual(R.build(sheets, job, {}, { job_no: '905', status: 'done', source: 'job cost sheet' }), null);
  const u = R.build(sheets, job, {}, { job_no: '905', status: 'open', source: 'job cost sheet' });
  assert.strictEqual(u.insert, false); assert.ok(!('name' in u.row) && !('gc' in u.row) && !('pm' in u.row) && !('type' in u.row) && !('note' in u.row));
  assert.ok(R.build(sheets, job, {}, { job_no: '905', status: 'done', source: 'crew-sync' }));
  assert.strictEqual(R.build(sheets, { name: 'NO NUMBER JOB' }, {}, null), null, 'no job number -> nothing');
  assert.strictEqual(R.build([{ name: 'x', date: '2026-01-01', values: [['nothing']] }], job, {}, null), null, 'no readable tab -> nothing');
});
t('sizes and names', () => {
  assert.deepStrictEqual([49999, 50000, 250000, 1000000, 1000001].map(R.sizeOf), ['Under $50k', '$50k-$250k', '$250k-$1M', '$250k-$1M', 'Over $1M']);
  assert.strictEqual(R.jobName('330 - U OF U ROOM'), 'U OF U ROOM'); assert.strictEqual(R.jobNo(' 330 - X'), '330'); assert.strictEqual(R.jobNo('POSTINOS'), '');
});
t('index.ts: imports the module, writes after the labor budget, a results failure never stops the labor sync, service-role db helpers', () => {
  const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
  assert.ok(ts.includes("import './jobresults.js';") && ts.includes('const JobRes = (globalThis as any).JobRes;'));
  const i = ts.indexOf('await db.setBudget(job.id, labor);'), k = ts.indexOf('JobRes.build(', i);
  assert.ok(i > 0 && k > i, 'results after the labor budget is saved');
  assert.ok(/try \{\s*const no = JobRes\.jobNo/.test(ts.slice(i, k)), 'inside its own try');
  assert.ok(ts.includes("sb.from('job_results').select('job_no,status,source').eq('job_no', no).maybeSingle()"));
  assert.ok(ts.includes("select('id,name,gc_name,gc_email,sp_folder,addr')"));
});
console.log(n + ' tests passed');

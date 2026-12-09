// Tests for the office receipts board (Expenses > All): pay periods match the time cards' 2-week periods, the Filed status of each receipt
// from its expense_filing row, the status counts, totals by job, and the period / status filters. Pulls the helpers out of index.html by name.
const fs = require('fs');
const vm = require('vm');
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
const names = ['num', 'isoAddD', 'EXP_MON', 'EXP_FS', 'TC_ANCHOR', 'tcPeriodOf', 'expCents', 'expMonth', 'expFlags', 'expForOther', 'expPersonKey', 'expJobLabel',
  'expTs', 'expPeriodOf', 'expBoardPeriod', 'expPeriodLabel', 'expFileState', 'expFsCounts', 'expJobTotals', 'expFilter'];
const code = names.map(grab).join('\n') + '\n;({' + names.join(',') + '})';
const ctx = { vl: en => en, esc: s => String(s), Math, Date, String, Number, Object, Array, JSON, isFinite, parseFloat, RegExp };
const T = vm.runInNewContext(code, ctx);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

t('pay period = the time card period (start .. start + 13 days, inclusive)', () => {
  const p = T.tcPeriodOf('2026-12-08');
  assert.strictEqual(T.expPeriodOf('2026-12-08'), p);
  assert.strictEqual(T.expPeriodOf(p), p, 'first day is in');
  assert.strictEqual(T.expPeriodOf(T.isoAddD(p, 13)), p, 'last day is in');
  assert.strictEqual(T.expPeriodOf(T.isoAddD(p, 14)), T.isoAddD(p, 14), 'day 14 starts the next period');
  assert.strictEqual(T.expPeriodOf(T.isoAddD(p, -1)), T.isoAddD(p, -14));
  assert.strictEqual(T.expPeriodOf('2026-12-08T10:00:00Z'), p, 'a timestamp works too');
  assert.strictEqual(T.expPeriodOf(''), ''); assert.strictEqual(T.expPeriodOf(null), '');
});

t('the board opens on the period payroll is doing: the one just ended for its first 3 days, then the current one', () => {
  const p = T.tcPeriodOf('2026-12-09');
  assert.strictEqual(p, '2026-12-09');
  assert.strictEqual(T.expBoardPeriod('2026-12-09'), '2026-11-25');
  assert.strictEqual(T.expBoardPeriod('2026-12-11'), '2026-11-25');
  assert.strictEqual(T.expBoardPeriod('2026-12-12'), '2026-12-09');
  assert.strictEqual(T.expBoardPeriod('2026-12-22'), '2026-12-09');
  assert.strictEqual(T.expBoardPeriod(''), '');
});

t('period label shows both ends', () => {
  assert.strictEqual(T.expPeriodLabel('2026-11-25'), 'Nov 25 – Dec 8, 2026');
  assert.strictEqual(T.expPeriodLabel('2026-12-23'), 'Dec 23, 2026 – Jan 5, 2027');
  assert.strictEqual(T.expPeriodLabel(''), '');
});

const R = (o) => Object.assign({ id: 'x', date: '2026-12-08', receipt_path: 'u/expenses/x.jpg', created_at: '2026-12-08T15:00:00+00:00', updated_at: '2026-12-08T15:00:00+00:00', amount: 10, job_id: 'j1', job_name: 'Dalling Hangar' }, o);

t('Filed status from the server filing row', () => {
  const r = R({});
  assert.strictEqual(T.expFileState(R({ receipt_path: null }), null), 'nophoto', 'no photo: the server never files it');
  assert.strictEqual(T.expFileState(R({ created_at: null }), null), 'wait', 'still in a phone outbox');
  assert.strictEqual(T.expFileState(r, null), 'wait', 'server has not looked yet');
  assert.strictEqual(T.expFileState(r, { filed_at: '2026-12-08T15:01:00Z', filed_ver: r.updated_at, updated_at: '2026-12-08T15:01:00Z' }), 'filed');
  assert.strictEqual(T.expFileState(r, { filed_at: '2026-12-08T15:01:00Z', filed_ver: null, updated_at: '2026-12-08T15:01:00Z' }), 'filed', 'older rows without filed_ver');
  assert.strictEqual(T.expFileState(R({ updated_at: '2026-12-08T16:00:00.5+00:00' }), { filed_at: '2026-12-08T15:01:00Z', filed_ver: '2026-12-08T15:00:00+00:00', updated_at: '2026-12-08T15:01:00Z' }), 'wait', 'edited after filing: waits to be filed again');
  assert.strictEqual(T.expFileState(r, { file_error: 'SharePoint 503', updated_at: '2026-12-08T15:01:00Z' }), 'err');
  assert.strictEqual(T.expFileState(R({ updated_at: '2026-12-08T16:00:00+00:00' }), { file_error: 'SharePoint 503', updated_at: '2026-12-08T15:01:00Z' }), 'wait', 'changed after the failed try: the server tries again');
  assert.strictEqual(T.expFileState(r, { file_error: 'x', filed_at: '2026-12-08T15:01:00Z', filed_ver: r.updated_at, updated_at: '2026-12-08T15:01:00Z' }), 'err', 'a newer error wins over an old filing');
  assert.strictEqual(T.expFileState(R({ updated_at: '2026-12-08T15:00:00.123456+00:00' }), { filed_at: 'z', filed_ver: '2026-12-08T15:00:00.123+00:00', updated_at: 'z' }), 'filed', 'microseconds the browser rounds away still count as the same version');
});

const rows = [
  R({ id: 'a', amount: 40.1 }),
  R({ id: 'b', amount: 2.25, job_id: 'j2', job_name: 'MSA Labs' }),
  R({ id: 'c', amount: '7.65', receipt_path: null }),
  R({ id: 'd', amount: 100, job_id: null, job_name: null }),
  R({ id: 'e', amount: 5, date: '2026-11-20' }),
  R({ id: 'f', amount: 999, deleted_at: '2026-12-08T17:00:00Z' }),
];
const fil = { a: { filed_at: 'x', filed_ver: null, updated_at: 'x' }, b: { file_error: 'no access', updated_at: '2026-12-08T15:01:00Z' }, e: { filed_at: 'x', updated_at: 'x' } };

t('status counts (deleted receipts left out)', () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(T.expFsCounts(rows, fil))), { filed: 2, wait: 1, err: 1, nophoto: 1 });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(T.expFsCounts([], fil))), { filed: 0, wait: 0, err: 0, nophoto: 0 });
});

t('totals by job, biggest first, no-job line kept, cents added exactly', () => {
  const jt = JSON.parse(JSON.stringify(T.expJobTotals(rows)));
  assert.deepStrictEqual(jt, [
    { key: 'none', label: 'No job / shop', n: 1, total: 100 },
    { key: 'j1', label: 'Dalling Hangar', n: 3, total: 52.75 },
    { key: 'j2', label: 'MSA Labs', n: 1, total: 2.25 },
  ]);
});

t('filter by pay period and by Filed status', () => {
  const p = T.tcPeriodOf('2026-12-08');
  const ids = (f, fl) => T.expFilter(rows, f, fl).map(r => r.id).join('');
  assert.strictEqual(ids({ period: p }), 'abcd');
  assert.strictEqual(ids({ period: T.tcPeriodOf('2026-11-20') }), 'e');
  assert.strictEqual(ids({ period: p, fs: 'filed' }, fil), 'a');
  assert.strictEqual(ids({ fs: 'err' }, fil), 'b');
  assert.strictEqual(ids({ fs: 'nophoto' }, fil), 'c');
  assert.strictEqual(ids({ fs: 'wait' }, fil), 'd');
  assert.strictEqual(ids({ fs: 'err' }), 'abcde', 'no filing data: the status filter is ignored, nothing hidden');
  assert.strictEqual(ids({}), 'abcde', 'old two-argument calls still work');
});

console.log(n + ' exp-board tests passed');

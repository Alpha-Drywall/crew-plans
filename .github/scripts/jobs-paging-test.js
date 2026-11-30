// Tests reading every row of the jobs table: the server returns at most 1000 rows per request, so loadJobs (and alphaBids.pending) page with qAll.
// Regression: after the 2020-2022 tracker imports the table passed 1000 rows; the newest 1000 (imported lost bids) loaded and the older numbered won jobs
// (201-251 etc.) did not, so Summary showed 0 won in 2020 and 2022 and 3 in 2021.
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
const names = ['q', 'Q_PAGE', 'qAll', 'num', 'MON3', 'dayDiff', 'BID_ST', 'BID_NOWORD_DAYS', 'bidNoWord', 'bidStat', 'bidLost', 'bidGcs', 'bidDay', 'bidYear', 'pipeIn', 'trkKey', 'gcKey', 'creditLines', 'creditWho', 'awardAmt', 'awardedRows0', 'awardedAll',
  'linkNote', 'bidLink', 'dupJobNo', 'DUP_FILL', 'DUP_DIST', 'dupToks', 'dupGcSame', 'dupAmtSame', 'dupPair', 'bidPlainNotes', 'awKey', 'awardedView', 'pipeCalc', 'bidDeletedInfo', 'bidDeleted'];
const S = { office: [{ id: 'o1', name: 'Ken' }] };
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { Math, Date, String, Number, Set, Object, Array, JSON, RegExp, Error, Promise, S });
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

// a fake jobs table that, like Supabase, sends at most 1000 rows per request; order(created_at desc).order(id) then range(a, z)
function table(rows, cap) {
  let reqs = 0;
  const mk = () => { let lo = 0, hi = Infinity; const b = { order() { return b }, eq() { return b }, range(a, z) { lo = a; hi = z; return b },
    then(res) { reqs++; const s = rows.slice().sort((x, y) => y.created_at.localeCompare(x.created_at) || x.id.localeCompare(y.id)); const end = Math.min(hi + 1, lo + cap); res({ data: s.slice(lo, end), error: null }) } }; return b };
  return { mk, reqs: () => reqs };
}
const old = [];
for (let i = 0; i < 20; i++) old.push({ id: 'old' + String(i).padStart(3, '0'), name: (201 + i) + ' - OLD JOB ' + String.fromCharCode(65 + i) + 'X', stage: 'bid', pm: 'o1', bid_status: 'won', bid_amount: 10000 + i, result_date: '2020-0' + (1 + i % 9) + '-10', created_at: '2026-11-20T10:00:00' });
const imp = [];
for (let i = 0; i < 1430; i++) imp.push({ id: 'imp' + String(i).padStart(5, '0'), name: 'LOST BID ' + i, stage: 'bid', pm: 'o1', bid_status: 'lost', bid_amount: 5000, bid_date: '2020-06-01', bid_source: 'tracker-2020', created_at: '2026-11-30T0' + (i % 3) + ':00:00' });
const ALL = old.concat(imp);

(async () => {
  await t('qAll reads every row past the 1000-row cap, once each, even when many rows share created_at', async () => {
    const tb = table(ALL, 1000), got = await T.qAll(tb.mk);
    assert.strictEqual(got.length, 1450); assert.strictEqual(new Set(got.map(r => r.id)).size, 1450); assert.strictEqual(tb.reqs(), 2);
  });
  await t('qAll stops on a short page (exactly 1000 rows = one extra empty read) and with a tiny page size', async () => {
    const tb = table(imp.slice(0, 1000), 1000); assert.strictEqual((await T.qAll(tb.mk)).length, 1000); assert.strictEqual(tb.reqs(), 2);
    const tb2 = table(old, 1000); assert.strictEqual((await T.qAll(tb2.mk, 7)).length, 20);
  });
  await t('qAll does not loop or double rows when the back end ignores range (test fakes)', async () => {
    const mk = () => { const b = { range() { return b }, then(res) { res({ data: ALL, error: null }) } }; return b };
    assert.strictEqual((await T.qAll(mk)).length, 1450);
  });
  await t('Summary 2020 counts the older won jobs once all rows load (the bug: only the newest 1000 rows gave 0 won)', async () => {
    const first1000 = ALL.slice().sort((x, y) => y.created_at.localeCompare(x.created_at) || x.id.localeCompare(y.id)).slice(0, 1000);
    const bad = T.pipeCalc(first1000, 2020, '2026-11-30', S.office, () => []); assert.strictEqual(bad.won, 0);
    const P = T.pipeCalc(await T.qAll(table(ALL, 1000).mk), 2020, '2026-11-30', S.office, () => []);
    assert.strictEqual(P.won, 20); assert.strictEqual(P.lost, 1430); assert.ok(P.hist); assert.strictEqual(Math.round(P.rate * 10000), Math.round(20 / 1450 * 10000));
  });
  await t('loadJobs and alphaBids.pending read the jobs table with qAll (no plain select of every job)', async () => {
    assert.ok(/async function loadJobs\(\)\{\s*try\{const all=await qAll\(\(\)=>sb\.from\('jobs'\)\.select\('\*'\)\.order\('created_at',\{ascending:false\}\)\.order\('id'\)\)/.test(src));
    assert.ok(/pending:async\(\)=>\(await qAll\(\(\)=>sb\.from\('jobs'\)/.test(src));
    assert.ok(!/await q\(sb\.from\('jobs'\)\.select\('\*'\)\.order/.test(src), 'no capped read of the whole jobs table left');
  });
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

// Tests for the Summary: one period (year or All time), Won = the Awarded rows by award date (duplicate-aware, deleted out), per-month / per-year tally with running totals,
// estimator list hiding zero-job estimators, contract-date year for added older jobs. The numbers must reconcile with awardedView (the hero / Awarded card).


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
const names = ['num', 'MON3', 'dayDiff', 'BID_ST', 'BID_NOWORD_DAYS', 'bidNoWord', 'bidStat', 'bidLost', 'bidGcs', 'bidDay', 'bidYear', 'pipeIn', 'trkKey', 'gcKey', 'creditLines', 'creditWho', 'awardAmt', 'awardedRows0', 'awardedAll',
  'linkNote', 'bidLink', 'dupJobNo', 'DUP_FILL', 'DUP_DIST', 'dupToks', 'dupGcSame', 'dupAmtSame', 'dupPair', 'bidPlainNotes', 'awKey', 'awardedView', 'pipeCalc', 'pipeSeries', 'bidDeletedInfo', 'bidDeleted', 'delNote'];
const S = { office: [{ id: 'o1', name: 'Ken' }, { id: 'o2', name: 'Rob' }] };
const ctx = { Math, Date, String, Number, Set, Object, Array, JSON, RegExp, Error, S };
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
const TD = '2026-11-28', OFFICE = S.office, deq = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b);
const DEL = [T.delNote('Ken', '2026-05-01', 't')];
const rows = [
  { id: 'y1', name: '330 - ALPHA ONE', stage: 'job', pm: 'o1', gc_name: 'Okland', bid_amount: 100000, bid_status: 'won', bid_date: '2026-01-15', result_date: '2026-02-10', created_at: '2026-01-10' },
  { id: 'y2', name: '335 - BETA TWO', stage: 'job', pm: 'o2', gc_name: 'Layton', bid_amount: 200000, bid_status: 'won', bid_date: '2026-04-02', result_date: '2026-05-20', created_at: '2026-04-01' },
  { id: 'y3', name: 'GAMMA LOST', stage: 'bid', pm: 'o1', gc_name: 'Sundt', bid_amount: 50000, bid_status: 'lost', bid_date: '2026-03-05', created_at: '2026-03-01' },
  { id: 'y4', name: 'DELTA WAITING', stage: 'bid', pm: 'o2', gc_name: 'Hogan', bid_amount: 80000, bid_status: 'submitted', bid_date: '2026-10-20', created_at: '2026-10-01' },
  { id: 'y5', name: '320 - LAST YEAR JOB', stage: 'job', pm: 'o1', gc_name: 'Hogan', bid_amount: 300000, bid_status: 'won', bid_date: '2025-03-01', result_date: '2025-04-02', created_at: '2025-02-20' },
  { id: 'y6', name: '250 - IMPORTED 2024', stage: 'job', pm: 'o2', gc_name: 'Big-D', bid_amount: 150000, bid_status: 'won', result_date: '2024-07-15', created_at: '2026-11-20' },
  { id: 'y7', name: '338 - NO AMOUNT', stage: 'job', pm: 'o1', gc_name: 'Okland', bid_amount: null, bid_status: 'won', bid_date: '2026-08-01', result_date: '2026-09-01', created_at: '2026-08-01' },
  { id: 'y8', name: 'DELETED WON BID', stage: 'bid', pm: 'o1', gc_name: 'Okland', bid_amount: 999999, bid_status: 'won', bid_date: '2026-03-20', result_date: '2026-04-01', created_at: '2026-03-01', bid_notes: DEL },
  { id: 'y9', name: '340 - SILOS PARK RETAIL', stage: 'job', pm: 'o2', gc_name: 'Hogan', bid_amount: 70000, bid_status: 'won', bid_date: '2026-06-01', result_date: '2026-07-01', created_at: '2026-06-01' },
  { id: 'y10', name: 'SILOS PARK RETAIL', stage: 'bid', pm: 'o2', gc_name: 'Hogan', bid_amount: 70000, bid_status: 'won', bid_date: '2026-06-01', result_date: '2026-07-01', created_at: '2026-06-01' },
];
const calc = y => T.pipeCalc(rows, y, TD, OFFICE, () => []);
const AW = () => T.awardedAll(rows, TD, OFFICE, () => []).rows;
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const view = y => T.awardedView(AW(), y === 'all' ? null : y, '');
t('Won in YEAR = the Awarded rows by award date: count, $, missing, for every year and All time', () => {
  [2026, 2025, 2024, 'all'].forEach(y => {
    const P = calc(y), V = view(y);
    assert.strictEqual(P.won, V.n); assert.strictEqual(P.awN, V.n); assert.strictEqual(P.wonAmt, V.total); assert.strictEqual(P.awMiss, V.missing);
  });
  deq([calc(2026).won, calc(2026).wonAmt, calc(2026).awMiss], [4, 370000, 1]);
  deq([calc(2025).won, calc(2025).wonAmt], [1, 300000]);
  deq([calc(2024).won, calc(2024).wonAmt], [1, 150000]);
  deq([calc('all').won, calc('all').wonAmt], [6, 820000]);
});
t('duplicate bid copy and deleted bid are not counted anywhere (bids, $ bid, won)', () => {
  const P = calc(2026);
  assert.strictEqual(P.n, 6); assert.strictEqual(P.total, 500000);
  assert(!P.months.some(m => m.total === 999999) && P.months[2].n === 1);
});
t('an older job with only a contract date (no bid date) belongs to that year, in the bids and in the won numbers', () => {
  assert.strictEqual(T.bidYear(rows[5]), 2024); assert.strictEqual(calc(2024).n, 1); assert.strictEqual(calc(2026).months[10].n, 0);
  const P = calc(2024); assert.strictEqual(P.months[6].awN, 1); assert.strictEqual(P.months[6].awAmt, 150000); assert.strictEqual(P.months[6].n, 1);
});
t('tally: month rows sum to the totals, running columns build through the year, future months have no running value', () => {
  const S26 = T.pipeSeries(calc(2026), TD), tot = S26.tot;
  assert.strictEqual(S26.items.length, 12);
  ['n', 'total', 'won', 'wonAmt', 'lost', 'wait'].forEach(k => assert.strictEqual(S26.items.reduce((a, m) => a + m[k], 0), tot[k], k));
  deq([tot.n, tot.total, tot.won, tot.wonAmt, tot.lost, tot.wait], [6, 500000, 4, 370000, 1, 1]);
  const feb = S26.items[1]; deq([feb.won, feb.wonAmt, feb.cWonAmt], [1, 100000, 100000]);
  assert.strictEqual(S26.items[4].cWonAmt, 300000); assert.strictEqual(S26.items[6].cWonAmt, 370000);
  assert.strictEqual(S26.items[11].show, false); assert.strictEqual(S26.items[10].show, true);
  assert.strictEqual(S26.items[10].cWonAmt, tot.wonAmt); assert.strictEqual(S26.items[10].cTotal, tot.total);
  assert.strictEqual(S26.tot.rate, 4 / 5);
  assert.strictEqual(T.pipeSeries(calc(2025), TD).items[11].show, true);
});
t('All time: one row per year (gaps filled), totals equal the sum of the years and the All-time awarded view', () => {
  const A = T.pipeSeries(calc('all'), TD);
  deq(A.items.map(i => i.label), ['2024', '2025', '2026']);
  deq(A.items.map(i => i.wonAmt), [150000, 300000, 370000]);
  assert.strictEqual(A.items[2].cWonAmt, 820000); assert.strictEqual(A.tot.won, view('all').n); assert.strictEqual(A.tot.wonAmt, view('all').total);
  assert.strictEqual(A.tot.n, 8); assert.strictEqual(A.tot.n, calc(2024).n + calc(2025).n + calc(2026).n);
});
t('estimator list: only estimators with bids or jobs in the period; won and $ won are the credited awarded jobs', () => {
  const E = calc(2025).estList; deq(E.map(e => e.name), ['Ken']);
  deq([E[0].won, E[0].wonAmt, E[0].rate], [1, 300000, 1]);
  const E24 = calc(2024).estList; deq(E24.map(e => e.name), ['Rob']);
  const E26 = Object.fromEntries(calc(2026).estList.map(e => [e.name, e]));
  assert.strictEqual(E26.Ken.won + E26.Rob.won, view(2026).n); assert.strictEqual(E26.Ken.wonAmt + E26.Rob.wonAmt, view(2026).total);
  deq(view(2025).est.map(e => e.name), ['Ken']); assert(view(2026).est.every(e => e.n > 0));
});
t('All time = won work by year: years with bid history are the ones with a bid that is not a won imported job; won-only years are flagged', () => {
  const C = calc('all'), A = T.pipeSeries(C, TD);
  deq(C.hyears, [2026]); deq(A.items.map(i => i.hist), [false, false, true]); deq(A.hyears, [2026]);
  deq(A.items.map(i => i.won), [1, 1, 4]);
  deq(A.items.map(i => i.cWonAmt), [150000, 450000, 820000]);
  assert.strictEqual(A.items[2].cWonAmt, view('all').total);
  assert(A.items.every(i => i.show), 'running $ won line runs through every year');
});
t('All time: $ won by year is split by credited estimator and reconciles with awardedView for every year and in total', () => {
  const A = T.pipeSeries(calc('all'), TD);
  A.items.forEach(it => {
    const V = view(+it.key), by = Object.fromEntries(V.est.map(e => [e.name, e.amt]));
    deq(it.wby, by); assert.strictEqual(Object.values(it.wby).reduce((a, v) => a + v, 0), it.wonAmt); assert.strictEqual(it.wonAmt, V.total); assert.strictEqual(it.won, V.n);
  });
  deq(A.items[0].wby, { Rob: 150000 }); deq(A.items[1].wby, { Ken: 300000 });
  const sum = n => A.items.reduce((a, it) => a + (it.wby[n] || 0), 0), tot = view('all');
  tot.est.forEach(e => assert.strictEqual(sum(e.name), e.amt));
  assert.strictEqual(A.items.reduce((a, it) => a + it.wonAmt, 0), tot.total);
  /* a shared credit splits the year's bar */
  const y1 = rows[0], keep = y1.bid_notes; y1.bid_notes = [{ kind: 'credit', lines: [{ estimator: 'o1', amount: 60000 }, { estimator: 'o2', amount: 40000 }], by: 'Ken', at: TD, ts: 't' }];
  const B = T.pipeSeries(calc('all'), TD); assert.strictEqual(B.items[2].wonAmt, 370000); assert(B.items[2].wby.Ken >= 60000 && B.items[2].wby.Rob >= 40000);
  assert.strictEqual(Object.values(B.items[2].wby).reduce((a, v) => a + v, 0), 370000); y1.bid_notes = keep;
});
t('All time win rate, bids, $ bid and GCs count only years with bid history; per-estimator rates use the same rule', () => {
  const C = calc('all'), C26 = calc(2026);
  assert.strictEqual(C.won, 6); assert.strictEqual(C.rateWon, C26.won); assert.strictEqual(C.lost, 1);
  assert.strictEqual(C.rate, C26.won / (C26.won + C26.lost)); assert.notStrictEqual(C.rate, C.won / (C.won + C.lost));
  assert.strictEqual(T.pipeSeries(C, TD).tot.rate, C.rate);
  deq([C.hn, C.htotal, C.hpriced], [C26.n, C26.total, C26.priced]); assert.strictEqual(C.avg, C26.avg);
  assert.strictEqual(C.n, 8, 'all rows still counted in n');
  const E = Object.fromEntries(C.estList.map(e => [e.name, e])), E26 = Object.fromEntries(C26.estList.map(e => [e.name, e]));
  ['Ken', 'Rob'].forEach(k => { deq([E[k].won, E[k].lost, E[k].rate, E[k].n, E[k].amt], [E26[k].won, E26[k].lost, E26[k].rate, E26[k].n, E26[k].amt]); });
  assert.strictEqual(E.Ken.wonAll, 3); assert.strictEqual(E.Rob.wonAll, 3); assert.strictEqual(E.Ken.wonAmt, 300000 + 100000); assert.strictEqual(E.Rob.wonAmt, 150000 + 270000);
    const g = Object.fromEntries(C.gcList.map(x => [x.name, x])), g26 = Object.fromEntries(C26.gcList.map(x => [x.name, x]));
  deq(Object.keys(g).sort(), Object.keys(g26).sort()); assert(!g['Big-D'], 'a GC only on a won-only year is not listed with bid counts'); assert.strictEqual(g.Hogan.n, g26.Hogan.n);
  assert.strictEqual(calc(2025).rate, 1, 'a single year is unchanged');
});
t('All time with no bid history at all: no win rate, no bid totals, won still shown', () => {
  const only = rows.filter(r => r.stage === 'job' && r.bid_status === 'won'), C = T.pipeCalc(only, 'all', TD, OFFICE, () => []);
  deq(C.hyears, []); assert.strictEqual(C.rate, null); assert.strictEqual(C.hn, 0); assert.strictEqual(C.htotal, 0); assert.strictEqual(C.won, 6);
  assert(C.estList.every(e => e.rate === null && e.n === 0 && e.wonAll > 0));
  const A = T.pipeSeries(C, TD); assert(A.items.every(i => !i.hist)); assert.strictEqual(A.tot.rate, null); assert.strictEqual(A.tot.wonAmt, view('all').total);
});
t('a year with a lost, waiting or no-bid bid has bid history; a won bid that was never imported as a job counts as history only when it is a bid row', () => {
  const mk = (id, y, st, stage) => ({ id, name: 'X ' + id, stage, pm: 'o1', gc_name: 'G' + id, bid_amount: 1000, bid_status: st, bid_date: y + '-03-01', result_date: y + '-04-01', created_at: y + '-03-01' });
  const h = (list, y) => T.pipeCalc(list.concat([mk('w', 2022, 'won', 'job')]), 'all', TD, OFFICE, () => []).hyears.includes(y);
  assert(h([mk('a', 2023, 'lost', 'bid')], 2023)); assert(h([mk('a', 2023, 'submitted', 'bid')], 2023)); assert(h([mk('a', 2023, 'nobid', 'bid')], 2023));
  assert(h([mk('a', 2023, 'won', 'bid')], 2023)); assert(!h([mk('a', 2023, 'won', 'job')], 2023)); assert(!h([], 2022));
});
t('markup: All time chart is $ won by year (no $ bid line), the by-year table leads with Year / Jobs won / $ won / estimators / running, and won-only years show a dash and a note', () => {
  assert(/\$ won by year/.test(src) && /Won by year, all time/.test(src) && /Running \$ won/.test(src));
  assert(/const WON_ONLY='won jobs only'/.test(src) && /class="wononly"/.test(src) && /data-all="1"/.test(src));
  assert(/if\(!A\)s\+='<polyline class="lnb"/.test(src), 'dashed $ bid line only in a single year');
  assert(/\(all\?'':'<details class="ptab">/.test(src), 'by-estimator $ bid details only in a single year');
  assert(/years with bid history/.test(src) && /bid years /.test(src));
});
t('link, delete and restore change the numbers (same rows everywhere)', () => {
  const base = calc(2026).wonAmt;
  rows.push({ id: 'z1', name: 'SOME OTHER BID NAME', stage: 'bid', pm: 'o1', gc_name: 'Zed', bid_amount: 40000, bid_status: 'won', bid_date: '2026-03-01', result_date: '2026-03-10', created_at: '2026-03-01' });
  assert.strictEqual(calc(2026).wonAmt, base + 40000); assert.strictEqual(calc(2026).won, view(2026).n);
  const z = rows[rows.length - 1]; z.bid_notes = [T.linkNote('y9', 'Ken', TD, 't')];
  assert.strictEqual(calc(2026).wonAmt, base); assert.strictEqual(calc(2026).won, 4);
  z.bid_notes = [T.delNote('Ken', TD, 't')]; assert.strictEqual(calc(2026).wonAmt, base);
  z.bid_notes = []; assert.strictEqual(calc(2026).wonAmt, base + 40000); assert.strictEqual(calc(2026).months[2].awAmt, 40000);
  rows.pop();
});
t('markup: one Year menu with All time, hero card, tally, month tap filter, no due strip on the Summary, repaint helper', () => {
  assert(/<option value="all"/.test(src) && /id="awCard"/.test(src) && /id="ytdTot"/.test(src) && /pipePick/.test(src) && /bidMonth/.test(src));
  assert(/pane==='pipe'\?renderPipe\(\)/.test(src), 'no bidNextHtml strip above the Summary');
  assert(/const pipeRepaint=/.test(src) && /bidDelApply\(j,arr\);pipeRepaint\(\)/.test(src));
});
console.log(n + ' summary tests passed');

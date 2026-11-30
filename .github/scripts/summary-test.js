// Tests for the Summary: one period (year or All time), Won = the Awarded rows by award date (duplicate-aware, deleted out), per-month / per-year chart data with running totals,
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
  assert.strictEqual(P.n, 6); assert.strictEqual(P.total, 500000); assert.strictEqual(P.hn, 6); assert.strictEqual(P.htotal, 500000);
});
t('an older job with only a contract date (no bid date) belongs to that year, in the bids and in the won numbers', () => {
  assert.strictEqual(T.bidYear(rows[5]), 2024); assert.strictEqual(calc(2024).n, 1); assert.strictEqual(calc(2026).n, 6);
  const P = calc(2024); assert.strictEqual(P.awN, 1); assert.strictEqual(P.wonAmt, 150000);
});
t('there is no monthly series any more: no months in the calc, no month series, no month filter', () => {
  assert.strictEqual(calc(2026).months, undefined);
  const A = T.pipeSeries(calc('all'), TD); assert.strictEqual(A.items.length, 3);
  assert(!/bidMonth|bmChip|bmSel|bmGo|\$ won by month|\$ bid by month/.test(html), 'month chart and Bid list month filter are gone');
});
t('All time: one row per year (gaps filled), totals equal the sum of the years and the All-time awarded view', () => {
  const A = T.pipeSeries(calc('all'), TD);
  deq(A.items.map(i => i.label), ['2024', '2025', '2026']);
  deq(A.items.map(i => i.wonAmt), [150000, 300000, 370000]);
  assert.strictEqual(A.items[2].cWonAmt, 820000); assert.strictEqual(A.tot.won, view('all').n); assert.strictEqual(A.tot.wonAmt, view('all').total);
  assert.strictEqual(A.tot.won, calc(2024).won + calc(2025).won + calc(2026).won);
});
t('estimator list: only estimators with bids or jobs in the period; won and $ won are the credited awarded jobs', () => {
  const E = calc(2025).estList; deq(E.map(e => e.name), ['Ken']);
  deq([E[0].wonAll, E[0].wonAmt, E[0].rate, E[0].won], [1, 300000, null, 0]);/* 2025 has no bid history: no win rate */
  const E24 = calc(2024).estList; deq(E24.map(e => e.name), ['Rob']);
  const E26 = Object.fromEntries(calc(2026).estList.map(e => [e.name, e]));
  assert.strictEqual(E26.Ken.won + E26.Rob.won, view(2026).n); assert.strictEqual(E26.Ken.wonAmt + E26.Rob.wonAmt, view(2026).total);
  deq(view(2025).est.map(e => e.name), ['Ken']); assert(view(2026).est.every(e => e.n > 0));
});
t('All time = won work by year with a running total through every year', () => {
  const C = calc('all'), A = T.pipeSeries(C, TD);
  deq(A.items.map(i => i.won), [1, 1, 4]);
  deq(A.items.map(i => i.cWonAmt), [150000, 450000, 820000]);
  assert.strictEqual(A.items[2].cWonAmt, view('all').total);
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
t('bid history is a single year with a bid that is not a won imported job; All time never has it', () => {
  assert.strictEqual(calc(2026).hist, true); assert.strictEqual(calc(2025).hist, false); assert.strictEqual(calc(2024).hist, false); assert.strictEqual(calc('all').hist, false);
});
t('All time and won-only years: no win rate, no bid / $ bid / lost / waiting numbers, no per-estimator rates, no bid-based GCs; won stays', () => {
  [calc('all'), calc(2025), calc(2024)].forEach(C => {
    assert.strictEqual(C.rate, null); assert.strictEqual(C.rateWon, 0); assert.strictEqual(C.hn, 0); assert.strictEqual(C.htotal, 0); assert.strictEqual(C.hpriced, 0);
    assert.strictEqual(C.gcList.length, 0);
    assert(C.estList.every(e => e.rate === null && e.n === 0 && e.won === 0 && e.lost === 0));
  });
  const C = calc('all'); assert.strictEqual(C.won, 6);
  const E = Object.fromEntries(C.estList.map(e => [e.name, e]));
  assert.strictEqual(E.Ken.wonAll, 3); assert.strictEqual(E.Rob.wonAll, 3); assert.strictEqual(E.Ken.wonAmt, 300000 + 100000); assert.strictEqual(E.Rob.wonAmt, 150000 + 270000);
});
t('a year with bid history keeps win rate, bids, $ bid, average and per-estimator rates (won = credited jobs)', () => {
  const C = calc(2026); assert.strictEqual(C.rate, 4 / 5); assert.strictEqual(C.rateWon, 4); assert.strictEqual(C.lost, 1); assert.strictEqual(C.hn, C.n); assert.strictEqual(C.htotal, 500000);
  const E = Object.fromEntries(C.estList.map(e => [e.name, e]));
  assert.strictEqual(E.Ken.won + E.Rob.won, view(2026).n); assert.strictEqual(E.Ken.won, 2); assert.strictEqual(E.Rob.won, 2);
  assert(C.estList.every(e => e.rate === (e.won + e.lost ? e.won / (e.won + e.lost) : null)));
  assert(C.gcList.length > 0);
});
t('Top GCs from won jobs only: jobs and $ won per GC, same rows as the Awarded card, several-GC jobs not attributed', () => {
  const C = calc('all'), g = Object.fromEntries(C.gcWonList.map(x => [x.name, x]));
  deq([g.Hogan.n, g.Hogan.amt], [2, 370000]); deq([g['Big-D'].n, g['Big-D'].amt], [1, 150000]); deq([g.Okland.n, g.Okland.amt], [2, 100000]); deq([g.Layton.n, g.Layton.amt], [1, 200000]);
  assert.strictEqual(C.gcWonList.reduce((a, x) => a + x.n, 0) + C.gcWonUn, view('all').n); assert.strictEqual(C.gcWonList.reduce((a, x) => a + x.amt, 0), view('all').total);
  deq(C.gcWonList.map(x => x.name), ['Hogan', 'Layton', 'Big-D', 'Okland']);
  const y24 = calc(2024); deq(y24.gcWonList.map(x => [x.name, x.n, x.amt]), [['Big-D', 1, 150000]]);
  const multi = rows.concat([{ id: 'm1', name: '351 - MULTI GC', stage: 'job', pm: 'o1', gc_name: 'Hogan, Sundt', bid_amount: 10000, bid_status: 'won', bid_date: '2026-02-01', result_date: '2026-02-05', created_at: '2026-02-01' }]);
  const M = T.pipeCalc(multi, 'all', TD, OFFICE, () => []); assert.strictEqual(M.gcWonUn, 1); assert.strictEqual(M.gcWonList.reduce((a, x) => a + x.n, 0) + M.gcWonUn, 7);
});
t('All time with no bid history at all: no win rate, no bid totals, won still shown', () => {
  const only = rows.filter(r => r.stage === 'job' && r.bid_status === 'won'), C = T.pipeCalc(only, 'all', TD, OFFICE, () => []);
  assert.strictEqual(C.rate, null); assert.strictEqual(C.hn, 0); assert.strictEqual(C.htotal, 0); assert.strictEqual(C.won, 6);
  assert(C.estList.every(e => e.rate === null && e.n === 0 && e.wonAll > 0));
  assert.strictEqual(C.hist, false);
  const A = T.pipeSeries(C, TD); assert.strictEqual(A.tot.wonAmt, view('all').total);
});
t('a year with a lost, waiting or no-bid bid has bid history; a won bid that was never imported as a job counts as history only when it is a bid row', () => {
  const mk = (id, y, st, stage) => ({ id, name: 'X ' + id, stage, pm: 'o1', gc_name: 'G' + id, bid_amount: 1000, bid_status: st, bid_date: y + '-03-01', result_date: y + '-04-01', created_at: y + '-03-01' });
  const h = (list, y) => T.pipeCalc(list.concat([mk('w', 2022, 'won', 'job')]), y, TD, OFFICE, () => []).hist;
  assert(h([mk('a', 2023, 'lost', 'bid')], 2023)); assert(h([mk('a', 2023, 'submitted', 'bid')], 2023)); assert(h([mk('a', 2023, 'nobid', 'bid')], 2023));
  assert(h([mk('a', 2023, 'won', 'bid')], 2023)); assert(!h([mk('a', 2023, 'won', 'job')], 2023)); assert(!h([], 2022));
});
t('markup: no chart on a single year; All time chart is $ won by year with $ and job count on each bar and no tables; bid KPIs, win rate by estimator and bid-based GCs only with bid history', () => {
  assert(/\$ won by year/.test(src) && /const WON_ONLY='won jobs only'/.test(src));
  assert(/if\(all\)\{const P=pipeSeries\(T,td\)/.test(src), 'the chart card is All time only');
  assert(!/Won by year, all time|data-all="1"|class="wononly"|ptab|\$ bid by estimator/.test(src), 'no by-year / month tables');
  assert(!/class="lnb"|YTD \$ bid|ytdCard|ytdTab/.test(src), 'no $ bid line, no year-to-date table');
  assert(/if\(hist\)h\+='<div class="kpis">/.test(src), 'bid KPIs (Bids, Total bid, Win rate, Average bid) only with bid history');
  assert(/const wrL=hist\?T\.estList:W\?W\.list:null;/.test(src) && /if\(wrL\)h\+='<div class="pgrid one"><div class="card" id="wrCard">/.test(src), 'Win rate by estimator only with bid history (a year that has it, or All time summed over those years: alltime-test.js)');
  assert(/won of '\+E\.n\+' bid/.test(src), 'won of N bids reads apart');
  assert(!/moneyK\(E\.amt\)\+' bid · '/.test(src), '$ bid / $ won columns dropped from the estimator rows');
  assert(/class="ax cnt"/.test(src) && /showL\[i\]/.test(src), 'job count and $ label on each year bar');
  assert(/function pipePick\(k\)\{if\(\+k\)\{lsSet\('crewplans\.pipeYear'/.test(src), 'tap a year to jump to it');
  assert(/id="gcWon"/.test(src) && /by \$ won, /.test(src), 'Top GCs by $ won where there is no bid history');
});
t('link, delete and restore change the numbers (same rows everywhere)', () => {
  const base = calc(2026).wonAmt;
  rows.push({ id: 'z1', name: 'SOME OTHER BID NAME', stage: 'bid', pm: 'o1', gc_name: 'Zed', bid_amount: 40000, bid_status: 'won', bid_date: '2026-03-01', result_date: '2026-03-10', created_at: '2026-03-01' });
  assert.strictEqual(calc(2026).wonAmt, base + 40000); assert.strictEqual(calc(2026).won, view(2026).n);
  const z = rows[rows.length - 1]; z.bid_notes = [T.linkNote('y9', 'Ken', TD, 't')];
  assert.strictEqual(calc(2026).wonAmt, base); assert.strictEqual(calc(2026).won, 4);
  z.bid_notes = [T.delNote('Ken', TD, 't')]; assert.strictEqual(calc(2026).wonAmt, base);
  z.bid_notes = []; assert.strictEqual(calc(2026).wonAmt, base + 40000);
  rows.pop();
});
t('markup: one Year menu with All time, hero card, no due strip on the Summary, repaint helper', () => {
  assert(/<option value="all"/.test(src) && /id="awCard"/.test(src) && /pipePick/.test(src));
  assert(/pane==='pipe'\?renderPipe\(\)/.test(src), 'no bidNextHtml strip above the Summary');
  assert(/const pipeRepaint=/.test(src) && /bidDelApply\(j,arr\);pipeRepaint\(\)/.test(src));
});
console.log(n + ' summary tests passed');

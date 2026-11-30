// Tests for the Summary's All time win rate by estimator: it is the years with bid history added up (bids, $ bid, won, lost, waiting per estimator),
// the rate is recomputed from those totals (never an average of the years' rates), and years with only imported won jobs (no lost bids on record) are left out and named.
// Also the Summary page layout: every small note in ONE "How these numbers are counted" block that is the last thing on the page, and the Year menu
// on the same row as ⤓ Tracker .xlsx (headless Chrome at 390 and 1200 with several years of bids; skipped where there is no Chrome).
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');
const { launch, openApp, BASE_INIT, OVERFLOW_JS } = require('./browser.js');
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
  'linkNote', 'bidLink', 'dupJobNo', 'DUP_FILL', 'DUP_DIST', 'dupToks', 'dupGcSame', 'dupAmtSame', 'dupPair', 'bidPlainNotes', 'awKey', 'awardedView', 'pipeCalc', 'pipeSeries', 'bidDeletedInfo', 'bidDeleted', 'delNote', 'yrRange'];
const OFFICE = [{ id: 'o1', name: 'Ken' }, { id: 'o2', name: 'Rob' }, { id: 'o3', name: 'Josh' }, { id: 'o4', name: 'Tony' }];
const S = { office: OFFICE };
const ctx = { Math, Date, String, Number, Set, Object, Array, JSON, RegExp, Error, S };
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
const TD = '2026-11-29', deq = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b);
let k = 0;
/* won = an imported numbered job (stage job, won); a bid row = a tracker bid (lost, no bid, open / submitted) */
const job = (y, pm, amt, extra) => Object.assign({ id: 'j' + (++k), name: (300 + k) + ' - JOB ' + k, stage: 'job', pm, gc_name: 'GC' + (k % 3), bid_amount: amt, bid_status: 'won', bid_date: y + '-03-0' + (1 + k % 8), result_date: y + '-04-1' + (k % 9), created_at: y + '-03-01' }, extra || {});
const bid = (y, pm, st, amt, extra) => Object.assign({ id: 'b' + (++k), name: 'BID ' + k + ' ' + y, stage: 'bid', pm, gc_name: 'GC' + (k % 4), bid_amount: amt, bid_status: st, bid_date: y + '-0' + (1 + k % 9) + '-1' + (k % 9), created_at: y + '-01-01' }, extra || {});
const rows = [
  /* 2020-2022: only imported won jobs (no lost bids on record) */
  job(2020, 'o1', 400000), job(2021, 'o2', 500000), job(2021, 'o1', 250000), job(2022, 'o3', 600000),
  /* 2023: the bid tracker import: Ken 2 won / 3 lost (one is Submitted 90+ days old = lost, no word), Rob 1 won / 1 lost, Josh 1 won / 4 lost, Tony 2 lost, a no bid */
  job(2023, 'o1', 300000), job(2023, 'o1', 120000), bid(2023, 'o1', 'lost', 90000), bid(2023, 'o1', 'lost', 80000), bid(2023, 'o1', 'submitted', 70000),
  job(2023, 'o2', 210000), bid(2023, 'o2', 'lost', 50000),
  job(2023, 'o3', 330000), bid(2023, 'o3', 'lost', 1), bid(2023, 'o3', 'lost', 2), bid(2023, 'o3', 'lost', 3), bid(2023, 'o3', 'open', 4),
  bid(2023, 'o4', 'lost', 66000), bid(2023, 'o4', 'lost', 77000), bid(2023, 'o2', 'nobid', 999999),
  /* 2024: Ken 1 won / 1 lost, Rob 3 won / 0 lost, Josh 0 won / 2 lost, Tony 1 lost; a deleted lost bid and a won bid copy of a numbered job */
  job(2024, 'o1', 140000), bid(2024, 'o1', 'lost', 1000), job(2024, 'o2', 1), job(2024, 'o2', 2), job(2024, 'o2', 3, { name: '377 - SILOS PARK RETAIL', gc_name: 'Hogan', bid_date: '2024-06-01', result_date: '2024-07-01' }),
  bid(2024, 'o2', 'won', 3, { name: 'SILOS PARK RETAIL', gc_name: 'Hogan', bid_date: '2024-06-01', result_date: '2024-07-01' }),
  bid(2024, 'o3', 'lost', 5), bid(2024, 'o3', 'lost', 6), bid(2024, 'o4', 'lost', 7), bid(2024, 'o1', 'lost', 8, { bid_notes: [T.delNote('Ken', '2026-01-01', 't')] }),
  /* 2025: not loaded yet: only won jobs */
  job(2025, 'o1', 700000), job(2025, 'o2', 800000),
  /* 2026: live bids: Ken won (shared credit with Rob), a waiting bid (Submitted under 90 days), a future open bid, an unknown estimator */
  job(2026, 'o1', 100000, { bid_notes: [{ kind: 'credit', lines: [{ estimator: 'o1', amount: 60000 }, { estimator: 'o2', amount: 40000 }], by: 'Ken', at: TD, ts: 't' }], bid_date: '2026-05-01', result_date: '2026-06-01' }),
  bid(2026, 'o1', 'lost', 20000, { bid_date: '2026-02-02' }), bid(2026, 'o2', 'submitted', 30000, { bid_date: '2026-10-20' }), bid(2026, 'o3', 'open', 40000, { bid_date: '2026-12-15' }),
  bid(2026, 'zz', 'lost', 1, { bid_date: '2026-03-03' }), bid(2026, 'o4', 'lost', 2, { bid_date: '2026-04-04' }),
];
const calc = y => T.pipeCalc(rows, y, TD, OFFICE, () => []);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const HY = [2023, 2024, 2026];

t('the years: 2023, 2024 and 2026 have bid history; 2020-2022 and 2025 hold only won jobs and are left out (and named)', () => {
  HY.forEach(y => assert.strictEqual(calc(y).hist, true, 'hist ' + y)); [2020, 2021, 2022, 2025].forEach(y => assert.strictEqual(calc(y).hist, false, 'no hist ' + y));
  const W = calc('all').wrAll; deq(W.years, HY); deq(W.skip, [2020, 2021, 2022, 2025]);
  assert.strictEqual(calc('all').hist, false, 'All time is still not a bid-history year itself (no bid KPIs)');
  assert.strictEqual(T.yrRange(W.years), '2023-2024, 2026'); assert.strictEqual(T.yrRange(W.skip), '2020-2022, 2025');
  assert.strictEqual(T.yrRange([2023, 2024, 2025]), '2023-2025'); assert.strictEqual(T.yrRange([2023]), '2023'); assert.strictEqual(T.yrRange([]), '');
});
t('All time = the sum of the years with bid history: bids, $ bid, won, lost, waiting per estimator; same estimators', () => {
  const W = calc('all').wrAll, sum = {};
  HY.forEach(y => calc(y).estList.forEach(E => { const s = sum[E.name] = sum[E.name] || { n: 0, amt: 0, won: 0, lost: 0, unk: 0 }; ['n', 'amt', 'won', 'lost', 'unk'].forEach(f => s[f] += E[f]); }));
  deq(W.list.map(E => E.name).sort(), Object.keys(sum).sort());
  W.list.forEach(E => { ['n', 'amt', 'won', 'lost', 'unk'].forEach(f => assert.strictEqual(E[f], sum[E.name][f], E.name + ' ' + f)); });
  ['n', 'amt', 'won', 'lost', 'unk'].forEach(f => assert.strictEqual(W[f], Object.values(sum).reduce((a, s) => a + s[f], 0), 'total ' + f));
  /* the overall line agrees with each year's Win rate tile: jobs won (a shared-credit job once) = the years' rateWon, lost = the years' lost, bids = the years' bids */
  assert.strictEqual(W.rateWon, HY.reduce((a, y) => a + calc(y).rateWon, 0)); assert.strictEqual(W.lost, HY.reduce((a, y) => a + calc(y).lost, 0));
  assert.strictEqual(W.n, HY.reduce((a, y) => a + calc(y).hn, 0)); assert.strictEqual(W.amt, HY.reduce((a, y) => a + calc(y).htotal, 0));
  assert.strictEqual(W.won, W.rateWon + 1, 'the shared 2026 job is a win for Ken and for Rob in their rows, once overall');
});
t('the rate is recomputed from the summed won and lost, not an average of the years\' rates', () => {
  const W = calc('all').wrAll, by = Object.fromEntries(W.list.map(E => [E.name, E]));
  W.list.forEach(E => assert.strictEqual(E.rate, E.won + E.lost ? E.won / (E.won + E.lost) : null));
  assert.strictEqual(W.rate, W.rateWon / (W.rateWon + W.lost));
  const yrs = HY.map(y => calc(y)); assert.strictEqual(W.rate, yrs.reduce((a, C) => a + C.rateWon, 0) / yrs.reduce((a, C) => a + C.rateWon + C.lost, 0));
  /* Josh: 2023 1 won / 4 lost (20%), 2024 0 / 2 (0%), 2026 0 / 0 -> 1 of 7 = 14.3%, not (20% + 0%) / 2 = 10% */
  deq([by.Josh.won, by.Josh.lost, by.Josh.n], [1, 6, 8]); assert.strictEqual(by.Josh.rate, 1 / 7);
  const yr = [2023, 2024].map(y => calc(y).estList.find(E => E.name === 'Josh').rate); assert.notStrictEqual(by.Josh.rate, (yr[0] + yr[1]) / 2);
  /* Rob: 2023 1/1, 2024 3/0 (the won bid copy of a numbered job is not counted twice), 2026 shared credit = 1 won, 1 waiting */
  deq([by.Rob.won, by.Rob.lost, by.Rob.unk], [5, 1, 1]); assert.strictEqual(by.Rob.rate, 5 / 6);
  /* Ken: 2023 2 won / 3 lost (Submitted 90+ days old = lost), 2024 1 / 1 (deleted lost bid left out), 2026 1 / 1 */
  deq([by.Ken.won, by.Ken.lost], [4, 5]); assert.strictEqual(by.Ken.rate, 4 / 9);
  /* Tony: bids, no wins -> 0%; an unknown estimator is No estimator */
  deq([by.Tony.won, by.Tony.lost, by.Tony.n, by.Tony.rate], [0, 4, 4, 0]); assert(by['No estimator'] && by['No estimator'].lost === 1);
  deq(W.list.map(E => E.name), ['Josh', 'Ken', 'Rob', 'Tony', 'No estimator']);
});
t('years with only won jobs never count: their won jobs are not in the win rate, a no-bid is not a bid result', () => {
  const W = calc('all').wrAll, won = W.list.reduce((a, E) => a + E.won, 0);
  assert.strictEqual(won, 4 + 5 + 1, 'the 2020-2022 and 2025 won jobs are left out');
  assert(calc('all').won > won, 'the hero card still counts every won job');
  /* loading a lost bid for 2025 brings 2025 into the win rate (and its won jobs with it) */
  const more = rows.concat([bid(2025, 'o1', 'lost', 1)]), W2 = T.pipeCalc(more, 'all', TD, OFFICE, () => []).wrAll;
  deq(W2.years, [2023, 2024, 2025, 2026]); deq(W2.skip, [2020, 2021, 2022]);
  const K = W2.list.find(E => E.name === 'Ken'); deq([K.won, K.lost], [5, 6]);
});
t('no year with bid history: no All time win rate card', () => {
  const only = rows.filter(r => r.stage === 'job'), C = T.pipeCalc(only, 'all', TD, OFFICE, () => []);
  assert.strictEqual(C.wrAll, null); assert.strictEqual(C.won, only.length);
  assert.strictEqual(calc(2024).wrAll, undefined, 'a single year keeps its own estList');
});
t('markup: one card for a year and All time, All time label and note name the years counted and left out', () => {
  assert(/hist=T\.hist,W=all\?T\.wrAll:null;/.test(src) && /const wrL=hist\?T\.estList:W\?W\.list:null;/.test(src));
  assert(/if\(wrL\)h\+='<div class="pgrid one"><div class="card" id="wrCard">/.test(src));
  assert(/'all time \('\+yrRange\(W\.years\)\+'\)'/.test(src));
  assert(/if\(W\)nt\('Win rate counts '\+yrRange\(W\.years\)\+' \(years with every bid on record\)/.test(src), 'the years note goes in the bottom notes block');
  assert(/only won jobs loaded, so /.test(src));
  assert(!/moneyK\(E\.amt\)\+' bid · '/.test(src), 'the estimator rows stay as the yearly ones (no $ bid / $ won columns)');
  assert(/html\.t-wd #pipe:has\(>#pipeCard\):has\(>\.pgrid\)>#pipeCard\{grid-column:1\/-1\}/.test(html), 'chart spans the row above Win rate | Top GCs on computers');
});
t('markup: every Summary note goes through nt() into the bottom block, English and Spanish; none left inline in the cards', () => {
  const i = src.indexOf('function renderPipe('), body = src.slice(i, src.indexOf('\nfunction pipeChartSvg(', i));
  assert(/notesHtml=\(\)=>'<div class="pnotes" id="pipeNotes"><b>'\+vl\('How these numbers are counted','Cómo se cuentan estos números'\)/.test(body));
  assert(/return h\+notesHtml\(\)\+'<\/div>'\}$/.test(body.trim()), 'the notes block is the last thing in #pipe');
  assert(/Import bid tracker\.<\/div>'\+notesHtml\(\)\+'<\/div>';/.test(body), 'the empty page keeps the notes at the bottom too');
  const calls = body.match(/\bnt\(/g) || []; assert(calls.length >= 7, 'every note added with nt(): ' + calls.length);
  ['Each bid counts once; a re-bid replaces the bid it revises', 'count as lost.', 'shows won jobs only: win rate and bid numbers need a year with every bid on record.', 'awarded dollars by year, split by estimator credit',
    'Win rate counts ', 'with no GC or several GCs listed ', 'All time shows won jobs for every year'].forEach(x => assert(body.includes(x), 'note kept: ' + x));
  assert(!/class="muted small (bmhint|ytdn)"|<div class="pyr">|<span class="muted small">Each bid/.test(body), 'no note left inline above or inside the cards');
});
t('markup: the Year menu is on the page row with ⤓ Tracker .xlsx (one row), not a row of its own', () => {
  assert(/pageRow\(\{id:S\.jobsLoaded\?'pipe':'bids',title:pane==='pipe'\?vl\('Summary','Resumen'\)[^;]*switches:yr\?pipeYearHtml\(\):'',actions:trkBtnHtml\(\)\}\)/.test(src), 'Year on the left of the Summary page row, ⤓ Tracker .xlsx on its right');
  assert(/function pipeYearHtml\(\)\{const y=pipeYear\(\);return '<label>Year <select id="pipeYear">'/.test(src) && src.includes('>All time</option></select></label>'));
  assert(!/#pipe>\.pyr|:has\(>#trkDl:only-child\):has\(\+#pipe\)\{position:absolute/.test(html), 'the old floating Tracker button / padded year row are gone');
});

(async () => {
  const B = await launch();
  if (!B) { console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  const APP = html, MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const data = JSON.stringify({ jobs: rows.filter(r => r.stage === 'job'), bids: rows.filter(r => r.stage === 'bid'), office: OFFICE });
  try {
    for (const W of [390, 1200]) {
      const pg = await openApp(B, { width: W, height: 900, app: APP, mock: MOCK, init: BASE_INIT + SEED });
      try {
        await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
        await pg.eval("document.querySelectorAll('.mwrap,.splash,#splash').forEach(e=>e.remove());(()=>{const d=" + data + ";S.office=d.office;S.jobs=d.jobs;S.bids=d.bids})();lsSet('crewplans.pipeYear','all');lsSet('crewplans.bidPane','pipe');homeGo('bids');render()");
        await pg.wait("!!document.querySelector('#pipeNotes')", 8000);
        const look = () => pg.eval(`(()=>{const p=document.querySelector('#pipe'),y=document.querySelector('#pipeYear').getBoundingClientRect(),d=document.querySelector('#trkDl').getBoundingClientRect(),
          N=document.querySelector('#pipeNotes'),last=[...document.querySelectorAll('main *')].filter(e=>e.getBoundingClientRect().height>0).pop();
          return {last:p.lastElementChild.id,notesLast:!!last&&N.contains(last),bottom:Math.round(N.getBoundingClientRect().bottom)>=Math.round(Math.max(...[...p.children].map(c=>c.getBoundingClientRect().bottom))),
            row:Math.abs((y.top+y.bottom)/2-(d.top+d.bottom)/2)<8,overlap:y.right>d.left-4,yTop:Math.round(y.top),pipeTop:Math.round(p.getBoundingClientRect().top),
            notes:[...N.querySelectorAll('li')].map(l=>l.textContent),wr:!!document.querySelector('#wrCard'),wrHead:(document.querySelector('#wrCard .chd')||{}).textContent||''}})()`);
        const A = await look();
        assert.strictEqual(A.last, 'pipeNotes', W + ': the notes block is the last element of the Summary'); assert(A.notesLast && A.bottom, W + ': nothing shows below the notes');
        assert(A.row && !A.overlap, W + ': Year menu and ⤓ Tracker .xlsx on one row, not overlapping');
        assert(A.wr && /all time \(2023-2024, 2026\)/.test(A.wrHead), W + ': All time shows Win rate by estimator');
        assert(A.notes.some(x => /^Win rate counts 2023-2024, 2026 \(years with every bid on record\)/.test(x) && /2020-2022, 2025 have only won jobs loaded, so they are left out\./.test(x)), W + ': the years note is in the bottom block');
        assert(A.notes[0].startsWith('Each bid counts once') && A.notes.some(x => /90\+ days after the bid date count as lost/.test(x)) && A.notes.some(x => /^\$ won by year: /.test(x)), W + ': All time notes in page order');
        const o = await pg.eval(OVERFLOW_JS); assert(o.sw <= o.cw, W + ': no sideways scroll ' + JSON.stringify(o));
        /* changing the year: the row and the page below it stay put */
        await pg.eval("(()=>{const s=document.querySelector('#pipeYear');s.value='2024';s.onchange()})()"); await pg.wait("!!document.querySelector('#pipeNotes')&&document.querySelector('#pipeYear').value==='2024'", 5000);
        const Y = await look();
        assert.strictEqual(Y.yTop, A.yTop, W + ': the Year menu does not move when the year changes'); assert.strictEqual(Y.pipeTop, A.pipeTop, W + ': the page below the row does not jump');
        assert.strictEqual(Y.last, 'pipeNotes'); assert(Y.row && Y.wr && /2024/.test(Y.wrHead));
        assert(Y.notes[0].startsWith('Each bid counts once') && Y.notes.some(x => /count as lost/.test(x)) && !Y.notes.some(x => /^Win rate counts/.test(x)), W + ': a year has its own notes');
        await pg.eval("(()=>{const s=document.querySelector('#pipeYear');s.value='2021';s.onchange()})()"); await pg.wait("document.querySelector('#pipeYear').value==='2021'", 5000);
        const Z = await look(); assert.strictEqual(Z.last, 'pipeNotes'); assert(!Z.wr && Z.notes.some(x => /^2021 shows won jobs only/.test(x)), W + ': a won-only year keeps its note, at the bottom');
        assert.deepStrictEqual(pg.errors, [], W + ': no page errors');
        n++; console.log('ok - ' + W + ' px: notes block last with every note, Year on the Tracker row, no sideways scroll, nothing jumps on year change');
      } finally { await pg.close(); }
    }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

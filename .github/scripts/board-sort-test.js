// Tests for sorting the Jobs › Board (office) by any column (Ken, Dec 9).
// Part 1 (pure, functions pulled out of index.html): START DATE free text read as dates (11/23/26, 4/5/27 (framing), Q1 2027, Feb 2027?, Spring 2027, 2027),
// other text after the dates, TBD then blank last both ways; JOB # as a number; text A to Z ignoring case; ties keep job # order; Retention without the column keeps its order.
// Part 2 (headless Chrome on the fake back end, computer and phone width): tap a header sorts, tap again reverses, arrow + aria-sort on that column only,
// remembered per device after a reload, Excel rows in the same order.
const fs = require('fs');
const path = require('path');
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
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

const NAMES = ['JB_COLS', 'JB_RCOLS', 'jbVal', 'JB_SORT', 'JB_MON', 'jbDateKey', 'jbSortGet', 'jbSortRows'];
const LS = {};
const F = (() => {
  const c = { Math, Date, String, Number, Set, Object, Array, JSON, isFinite, parseInt, lsGet: k => LS[k] == null ? null : LS[k] };
  vm.runInNewContext(NAMES.map(grab).join('\n') + '\n;globalThis.__f={' + NAMES.join(',') + '}', Object.assign(c, { globalThis: c }));
  return c.__f;
})();
const REF = '2026-12-09';

(async () => {
  await t('START DATE text read as dates: m/d/yy, with notes, quarters, month + year, seasons, bare year; TBD and plain words are not dates', () => {
    const k = s => F.jbDateKey(s, REF);
    assert.strictEqual(k('11/23/26'), 20261123);
    assert.strictEqual(k('4/5/27 (framing)'), 20270405);
    assert.strictEqual(k('5/3/2027'), 20270503);
    assert.strictEqual(k('2027-02-15'), 20270215);
    assert.strictEqual(k('Q1 2027'), 20270101);
    assert.strictEqual(k('q3 27'), 20270701);
    assert.strictEqual(k('2027 Q2'), 20270401);
    assert.strictEqual(k('Feb 2027?'), 20270201);
    assert.strictEqual(k('~February 2027'), 20270201);
    assert.strictEqual(k("Mar '27"), 20270301);
    assert.strictEqual(k('Jan 15, 2027'), 20270115);
    assert.strictEqual(k('2/2027'), 20270201);
    assert.strictEqual(k('Spring 2027'), 20270301);
    assert.strictEqual(k('2027'), 20270101);
    assert.strictEqual(k('12/14'), 20261214, 'month/day with no year: this year when still ahead');
    assert.strictEqual(k('1/12'), 20270112, 'month/day with no year: next year once well past');
    assert.strictEqual(k('Jan'), 20270101, 'month alone: next January');
    ['TBD', '', '  ', 'when GC calls', '?'].forEach(s => assert.strictEqual(k(s), null, s));
  });

  const row = (no, start, extra) => Object.assign({ id: 'j' + no, project: 'P' + no, no: String(no), gc: '', pm: '', start: { v: start, src: start ? 'typed' : '' },
    supplier: { v: '' }, foreman: { v: '' }, equipment: { v: '' }, location: { v: '' }, notes: { v: '' } }, extra || {});
  const ids = rs => rs.map(r => r.no);

  await t('START DATE sort: dates in order, other text next, then TBD, blank last; reversed keeps TBD and blank last', () => {
    const rs = [row(330, '4/5/27 (framing)'), row(320, 'Q1 2027'), row(325, 'Feb 2027?'), row(329, 'TBD'), row(331, '5/3/27'), row(310, ''), row(327, '11/23/26'), row(312, 'when GC calls')];
    assert.deepStrictEqual(ids(F.jbSortRows(rs, { k: 'start', d: 'asc' }, REF)), ['327', '320', '325', '330', '331', '312', '329', '310']);
    assert.deepStrictEqual(ids(F.jbSortRows(rs, { k: 'start', d: 'desc' }, REF)), ['331', '330', '325', '320', '327', '312', '329', '310']);
  });

  await t('JOB # sorts as a number; text columns A to Z ignoring case; blanks last; ties keep the incoming (job #) order; no pick = unchanged', () => {
    const rs = [row(98), row(1002), row(331), row(5)];
    assert.deepStrictEqual(ids(F.jbSortRows(rs, { k: 'no', d: 'asc' }, REF)), ['5', '98', '331', '1002']);
    assert.deepStrictEqual(ids(F.jbSortRows(rs, { k: 'no', d: 'desc' }, REF)), ['1002', '331', '98', '5']);
    const g = [row(1, '', { gc: 'OKLAND' }), row(2, '', { gc: '' }), row(3, '', { gc: 'Big-D' }), row(4, '', { gc: 'OKLAND' }), row(5, '', { gc: 'hogan' })];
    assert.deepStrictEqual(ids(F.jbSortRows(g, { k: 'gc', d: 'asc' }, REF)), ['3', '5', '1', '4', '2']);
    assert.deepStrictEqual(ids(F.jbSortRows(g, { k: 'gc', d: 'desc' }, REF)), ['1', '4', '5', '3', '2']);
    const s = [row(1, '', { supplier: { v: 'LKL' } }), row(2, '', { supplier: { v: 'FBM' } }), row(3, '', { location: { v: 'Elko, NV' } })];
    assert.deepStrictEqual(ids(F.jbSortRows(s, { k: 'supplier', d: 'asc' }, REF)), ['2', '1', '3']);
    assert.deepStrictEqual(ids(F.jbSortRows(s, { k: 'location', d: 'asc' }, REF)), ['3', '1', '2'], 'Location sorts too (Ken: all columns)');
    assert.strictEqual(F.jbSortRows(rs, null, REF), rs);
    const ret = [{ id: 'a', project: 'B', no: '2', last_labor: { v: '' } }, { id: 'b', project: 'A', no: '1', last_labor: { v: '' } }];
    assert.deepStrictEqual(F.jbSortRows(ret, { k: 'start', d: 'asc' }, REF).map(r => r.id), ['a', 'b'], 'Retention has no START DATE: order kept');
    assert.deepStrictEqual(F.jbSortRows(ret, { k: 'project', d: 'asc' }, REF).map(r => r.id), ['b', 'a'], 'Retention sorts by PROJECT');
  });

  await t('saved pick: only "column:asc|desc" for a real board column counts', () => {
    LS['acv.jobsBoardSort'] = 'start:desc'; assert.deepStrictEqual(JSON.parse(JSON.stringify(F.jbSortGet())), { k: 'start', d: 'desc' });
    LS['acv.jobsBoardSort'] = 'last_labor:asc'; assert.strictEqual(F.jbSortGet().k, 'last_labor');
    ['wage:asc', 'start:up', '', 'junk'].forEach(v => { LS['acv.jobsBoardSort'] = v; assert.strictEqual(F.jbSortGet(), null, v); });
  });

  /* ---- browser ---- */
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const J0 = '11111111-1111-4111-8111-111111111111';
  const STARTS = { [J0]: '4/5/27 (framing)', j331: '5/3/27', j318: 'Q1 2027', j322: 'TBD', j325: 'Feb 2027?', j327: '11/23/26' };
  const EXTRA = "(function(){const b=window.__seedBudget;const f=id=>{let r=b.find(x=>x.job_id===id);if(!r){r={job_id:id,labor:{}};b.push(r)}return r};const S0=" + JSON.stringify(STARTS) +
    ";Object.keys(S0).forEach(id=>{f(id).labor.board={start:S0[id]}})})();\n";
  const CLEAN = "document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
  const READY = "S.view==='jobs'&&!!S.dash&&!!S.jh&&!!document.querySelector('.jboard .jbg tr[data-jb=j318]')";
  const order = "[...document.querySelectorAll('.jboard .jbg tbody tr')].map(r=>r.children[1].textContent)";
  const clickEl = async (pg, sel) => { const r = await pg.eval("(()=>{const e=document.querySelector(" + JSON.stringify(sel) + ");if(!e)return null;e.scrollIntoView({block:'nearest',inline:'nearest'});const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()"); assert.ok(r, 'nothing to click: ' + sel); await pg.click(r[0], r[1]); };
  try {
    await t('Board: tap a header sorts, tap again reverses, arrow on that column only, remembered after a reload (computer and phone)', async () => {
      for (const w of [1440, 390]) {
        const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK, init: BASE_INIT + SEED + EXTRA });
        try {
          await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
          await pg.eval("localStorage.removeItem('acv.jobsBoardSort');lsSet('acv.jobsView','board');lsSet('crewplans.jobView','all');S.jobsF='active';homeGo('jobs')"); await pg.wait(READY);
          assert.deepStrictEqual(await pg.eval(order), ['331', '330', '327', '325', '322', '318'], 'job # order (newest first) before any pick');
          assert.strictEqual(await pg.eval("document.querySelectorAll('.jboard .jbg thead th .jbsrt').length"), 10, 'every column header is a sort button');
          await clickEl(pg, '.jboard .jbg [data-jbs=start]'); await pg.wait("lsGet('acv.jobsBoardSort')==='start:asc'");
          assert.deepStrictEqual(await pg.eval(order), ['327', '318', '325', '330', '331', '322'], w + ': START DATE oldest first, TBD last');
          assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('.jboard .jbg thead th')].filter(th=>th.querySelector('.jbar').textContent).map(th=>th.textContent+'|'+th.getAttribute('aria-sort'))"), ['START DATE▲|ascending']);
          await clickEl(pg, '.jboard .jbg [data-jbs=start]'); await pg.wait("lsGet('acv.jobsBoardSort')==='start:desc'");
          assert.deepStrictEqual(await pg.eval(order), ['331', '330', '325', '318', '327', '322'], w + ': reversed, TBD still last');
          assert.ok(await pg.eval("document.querySelector('.jboard .jbg [data-jbs=start] .jbar').textContent==='▼'"));
          await clickEl(pg, '.jboard .jbg [data-jbs=no]'); await pg.wait("lsGet('acv.jobsBoardSort')==='no:asc'");
          await clickEl(pg, '.jboard .jbg [data-jbs=no]'); await pg.wait("lsGet('acv.jobsBoardSort')==='no:desc'");
          assert.deepStrictEqual(await pg.eval(order), ['331', '330', '327', '325', '322', '318'], w + ': JOB # high to low');
          const A = await pg.eval("(()=>{const sp=jhSplit(S.jobs,dashRows(S.jobs),j=>jhRetOn(j.id));return jhBoardAoa(jbSortRows(jhBoardRows(sortJobs(sp.active,'num')),jbSortGet(),today()),[]).board.slice(1).map(r=>r[1])})()");
          assert.deepStrictEqual(A, ['331', '330', '327', '325', '322', '318'], 'Excel rows in the same order');
          assert.ok(/st=jbSortGet\(\),A=jhBoardAoa\(jbSortRows\(/.test(html), 'the Excel download uses the board sort');
          await pg.eval("window.__oldPage=1;location.reload()"); await pg.wait("!window.__oldPage&&typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
          await pg.eval("S.jobsF='active';homeGo('jobs')"); await pg.wait(READY);
          assert.deepStrictEqual(await pg.eval(order), ['331', '330', '327', '325', '322', '318'], w + ': kept after a reload');
          assert.deepStrictEqual(pg.errors, [], 'no page errors');
        } finally { await pg.close(); }
      }
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

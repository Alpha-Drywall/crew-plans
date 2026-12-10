// Tests for Jobs -> Results (office only): how finished jobs ended up, bid vs final, from the job_results table (docs/job-results.sql).
// Made-up jobs and numbers only (the repo is public; real results live in the database and in SharePoint).
// Part 1 (pure, functions pulled out of index.html): profit = contract - cost, bid %, after-overhead share, labor / material over bid,
// totals, PM / estimator wording, year and filter rules (open jobs never counted), Group by.
// Part 2 (source): the view is office-only (homeTabs), the SQL file holds no job rows and keeps foremen out.
// Part 3 (headless Chrome on the fake back end): App | Board | Results switch, year chips, tiles match the maths, best-to-worst bars in green / red,
// tap a job for labor / material / cost codes, filters, Group by, Still open, the one-time setup message, and foremen never see it.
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
const NAMES = ['jrNum', 'jrPct', 'jrPctS', 'jrOverS', 'jrCalc', 'jrSum', 'jrWho', 'jrFilter', 'jrPmOf', 'jrCanon', 'jrFullNames', 'jrBidOf', 'jrPerson', 'jrWhoOk', 'jrPeople', 'jrGroups', 'jrNeedSetup', 'jrOhRows'];
const F = (() => { const c = { Math, Number, String, Set, Object, Array, vl: (a) => a }; vm.runInNewContext(NAMES.map(grab).join('\n') + '\n;globalThis.__f={' + NAMES.join(',') + '}', Object.assign(c, { globalThis: c })); return c.__f; })();
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, (m || '') + ' ' + a + ' vs ' + b);
// made-up jobs
const ROWS = [
  { job_no: '901', name: 'TEST SCHOOL', status: 'done', year: 2025, type: 'School', size: '$50k-$250k', gc: 'GC One', loc: 'Town A', who: 'Pat', contract: 100000, cost: 90000, bid_cost: 80000, bid_labor: 40000, labor: 50000, bid_mat: 30000, mat: 27000, codes: { '112': [20000, 26000], '111': [15000, 14000] } },
  { job_no: '902', name: 'TEST SHOP', status: 'done', year: 2025, type: 'Retail', size: 'Under $50k', gc: 'GC Two', loc: 'Town B', who: 'Lee (est. Pat)', contract: 20000, cost: 24000, bid_cost: 16000, bid_labor: 8000, labor: 13000, bid_mat: 5000, mat: 6000, codes: {} },
  { job_no: '903', name: 'TEST PLANT', status: 'done', year: 2024, type: 'School', size: '$50k-$250k', gc: '', loc: 'Town A', who: '', contract: 50000, cost: 35000, bid_cost: null, bid_labor: 0, labor: 20000, bid_mat: 0, mat: 10000, codes: {} },
  { job_no: '904', name: 'TEST OPEN', status: 'open', year: 2026, type: 'Retail', size: '$50k-$250k', gc: 'GC One', who: 'Pat', contract: 80000, billed: 20000, cost: 40000, bid_cost: 60000, bid_labor: 30000, labor: 25000, bid_mat: 20000, mat: 15000, codes: {} }
];

(async () => {
  /* ---- part 1: pure ---- */
  await t('one job: profit = contract - cost, bid % = contract - bid cost, overhead share = rate x contract, labor / material over bid', async () => {
    const k = F.jrCalc(ROWS[0], 0.2);
    assert.strictEqual(k.profit, 10000); near(k.pct, 0.1); assert.strictEqual(k.bidProfit, 20000); near(k.bidPct, 0.2);
    assert.strictEqual(k.oh, 20000); assert.strictEqual(k.net, -10000); near(k.netPct, -0.1);
    near(k.laborOver, 0.25, 'labor 25% over'); near(k.matOver, -0.1, 'material 10% under');
    const k3 = F.jrCalc(ROWS[2], 0); assert.strictEqual(k3.bidPct, null, 'no bid cost -> no bid %'); assert.strictEqual(k3.laborOver, null, 'no labor budget -> no over %');
    assert.strictEqual(F.jrCalc({ contract: 0, cost: 5 }, 0).pct, null, 'no contract -> no %');
  });
  await t('totals: bid % only over jobs that have a bid cost; jobs that lost money counted; each job uses its own year\'s overhead rate', async () => {
    const T = F.jrSum(ROWS.slice(0, 3), y => ({ 2025: 0.2, 2024: 0.1 })[y] || 0);
    assert.strictEqual(T.n, 3); assert.strictEqual(T.contract, 170000); assert.strictEqual(T.profit, 21000); near(T.pct, 21000 / 170000);
    near(T.bidPct, (20000 + 4000) / 120000, 'bid % over the two jobs with a bid cost'); assert.strictEqual(T.lost, 1);
    near(T.net, 21000 - 20000 - 4000 - 5000); near(T.laborOver, (63000 - 48000) / 48000); near(T.matOver, (33000 - 35000) / 35000, "jobs with no material budget left out");
    assert.strictEqual(F.jrSum([], () => 0).pct, null, 'no jobs -> no %');
  });
  await t('wording: percent and over / under', async () => {
    assert.strictEqual(F.jrPctS(0.131), '13.1%'); assert.strictEqual(F.jrPctS(0.2), '20%'); assert.strictEqual(F.jrPctS(null), '–');
    assert.strictEqual(F.jrOverS(0.25), '+25%'); assert.strictEqual(F.jrOverS(-0.1), '-10%'); assert.strictEqual(F.jrOverS(null), '–');
  });
  await t('PM / estimator: one name when the app\'s estimator is the PM, both when different, estimator alone when no PM, never a guess', async () => {
    assert.strictEqual(F.jrWho('Pat Smith', ['Pat Smith']), 'Pat Smith');
    assert.strictEqual(F.jrWho('Pat Smith', ['Pat']), 'Pat Smith', 'same first name = same person');
    assert.strictEqual(F.jrWho('Pat Smith', ['Lee Jones', 'Lee Jones']), 'Pat Smith (est. Lee Jones)');
    assert.strictEqual(F.jrWho('', ['Lee Jones']), 'Lee Jones'); assert.strictEqual(F.jrWho('', []), ''); assert.strictEqual(F.jrWho(null, undefined), '');
  });
  await t('filters: year, type, size, GC and PM; open jobs never counted', async () => {
    const f = o => F.jrFilter(ROWS, Object.assign({ y: 'all', type: '', size: '', gc: '', pm: '' }, o)).map(r => r.job_no);
    assert.deepStrictEqual(f({}), ['901', '902', '903']); assert.deepStrictEqual(f({ y: '2025' }), ['901', '902']); assert.deepStrictEqual(f({ y: 2024 }), ['903']);
    assert.deepStrictEqual(f({ y: '2026' }), [], 'open job not in its year'); assert.deepStrictEqual(f({ type: 'School' }), ['901', '903']);
    assert.deepStrictEqual(f({ gc: 'GC One' }), ['901']); assert.deepStrictEqual(f({ pm: 'Lee' }), ['902'], 'PM filter uses the PM, not the est. note');
    assert.deepStrictEqual(f({ size: 'Under $50k' }), ['902']);
    assert.deepStrictEqual(f({ pm: '@none' }), ['903'], 'No PM chip'); assert.deepStrictEqual(f({ pm: 'pat' }), ['901'], 'name match ignores case');
  });
  await t('one name per office person: full name and first name both become the office name; unknown or ambiguous names stay', async () => {
    const off = ['Ken', 'Josh', 'Shayla', 'Rob Henstra'];
    assert.deepStrictEqual(['Ken VanSickle', 'ken', 'KEN', 'Josh Carlson', 'Rob', 'rob henstra', 'Tony M', '', null].map(n => F.jrCanon(n, off)), ['Ken', 'Ken', 'Ken', 'Josh', 'Rob Henstra', 'Rob Henstra', 'Tony M', '', '']);
    assert.strictEqual(F.jrCanon('Ken Smith', ['Ken VanSickle']), 'Ken Smith', 'two different full names stay apart');
    assert.deepStrictEqual(Array.from(F.jrFullNames(['Ken', 'Josh', 'Shayla', 'Rob Henstra', 'Tom'], ['Ken VanSickle', 'Josh Carlson', 'josh', null, 'Tom A', 'Tom B'])), ['Josh Carlson', 'Ken VanSickle', 'Rob Henstra', 'Shayla', 'Tom'], 'office first names get the one full name seen; two Toms stay Tom');
    assert.strictEqual(F.jrCanon('Ken', ['Ken VanSickle', 'Ken Smith']), 'Ken', 'ambiguous first name stays');
  });
  await t('person chips: All, names A to Z (Ken, Dec 9), first name on the chip, No PM; a saved pick that is gone falls back to All', async () => {
    const p = F.jrPeople(ROWS, 'Pat', 'Lee');
    assert.deepStrictEqual(Array.from(p.chips, c => c.join('=')), ['=All', 'Lee=Lee', 'Pat=Pat', '@none=No name']); assert.strictEqual(p.pick, 'Lee');
    assert.deepStrictEqual(Array.from(F.jrPeople(ROWS, 'Sam Jones', 'Gone').chips, c => c[1]), ['All', 'Lee', 'Pat', 'No name'], 'my name not first when I have no jobs here');
    assert.strictEqual(F.jrPeople(ROWS, '', 'Gone').pick, '');
    const B2 = [{ who: 'Lee', est: 'Pat', status: 'done' }, { who: 'Lee', ests: ['Kim Long'], status: 'done' }, { who: 'Pat', status: 'done' }, { who: '', status: 'done' }];
    assert.deepStrictEqual(B2.map(r => F.jrBidOf(r)), ['Pat', 'Kim Long', 'Pat', ''], 'Bid by: saved estimator, else app estimator, else the PM');
    assert.deepStrictEqual(Array.from(F.jrPeople(B2, 'Pat', '', 'bid').chips, c => c.join('=')), ['=All', 'Kim Long=Kim', 'Pat=Pat', '@none=No name']);
    assert.deepStrictEqual(Array.from(F.jrPeople(B2, 'Pat', '', 'ran').chips, c => c.join('=')), ['=All', 'Lee=Lee', 'Pat=Pat', '@none=No name']);
    assert.ok(F.jrWhoOk(B2[0], 'Pat', 'bid') && !F.jrWhoOk(B2[0], 'Pat', 'ran') && F.jrWhoOk(B2[0], 'Lee', 'ran'), 'a shared job counts for the estimator under Bid by and the PM under Ran by');
    assert.deepStrictEqual(Array.from(F.jrPeople([{ who: 'Kim Long (est. Pat)' }], '', '').chips, c => c.join('=')), ['=All', 'Kim Long=Kim'], 'first name on the chip, est. note ignored, no No PM when all named');
  });
  await t('Group by: blank goes to (not set), biggest contract first, PM group ignores the est. note', async () => {
    const g = F.jrGroups(ROWS.slice(0, 3), 'gc'); assert.deepStrictEqual(g.map(x => x.k + ':' + x.rows.length), ['GC One:1', '(not set):1', 'GC Two:1']);
    assert.deepStrictEqual(F.jrGroups(ROWS.slice(0, 3), 'who').map(x => x.k), ['Pat', '(not set)', 'Lee']);
  });
  await t('missing table is spotted (one-time setup message), other errors are not', async () => {
    assert.ok(F.jrNeedSetup({ code: 'PGRST205' })); assert.ok(F.jrNeedSetup({ message: 'relation "public.job_results" does not exist' }));
    assert.ok(!F.jrNeedSetup({ code: '42501', message: 'permission denied' }));
  });

  await t('overhead rates: % typed -> rate, blank years left alone, anything outside 0-99.9 refused', async () => {
    assert.deepStrictEqual(JSON.parse(JSON.stringify(F.jrOhRows([['2025', '23.5'], ['2024', ''], ['2026', ' 0 ']]))), [{ year: 2025, rate: 0.235 }, { year: 2026, rate: 0 }]);
    assert.strictEqual(F.jrOhRows([['2025', '100']]), null); assert.strictEqual(F.jrOhRows([['2025', '-1']]), null); assert.strictEqual(F.jrOhRows([['2025', 'abc']]), null);
    assert.strictEqual(F.jrOhRows([]).length, 0);
  });

  /* ---- part 2: source ---- */
  await t('source: Results is office-only and the SQL holds no job rows, keeps foremen out and connectors read-only', async () => {
    assert.ok(/const jhView=\(\)=>\{[^\n]*v==='results'&&homeTabs\(\)/.test(src), 'jhView gives results only to the office');
    assert.ok(/function jrHtml\(\)\{if\(!homeTabs\(\)\)return '';/.test(src), 'jrHtml shows nothing outside the office');
    const sql = fs.readFileSync('docs/job-results.sql', 'utf8');
    assert.ok(!/insert\s+into/i.test(sql), 'no job data in the setup file');
    assert.ok(/for select to authenticated using \(public\.jres_office\(\)\)/.test(sql), 'read = office only');
    assert.ok(/client_id/.test(sql) && /revoke all on public\.job_results, public\.job_overhead from anon, authenticated/.test(sql));
    assert.ok(!/banked/i.test(src.slice(src.indexOf('/* Job results'), src.indexOf('function renderJobsSec('))), 'no banked hours');
  });

  /* ---- part 3: browser ---- */
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const CLEAN = "document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
  const SEEDJR = "window.__db.job_results=" + JSON.stringify(ROWS.map(r => { const x = Object.assign({}, r); delete x.who; x.pm = r.who.split(' (')[0] || null; if (r.job_no === '902') x.est = 'Pat'; return x; })) + ";window.__db.job_overhead=[{year:2025,rate:0.2},{year:2024,rate:0.1}];";
  async function withApp(w, mock, fn) {
    const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock, init: BASE_INIT + SEED });
    try { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); await fn(pg); assert.deepStrictEqual(pg.errors, [], 'no page errors'); }
    finally { await pg.close(); }
  }
  const clickEl = async (pg, sel) => { const r = await pg.eval("(()=>{const e=document.querySelector(" + JSON.stringify(sel) + ");if(!e)return null;e.scrollIntoView({block:'nearest'});const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()"); assert.ok(r, 'nothing to click: ' + sel); await pg.click(r[0], r[1]); };
  try {
    await t('office: Results view: year chips, tiles = the maths, bars best to worst in green / red, tap for labor / material / codes, filters, Group by, Still open; kept after a reload', async () => {
      for (const w of [1440, 390]) await withApp(w, MOCK0, async pg => {
        await pg.eval(SEEDJR + "localStorage.removeItem('acv.jrYear');lsSet('acv.jobsView','app');homeGo('jobs')"); await pg.wait("!!document.querySelector('.pgrow [data-jhv=results]')");
        await clickEl(pg, '.pgrow [data-jhv=results]'); await pg.wait("lsGet('acv.jobsView')==='results'&&!!document.querySelector('.jr .jrrow')");
        const s = await pg.eval("(()=>({yrs:[...document.querySelectorAll('[data-jry]')].map(b=>b.dataset.jry+(b.classList.contains('on')?'*':'')),rows:[...document.querySelectorAll('.jrhd')].map(b=>b.dataset.jrj),tiles:[...document.querySelectorAll('.jrtv')].map(e=>e.textContent),bars:[...document.querySelectorAll('.jrbar i')].map(i=>i.className),open:document.querySelector('.jrop')&&document.querySelector('.jrop').textContent,sub:document.querySelector('.jrsub').textContent,ov:getComputedStyle(document.body).overflowX,wide:document.documentElement.scrollWidth<=innerWidth+1}))()");
        assert.deepStrictEqual(s.yrs, ['2024', '2025*', 'all'], 'newest finished year picked; open year has no chip');
        assert.deepStrictEqual(s.rows, ['901', '902'], 'best to worst, 2025 only');
        assert.deepStrictEqual(s.tiles, ['$120K', '5%', '20%', '-15%'], 'contract, profit %, bid %, after 20% overhead');
        assert.deepStrictEqual(s.bars, ['jrg', 'jrr'], 'made money green, lost money red');
        assert.ok(/Spent 66.7% of budget/.test(s.open) && /Billed 25%/.test(s.open), 'Still open: ' + s.open);
        assert.ok(/Labor \+31% vs bid/.test(s.sub) && /1 lost money/.test(s.sub), s.sub);
        assert.ok(s.wide, 'no sideways scroll at ' + w);
        await clickEl(pg, '[data-jrj="901"]'); await pg.wait("!!document.querySelector('.jrrow.open .jrdet')");
        const d = await pg.eval("(()=>{const t=document.querySelector('.jrdet .jrtab');return [...t.querySelectorAll('tr')].slice(1,3).map(r=>[...r.children].map(c=>c.textContent+(c.className?'('+c.className+')':'')).join('|'))})()");
        assert.deepStrictEqual(d, ['Labor|$40,000|$50,000|$10,000(jrr)|+25%(jrr)', 'Material|$30,000|$27,000|-$3,000(jrg)|-10%(jrg)'], 'over = red, under = green');
        assert.ok(await pg.eval("document.querySelector('.jrcodes').textContent.includes('112 Framing labor')"), 'cost codes listed');
        await clickEl(pg, '[data-jry=all]'); await pg.wait("document.querySelectorAll('.jrhd').length===3");
        assert.strictEqual(await pg.eval("document.querySelectorAll('.jrtv')[3].textContent"), '-4.7%', 'All years: each year\'s own rate');
        await pg.eval("{const s=document.querySelector('#jrType');s.value='School';s.onchange()}"); await pg.wait("document.querySelectorAll('.jrhd').length===2");
        await pg.eval("{const s=document.querySelector('#jrType');s.value='';s.onchange();const g=document.querySelector('#jrGroup');g.value='gc';g.onchange()}"); await pg.wait("!!document.querySelector('.jrgrp')");
        assert.strictEqual(await pg.eval("document.querySelectorAll('.jrgrp tr').length"), 4, 'header + 3 GC groups');
        await pg.eval("lsSet('acv.jrGroup',null)");
        assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('[data-jrw]')].map(b=>b.textContent+(b.classList.contains('on')?'*':''))"), ['All*', 'Lee', 'Pat', 'No name'], 'person chips, All by default');
        await clickEl(pg, '[data-jrw="Pat"]'); await pg.wait("document.querySelectorAll('.jrhd').length===1&&lsGet('acv.jrWho')==='Pat'");
        assert.strictEqual(await pg.eval("document.querySelectorAll('.jrtv')[0].textContent"), '$100K', 'tiles follow the person');
        assert.strictEqual(await pg.eval("document.querySelectorAll('.jrop').length"), 1, 'Pat still has the open job');
        await clickEl(pg, '[data-jrw="Lee"]'); await pg.wait("document.querySelectorAll('.jrhd').length===1&&document.querySelectorAll('.jrop').length===0");
        await clickEl(pg, '[data-jrw="@none"]'); await pg.wait("document.querySelector('.jrhd').dataset.jrj==='903'");
        await clickEl(pg, '[data-jrw=""]'); await clickEl(pg, '[data-jrby=bid]'); await pg.wait("lsGet('acv.jrBy')==='bid'&&!!document.querySelector('[data-jrby=bid].on')");
        assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('[data-jrw]')].map(b=>b.textContent)"), ['All', 'Pat', 'No name'], 'Bid by: 902 was bid by Pat');
        await clickEl(pg, '[data-jrw="Pat"]'); await pg.wait("document.querySelectorAll('.jrhd').length===2");
        await clickEl(pg, '[data-jrby=ran]'); await pg.wait("!lsGet('acv.jrBy')&&document.querySelectorAll('.jrhd').length===1");
        await clickEl(pg, '[data-jrw="@none"]'); await pg.wait("document.querySelector('.jrhd').dataset.jrj==='903'");
        await pg.eval('location.reload()'); await pg.sleep(300); await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
        await pg.eval(SEEDJR + "jrLoad(true);homeGo('jobs')"); await pg.wait("!!document.querySelector('.jr .jrrow')&&!!document.querySelector('.pgrow [data-jhv=results].on')");
        assert.ok(await pg.eval("document.querySelector('[data-jrw=\"@none\"]').classList.contains('on')"), 'person pick kept after a reload');
        await clickEl(pg, '[data-jrw=""]'); await pg.wait("document.querySelectorAll('.jrhd').length===3&&!lsGet('acv.jrWho')");
        await clickEl(pg, '.pgrow [data-jhv=app]'); await pg.wait("lsGet('acv.jobsView')==='app'&&!document.querySelector('.jr')");
      });
    });
    await t('office: Overhead rates: open, a bad % is refused, Save writes job_overhead and the After overhead tile follows', async () => {
      await withApp(1280, MOCK0, async pg => {
        await pg.eval(SEEDJR + "lsSet('acv.jrYear','2025');lsSet('acv.jobsView','results');S.jr=null;homeGo('jobs')"); await pg.wait("!!document.querySelector('.jr .jrrow')&&!!document.querySelector('#jrOhEd')");
        assert.strictEqual(await pg.eval("document.querySelectorAll('.jrtv')[3].textContent"), '-15%');
        await clickEl(pg, '#jrOhEd'); await pg.wait("!!document.querySelector('[data-jroh=\"2025\"]')");
        assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('[data-jroh]')].map(i=>i.dataset.jroh+'='+i.value)"), ['2024=10', '2025=20', '2026='], 'every year, open year blank');
        await pg.eval("document.querySelector('[data-jroh=\"2025\"]').value='150'"); await clickEl(pg, '#jrOhSave');
        await pg.wait("/0 to 99.9/.test(document.querySelector('#jrOhMsg').textContent)");
        await pg.eval("document.querySelector('[data-jroh=\"2025\"]').value='10'"); await clickEl(pg, '#jrOhSave');
        await pg.wait("!document.querySelector('.jroh')&&document.querySelectorAll('.jrtv')[3].textContent==='-5%'");
        assert.ok(await pg.eval("window.__calls.includes('job_overhead:upsert')&&window.__db.job_overhead.some(r=>r.year===2025&&r.rate===0.1)"), 'saved to job_overhead');
      });
    });
    await t('office: PM / Estimator pick list on a job: office names, Save writes job_results.pm, Not set clears it, the row label follows', async () => {
      await withApp(1280, MOCK0, async pg => {
        await pg.eval(SEEDJR + "lsSet('acv.jrYear','2024');lsSet('acv.jobsView','results');S.jr=null;homeGo('jobs')"); await pg.wait("!!document.querySelector('[data-jrj=\"903\"]')");
        await clickEl(pg, '[data-jrj="903"]'); await pg.wait("!!document.querySelector('[data-jrpm=\"903\"]')");
        const opts = await pg.eval("[...document.querySelector('[data-jrpm=\"903\"]').options].map(o=>o.value)");
        const names = await pg.eval("[...new Set((S.office||[]).map(o=>o.name).filter(Boolean))].sort()");
        assert.deepStrictEqual(opts, [''].concat(names), 'Not set + office names'); assert.ok(names.length > 0);
        await pg.eval("{const s=document.querySelector('[data-jrpm=\"903\"]');s.value=" + JSON.stringify(names[0]) + ";s.onchange()}");
        await pg.wait("window.__db.job_results.find(r=>r.job_no==='903').pm===" + JSON.stringify(names[0]) + "&&document.querySelector('[data-jrj=\"903\"] .jrwho').textContent.includes(" + JSON.stringify(names[0]) + ")");
        await pg.eval("{const s=document.querySelector('[data-jrpm=\"903\"]');s.value='';s.onchange()}");
        await pg.wait("window.__db.job_results.find(r=>r.job_no==='903').pm===null&&!document.querySelector('[data-jrj=\"903\"] .jrwho')");
        assert.strictEqual(await pg.eval("document.querySelector('[data-jrpm=\"903\"][data-jrf=est] option').textContent"), 'Same as PM');
        await pg.eval("{const s=document.querySelector('[data-jrpm=\"903\"][data-jrf=est]');s.value=" + JSON.stringify(names[0]) + ";s.onchange()}");
        await pg.wait("window.__db.job_results.find(r=>r.job_no==='903').est===" + JSON.stringify(names[0]) + "&&document.querySelector('[data-jrj=\"903\"] .jrwho').textContent.includes(" + JSON.stringify(names[0]) + ")");
      });
    });
    await t('office: "Ken VanSickle" (loaded) and "Ken" (picked) are one person: one Ken chip with both jobs, pick list shows Ken', async () => {
      await withApp(1280, MOCK0, async pg => {
        const rows = [{ job_no: '911', name: 'TEST A', status: 'done', year: 2025, pm: 'Ken VanSickle', contract: 1000, cost: 900 }, { job_no: '912', name: 'TEST B', status: 'done', year: 2025, pm: 'Ken', contract: 1000, cost: 800 },
          { job_no: '913', name: 'TEST C', status: 'done', year: 2025, pm: 'Josh Carlson', est: 'ken vansickle', contract: 1000, cost: 950 }];
        await pg.eval("window.__db.job_results=" + JSON.stringify(rows) + ";lsSet('acv.jrYear','2025');lsSet('acv.jrWho',null);lsSet('acv.jrBy',null);lsSet('acv.jobsView','results');S.jr=null;homeGo('jobs')");
        await pg.wait("document.querySelectorAll('.jrhd').length===3");
        assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('[data-jrw]')].map(b=>b.dataset.jrw+'='+b.textContent)"), ['=All', 'Josh Carlson=Josh', 'Ken VanSickle=Ken']);
        await clickEl(pg, '[data-jrw="Ken VanSickle"]'); await pg.wait("document.querySelectorAll('.jrhd').length===2");
        await clickEl(pg, '[data-jrby=bid]'); await pg.wait("document.querySelectorAll('.jrhd').length===3", 5000);
        await clickEl(pg, '[data-jrj="911"]'); await pg.wait("!!document.querySelector('[data-jrpm=\"911\"]')");
        assert.strictEqual(await pg.eval("document.querySelector('[data-jrpm=\"911\"]').value"), 'Ken VanSickle', 'full name in the pick list');
        assert.strictEqual(await pg.eval("[...document.querySelector('[data-jrpm=\"911\"]').options].filter(o=>/^ken/i.test(o.value)).length"), 1, 'no second Ken in the list');
        await pg.eval("lsSet('acv.jrWho',null);lsSet('acv.jrBy',null)");
      });
    });
    await t('office: table not set up yet -> one-time setup message, no error', async () => {
      const mock = MOCK0.replace("const t=db[table]=db[table]||[];", "if(table==='job_results')return {data:null,error:{code:'PGRST205',message:'Could not find the table public.job_results in the schema cache'}};const t=db[table]=db[table]||[];");
      assert.notStrictEqual(mock, MOCK0);
      await withApp(1280, mock, async pg => {
        await pg.eval("lsSet('acv.jobsView','results');homeGo('jobs')"); await pg.wait("!!document.querySelector('.empty')&&/one-time setup/.test(document.querySelector('main').textContent)");
      });
    });
    await t('phone 390: summary card instead of tiles, years and names on one swipe row each (picked chip in view), filters behind one button, no sideways scroll', async () => {
      await withApp(390, MOCK0, async pg => {
        await pg.eval(SEEDJR + "lsSet('acv.jrYear','all');lsSet('acv.jrWho',null);lsSet('acv.jrBy',null);lsSet('acv.jobsView','results');S.jr=null;S.jrFltOpen=false;homeGo('jobs')");
        await pg.wait("document.querySelectorAll('.jrhd').length===3");
        const s = await pg.eval("(()=>{const v=e=>{const x=document.querySelector(e);return !!x&&getComputedStyle(x).display!=='none'&&x.getBoundingClientRect().height>0};const h=e=>Math.round(document.querySelector(e).getBoundingClientRect().height);" +
          "const on=document.querySelector('.jryr .chip.on').getBoundingClientRect(),yr=document.querySelector('.jryr').getBoundingClientRect();" +
          "return {hero:v('.jrhero'),tiles:v('.jrtiles'),sels:v('.jrsels'),fb:v('#jrFb'),yrH:h('.jryr'),whoH:h('.jrwhoc'),onIn:on.left>=yr.left-1&&on.right<=yr.right+1,hv:document.querySelector('.jrhv').textContent,sw:document.documentElement.scrollWidth}})()");
        assert.ok(s.hero && !s.tiles && !s.sels && s.fb, JSON.stringify(s));
        assert.ok(s.yrH < 44 && s.whoH < 44, 'one row each: ' + JSON.stringify(s)); assert.ok(s.onIn, 'All years chip scrolled into view');
        assert.ok(/%$/.test(s.hv), s.hv);
        assert.ok(s.sw <= 390, 'no sideways scroll ' + s.sw);
        await clickEl(pg, '#jrFb'); await pg.wait("getComputedStyle(document.querySelector('.jrsels')).display!=='none'");
        const ov = await pg.eval("(()=>{const a=document.querySelector('#jrGc').getBoundingClientRect(),b=document.querySelector('#jrOhEd').getBoundingClientRect();return a.bottom<=b.top||b.bottom<=a.top||a.right<=b.left||b.right<=a.left})()");
        assert.ok(ov, 'Overhead rates button does not cover the GC filter');
      });
      await withApp(1280, MOCK0, async pg => {
        await pg.eval(SEEDJR + "lsSet('acv.jobsView','results');S.jr=null;homeGo('jobs')"); await pg.wait("!!document.querySelector('.jr .jrrow')");
        assert.ok(await pg.eval("getComputedStyle(document.querySelector('.jrhero')).display==='none'&&getComputedStyle(document.querySelector('.jrtiles')).display!=='none'&&getComputedStyle(document.querySelector('#jrFb')).display==='none'&&getComputedStyle(document.querySelector('.jrsels')).display!=='none'"), 'desktop keeps tiles and filters');
      });
    });
    await t('foreman: no Results switch and the view falls back even if it was remembered', async () => {
      const mock = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('is_anonymous:false}', 'is_anonymous:false,user_metadata:{pw_set:true}}').replace('members:[]', "members:[{job_id:'j331',user_id:'u-office',role:'editor',name:'Ken'}]");
      await withApp(1280, mock, async pg => {
        await pg.eval(SEEDJR + "lsSet('acv.jobsView','results');render()"); await pg.sleep(400);
        assert.ok(await pg.eval("!S.isAdmin&&jhView()!=='results'&&!document.querySelector('[data-jhv=results]')&&!document.querySelector('.jr')&&jrHtml()===''"), 'foreman sees no Results');
        assert.ok(!(await pg.eval("document.body.textContent")).includes('TEST SCHOOL'));
      });
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

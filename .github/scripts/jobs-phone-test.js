// Jobs page (office, Operations › Jobs) on a phone: the title is centered, My jobs / All jobs + Active / Needs attention / Done sit on ONE row
// (scrolls sideways when it can't fit, e.g. Spanish), and the buttons sit on one tight full-width row with App | Board at its right end.
// Wide screens keep the old one-line page row. Foremen / view-only crew keep their own home (no Jobs page row).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const oneRow = a => a.length && Math.max(...a) - Math.min(...a) <= 4;
const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
(async () => {
  await t('source: both chip groups wrapped in .jhchips; phone rules scoped to the Jobs page row', async () => {
    assert.ok(/const chips='<div class="jhchips"><div class="chips">/.test(html), 'chips wrapper');
    assert.ok(/\.pgrow \.jhchips\{display:contents\}/.test(html), 'no box on wide screens');
    assert.ok(/@media \(max-width:699px\)\{\.pgrow\[data-pgrow=jobs\]/.test(html), 'phone rules only for the Jobs page');
  });
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); console.log(n + ' tests passed'); return; }
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const READY = "S.view==='jobs'&&!!S.dash&&!!S.jh&&!!document.querySelector('.pgrow[data-pgrow=jobs]')";
  const M = `(()=>{const r=s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height}};
    const c=document.querySelector('.pgrow .jhchips');const pt=document.querySelector('.pgrow .prt');
    return {vw:innerWidth,sw:document.documentElement.scrollWidth,row:r('.pgrow'),prt:r('.pgrow .prt'),ta:getComputedStyle(pt).textAlign,a:r('.pgrow .prl .chips'),f:r('.pgrow .chips.jhf'),
      prr:r('.pgrow .prr'),nj:r('.pgrow #newJob'),vwb:r('.pgrow .jhvw'),cs:c.scrollWidth,cc:c.clientWidth,ox:getComputedStyle(c).overflowX,chipTops:[...document.querySelectorAll('.pgrow .chip')].map(e=>Math.round(e.getBoundingClientRect().top)),
      btnTops:[...document.querySelectorAll('.pgrow .prr button')].filter(e=>e.offsetParent).map(e=>Math.round(e.getBoundingClientRect().top))}})()`;
  async function at(w, pre, fn) {
    const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK, init: BASE_INIT + (pre || '') + SEED });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove());lsSet('crewplans.jobView','all');homeGo('jobs')");
      await pg.wait(READY, 15000); await fn(pg); assert.deepStrictEqual(pg.errors, [], 'no page errors');
    } finally { await pg.close(); }
  }
  try {
    await t('phones 360 / 390: title centered, all 5 chips on one row (scrolls if the font is too wide), buttons on one row below, App | Board right end, nothing wider than the screen', async () => {
      for (const w of [360, 390]) await at(w, '', async pg => {
        const m = await pg.eval(M);
        assert.strictEqual(m.sw, w, w + ': page not wider than the screen');
        assert.strictEqual(m.ta, 'center', w + ': title centered');
        assert.ok(oneRow(m.chipTops), w + ': chips on one row ' + m.chipTops);
        // fit depends on the phone's font (fits at 360 with Inter / phone fonts; CI's wide DejaVu font needs a little scroll), so check the row scrolls instead of wrapping
        assert.strictEqual(m.ox, 'auto', w + ': chip row scrolls sideways when it cannot fit');
        console.log('  ' + w + ' px: chips ' + m.cs + ' of ' + m.cc + ' px' + (m.cs <= m.cc + 1 ? ' (fit)' : ' (scrolls)'));
        assert.ok(m.a.b <= m.prr.t, w + ': buttons below the chips');
        assert.ok(oneRow(m.btnTops), w + ': buttons on one row ' + m.btnTops);
        assert.ok(m.prr.l < 20 && m.prr.r > w - 20, w + ': button row is full width');
        assert.ok(Math.abs(m.vwb.r - m.prr.r) < 1, w + ': App | Board at the right end');
        assert.ok(m.row.h <= 130, w + ': page row is shorter than before (' + m.row.h + ')');
        if (w === 390) await pg.shotV('/tmp/jobs-phone-390.png');
      });
    });
    await t('phone in Spanish: chips stay on one row and scroll sideways instead of wrapping or widening the page', async () => {
      await at(360, "localStorage.setItem('acv.lang','es');", async pg => {
        
        const m = await pg.eval(M);
        assert.ok(await pg.eval("/Todos los trabajos/.test(document.querySelector('.pgrow').textContent)"), 'Spanish labels shown');
        assert.strictEqual(m.sw, 360, 'page not wider than the screen');
        assert.ok(oneRow(m.chipTops), 'chips on one row');
        assert.ok(m.cs > m.cc, 'longer Spanish chips scroll inside their row');
      });
    });
    await t('Board view on a phone: same tidy rows (Print / Excel stay on the button row)', async () => {
      await at(390, "localStorage.setItem('acv.jobsView','board');", async pg => {
        await pg.eval("document.querySelector('[data-jhv=board]')&&document.querySelector('[data-jhv=board]').click()");
        await pg.wait("!!document.querySelector('#jbXlsx')");
        const m = await pg.eval(M);
        assert.strictEqual(m.sw, 390); assert.ok(oneRow(m.btnTops), 'buttons on one row ' + m.btnTops);
      });
    });
    await t('wide screen 1440: page row unchanged, one line, title left, chips left of the buttons', async () => {
      await at(1440, '', async pg => {
        const m = await pg.eval(M);
        assert.ok(m.row.h < 70, 'one line'); assert.ok(oneRow(m.chipTops.concat(m.btnTops)), 'chips and buttons on one line');
        assert.ok(m.prt.l < m.a.l && m.f.r < m.prr.l, 'title, chips, then buttons');
      });
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

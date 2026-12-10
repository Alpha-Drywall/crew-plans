// Bid list page row (office, Estimating › Bid list) on a phone: title centered, My bids / All bids on one centered row,
// then ONE tight button row: + New bid (fills the row), Select, ⋯ More. ≡ Compact, ↻ Refresh and ⤓ Tracker .xlsx move into ⋯ More
// (each item clicks the hidden button). Computers keep the full one-line row with no ⋯.
// SHOT=/dir saves screenshots (APP=path loads another index.html, e.g. main's, for a "before" picture).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const html = fs.readFileSync(process.env.APP || 'index.html', 'utf8');
const SHOT = process.env.SHOT || '';
let n = 0; const oneRow = a => a.length && Math.max(...a) - Math.min(...a) <= 4;
const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
(async () => {
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); console.log(n + ' tests passed'); return; }
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const M = `(()=>{const r=e=>{if(typeof e==='string')e=document.querySelector(e);if(!e||!e.offsetParent)return null;const b=e.getBoundingClientRect();return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height}};
    const pt=document.querySelector('.pgrow .prt');
    return {vw:innerWidth,sw:document.documentElement.scrollWidth,row:r('.pgrow'),prt:r(pt),ta:getComputedStyle(pt).textAlign,sc:r('.pgrow .bscope'),prr:r('.pgrow .prr'),
      nb:r('#newBid'),sel:r('#bidSelBtn'),more:r('#bidMore'),trk:r('#trkDl'),ref:r('#listRef'),dens:r('.pgrow .vdens'),
      chipTops:[...document.querySelectorAll('.pgrow .bscope .chip')].map(e=>Math.round(e.getBoundingClientRect().top)),
      btnTops:[...document.querySelectorAll('.pgrow .prr button')].filter(e=>e.offsetParent).map(e=>Math.round(e.getBoundingClientRect().top))}})()`;
  async function at(w, pre, fn) {
    const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK, init: BASE_INIT + (pre || '') + SEED });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove());lsSet('crewplans.bidView','mine');lsSet('crewplans.bidPane','list');homeGo('bids')");
      await pg.wait("!!document.querySelector('.pgrow[data-pgrow=list] #newBid')", 15000); await pg.sleep(200);
      await fn(pg); assert.deepStrictEqual(pg.errors, [], 'no page errors');
    } finally { await pg.close(); }
  }
  try {
    if (process.env.APP) { // picture only (e.g. main's page for "before")
      for (const w of [360, 390]) await at(w, '', async pg => { await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())"); await pg.shotV(SHOT + '/bids-' + w + '.png'); });
      console.log('shots saved'); return;
    }
    await t('phones 360 / 390: title centered, chips one row, then ONE button row: + New bid (fills), Select, ⋯; Compact / ↻ / Tracker hidden', async () => {
      for (const w of [360, 390]) await at(w, '', async pg => {
        const m = await pg.eval(M);
        assert.strictEqual(m.sw, w, w + ': page not wider than the screen');
        assert.strictEqual(m.ta, 'center', w + ': title centered');
        assert.ok(oneRow(m.chipTops), w + ': chips on one row ' + m.chipTops);
        assert.ok(m.sc.b <= m.prr.t, w + ': buttons below the chips');
        assert.ok(oneRow(m.btnTops) && m.btnTops.length === 3, w + ': three buttons on one row ' + m.btnTops);
        assert.ok(m.nb.l < m.sel.l && m.sel.r < m.more.l, w + ': + New bid, Select, ⋯ in that order');
        assert.ok(m.prr.l < 20 && m.prr.r > w - 20, w + ': button row is full width');
        assert.ok(m.nb.w > m.sel.w, w + ': + New bid fills the spare room');
        assert.ok(!m.trk && !m.ref && !m.dens, w + ': Tracker, ↻ and ≡ moved into ⋯');
        assert.ok(m.row.h <= 140, w + ': page row is short (' + m.row.h + ')');
        if (SHOT) await pg.shotV(SHOT + '/bids-' + w + '.png');
      });
    });
    await t('⋯ More: Compact list, Tracker .xlsx and Refresh do what the hidden buttons do', async () => {
      await at(390, '', async pg => {
        await pg.eval("window.__trk=0;trkDownload=()=>{window.__trk++};document.querySelector('#bidMore').click()");
        assert.ok(await pg.eval("!!document.querySelector('.mwrap [data-a=dens]')&&!!document.querySelector('.mwrap [data-a=trk]')&&!!document.querySelector('.mwrap [data-a=ref]')"), 'menu has the three items');
        if (SHOT) await pg.shotV(SHOT + '/bids-more-390.png');
        const d0 = await pg.eval("densOn('home')");
        await pg.eval("document.querySelector('.mwrap [data-a=dens]').click()"); await pg.sleep(150);
        assert.strictEqual(await pg.eval("densOn('home')"), !d0, 'Compact switched');
        assert.ok(await pg.eval("!document.querySelector('.mwrap')"), 'menu closed');
        await pg.eval("document.querySelector('#bidMore').click()"); await pg.eval("document.querySelector('.mwrap [data-a=trk]').click()");
        assert.strictEqual(await pg.eval('window.__trk'), 1, 'Tracker download ran');
        await pg.eval("window.__ref=0;const b=document.querySelector('#listRef');b.onclick=()=>{window.__ref++};document.querySelector('#bidMore').click();document.querySelector('.mwrap [data-a=ref]').click()");
        assert.strictEqual(await pg.eval('window.__ref'), 1, 'Refresh ran');
      });
    });
    await t('phone in Spanish: page not wider than the screen, buttons still one row', async () => {
      await at(360, "localStorage.setItem('acv.lang','es');", async pg => {
        const m = await pg.eval(M);
        assert.strictEqual(m.sw, 360); assert.ok(oneRow(m.chipTops), 'chips one row'); assert.ok(oneRow(m.btnTops), 'buttons one row ' + m.btnTops);
      });
    });
    await t('computer 1440: one line as before, ⋯ hidden, Compact / ↻ / Tracker shown', async () => {
      await at(1440, '', async pg => {
        const m = await pg.eval(M);
        assert.ok(m.row.h < 70, 'one line'); assert.ok(!m.more, 'no ⋯'); assert.ok(m.trk && m.ref && m.dens, 'buttons shown');
        assert.ok(m.sel.l < m.nb.l, 'Select before + New bid like before');
        if (SHOT) await pg.shotV(SHOT + '/bids-1440.png');
      });
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

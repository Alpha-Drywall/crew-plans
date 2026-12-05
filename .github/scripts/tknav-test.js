// Tests the takeoff ribbon's Navigate group (Ken, Dec 5, like PlanSwift's Navigate): Back / Forward step through the sheets you looked at,
// each sheet comes back at the zoom you left it, Alt+Left / Alt+Right do the same, and the buttons are greyed out when there is nowhere to go.
// Also checks the View group is now Zoom / Pan with Move in it. SHOTS=<dir> saves a screenshot.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222', SHOTS = process.env.SHOTS;
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
(async () => {
  const B = await launch();
  try {
    const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
      await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
      await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
      await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000);
      await pg.sleep(800); await pg.eval(CLEAN);
      const st = () => pg.eval("({id:TKV.id,s:Math.round(TKV.t.s*1000),nb:document.querySelector('#tkRb [data-rb=nb]').disabled,nf:document.querySelector('#tkRb [data-rb=nf]').disabled})");
      const ready = "!!document.querySelector('#tkv')&&TKV&&TKV.W>0";
      const g = await pg.eval(`(()=>{const gs=[...document.querySelectorAll('#tkRb .rbG')].map(x=>x.querySelector('.rbGn').textContent);const z=[...document.querySelectorAll('#tkRb .rbG')].find(x=>x.querySelector('.rbGn').textContent==='Zoom / Pan');
        return {gs,nav:[...document.querySelectorAll('#tkRb .rbG')][1].querySelectorAll('[data-rb]').length,zMove:!!(z&&z.querySelector('[data-rp="[data-tm=pan]"]'))}})()`);
      assert.deepStrictEqual(g.gs.slice(0, 2), ['File', 'Navigate'], 'Navigate sits right after File: ' + g.gs);
      assert.strictEqual(g.nav, 2, 'Navigate has Back and Forward'); assert.ok(g.zMove, 'Move is in Zoom / Pan'); assert.ok(!g.gs.includes('View'));
      ok('ribbon: File, then Navigate (Back, Forward); View is now Zoom / Pan with Move in it');
      const ids = await pg.eval('tkSheets().map(s=>s.id)'); assert.ok(ids.length >= 2, 'the seed bid has two sheets');
      let a = await st(); assert.deepStrictEqual([a.nb, a.nf], [true, true], 'nothing to go back or forward to when the takeoff opens');
      const s1 = a.id;
      await pg.eval('tkvZoomAt(700,500,1.25)'); await pg.sleep(100); const z1 = (await st()).s;
      await pg.eval("document.querySelector('#tkNext').click()"); await pg.wait(ready + "&&TKV.id!==" + JSON.stringify(s1), 8000); await pg.sleep(400);
      a = await st(); const s2 = a.id; assert.notStrictEqual(s2, s1); assert.deepStrictEqual([a.nb, a.nf], [false, true], 'after turning to another sheet, Back is on');
      ok('turning to another sheet turns Back on (Forward stays off)');
      await pg.eval("document.querySelector('#tkRb [data-rb=nb]').click()"); await pg.wait(ready + "&&TKV.id===" + JSON.stringify(s1), 8000); await pg.sleep(400);
      a = await st(); assert.deepStrictEqual([a.id, a.nb, a.nf], [s1, true, false], 'Back returns to the first sheet; Forward is on'); assert.strictEqual(a.s, z1, 'it comes back at the zoom you left it');
      ok('Back returns to the sheet before, at the zoom you left it; Forward turns on');
      if (SHOTS) await pg.shotV(path.join(SHOTS, 'navigate-1440.png'));
      await pg.eval("document.querySelector('#tkRb [data-rb=nf]').click()"); await pg.wait(ready + "&&TKV.id===" + JSON.stringify(s2), 8000); await pg.sleep(400);
      a = await st(); assert.deepStrictEqual([a.id, a.nb, a.nf], [s2, false, true], 'Forward goes again');
      await pg.eval("window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',altKey:true,bubbles:true}))"); await pg.wait(ready + "&&TKV.id===" + JSON.stringify(s1), 8000); await pg.sleep(400);
      await pg.eval("window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',altKey:true,bubbles:true}))"); await pg.wait(ready + "&&TKV.id===" + JSON.stringify(s2), 8000); await pg.sleep(400);
      ok('Forward goes again; Alt+Left / Alt+Right do Back / Forward');
      await pg.eval("document.querySelector('#tkRb [data-rb=nb]').click()"); await pg.wait(ready + "&&TKV.id===" + JSON.stringify(s1), 8000); await pg.sleep(400);
      await pg.eval("document.querySelector('#tkNext').click()"); await pg.wait(ready + "&&TKV.id!==" + JSON.stringify(s1), 8000); await pg.sleep(400);
      a = await st(); assert.deepStrictEqual([a.nb, a.nf], [false, true], 'going to a sheet yourself clears Forward, like a web browser');
      ok('going to a sheet yourself after Back clears Forward, like a web browser');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

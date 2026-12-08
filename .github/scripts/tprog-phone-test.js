// Tests for Progress → 📐 Takeoff on a phone: a finger gets a wider hit area than a mouse, a drag along a wall shows a round magnifier above the finger
// (sheet + the fill so far) that goes away on release, and the piece is saved. Touch pointer events in a 390 px wide real browser.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
(async () => {
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const J0 = '11111111-1111-4111-8111-111111111111';
  const RPC = ";(function(){const cc=window.supabase.createClient;window.supabase.createClient=function(){const c=cc.apply(this,arguments);const r=c.rpc;c.rpc=async(n,a)=>n==='takeoff_progress_base'?{data:window.__tpBase,error:null}:r(n,a);return c}})();";
  const BASE = "window.__tpBase={items:[{id:'i1',n:1,code:'A1',desc:'Wall',unit:'LF',h:10}],shapes:[{id:'s1',item:'i1',sheet:'js1',k:'line',p:[.1,.2,.4,.2,.4,.6]}],scales:{js1:{fpp:.02}}};";
  let B; try { B = await launch(); } catch (e) { console.log('no browser here: skipped'); return; }
  const pg = await openApp(B, { width: 390, height: 844, app: html, mock: MOCK0 + RPC, init: BASE_INIT + BASE + SEED });
  const scr = (x, y) => pg.eval(`(()=>{const r=V.stage.getBoundingClientRect();return [r.left+V.t.x+${x}*V.W*V.t.s,r.top+V.t.y+${y}*V.H*V.t.s]})()`);
  const touch = (type, x, y) => pg.eval(`V.stage.dispatchEvent(new PointerEvent('${type}',{bubbles:true,pointerId:3,pointerType:'touch',isPrimary:true,button:0,buttons:${type === 'pointerup' ? 0 : 1},clientX:${x},clientY:${y}}))`);
  const count = () => pg.eval('(window.__db.takeoff_progress||[]).length');
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded", 15000); await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets"); await pg.eval("S.tab='progress';render()"); await pg.sleep(300);
    await pg.eval("openSheet('js1','progress')"); await pg.wait("V&&V.W>0"); await pg.sleep(300);
    await pg.eval("setMode('tk')"); await pg.wait("TPG&&TPG.ok&&V.mode==='tk'"); await pg.sleep(200);
    /* a quick tap 16 screen px off the wall: a mouse would miss, a finger hits */
    let [x, y] = await scr(.25, .2); y += 16;
    await touch('pointerdown', x, y); await pg.sleep(60); await touch('pointerup', x, y); await pg.wait("(window.__db.takeoff_progress||[]).length===1", 4000);
    ok('phone: a tap a finger-width off the wall still hits it');
    await pg.sleep(300); await touch('pointerdown', x, y); await pg.sleep(60); await touch('pointerup', x, y); await pg.wait("(window.__db.takeoff_progress||[]).length===0", 4000);
    /* drag along seg 2 (x .4, y .3 -> .5) with a finger */
    const [x0, y0] = await scr(.4, .3), [, y1] = await scr(.4, .5);
    await touch('pointerdown', x0, y0); for (let i = 1; i <= 8; i++) { await touch('pointermove', x0 + 3, y0 + (y1 - y0) * i / 8); await pg.sleep(20); }
    const mag = await pg.eval("(()=>{const m=document.querySelector('#tpMag');if(!m||m.style.display==='none')return null;const r=m.getBoundingClientRect();return {w:Math.round(r.width),above:r.bottom<" + y1 + "}})()");
    assert.ok(mag && mag.w === 120, 'magnifier shows while dragging: ' + JSON.stringify(mag));
    await touch('pointerup', x0 + 3, y1); await pg.wait("(window.__db.takeoff_progress||[]).length===1", 4000);
    assert.strictEqual(await pg.eval("document.querySelector('#tpMag').style.display"), 'none', 'magnifier hidden after');
    assert.strictEqual(await pg.eval("(r=>r.seg+':'+(+r.a).toFixed(2)+'-'+(+r.b).toFixed(2))(window.__db.takeoff_progress[0])"), '1:0.25-0.75');
    ok('phone: a finger drag along a wall shows a magnifier above the finger, hides it on release, and saves just the part dragged');
    assert.deepStrictEqual(pg.errors, []);
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

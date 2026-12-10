// 📐 Takeoff progress colors (Ken, Dec 8): not-done walls are thin faded lines in the item's own takeoff color (Plain lines: one gray);
// in Takeoff mode only the picked stage shows (Josh, Dec 10); All stages shows every stage (picked stage bolder); locked (earlier period) pieces look like done ones (Ken, Dec 10).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
(async () => {
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const J0 = '11111111-1111-4111-8111-111111111111';
  const RPC = ";(function(){const cc=window.supabase.createClient;window.supabase.createClient=function(){const c=cc.apply(this,arguments);const r=c.rpc;c.rpc=async(n,a)=>n==='takeoff_progress_base'?{data:window.__tpBase,error:null}:r(n,a);return c}})();";
  const BASE = "window.__tpBase={items:[{id:'i1',n:1,code:'A1',desc:'Wall',unit:'LF',h:10,color:'#e11d48'},{id:'i2',n:2,code:'B2',desc:'Wall 2',unit:'LF',h:10,color:'#0ea5e9'}],shapes:[{id:'s1',item:'i1',sheet:'js1',k:'line',p:[.1,.2,.4,.2,.4,.6]},{id:'s2',item:'i2',sheet:'js1',k:'line',p:[.1,.7,.6,.7]}],scales:{js1:{fpp:.02}}};";
  let B; try { B = await launch(); } catch (e) { console.log('no browser here: skipped'); return; }
  const pg = await openApp(B, { width: 1280, height: 900, app: html, mock: MOCK + RPC, init: BASE_INIT + BASE + SEED + "localStorage.removeItem('acv.tpPlain');localStorage.removeItem('acv.tpAllSt');" });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded", 15000); await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets"); await pg.eval("S.tab='progress';render()"); await pg.sleep(300);
    await pg.eval("openSheet('js1','progress')"); await pg.wait("V&&V.W>0"); await pg.eval("setMode('tk')"); await pg.wait("TPG&&TPG.ok&&V.mode==='tk'"); await pg.sleep(200);
    const strokes = () => pg.eval("[...new Set([...document.querySelectorAll('#tpG line')].filter(l=>!l.closest('pattern')).map(l=>l.getAttribute('stroke')))].sort().join()");
    assert.strictEqual(await strokes(), '#1f2937'); ok('walls still to do: red stripes with a thin dark line, no takeoff color over them (Ken, Dec 10)');
    await pg.eval("V.tpAll=true;S.hidden.add(V.phase);drawMarks()"); await pg.sleep(100);
    assert.strictEqual(await strokes(), '#0ea5e9,#e11d48'); ok('with the stage hidden (no stripes), walls show in their item\'s takeoff color');
    assert.ok(await pg.eval("getComputedStyle(document.querySelector('#tpOpts')).display!=='none'")); 
    await pg.eval("document.querySelector('#tpPlain').click()"); await pg.sleep(100);
    assert.strictEqual(await strokes(), '#334155'); ok('Plain lines: one gray for every not-done wall');
    await pg.eval("document.querySelector('#tpPlain').click()");await pg.eval("V.tpAll=false;S.hidden.delete(V.phase);drawMarks()");
    const ph = await pg.eval("PHASES.slice(0,2).map(p=>p.k)");
    await pg.eval(`(()=>{const R=(seg,stage,period)=>({id:uuid(),job_id:S.job.id,sheet_id:'js1',shape:'s1',seg,stage,a:0,b:1,period:period||null,created_at:new Date().toISOString()});
      V.phase='${ph[0]}';TPG.rows.push(R(0,'${ph[0]}'),R(1,'${ph[1]}'),R(0,'${ph[0]}','2026-12-01|per Pepe'));drawMarks()})()`);
    const cols = () => pg.eval("[...document.querySelectorAll('#tpG > polyline')].map(l=>l.getAttribute('stroke')).filter(c=>c!=='#fff').sort().join()");
    const c0 = await pg.eval('PHASES[0].c'), c1 = await pg.eval('PHASES[1].c');
    let c = await cols(); assert.ok(c.includes(c0) && !c.includes(c1), 'picked stage only by default (Josh, Dec 10): ' + c);
    ok('Takeoff mode shows only the picked stage\'s done work by default');
    await pg.eval("document.querySelector('#tpAllSt').click()"); await pg.sleep(100);
    c = await cols(); assert.ok(c.includes(c0) && c.includes(c1) && !c.includes('#6b7280'), 'all stages, locked in its stage color (Ken, Dec 10): ' + c);
    assert.ok(await pg.eval("document.querySelector('#tpAllSt').getAttribute('aria-pressed')==='true'"));
    const w = await pg.eval("(()=>{const L=[...document.querySelectorAll('#tpG > polyline')];const f=c=>+L.find(l=>l.getAttribute('stroke')===c).getAttribute('stroke-width');return [f(PHASES[0].c),f(PHASES[1].c)]})()");
    assert.ok(w[0] > w[1], 'picked stage bolder: ' + w);
    ok('All stages on: every stage\'s done work, the picked stage bolder; locked in its stage color, not gray');
    await pg.eval("setMode('pan')"); await pg.sleep(100);
    c = await cols(); assert.ok(c.includes(c1), 'Move shows every stage'); assert.ok(await pg.eval("getComputedStyle(document.querySelector('#tpOpts')).display==='none'"));
    ok('on Move every stage shows and the switches hide');
    assert.deepStrictEqual(pg.errors, []);
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

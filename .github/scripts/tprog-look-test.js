// Progress look (Ken, Dec 10): one fixed set of stage colors, all different (old jobs' saved colors replaced; never red or green);
// locked pieces in their stage color, dashed; done bands as wide as the wall at the sheet scale; office Lock progress on the 📐 bar and the Legend.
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
    const pal = await pg.eval("SCOPE_CATALOG.map(c=>c.c.toLowerCase())");
    assert.strictEqual(new Set(pal).size, pal.length, 'no two stage colors alike: ' + pal);
    assert.ok(!pal.some(c => ['#dc2626', '#166534', '#16a34a', '#6b7280'].includes(c)), 'no red / green / done gray');
    const old = await pg.eval("normScope([{k:'tape',c:'#9333ea'},{k:'coat2',c:'#9333ea'},{k:'mud',n:'Mud',c:'#c026d3'}]).map(p=>p.c)");
    const cat = await pg.eval("['tape','coat2'].map(k=>SCOPE_CATALOG.find(c=>c.k===k).c)");
    assert.deepStrictEqual(old.slice(0, 2), cat, 'saved old colors give way to the set');
    assert.notStrictEqual(old[2].toLowerCase(), cat[0].toLowerCase(), 'a custom stage never repeats a used color');
    ok('stage colors: one set, all different, old jobs pick it up, customs never repeat');
    await pg.eval(`(()=>{const R=(seg,period)=>({id:uuid(),job_id:S.job.id,sheet_id:'js1',shape:'s1',seg,stage:PHASES[0].k,a:0,b:1,period:period||null,created_at:new Date().toISOString()});
      V.phase=PHASES[0].k;TPG.rows.push(R(0),R(1,'2026-10-21|per Josh'));drawMarks()})()`);
    const st = await pg.eval("[...document.querySelectorAll('#tpG > polyline')].filter(l=>l.getAttribute('stroke')===PHASES[0].c).map(l=>!!l.getAttribute('stroke-dasharray'))");
    assert.deepStrictEqual(st.sort(), [false, true], 'one solid (done), one dashed (locked), both the stage color: ' + st);
    ok('locked work: its stage color, dashed; done work solid');
    const gw = await pg.eval("+document.querySelector('#tpG g polyline').getAttribute('stroke-width')");
    const want = await pg.eval("(()=>{const sh=S.sheets.find(x=>x.id==='js1');return Math.max(tkItemWidthIn(window.__tpBase.items[0])/12/.02*V.W/sh.w,3/V.t.s)})()");
    assert.ok(Math.abs(gw - want) < .2, 'band = wall thickness at scale: ' + gw + ' vs ' + want);
    ok('the done band is as wide as the wall at the sheet scale (' + gw.toFixed(1) + ' px)');
    const gw2 = await pg.eval(`(()=>{const c=document.createElement('canvas');c.width=1000;c.height=1000;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,1000,1000);g.fillStyle='#000';g.fillRect(95,190,310,20);g.fillRect(390,190,20,415);
      TPINK={sheet:V.id,d:g.getImageData(0,0,1000,1000).data,w:1000,h:1000,dark:{}};drawMarks();return +document.querySelector('#tpG g polyline').getAttribute('stroke-width')})()`);
    assert.ok(gw2 > gw * 1.3, 'black wall: wider than the wall (' + gw2 + ' vs ' + gw + ')');
    assert.ok(!(await pg.eval("tpInkDark(TPINK,window.__tpBase.shapes[1],.01)")), 'a wall over white paper is not black');
    ok('a wall drawn solid black on the print gets a mark a bit wider than the wall');
    assert.ok(await pg.eval("!!document.querySelector('#tpLock')"), 'Lock on the 📐 bar (office)');
    await pg.wait("!!document.querySelector('#prevLg [data-lock]')", 4000);
    ok('office: Lock progress on the 📐 bar and in the Legend');
    assert.deepStrictEqual(pg.errors, []);
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

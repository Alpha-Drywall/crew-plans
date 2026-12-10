// 📐 Takeoff progress, part of an area (Ken, Dec 10: a ceiling is one huge area): ▭ Area part on, drag a box over the done part (starting outside is fine);
// it is trimmed to the area, counted by the share of its SF, overlapping boxes count once, the red to-do stays on the rest; a tap still does the whole area.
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
  const BASE = "window.__tpBase={items:[{id:'i1',n:1,code:'GYP20',desc:'Wall board',unit:'LF',h:10,color:'#e11d48'},{id:'i2',n:2,code:'362S125-20',desc:'Studs',unit:'LF',h:10,color:'#0ea5e9'},{id:'i3',n:3,code:'GYP1',desc:'Lid',unit:'SF',color:'#16a34a'}],"
    + "shapes:[{id:'s1',item:'i1',sheet:'js1',k:'line',p:[.1,.2,.4,.2,.4,.6]},{id:'s2',item:'i2',sheet:'js1',k:'line',p:[.1,.7,.6,.7]},{id:'s3',item:'i3',sheet:'js1',k:'poly',p:[.6,.1,.8,.1,.8,.3,.6,.3]}],scales:{js1:{fpp:.02}}};";
  let B; try { B = await launch(); } catch (e) { console.log('no browser here: skipped'); return; }
  const pg = await openApp(B, { width: 1280, height: 900, app: html, mock: MOCK + RPC, init: BASE_INIT + BASE + SEED + "localStorage.removeItem('acv.tpPlain');" });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded", 15000); await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets"); await pg.eval("S.tab='progress';render()"); await pg.sleep(300);
    await pg.eval("openSheet('js1','progress')"); await pg.wait("V&&V.W>0"); await pg.eval("setMode('tk')"); await pg.wait("TPG&&TPG.ok&&V.mode==='tk'");
    const st = await pg.eval("(()=>{const it=window.__tpBase.items;const b=PHASES.find(p=>tpPert(it[2],p.k)&&tpPert(it[0],p.k)&&!tpPert(it[1],p.k));return b?b.k:null})()");
    assert.ok(st, 'a board stage exists');
    await pg.eval(`V.phase='${st}';drawMarks()`); await pg.sleep(100);
    await pg.eval("document.querySelector('#tpBx').click()"); await pg.sleep(100);
    assert.strictEqual(await pg.eval("!!V.tpBox&&document.querySelector('#tpBx').getAttribute('aria-pressed')"), 'true'); ok('▭ Area part switch turns on');
    const ar = () => pg.eval("tpAreaFrac(TPG.base.shapes.find(s=>s.id==='s3'),TPG.rows.filter(r=>r.shape==='s3'&&r.stage===V.phase))");
    const box = (x0, y0, x1, y1) => pg.eval(`tpRelease({type:'tpbox',x0:${x0}*V.W,y0:${y0}*V.H,x1:${x1}*V.W,y1:${y1}*V.H})`);
    await box(.5, .05, .7, .35); await pg.sleep(150);/* starts outside the area, to its left */
    const r1 = await pg.eval("TPG.rows.filter(r=>r.shape==='s3').map(r=>({seg:r.seg,clip:r.clip}))");
    assert.strictEqual(r1.length, 1); assert.strictEqual(r1[0].seg, null); assert.ok(Array.isArray(r1[0].clip) && Math.abs(r1[0].clip[0] - .5) < .01, JSON.stringify(r1));
    let f = await ar(); assert.ok(Math.abs(f - .5) < .03, 'half the area: ' + f); ok('a box started outside the area saves the box; it counts only the part inside the area (half)');
    const tot = () => pg.eval(`(()=>{const sh={};S.sheets.forEach(s=>sh[s.id]=s);const R=tpTotals(TPG.base,TPG.rows,sh,PHASES);const s=R.stages.find(x=>x.k===V.phase);const i=s.items.find(x=>x.id==='i3');return i?i.done/i.total:null})()`);
    let t = await tot(); assert.ok(Math.abs(t - .5) < .03, 'totals ' + t); ok('Totals count the area by the share inside the box');
    assert.ok(await pg.eval("!!document.querySelector('#tpG rect.tppart')&&!!document.querySelector('#tpG polygon.tphx[mask]')"), 'part drawn, to-do masked'); ok('done part drawn in the stage color; red to-do stays on the rest');
    await box(.65, .05, .85, .35); await pg.sleep(150);
    f = await ar(); assert.strictEqual(f, 1, 'overlapping boxes cover it all: ' + f);
    assert.ok(await pg.eval("!document.querySelector('#tpG polygon.tphx')"), 'no red left on the area'); ok('two overlapping boxes count once and finish the area; no red left');
    await pg.eval("tpTap({x:.62*V.W,y:.2*V.H},false)"); await pg.sleep(150);
    f = await ar(); assert.ok(Math.abs(f - .75) < .03, 'tap takes back only the box under it: ' + f); ok('a tap on a box takes back that box only');
    await pg.eval("document.querySelector('#tpBx').click()"); await pg.sleep(50);
    await pg.eval("tpTap({x:.62*V.W,y:.2*V.H},false)"); await pg.sleep(150);
    f = await ar(); assert.strictEqual(f, 1); await pg.eval("tpTap({x:.62*V.W,y:.2*V.H},false)"); await pg.sleep(150);
    f = await ar(); assert.ok(Math.abs(f - .75) < .03, 'whole row taken back, box stays: ' + f); ok('a plain tap on the rest marks the whole area; a second tap takes back only that');
    /* the real thing: a mouse drag on the sheet with ▭ on */
    await pg.eval("TPG.rows=TPG.rows.filter(r=>r.shape!=='s3');document.querySelector('#tpBx').click();drawMarks()"); await pg.sleep(100);
    const sc = await pg.eval("(()=>{const r=V.stage.getBoundingClientRect(),f=(x,y)=>[r.left+V.t.x+x*V.W*V.t.s,r.top+V.t.y+y*V.H*V.t.s];return [f(.55,.05),f(.7,.2)]})()");
    await pg.drag(sc[0][0], sc[0][1], sc[1][0], sc[1][1], 10); await pg.sleep(300);
    f = await ar(); assert.ok(Math.abs(f - .25) < .04, 'dragged box = a quarter of the area: ' + f); ok('a real drag with ▭ on marks the part under the box');
    if (process.env.SHOT) await pg.shotV(process.env.SHOT);
    console.log(n + ' passed');
  } finally { await B.close(); }
})().catch(e => { console.error(e); process.exit(1); });

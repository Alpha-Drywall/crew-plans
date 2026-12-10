// 📐 Takeoff progress (Josh, Dec 10): what's left for the picked stage is red-striped (one look for every item, Ken) (only items that belong to that stage),
// and pressing 📐 turns every other stage layer off; picking another stage swaps; All stages and leaving 📐 bring the layers back.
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
    const last = await pg.eval("PHASES[PHASES.length-1].k");
    await pg.eval(`S.hidden.add('${last}')`);/* one layer the user had already turned off */
    await pg.eval("openSheet('js1','progress')"); await pg.wait("V&&V.W>0");
    const st = await pg.eval("(()=>{const it=window.__tpBase.items;const b=PHASES.find(p=>tpPert(it[0],p.k)&&!tpPert(it[1],p.k));return b?b.k:null})()");
    assert.ok(st, 'a board stage exists');
    const other = await pg.eval(`PHASES.map(p=>p.k).filter(k=>k!=='${st}')`);
    assert.ok(other.length >= 1);
    assert.notStrictEqual(st, last);
    await pg.eval(`V.phase='${st}';if(V.mode!=='tk')setMode('tk')`); await pg.wait("TPG&&TPG.ok&&V.mode==='tk'"); await pg.eval('drawMarks()'); await pg.sleep(200);
    const hidden = () => pg.eval("[...S.hidden].sort().join()");
    assert.strictEqual(await hidden(), [...other].sort().join()); ok('📐 turns every other stage layer off');
    const hx = () => pg.eval("[...document.querySelectorAll('#tpG .tphx')].map(e=>e.tagName+':'+e.getAttribute(e.tagName==='polygon'?'fill':'stroke'))");
    let h = await hx();
    assert.strictEqual(h.filter(x => /^polyline/.test(x)).length, 2, 'both segments of the board wall hatched, the studs wall not: ' + h);
    assert.ok(h.every(x => /url\(#tpx-todo\)/.test(x)), 'one red stripe for every item (Ken, Dec 10): ' + h);
    assert.ok(h.some(x => /^polygon/.test(x)), 'area hatched: ' + h);
    ok('not-done work of the picked stage is red-striped, the same for every item; other stages\' items are not');
    await pg.eval(`(()=>{const R=(shape,seg,a,b,x)=>Object.assign({id:uuid(),job_id:S.job.id,sheet_id:'js1',shape,seg,stage:'${st}',a,b,period:null,created_at:new Date().toISOString()},x||{});
      TPG.rows.push(R('s1',0,0,.5),R('s1',1,0,1,{side:1}),R('s3',null,null,null));drawMarks()})()`);
    const lens = await pg.eval("[...document.querySelectorAll('#tpG polyline.tphx')].map(e=>{const p=e.getAttribute('points').trim().split(' ').map(q=>q.split(',').map(Number));const a=p[0],b=p[p.length-1];return Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/V.W*100)})");
    const L0 = await pg.eval("Math.round(.3*100)"), L1 = await pg.eval("Math.round(.4*V.H/V.W*100)");
    assert.strictEqual(lens.length, 2, 'half of segment 0 + segment 1 (one side only) still hatched: ' + lens);
    assert.ok(Math.abs(lens[0] - L0 / 2) <= 1 && Math.abs(lens[1] - L1) <= 1, 'lengths ' + lens + ' vs ' + L0 / 2 + ',' + L1);
    h = await hx(); assert.ok(!h.some(x => /^polygon/.test(x)), 'done area no longer hatched');
    ok('done pieces drop out of the hatch: half a wall leaves the other half; one side done leaves it hatched; a done area is clear');
    await pg.eval("document.querySelector('#tpAllSt').click()"); await pg.sleep(100);
    assert.strictEqual(await hidden(), last); ok('All stages brings the layers back as they were');
    await pg.eval("document.querySelector('#tpAllSt').click()"); await pg.sleep(100);
    assert.strictEqual(await hidden(), [...other].sort().join());
    const o0 = other[0];
    await pg.eval(`(document.querySelector('#phaseRow [data-ph="${o0}"]')||{click(){V.phase='${o0}';drawMarks()}}).click()`); await pg.sleep(150);
    assert.ok(await pg.eval(`!S.hidden.has('${o0}')&&S.hidden.has('${st}')`), 'picking another stage swaps the layer'); ok('picking another stage shows that layer only');
    await pg.eval("setMode('pan')"); await pg.sleep(100);
    assert.strictEqual(await hidden(), last); assert.strictEqual((await hx()).length, 0);
    ok('leaving 📐 puts the layers back and the hatch goes away');
    await pg.eval("setMode('tk')"); await pg.sleep(150); await pg.eval("closeSheet()"); await pg.sleep(100);
    assert.strictEqual(await hidden(), last); ok('closing the sheet in 📐 puts the layers back too');
    assert.deepStrictEqual(pg.errors, []);
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

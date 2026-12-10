// Progress sheet legend (Ken + Josh, Dec 10): every progress sheet with a takeoff gets the Legend box (bottom left) with each stage's color and
// % done on this sheet and on the whole job, plus a key (done / still to do / not this stage / locked). It updates as work is marked.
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
    + "shapes:[{id:'s1',item:'i1',sheet:'js1',k:'line',p:[.1,.2,.4,.2,.4,.6]},{id:'s2',item:'i2',sheet:'js1',k:'line',p:[.1,.7,.6,.7]},{id:'s3',item:'i3',sheet:'js1',k:'poly',p:[.6,.1,.8,.1,.8,.3,.6,.3]},{id:'s4',item:'i1',sheet:'js2',k:'line',p:[.1,.2,.4,.2]}],scales:{js1:{fpp:.02},js2:{fpp:.02}}};";
  let B; try { B = await launch(); } catch (e) { console.log('no browser here: skipped'); return; }
  const pg = await openApp(B, { width: 1280, height: 900, app: html, mock: MOCK + RPC, init: BASE_INIT + BASE + SEED + "localStorage.removeItem('acv.tpPlain');" });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded", 15000); await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets"); await pg.eval("S.tab='progress';render()"); await pg.sleep(300);
    await pg.eval("openSheet('js1','progress')"); await pg.wait("V&&V.W>0&&TPG&&TPG.ok"); await pg.wait("!!document.querySelector('#prevLg .plst')", 8000);
    const st = await pg.eval("(()=>{const it=window.__tpBase.items;return PHASES.find(p=>tpPert(it[0],p.k)&&!tpPert(it[1],p.k)).k})()");
    const row = k => pg.eval(`(()=>{const P=PHASES.find(p=>p.k==='${k}');const r=[...document.querySelectorAll('#prevLg .plst')].find(e=>e.textContent.includes(P.n));return r?r.textContent:null})()`);
    let t = await row(st); assert.ok(/sheet 0%.*job 0%/.test(t), 'starts at 0: ' + t);
    const key = await pg.eval("document.querySelector('#prevLg .plkeyb').textContent");
    assert.ok(/Red stripes = still to do/.test(key) && /Color = done/.test(key) && /Green ✓ = all stages done/.test(key) && /not this stage/.test(key) && /Locked work looks the same/.test(key), key);
    assert.ok(await pg.eval("(()=>{const L=document.querySelector('#prevLg .plbd');return L.firstElementChild.classList.contains('plkeyb')})()"), 'the plain key comes first');
    assert.ok(!(await pg.eval("/\\$/.test(document.querySelector('#prevLg').textContent)")), 'no dollars');
    ok('a progress sheet with a takeoff shows the Legend: each stage at 0% (sheet and job) and the key, no dollars');
    await pg.eval(`(()=>{const R=(shape,seg)=>({id:uuid(),job_id:S.job.id,sheet_id:'js1',shape,seg,stage:'${st}',a:0,b:1,period:null,created_at:new Date().toISOString()});TPG.rows.push(R('s1',0),R('s1',1));drawMarks()})()`);
    await pg.wait(`(()=>{const P=PHASES.find(p=>p.k==='${st}');const r=[...document.querySelectorAll('#prevLg .plst')].find(e=>e.textContent.includes(P.n));return r&&!/sheet 0%/.test(r.textContent)})()`, 4000);
    t = await row(st); const m = t.match(/sheet (\d+)%.*job (\d+)%/); assert.ok(m && +m[1] > +m[2] && +m[2] > 0, 'sheet % above job % (job has another sheet): ' + t);
    ok('marking work updates the legend: this sheet\'s % and the job %');
    await pg.eval("setMode('tk')"); await pg.wait("V.mode==='tk'"); await pg.eval(`V.phase='${st}';drawMarks()`); await pg.sleep(500);
    assert.ok(await pg.eval("!!document.querySelector('#prevLg .plst.cur')"), 'picked stage bold in 📐'); ok('in 📐 the picked stage is bold in the legend');
    await pg.eval("document.querySelector('#prevLg .plhd').click()"); await pg.sleep(100);
    assert.ok(await pg.eval("document.querySelector('#prevLg').classList.contains('min')")); ok('a tap folds the legend');
    await pg.eval("document.querySelector('#prevLg .plhd').click()");
    assert.deepStrictEqual(pg.errors, []);
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

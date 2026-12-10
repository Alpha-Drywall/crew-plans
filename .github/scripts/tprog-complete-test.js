// ✓ Complete (Ken, Dec 10): a wall piece / area with every stage that applies done shows one solid dark green with a ✓ instead of the stripes,
// is locked against taps, can be unlocked from the hold menu (office + the job's foremen; logged in takeoff_unlocks), and locks again once complete.
// The legend gets Complete walls / areas % for the sheet and the job.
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
    await pg.eval("openSheet('js1','progress')"); await pg.wait("V&&V.W>0&&TPG&&TPG.ok");
    const req = await pg.eval("tpDoneReq(window.__tpBase.items[0])");
    assert.ok(req.length >= 2 && !req.includes('framing'), 'board wall needs its board stages only: ' + req);
    ok('the stages a wall needs come from its code and the job scope: ' + req.join(', '));
    const add = (shape, seg, stages) => pg.eval(`(()=>{${JSON.stringify(stages)}.forEach(k=>TPG.rows.push({id:uuid(),job_id:S.job.id,sheet_id:'js1',shape:'${shape}',seg:${seg},stage:k,a:0,b:1,period:null,by_name:'Pepe',created_at:new Date().toISOString()}));drawMarks()})()`);
    await add('s1', 0, req.slice(0, -1)); await pg.sleep(100);
    assert.strictEqual(await pg.eval("document.querySelectorAll('#tpG .tpcmp').length"), 0, 'not all stages yet');
    await add('s1', 0, req.slice(-1)); await pg.sleep(100);
    assert.strictEqual(await pg.eval("document.querySelectorAll('#tpG polyline.tpcmp').length"), 1, 'segment 0 complete');
    assert.strictEqual(await pg.eval("document.querySelectorAll('#tpG .tpck').length"), 1, 'one ✓');
    const stripes = await pg.eval("[...document.querySelectorAll('#tpG > polyline')].filter(l=>!l.classList.contains('tpcmp')&&PHASES.some(p=>p.c===l.getAttribute('stroke'))).length");
    assert.strictEqual(stripes, 0, 'no stage stripes on a complete wall');
    ok('all its stages done: one dark green band with a ✓, no stage stripes');
    await pg.eval("setMode('tk')"); await pg.wait("V.mode==='tk'"); await pg.eval(`V.phase='${req[0]}';drawMarks()`); await pg.sleep(150);
    const n0 = await pg.eval("TPG.rows.length");
    await pg.eval("tpTap({x:.25*V.W,y:.2*V.H})"); await pg.sleep(200);
    assert.strictEqual(await pg.eval("TPG.rows.length"), n0, 'a tap changes nothing');
    assert.strictEqual(await pg.eval("tpPress({x:.25*V.W,y:.2*V.H})"), null, 'no drag');
    ok('a complete wall is locked: a tap or drag changes nothing');
    await pg.eval("tpTap({x:.25*V.W,y:.2*V.H},true)"); await pg.wait("!!document.querySelector('[data-un]')", 3000);
    const txt = await pg.eval("document.querySelector('.mwrap, dialog, .modal')?document.querySelector('[data-un]').closest('div').parentElement.textContent:''");
    assert.ok(/Pepe/.test(txt), 'who marked each stage: ' + txt.slice(0, 200));
    await pg.eval("document.querySelector('[data-un]').click()"); await pg.sleep(300);
    assert.strictEqual(await pg.eval("(window.__db.takeoff_unlocks||[]).length"), 1, 'unlock logged');
    assert.strictEqual(await pg.eval("window.__db.takeoff_unlocks[0].seg"), 0);
    assert.strictEqual(await pg.eval("document.querySelectorAll('#tpG .tpcmp').length"), 0, 'unlocked: back to stripes');
    ok('hold > Unlock to fix: logged (who, when), back to the normal marks');
    await pg.eval("tpTap({x:.25*V.W,y:.2*V.H})"); await pg.sleep(300);
    assert.ok(await pg.eval("TPG.rows.length") < n0, 'a tap takes a stage back');
    await pg.eval("drawMarks()"); assert.strictEqual(await pg.eval("TPG.unl.size"), 0, 'no longer complete: unlock dropped');
    await pg.eval("tpTap({x:.25*V.W,y:.2*V.H})"); await pg.sleep(300);
    assert.strictEqual(await pg.eval("document.querySelectorAll('#tpG polyline.tpcmp').length"), 1, 'complete again: locked again');
    ok('after the fix it locks again when every stage is done');
    await pg.wait("!!document.querySelector('#prevLg .plcmp')", 4000);
    const cl = await pg.eval("document.querySelector('#prevLg .plcmp').textContent");
    const m = cl.match(/sheet (\d+)%.*job (\d+)%/); assert.ok(m && +m[1] > 0 && +m[2] > 0 && +m[1] >= +m[2], cl);
    ok('the legend shows Complete walls % for the sheet and the job: ' + cl);
    const reqA = await pg.eval("tpDoneReq(window.__tpBase.items[2])"); assert.ok(reqA.includes('framing'), 'a gyp lid is framed too (Dec 10): ' + reqA);
    await add('s3', 'null', reqA); await pg.sleep(100);
    assert.strictEqual(await pg.eval("document.querySelectorAll('#tpG polygon.tpcmp').length"), 1, 'area complete'); ok('a complete area is dark green with a ✓');
    assert.deepStrictEqual(pg.errors, []);
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

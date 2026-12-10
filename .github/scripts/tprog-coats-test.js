// Finish coats (Ken + Josh, Dec 10; GA-214): 1st coat / 2nd coat / Skim coat stages between Tape and Finish, shown per item by finish level
// (job level in Scope, default 4; L5 in an item's code overrides). Finish done counts its coats. Billing's Tape/Finish line rolls the coats in.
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
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets"); await pg.sleep(200);
    const SC = "[{k:'framing'},{k:'board'},{k:'tape'},{k:'coat1'},{k:'coat2'},{k:'skim'},{k:'finish'}]";
    await pg.eval(`PHASES=normScope(${SC})`);
    const st = c => pg.eval(`(tpItemStages({code:'${c}'})||[]).filter(k=>['tape','coat1','coat2','skim','finish'].includes(k)).join()`);
    assert.strictEqual(await st('GYP20'), 'tape,coat1,coat2,finish'); assert.strictEqual(await st('GYP20 L5'), 'tape,coat1,coat2,skim,finish');
    assert.strictEqual(await st('GYP20 LVL 2'), 'tape,coat1,finish'); assert.strictEqual(await st('GYP20 L1'), 'tape,finish');
    assert.strictEqual(await st('EW1 GYP20'), 'tape,coat1,coat2,finish', 'EW1 is not a level');
    ok('coats by level: L4 default = 1st + 2nd, L5 adds skim, L2 one coat, L1 none; the item code says its own level');
    await pg.eval(`PHASES=normScope([{k:'board'},{k:'tape',lvl:5},{k:'coat1'},{k:'coat2'},{k:'skim'},{k:'finish'}])`);
    assert.strictEqual(await pg.eval('tpJobLvl()'), 5); assert.strictEqual(await st('GYP20'), 'tape,coat1,coat2,skim,finish');
    await pg.eval(`PHASES=normScope(${SC})`);
    ok('the job level (kept on the Tape scope entry) sets the default');
    const T = await pg.eval(`(()=>{const B=window.__tpBase,R=[{id:'r1',shape:'s1',seg:0,stage:'finish',a:0,b:1},{id:'r2',shape:'s1',seg:1,stage:'finish',a:0,b:1}];const t=tpTotals(B,R,Object.fromEntries(S.sheets.map(x=>[x.id,x])),PHASES);const g=k=>{const x=t.stages.find(s=>s.k===k);const i=x&&x.items.find(i=>i.id==='i1');return i?i.pct:null};return [g('finish'),g('coat1'),g('coat2'),g('skim')]})()`);
    assert.ok(T[0] > 0 && T[1] === T[0] && T[2] === T[0] && T[3] === null, String(T)); ok('a wall marked Finish counts its coats done (old marks carry over), no skim on L4');
    const done = await pg.eval(`(()=>{const B=window.__tpBase,R=['board','tape','finish'].map((k,i)=>({id:'d'+i,shape:'s1',seg:0,stage:k,a:0,b:1}));return tpDoneFn(B,R)(B.shapes[0],0)})()`);
    assert.strictEqual(done, true); ok('board + tape + finish = Complete (coats implied)');
    assert.strictEqual(await pg.eval("tpLineStages('Tape & finish',['tape','coat1','coat2','finish']).join()"), 'tape,coat1,coat2,finish');
    assert.strictEqual(await pg.eval("tpLineStages('Tape & finish',['tape','finish']).join()"), 'tape,finish');
    ok('Billing: the Tape/Finish pay line takes in the coat stages; jobs without coats unchanged');
    await pg.eval("scopeEditor()"); await pg.wait("!!document.querySelector('[data-lvl]')");
    const pick = async v => { await pg.eval(`(()=>{const s=document.querySelector('[data-lvl]');s.value='${v}';s.dispatchEvent(new Event('change'))})()`); return pg.eval("['tape','coat1','coat2','skim'].map(k=>document.querySelector('[data-k='+k+']').checked?1:0).join('')"); };
    assert.strictEqual(await pick(4), '1110'); assert.strictEqual(await pick(1), '1000'); assert.strictEqual(await pick(2), '1100'); assert.strictEqual(await pick(5), '1111');
    ok('picking the finish level checks the coat stages it needs (Ken, Dec 10)');
    await pg.eval("document.querySelector('[data-ok]').click()");
    await pg.wait("PHASES.some(p=>p.k==='coat1')", 4000);
    assert.strictEqual(await pg.eval('tpJobLvl()'), 5);
    const order = await pg.eval("PHASES.map(p=>p.k).filter(k=>['tape','coat1','coat2','skim','finish'].includes(k)).join()");
    assert.strictEqual(order, 'tape,coat1,coat2,skim,finish'); ok('Scope: pick the coat stages and the finish level; they sit between Tape and Finish');
    assert.deepStrictEqual(pg.errors, []);
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

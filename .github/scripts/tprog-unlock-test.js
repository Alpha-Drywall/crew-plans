// Progress → a sheet → Legend → Unlock (office only, Ken Dec 8): undoes one Lock progress date. Its highlights go back to their stage colors and its
// takeoff pieces become normal done pieces, so a mistake can be fixed and locked again. Other dates and imported 'prev' markups stay locked. Foremen get no Unlock.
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
  const BASE = "window.__tpBase={items:[{id:'i1',n:1,code:'A1',desc:'Wall',unit:'LF',h:10}],shapes:[{id:'s1',item:'i1',sheet:'js1',k:'line',p:[.1,.2,.4,.2,.4,.6]}],scales:{js1:{fpp:.02}}};";
  const SEEDROWS = `(()=>{const d=window.__db;const M=(id,ph)=>({id,job_id:'${J0}',sheet_id:'js1',layer:'progress',phase:ph,kind:'line',p:[.1,.1,.2,.1],w:.006,created_at:'2026-12-01T10:00:00Z'});
    d.marks.push(M('m1','prev|2026-12-05|framing|per Pepe'),M('m2','prev|2026-12-05|board|per Pepe'),M('m3','prev|2026-11-20|framing|old'),M('m4','prev'));
    const T=(id,per)=>({id,job_id:'${J0}',sheet_id:'js1',shape:'s1',item:'i1',stage:'framing',seg:0,a:0,b:1,period:per,created_at:'2026-12-01T10:00:00Z'});
    d.takeoff_progress=[T('t1','2026-12-05|per Pepe'),T('t2','2026-11-20|old'),T('t3',null)]})()`;
  let B; try { B = await launch(); } catch (e) { console.log('no browser here: skipped'); return; }
  const open = async (who) => {
    const pg = await openApp(B, { width: 1280, height: 900, app: html, mock: MOCK + RPC, init: BASE_INIT + BASE + SEED + (who === 'foreman' ? "localStorage.setItem('acv.viewAs','field');" : '') });
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded", 15000); await pg.eval(SEEDROWS);
    await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets", 10000);
    await pg.eval("S.tab='progress';render()"); await pg.sleep(300);
    await pg.eval("openSheet('js1','progress')"); await pg.wait("!!V&&V.W>0&&!!document.querySelector('#prevLg')", 10000); await pg.sleep(300);
    return pg;
  };
  try {
    const pg = await open('office');
    try {
      const lg = await pg.eval("document.querySelector('#prevLg').innerText");
      assert.ok(/Dec 5, 2026/.test(lg) && /Nov 20, 2026/.test(lg), 'both lock dates on the legend: ' + lg);
      assert.strictEqual(await pg.eval("[...document.querySelectorAll('#prevLg [data-unl]')].map(b=>b.dataset.unl).join()"), '2026-11-20,2026-12-05');
      ok('office: the legend has Unlock on each lock date (not on imported field markups)');
      await pg.eval("document.querySelector('#prevLg [data-unl=\"2026-12-05\"]').click()"); await pg.wait("!!document.querySelector('.mwrap')", 4000);
      await pg.eval("[...document.querySelectorAll('.mwrap button')].find(b=>/Unlock/.test(b.textContent)).click()");
      await pg.wait("window.__db.takeoff_progress.find(r=>r.id==='t1').period===null", 5000);
      const ph = await pg.eval("window.__db.marks.map(m=>m.id+':'+m.phase).join()");
      assert.strictEqual(ph, 'm1:framing,m2:board,m3:prev|2026-11-20|framing|old,m4:prev');
      assert.strictEqual(await pg.eval("window.__db.takeoff_progress.map(r=>r.id+':'+r.period).join()"), 't1:null,t2:2026-11-20|old,t3:null');
      ok('office: Unlock puts that date\'s highlights back in their stage colors and its takeoff pieces back to normal; other dates stay locked');
      await pg.wait("!/Dec 5, 2026/.test((document.querySelector('#prevLg')||{}).innerText||'')", 5000);
      ok('office: the date leaves the legend after Unlock');
      assert.deepStrictEqual(pg.errors, []);
    } finally { await pg.close(); }
    const pf = await open('foreman');
    try {
      assert.strictEqual(await pf.eval("document.querySelectorAll('#prevLg [data-unl]').length"), 0);
      ok('foreman: no Unlock');
    } finally { await pf.close(); }
  } finally { await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

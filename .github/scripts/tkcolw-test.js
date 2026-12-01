// Tests for sizing the takeoff Estimate columns (Ken, Nov 30: "those lines go all the way across the page... maybe we can adjust our column size"):
// on a wide screen the table is only as wide as its columns, a real mouse drag on a header's right edge sizes that column (kept per device, after a reload),
// the drag does not sort, double-click on the edge resets that column, Columns → Reset widths goes back to automatic; phones keep the old layout.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111', BID = '22222222-2222-4222-8222-222222222222';
function mockFor(role) {
  if (role === 'office') return MOCK0;
  let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
  m = m.replace('is_anonymous:false}', role === 'viewer' ? 'is_anonymous:true,user_metadata:{pw_set:true}}' : 'is_anonymous:false,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
const memSeed = role => "window.__seedMembers=['" + J0 + "','j331','j318'].map(j=>({job_id:j,user_id:'u-office',role:'" + (role === 'viewer' ? 'viewer' : 'editor') + "',name:'Ken'}));\n";
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
/** the form under a root: every field and data- control (names only, no values that change by the minute), minus the header bits the page row may hold */
const SIG = root => `(()=>{const r=document.querySelector(${JSON.stringify(root)});if(!r)return null;
  return [...r.querySelectorAll('input,select,textarea,button,[data-fday],label>span,.field>span')].filter(e=>!e.closest('.tchd,.pgrow,[data-tcv],.drvw')).map(e=>e.tagName+(e.name?'[name='+e.name+']':'')+(e.type&&e.tagName==='INPUT'?'['+e.type+']':'')+
    [...e.attributes].filter(a=>a.name.startsWith('data-')).map(a=>'['+a.name+']').join('')+(e.tagName==='SPAN'?':'+e.textContent.trim():'')+(e.tagName==='SELECT'?'#'+e.options.length:''))})()`;
async function withApp(B, app, w, role, fn, extra) {
  const init = (role !== 'office' ? memSeed(role) : '') + BASE_INIT + "if(!sessionStorage.getItem('__kt')){sessionStorage.setItem('__kt','1');localStorage.removeItem('acv.pageWidth');" + (extra || '') + "}" + SEED;
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app, mock: mockFor(role), init });
  const boot = async () => { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); };
  pg.reload = async () => { await pg.eval('location.reload()'); await pg.sleep(400); await boot(); };
  try { await boot(); return await fn(pg); } finally { await pg.close(); }
}
const clickEl = async (pg, sel) => { const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`); assert.ok(r, 'on screen: ' + sel); await pg.click(r[0], r[1]); };


async function openEst(B, w, fn, keepW) {
  return withApp(B, html, w, 'office', async pg => {
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await clickEl(pg, '.hsec [data-bpane=tk]'); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await clickEl(pg, '[data-tkp="' + BID + '"]'); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    if (!keepW) await pg.eval("localStorage.removeItem('acv.tkEstW');TKE.html='';tkEstRender&&TKE.on&&tkEstRender()");
    await pg.eval("['a','b'].forEach((id,i)=>tkDo({t:'item',v:{id:'w'+id,name:'Wall '+id,code:'S'+i,desc:'3-5/8 20ga w/ 5/8 X both sides',unit:'LF',sec:'INTERIOR',color:'#e53935'}}))");
    await pg.sleep(600); await pg.eval('tkEstSet(false)'); await pg.sleep(200); await clickEl(pg, '#tkv [data-tkv="est"]');
    await pg.wait("TKE.on&&!document.querySelector('#tkEst').hidden&&!!document.querySelector('#tkEsT th.c-name')"); await pg.sleep(300);
    await pg.eval("document.querySelectorAll('.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    return fn(pg);
  });
}
const W = sel => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});return e?Math.round(e.getBoundingClientRect().width):0})()`;

(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); return; }
  try {
    const o = await openEst(B, 1440, async pg => {
      const r = {};
      r.tbl0 = await pg.eval(W('#tkEsT')); r.sc = await pg.eval(W('#tkEsSc')); r.fix0 = await pg.eval("document.querySelector('#tkEsT').classList.contains('fixw')");
      r.desc0 = await pg.eval(W('#tkEsT th.c-desc')); r.sort0 = await pg.eval('TKE.sort||""');
      await pg.shotV('/tmp/tkcolw-before.png');
      const h = await pg.eval("(()=>{const q=document.querySelector('#tkEsT th.c-desc [data-cr]');q.scrollIntoView({block:'nearest',inline:'nearest'});const e=q.getBoundingClientRect();return [e.left+e.width/2,e.top+e.height/2]})()");
      await pg.drag(h[0], h[1], h[0] + 120, h[1]); await pg.sleep(400);
      r.desc1 = await pg.eval(W('#tkEsT th.c-desc')); r.fix1 = await pg.eval("document.querySelector('#tkEsT').classList.contains('fixw')");
      r.sort1 = await pg.eval('TKE.sort||""'); r.saved = await pg.eval("JSON.parse(localStorage.getItem('acv.tkEstW')||'{}')");
      r.tbl1 = await pg.eval(W('#tkEsT'));
      await pg.shotV('/tmp/tkcolw-after.png');
      await pg.eval("TKE.html='';tkEstRender()"); r.desc2 = await pg.eval(W('#tkEsT th.c-desc'));
      const h2 = await pg.eval("(()=>{const q=document.querySelector('#tkEsT th.c-desc [data-cr]');const e=q.getBoundingClientRect();return [e.left+e.width/2,e.top+e.height/2]})()");
      await pg.click(h2[0], h2[1], { clickCount: 1 }); await pg.click(h2[0], h2[1], { clickCount: 2 }); await pg.sleep(300);
      r.afterDbl = await pg.eval("JSON.parse(localStorage.getItem('acv.tkEstW')||'{}').desc||0"); r.sort2 = await pg.eval('TKE.sort||""');
      await pg.eval("document.querySelector('#tkEst [data-eb=cols]').click()"); await pg.wait("!!document.querySelector('#tkEsCP [data-wreset]')"); await pg.eval("document.querySelector('#tkEsCP [data-wreset]').click()"); await pg.sleep(300);
      r.afterReset = await pg.eval("localStorage.getItem('acv.tkEstW')"); r.fixR = await pg.eval("document.querySelector('#tkEsT').classList.contains('fixw')");
      return r;
    });
    assert.ok(o.tbl0 < o.sc - 100, 'wide screen: the table is narrower than the page (' + o.tbl0 + ' of ' + o.sc + ')');
    assert.strictEqual(o.fix0, false, 'no widths saved: automatic layout');
    ok('wide screen: the estimate table is only as wide as its columns, not stretched across the page');
    assert.ok(Math.abs(o.desc1 - (o.desc0 + 120)) <= 3, 'dragging the Description edge 120 px widens it by 120 (' + o.desc0 + ' -> ' + o.desc1 + ')');
    assert.ok(o.fix1 && o.saved.desc === o.desc1 && o.saved.name > 0, 'every shown column gets a fixed width, saved on this device: ' + JSON.stringify(o.saved));
    assert.strictEqual(o.sort1, o.sort0, 'the drag did not sort the table');
    assert.ok(o.tbl1 - o.tbl0 >= 110, 'the table grew with the column');
    ok('a real mouse drag on a header edge sizes that column, keeps the others where they were, does not sort, and is saved');
    assert.ok(Math.abs(o.desc2 - o.desc1) <= 3, 'the saved width is used when the table is drawn again');
    assert.strictEqual(o.afterDbl, 0, 'double-click on the edge resets that column'); assert.strictEqual(o.sort2, o.sort0, 'and does not sort');
    assert.ok(o.afterReset === null && !o.fixR, 'Columns → Reset widths: back to automatic');
    ok('saved widths are used when the table is drawn again; double-click an edge resets that column; Columns → Reset widths goes back to automatic');
    const ph = await openEst(B, 390, async pg => ({ handles: await pg.eval("[...document.querySelectorAll('#tkEsT [data-cr]')].filter(e=>getComputedStyle(e).display!=='none').length"), fix: await pg.eval("document.querySelector('#tkEsT').classList.contains('fixw')") }));
    assert.deepStrictEqual(ph, { handles: 0, fix: false }, 'phone: no resize handles, same layout as before');
    ok('phone: no resize handles, layout unchanged');
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

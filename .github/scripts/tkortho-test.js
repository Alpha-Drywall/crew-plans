// Tests Ortho while editing an area (Ken, Dec 5): with Ortho on, a dragged side moves only level / plumb and a dragged corner keeps
// level / plumb sides square (the next corners follow). With Ortho off both move freely as before.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); return; }
  const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    await pg.eval(`if(TKE.on)tkEstSet(false);tkvwSet({by:'item'});tkDo({t:'scale',sheet:TKV.id,v:{fpp:0.02,label:'x'}});
      tkDo({t:'item',v:{id:'a1',code:'A1',unit:'SF',sec:'CEILINGS',color:'#1e88e5'}});tkDo({t:'item',v:{id:'a2',code:'A2',unit:'SF',sec:'CEILINGS',color:'#e53935'}});tkDo({t:'item',v:{id:'a3',code:'A3',unit:'SF',sec:'CEILINGS',color:'#43a047'}});
      tkDo({t:'shape',v:{id:'p1',item:'a1',sheet:TKV.id,k:'poly',p:[.2,.2,.5,.2,.5,.5,.2,.5]}});
      tkvMode('select');TKV.sel='p1';TKV.msel=['p1'];tkvSide();tkvPaint();` + CLEAN); await pg.sleep(300);
    const X = (fx, fy) => pg.eval(`(()=>{const r=TKV.stage.getBoundingClientRect();return [r.left+TKV.t.x+${fx}*TKV.W*TKV.t.s,r.top+TKV.t.y+${fy}*TKV.H*TKV.t.s]})()`);
    const P = () => pg.eval("TK.data.shapes.find(s=>s.id==='p1').p.map(v=>Math.round(v*100)/100)");
    const R = "TK.data.shapes.find(s=>s.id==='p1').p=[.2,.2,.5,.2,.5,.5,.2,.5];TKV.sel='p1';TKV.msel=['p1'];tkvPaint()";
    await pg.eval("TKV.snap=false;TKV.ortho=true;tkvTools()"); await pg.sleep(150);
    let a = await X(.35, .2), b = await X(.42, .12);
    await pg.drag(a[0], a[1], b[0], b[1], 8); await pg.sleep(200);
    assert.deepStrictEqual(await P(), [.2, .12, .5, .12, .5, .5, .2, .5], 'Ortho on: the top side only moves up, not sideways');
    await pg.eval(R); await pg.sleep(150);
    a = await X(.5, .35); b = await X(.58, .4);
    await pg.drag(a[0], a[1], b[0], b[1], 8); await pg.sleep(200);
    assert.deepStrictEqual(await P(), [.2, .2, .58, .2, .58, .5, .2, .5], 'Ortho on: the right side only moves right');
    ok('Ortho on: dragging a side moves it only level or plumb');
    await pg.eval(R); await pg.sleep(150);
    a = await X(.5, .5); b = await X(.6, .58);
    await pg.drag(a[0], a[1], b[0], b[1], 8); await pg.sleep(200);
    assert.deepStrictEqual(await P(), [.2, .2, .6, .2, .6, .58, .2, .58], 'Ortho on: the corner moves and the next corners follow, so the sides stay square');
    ok('Ortho on: dragging a corner keeps level / plumb sides level / plumb');
    await pg.eval(R + ";TKV.ortho=false;tkvTools()"); await pg.sleep(150);
    a = await X(.35, .2); b = await X(.42, .12);
    await pg.drag(a[0], a[1], b[0], b[1], 8); await pg.sleep(200);
    assert.deepStrictEqual(await P(), [.27, .12, .57, .12, .5, .5, .2, .5], 'Ortho off: the side moves freely');
    await pg.eval(R); await pg.sleep(150);
    a = await X(.5, .5); b = await X(.6, .58);
    await pg.drag(a[0], a[1], b[0], b[1], 8); await pg.sleep(200);
    assert.deepStrictEqual(await P(), [.2, .2, .5, .2, .6, .58, .2, .5], 'Ortho off: only the corner moves');
    ok('Ortho off: side and corner move freely, as before');
    if (process.env.SHOT) { await pg.eval(R + ";TKV.ortho=true;tkvTools()"); await pg.sleep(150); a = await X(.5, .5); b = await X(.62, .6); await pg.drag(a[0], a[1], b[0], b[1], 8); await pg.sleep(300); await pg.shotV(process.env.SHOT); }
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

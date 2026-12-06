// Tests wall line widths (Ken, Dec 6): a wall is drawn at its real thickness on the plan (the item's width, else the full wall from the code)
// even before the sheet is scaled, the item's own width wins once set, and the plan shows the new width while you edit it (Cancel puts it back).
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
    await pg.eval(`if(TKE.on)tkEstSet(false);tkvwSet({by:'item'});if(tkScaleOf(TKV.id))tkDo({t:'scale',sheet:TKV.id,v:null});
      tkDo({t:'item',v:{id:'w1',code:'362S162-20 FF14 G28',unit:'LF',sec:'INTERIOR',color:'#c2185b',h:14}});
      tkDo([{t:'shape',v:{id:'l1',item:'w1',sheet:TKV.id,k:'line',p:[.2,.3,.6,.3]}}]);
      tkvMode('pan');tkvSide();tkvPaint();` + CLEAN); await pg.sleep(300);
    const sw = () => pg.eval("+document.querySelector('#tkShapes [data-w]').getAttribute('stroke-width')");
    const real = w => pg.eval(`Math.max(${w}/12/tkDrawFpp(TKV.sh,TKV.W,TKV.H),1.2/TKV.t.s)`);
    assert.strictEqual(await pg.eval('!!tkScaleOf(TKV.id)'), false, 'sheet has no scale');
    const auto = await pg.eval("tkCodeWidth('362S162-20 FF14 G28',14)");
    assert.ok(Math.abs(await sw() - await real(auto)) < 0.01, 'unscaled sheet: the wall is drawn at the full wall thickness from the code');
    ok('no scale yet: a wall line is the real wall thickness (' + auto + '"), not a fixed fat line');
    // edit the width: the plan follows while typing, Cancel puts it back
    await pg.eval("(()=>{const r=document.querySelector('#tkv').getBoundingClientRect();tkvZoomAt(r.left+r.width*.4,r.top+r.height*.3,4);tkvPaint()})()"); await pg.sleep(200);
    const w0 = await sw();
    await pg.eval("setTimeout(()=>tkItemForm(tkItem('w1')),0)"); await pg.sleep(400);
    const form = js => pg.eval(`(()=>{const ws=document.querySelectorAll('.mwrap'),m=ws[ws.length-1];${js}})()`);
    await form("const i=m.querySelector('[name=w]');i.value='1';i.dispatchEvent(new Event('input',{bubbles:true}))"); await pg.sleep(150);
    assert.ok(Math.abs(await sw() - await real(1)) < 0.01 && await sw() < w0, 'typing 1 shows a 1" line right away');
    await form("m.querySelector('[data-wp=\"8\"]').click()"); await pg.sleep(150);
    assert.ok(Math.abs(await sw() - await real(8)) < 0.01, 'tapping 8" shows an 8" line right away');
    await form("[...m.querySelectorAll('button')].find(b=>/Cancel/.test(b.textContent)).click()"); await pg.sleep(300);
    assert.ok(!(await pg.eval("tkItem('w1').w")), 'Cancel saves nothing');
    assert.ok(Math.abs(await sw() - w0) < 0.01, 'Cancel puts the line back');
    ok('item form: the plan shows the new width while you type or tap a size; Cancel puts it back');
    await pg.eval("setTimeout(()=>tkItemForm(tkItem('w1')),0)"); await pg.sleep(400);
    await form("m.querySelector('[data-wp=\"2-1/2\"]').click();[...m.querySelectorAll('button')].find(b=>/Save/.test(b.textContent)).click()"); await pg.sleep(300);
    assert.strictEqual(await pg.eval("tkItem('w1').w"), 2.5, 'saved width');
    assert.ok(Math.abs(await sw() - await real(2.5)) < 0.01, 'Save keeps the 2-1/2" line');
    await pg.eval("tkDo({t:'scale',sheet:TKV.id,v:{fpp:0.02,label:'x'}});tkvPaint()"); await pg.sleep(150);
    assert.ok(Math.abs(await sw() - Math.max(2.5 / 12 / 0.02, 1.2 / await pg.eval('TKV.t.s'))) < 0.01, 'scaled sheet: same rule with the real scale');
    ok('Save keeps your width (yours wins over the code), scaled or not');
    // a thick wall-side line: a click on the visible band (not near its center line) picks it, and right-click Delete this mark deletes it
    await pg.eval("tkDo({t:'item',v:{id:'w1',w:8}});tkDo({t:'shape',v:{id:'l1',al:'L'}});TKV.sel=null;tkvPaint()"); await pg.sleep(150);
    const band = await pg.eval("(()=>{const lw=tkvLineW(tkItem('w1'),0),q=tkOffsetLine(tkvShape('l1').p,TKV.W,TKV.H,tkSideOff('L',lw));return {x:(q[0]+q[2])/2*TKV.W,y:q[1]*TKV.H+lw*.4,lw,tol:14/TKV.t.s}})()");
    assert.ok(band.lw > band.tol * 2, 'the band is wider than the click tolerance at this zoom: ' + JSON.stringify(band));
    assert.strictEqual(await pg.eval(`tkvHit({x:${band.x},y:${band.y}})`), 'l1', 'a click on the band picks the wall');
    const scr = await pg.eval(`(()=>{const r=TKV.stage.getBoundingClientRect();return [r.left+TKV.t.x+${band.x}*TKV.t.s,r.top+TKV.t.y+${band.y}*TKV.t.s]})()`);
    await pg.eval(`(()=>{const el=document.elementFromPoint(${scr[0]},${scr[1]});el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:${scr[0]},clientY:${scr[1]},button:2}))})()`); await pg.sleep(200);
    assert.ok(await pg.eval("!!document.querySelector('#tkCtx [data-c=mdel]')"), 'right-click on the band offers Delete this mark');
    await pg.eval("document.querySelector('#tkCtx [data-c=mdel]').click()"); await pg.sleep(200);
    assert.ok(!(await pg.eval("!!tkvShape('l1')")), 'Delete this mark deletes it');
    ok('a thick or wall-side line is picked anywhere on its band, and right-click Delete this mark deletes it');
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

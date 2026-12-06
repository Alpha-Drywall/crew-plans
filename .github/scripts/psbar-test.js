// Tests the PlanSwift-style bottom status bar (Snap / Ortho / Freehand on a computer; phones keep them in More), Freehand tracing
// (press and drag while taking off), the hover tip with a mark's item and quantity, and the small scaled / not-scaled marker up top that opens the scale details instead of a long line.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
async function openTk(B, w, fn) {
  const init = BASE_INIT + "if(!sessionStorage.getItem('__kt')){sessionStorage.setItem('__kt','1');localStorage.removeItem('acv.tkFree');}" + SEED;
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK, init });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    await pg.eval("if(TKE.on)tkEstSet(false);" + CLEAN); await pg.sleep(200);
    return await fn(pg);
  } finally { await pg.close(); }
}
const vis = s => `(()=>{const e=document.querySelector(${JSON.stringify(s)});return !!e&&!e.hidden&&getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().width>0})()`;
(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); return; }
  try {
    await openTk(B, 1440, async pg => {
      assert.ok(await pg.eval(vis('#tkSb')), 'status bar shows on a computer');
      assert.ok(!(await pg.eval(vis('#tkv .vtools #tkSnap'))) && !(await pg.eval(vis('#tkv .vtools #tkOrtho'))), 'Snap / Ortho moved out of the toolbar');
      assert.strictEqual(await pg.eval("document.querySelector('#tkSbSnap').classList.contains('on')===!!TKV.snap"), true);
      await pg.eval("document.querySelector('#tkSbSnap').click()"); assert.strictEqual(await pg.eval("TKV.snap===false&&document.querySelector('#tkSbSnap').getAttribute('aria-pressed')==='false'"), true, 'Snap toggles');
      await pg.eval("document.querySelector('#tkSbSnap').click();document.querySelector('#tkSbOrtho').click()"); assert.strictEqual(await pg.eval("TKV.snap&&TKV.ortho&&document.querySelector('#tkSbOrtho').classList.contains('on')"), true, 'Ortho toggles');
      await pg.eval("document.querySelector('#tkSbOrtho').click()");
      ok('computer: Snap, Ortho, Freehand sit in the bottom status bar, lit when on');

      await pg.eval("TK.data.scales={};tkScBan()"); await pg.sleep(50);
      let c = await pg.eval("(()=>{const c=document.querySelector('#tkScChip');return {k:c.className,t:c.textContent,ban:document.querySelector('#tkScBan').hidden}})()");
      assert.ok(/\bno\b/.test(c.k) && /Not scaled/.test(c.t) && c.ban, 'no scale: red marker, no long line: ' + JSON.stringify(c));
      await pg.eval("document.querySelector('#tkScChip').click()"); await pg.sleep(50);
      assert.ok(await pg.eval("!document.querySelector('#tkScBan').hidden&&!!document.querySelector('#tkScBan [data-scb=auto]')"), 'marker opens the scale details');
      await pg.eval("document.querySelector('#tkScChip').click()"); await pg.sleep(50);
      assert.ok(await pg.eval("document.querySelector('#tkScBan').hidden"), 'and closes them');
      await pg.eval("tkDo({t:'scale',sheet:TKV.id,v:{fpp:0.05,label:'1/8\" = 1\\'-0\"',src:'auto'}});tkScBan()"); await pg.sleep(50);
      c = await pg.eval("(()=>{const c=document.querySelector('#tkScChip');return {k:c.className,t:c.textContent,ban:document.querySelector('#tkScBan').hidden}})()");
      assert.ok(/\bauto\b/.test(c.k) && /1\/8/.test(c.t) && c.ban, 'read from sheet: amber marker with the scale, no long line: ' + JSON.stringify(c));
      await pg.eval("tkDo({t:'scale',sheet:TKV.id,v:{fpp:0.05,label:'1/8\" = 1\\'-0\"'}});tkScBan()"); await pg.sleep(50);
      assert.ok(await pg.eval("/\\bok\\b/.test(document.querySelector('#tkScChip').className)"), 'set: green marker');
      ok('scale marker up top: red Not scaled / amber read-from-sheet / green scaled; details open from it');

      await pg.eval("tkDo({t:'item',v:{id:'wf',name:'Wall',code:'S9',unit:'LF',sec:'INTERIOR',color:'#e53935'}});TKV.item='wf';TKV.last={};tkvSetLm('run')"); await pg.sleep(200);
      const r = await pg.eval("(()=>{const b=document.querySelector('#tkStage').getBoundingClientRect();return [b.left+b.width*.3,b.top+b.height*.4,b.left+b.width*.6,b.top+b.height*.6]})()");
      const t0 = await pg.eval('JSON.stringify(TKV.t)');
      await pg.drag(r[0], r[1], r[2], r[3], 10); await pg.sleep(100);
      assert.strictEqual(await pg.eval('TKV.draft.length'), 0, 'Freehand off: a drag does not draw');
      assert.notStrictEqual(await pg.eval('JSON.stringify(TKV.t)'), t0, 'Freehand off: a drag moves the sheet as before');
      await pg.eval("document.querySelector('#tkSbFree').click()"); assert.strictEqual(await pg.eval("TKV.free&&localStorage.getItem('acv.tkFree')==='1'"), true, 'Freehand remembered');
      await pg.eval('tkvFit()'); await pg.sleep(100);
      const n0 = await pg.eval('TK.data.shapes.length');
      await pg.drag(r[0], r[1], r[2], r[3], 12); await pg.sleep(100);
      const dl = await pg.eval('TKV.draft.length');
      assert.ok(dl >= 5, 'Freehand on: the drag traced points (' + dl + ')');
      assert.ok(await pg.eval('tkvRec()'), 'still recording after the drag, so it can carry on');
      await pg.key('Enter'); await pg.sleep(200);
      const sh = await pg.eval('(()=>{const s=TK.data.shapes[TK.data.shapes.length-1];return {n:TK.data.shapes.length,pts:(s.p||[]).length/2,item:s.item}})()');
      assert.ok(sh.n === n0 + 1 && sh.pts >= 5 && sh.item === 'wf', 'Enter keeps the traced line: ' + JSON.stringify(sh));
      ok('Freehand: off = drag moves the sheet; on = press and drag traces the wall, Enter finishes');
      await pg.eval("tkDo({t:'item',v:{id:'cf',code:'CLG9',desc:'ceiling',unit:'SF',sec:'CEILINGS',color:'#1e88e5'}});tkDo({t:'shape',v:{id:'hc',item:'cf',sheet:TKV.id,k:'poly',p:[.1,.1,.2,.1,.2,.2,.1,.2]}});tkvMode('pan');tkvPaint()"); await pg.sleep(200);
      const hp = await pg.eval("(()=>{const r=TKV.stage.getBoundingClientRect();return [r.left+TKV.t.x+.15*TKV.W*TKV.t.s,r.top+TKV.t.y+.15*TKV.H*TKV.t.s]})()");
      await pg.eval("TKV.stage.dispatchEvent(new PointerEvent('pointermove',{clientX:" + hp[0] + ",clientY:" + hp[1] + ",pointerType:'mouse',bubbles:true}))"); await pg.sleep(250);
      const tip = await pg.eval("(()=>{const t=document.querySelector('#tkHovTip');return t&&!t.hidden?t.textContent:''})()");
      assert.ok(/CLG9/.test(tip) && /SF/.test(tip), 'hover tip names the item and its quantity: ' + tip);
      await pg.eval("TKV.stage.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse'}))"); await pg.sleep(50);
      assert.ok(await pg.eval("document.querySelector('#tkHovTip').hidden"), 'tip goes away when the mouse leaves');
      ok('hovering a mark shows its item and quantity (areas too), nothing written on the plan');
      await pg.eval("tkvMode('measure');tkvTools()"); await pg.sleep(100);
      const mp = await pg.eval("(()=>{const r=TKV.stage.getBoundingClientRect();return [r.left+TKV.t.x+.3*TKV.W*TKV.t.s,r.top+TKV.t.y+.8*TKV.H*TKV.t.s,r.left+TKV.t.x+.6*TKV.W*TKV.t.s]})()");
      await pg.click(mp[0], mp[1]); await pg.sleep(80); await pg.click(mp[2], mp[1]); await pg.sleep(80); await pg.key('Enter'); await pg.sleep(150);
      const mt = await pg.eval("(()=>{const g=document.querySelector('#tkLive [data-meas]');return g?g.textContent:''})()");
      assert.ok(/'/.test(mt), 'the finished measurement stays on the plan with its length: ' + mt);
      await pg.key('Escape'); await pg.sleep(100);
      assert.ok(await pg.eval("!!document.querySelector('#tkLive [data-meas]')"), 'Esc does not clear it (Ken: only Delete or Undo)');
      await pg.eval("tkvMode('pan');tkvLive()"); await pg.sleep(100);
      assert.ok(await pg.eval("!!document.querySelector('#tkLive [data-meas]')&&((TK.data.meas||[]).filter(m=>m.sheet===TKV.id).length)===1"), 'leaving Measure keeps it, saved with the takeoff');
      await pg.eval("tkHistStep(false)"); await pg.sleep(100);
      assert.ok(await pg.eval("!document.querySelector('#tkLive [data-meas]')&&((TK.data.meas||[]).filter(m=>m.sheet===TKV.id).length)===0"), 'Undo takes it away');
      await pg.eval("tkHistStep(true)"); await pg.sleep(100);
      assert.strictEqual(await pg.eval("((TK.data.meas||[]).filter(m=>m.sheet===TKV.id).length)"), 1, 'Redo brings it back');
      const mc = await pg.eval("(()=>{const r=TKV.stage.getBoundingClientRect();return [r.left+TKV.t.x+.45*TKV.W*TKV.t.s,r.top+TKV.t.y+.8*TKV.H*TKV.t.s]})()");
      await pg.eval("tkCtx(" + mc[0] + "," + mc[1] + ")"); await pg.sleep(100);
      assert.ok(await pg.eval("!!document.querySelector('#tkCtx [data-c=measdel]')"), 'right-click on it offers Delete this measurement');
      await pg.eval("document.querySelector('#tkCtx [data-c=measdel]').click()"); await pg.sleep(100);
      assert.ok(await pg.eval("!document.querySelector('#tkLive [data-meas]')&&((TK.data.meas||[]).filter(m=>m.sheet===TKV.id).length)===0"), 'Delete takes it away');
      await pg.eval("tkvMode('measure');tkvTools()"); await pg.sleep(80);
      await pg.eval("TKV.cur=null;TKV.draft=[{x:.3*TKV.W,y:.5*TKV.H}];TKV.cur={x:.5*TKV.W,y:.5*TKV.H};tkvLive()"); await pg.sleep(60);
      assert.ok(await pg.eval("(()=>{const g=document.querySelector('#tkLive [data-meas]');return !!g&&g.querySelectorAll('polygon').length===2&&/'/.test(g.textContent)&&getComputedStyle(document.querySelector('#tkRead')).display==='none'})()"), 'while drawing: the finished look (red line, 2 arrowheads, length on it), no cursor reading');
      await pg.eval("tkvCancel()"); await pg.sleep(60);
      assert.ok(await pg.eval("!document.querySelector('#tkSbMeas').hidden&&document.querySelector('#tkSbMeas [data-meas=seg]').classList.contains('on')"), 'Measure shows Segment (default) / Linear in the status bar');
      await pg.click(mp[0], mp[1]); await pg.sleep(80); await pg.click(mp[2], mp[1]); await pg.sleep(150);
      assert.strictEqual(await pg.eval('TKV.draft.length+":"+((TK.data.meas||[]).filter(m=>m.sheet===TKV.id).length)'), '0:1', 'Segment: the 2nd click finishes, point to point');
      await pg.eval("document.querySelector('#tkSbMeas [data-meas=run]').click()"); await pg.sleep(50);
      await pg.click(mp[0], mp[1]); await pg.sleep(80); await pg.click(mp[2], mp[1]); await pg.sleep(80); await pg.click(mp[2], mp[1] - 60); await pg.sleep(80);
      assert.strictEqual(await pg.eval('TKV.draft.length'), 3, 'Linear keeps going around corners');
      await pg.key('Enter'); await pg.sleep(100);
      assert.strictEqual(await pg.eval("((TK.data.meas||[]).filter(m=>m.sheet===TKV.id).length)+':'+localStorage.getItem('acv.tkMeasLm')"), '2:run', 'Linear finishes on Enter and is remembered');
      await pg.eval("document.querySelector('#tkSbMeas [data-meas=seg]').click();tkvMode('pan');tkvTools()"); await pg.sleep(50);
      assert.ok(await pg.eval("document.querySelector('#tkSbMeas').hidden"), 'the Measure switch hides with other tools');
      ok('Measure: the length stays on the plan after Finish, saved (only Delete / Undo take it away), finished look while drawing; takeoff marks keep none; Segment by default, Linear as the choice');
    });
    await openTk(B, 390, async pg => {
      assert.ok(!(await pg.eval(vis('#tkSb'))), 'no status bar on a phone');
      assert.ok(await pg.eval("document.querySelector('#tkMoreP').contains(document.querySelector('#tkSnap'))"), 'phone keeps Snap in More');
      ok('phone: no status bar; Snap / Ortho stay in More');
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

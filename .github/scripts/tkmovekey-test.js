// Tests the PlanSwift move key (Ken, Dec 6): select marks, press an arrow key, the Move objects box opens with the angle of that arrow
// (0 right, 90 up, 180 left, 270 down); type a distance and every selected mark moves that far, as one undo step. Real clicks and keys.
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
      tkDo({t:'item',v:{id:'w1',code:'362S162-20',unit:'LF',sec:'INTERIOR',color:'#c2185b',h:10}});
      tkDo({t:'item',v:{id:'a1',code:'GWB CLG',unit:'SF',sec:'INTERIOR',color:'#1565c0'}});
      tkDo([{t:'shape',v:{id:'l1',item:'w1',sheet:TKV.id,k:'line',p:[.2,.3,.6,.3]}},{t:'shape',v:{id:'p1',item:'a1',sheet:TKV.id,k:'poly',p:[.3,.5,.5,.5,.5,.7,.3,.7]}}]);
      tkvMode('select');TKV.sel=null;TKV.msel=[];tkvSide();tkvPaint();` + CLEAN); await pg.sleep(300);
    const scr = (x, y) => pg.eval(`(()=>{const r=TKV.stage.getBoundingClientRect();return [r.left+TKV.t.x+${x}*TKV.W*TKV.t.s,r.top+TKV.t.y+${y}*TKV.H*TKV.t.s]})()`);
    const top = () => "(()=>{const ws=document.querySelectorAll('.mwrap');return ws[ws.length-1]})()";
    const moveBtn = async () => { const r = await pg.eval(`(()=>{const b=[...${top()}.querySelectorAll('button')].find(b=>/^Move$/.test(b.textContent.trim())).getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`); await pg.click(r[0], r[1]); await pg.sleep(250); };
    // select the wall with a real click, shift-click the area
    let p = await scr(.4, .3); await pg.click(p[0], p[1]); await pg.sleep(250);
    p = await scr(.4, .6); await pg.click(p[0], p[1], { modifiers: 8 }); await pg.sleep(250);
    assert.deepStrictEqual((await pg.eval('tkvSelIds()')).sort(), ['l1', 'p1'], 'both marks selected');
    // Right arrow: box opens, angle 0
    await pg.key('ArrowRight'); await pg.sleep(300);
    assert.ok(await pg.eval(`!!${top()}&&/Move objects/.test(${top()}.textContent)`), 'arrow key opens Move objects');
    assert.strictEqual(await pg.eval(`${top()}.querySelector('[name=a]').value`), '0', 'right arrow = angle 0');
    await pg.eval(`${top()}.querySelector('[name=d]').value="2'-0\\""`); await moveBtn();
    const l = await pg.eval("tkvShape('l1').p"), a = await pg.eval("tkvShape('p1').p"), dx = 2 / 0.02 / (await pg.eval('TKV.W'));
    assert.ok(Math.abs(l[0] - (.2 + dx)) < 2e-4 && Math.abs(l[1] - .3) < 1e-6 && Math.abs(a[0] - (.3 + dx)) < 2e-4 && Math.abs(a[7] - .7) < 1e-6, 'both moved 2\' right: ' + l + ' / ' + a);
    ok('select two marks, Right arrow, type 2\'-0": both move 2\' to the right');
    // one undo step
    await pg.eval('tkvHistStep(false)'); await pg.sleep(150);
    assert.ok(Math.abs((await pg.eval("tkvShape('l1').p[0]")) - .2) < 1e-6 && Math.abs((await pg.eval("tkvShape('p1').p[0]")) - .3) < 1e-6, 'one Undo puts both back');
    ok('one Ctrl+Z undoes the whole move');
    // Up arrow: angle 90, remembers the last distance, moves up
    await pg.key('ArrowUp'); await pg.sleep(300);
    assert.strictEqual(await pg.eval(`${top()}.querySelector('[name=a]').value`), '90', 'up arrow = angle 90');
    assert.strictEqual(await pg.eval(`${top()}.querySelector('[name=d]').value`), "2'-0\"", 'last distance is filled in');
    await moveBtn();
    const dy = 2 / 0.02 / (await pg.eval('TKV.H'));
    assert.ok(Math.abs((await pg.eval("tkvShape('l1').p[1]")) - (.3 - dy)) < 2e-4, 'moved up');
    ok('Up arrow opens at 90° with the last distance and moves the marks up');
    // Cancel moves nothing; no selection = arrows do nothing here
    const before = await pg.eval("JSON.stringify(tkvShape('l1').p)");
    await pg.key('ArrowLeft'); await pg.sleep(300);
    assert.strictEqual(await pg.eval(`${top()}.querySelector('[name=a]').value`), '180', 'left arrow = 180');
    await pg.eval(`[...${top()}.querySelectorAll('button')].find(b=>/Cancel/.test(b.textContent)).click()`); await pg.sleep(200);
    assert.strictEqual(await pg.eval("JSON.stringify(tkvShape('l1').p)"), before, 'Cancel moves nothing');
    await pg.key('Escape'); await pg.eval('TKV.sel=null;TKV.msel=[];tkvPaint()'); await pg.sleep(100);
    await pg.key('ArrowDown'); await pg.sleep(250);
    assert.ok(!(await pg.eval('!!document.querySelector(".mwrap")')), 'no marks selected: no Move box');
    ok('Cancel moves nothing; with nothing selected the arrows keep their old jobs');
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

// Tests takeoff batch 2 (Ken, Dec 5): drag a whole side of a selected area (both corners move, one undo), Up / Down in the items list
// picks the previous / next item, and Bring to front / Send to back per item (paint order, which area a click picks, both right-click menus).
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
      tkDo({t:'shape',v:{id:'p1',item:'a1',sheet:TKV.id,k:'poly',p:[.2,.2,.5,.2,.5,.5,.2,.5]}});tkDo({t:'shape',v:{id:'p2',item:'a2',sheet:TKV.id,k:'poly',p:[.3,.3,.6,.3,.6,.6,.3,.6]}});
      tkvMode('select');TKV.sel='p1';TKV.msel=['p1'];tkvSide();tkvPaint();` + CLEAN); await pg.sleep(300);
    const X = (fx, fy) => pg.eval(`(()=>{const r=TKV.stage.getBoundingClientRect();return [r.left+TKV.t.x+${fx}*TKV.W*TKV.t.s,r.top+TKV.t.y+${fy}*TKV.H*TKV.t.s]})()`);
    const a = await X(.25, .2), b = await X(.25, .12);
    await pg.drag(a[0], a[1], b[0], b[1], 8); await pg.sleep(200);
    const p = await pg.eval("TK.data.shapes.find(s=>s.id==='p1').p.map(v=>Math.round(v*100)/100)");
    assert.deepStrictEqual(p.slice(0, 4).map(v => Math.round(v * 20) / 20), [.2, .1, .5, .1], 'the top side moved up, both corners: ' + p);
    assert.deepStrictEqual(p.slice(4), [.5, .5, .2, .5], 'the other corners stayed');
    await pg.eval('tkHistStep(false)'); await pg.sleep(150);
    assert.deepStrictEqual(await pg.eval("TK.data.shapes.find(s=>s.id==='p1').p"), [.2, .2, .5, .2, .5, .5, .2, .5], 'one undo puts the side back');
    ok('drag a side of a selected area: the whole side moves (both corners), one Ctrl+Z undoes it');

    await pg.eval("tkvArmItem('a1');tkvMode('select');TKV.sel=null;TKV.msel=[];tkvSide();" + CLEAN); await pg.sleep(150);
    await pg.eval("document.activeElement&&document.activeElement.blur&&document.activeElement.blur()");
    await pg.key('ArrowDown'); await pg.sleep(150); const i1 = await pg.eval('TKV.item');
    await pg.key('ArrowDown'); await pg.sleep(150); const i2 = await pg.eval('TKV.item');
    await pg.key('ArrowUp'); await pg.sleep(150); const i3 = await pg.eval('TKV.item');
    assert.deepStrictEqual([i1, i2, i3], ['a2', 'a3', 'a2'], 'Down, Down, Up walks the items list');
    assert.ok(await pg.eval("document.querySelector('#tkSide .tkit.on').dataset.it==='a2'"), 'the list shows the picked item');
    ok('items list: Up / Down picks the previous / next item');

    const ord = () => pg.eval("(()=>{const h=document.querySelector('#tkShapes').innerHTML.toLowerCase(),a=h.indexOf('#1e88e5'),b=h.indexOf('#e53935');return a<0||b<0?'':a<b?'p1,p2':'p2,p1'})()");
    const o0 = await ord();
    const mid = await X(.4, .4);
    const pick0 = await pg.eval(`tkvHit(tkvImg(${mid[0]},${mid[1]}))`);
    await pg.eval("tkItemOrder('a1',true)"); await pg.sleep(150);
    const o1 = await ord(), pick1 = await pg.eval(`tkvHit(tkvImg(${mid[0]},${mid[1]}))`);
    assert.strictEqual(o1, 'p2,p1', 'A1 brought to front draws last (on top): ' + o0 + ' -> ' + o1);
    assert.strictEqual(pick1, 'p1', 'a click inside both areas picks the one on top (was ' + pick0 + ')');
    await pg.eval("tkItemOrder('a1',false)"); await pg.sleep(150);
    assert.strictEqual(await ord(), 'p1,p2', 'Send to back draws it first');
    await pg.eval('tkHistStep(false)'); await pg.sleep(150);
    assert.strictEqual(await ord(), 'p2,p1', 'Ctrl+Z undoes the order change');
    assert.ok(/\['zfront','⬆ Bring to front'\],\['zback','⬇ Send to back'\]/.test(html), 'in the items list right-click menu');
    assert.ok(/add\('mfront','⬆ Bring to front \('/.test(html) && /add\('mback','⬇ Send to back \('/.test(html), 'in the right-click menu on the drawing');
    ok('Bring to front / Send to back: paint order, click picks the top area, undo, both menus');
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

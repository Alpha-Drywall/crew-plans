// Tests labels on takeoff marks (Ken, Dec 7: "too much", MSA Elko A2.1 full of "3068" / "ROW T12" boxes): by default a mark's height / note
// label shows only while the mark is selected (click / tap) and in the hover tip; ⚙ Labels on marks = On shows them always (items with labels on).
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
    // like the Elko takeoff: items with labels on (L) and a note on every mark
    await pg.eval(`if(TKE.on)tkEstSet(false);tkvwSet({by:'item'});tkDo({t:'scale',sheet:TKV.id,v:{fpp:0.02,label:'x'}});
      tkDo({t:'item',v:{id:'d1',code:'HM',unit:'EA',sec:'HMDFS',color:'#1e88e5',tag:'L'}});tkDo({t:'item',v:{id:'w1',code:'T13',unit:'LF',sec:'INTERIOR',color:'#c2185b',tag:'L'}});
      tkDo([{t:'shape',v:{id:'c1',item:'d1',sheet:TKV.id,k:'count',p:[.3,.3],note:'3068'}},{t:'shape',v:{id:'c2',item:'d1',sheet:TKV.id,k:'count',p:[.5,.5],note:'6070 CASED'}},{t:'shape',v:{id:'l1',item:'w1',sheet:TKV.id,k:'line',p:[.2,.6,.6,.6],note:'ROW T12'}}]);
      tkvMode('pan');TKV.sel=null;TKV.msel=[];tkvSide();tkvPaint();` + CLEAN); await pg.sleep(300);
    const tags = () => pg.eval("[...document.querySelectorAll('#tkLive [data-tags] text')].map(t=>t.textContent).sort().join('|')");
    assert.strictEqual(await pg.eval("tkdrGet().mkTag"), 'off', 'the setting starts Off');
    assert.strictEqual(await tags(), '', 'no labels on the plan by default, even for items with labels on');
    ok('labels are off by default');

    const X = (fx, fy) => pg.eval(`(()=>{const r=TKV.stage.getBoundingClientRect();return [r.left+TKV.t.x+${fx}*TKV.W*TKV.t.s,r.top+TKV.t.y+${fy}*TKV.H*TKV.t.s]})()`);
    const a = await X(.3, .3);
    await pg.eval("tkvMode('select')"); await pg.sleep(100);
    await pg.click(a[0], a[1]); await pg.sleep(250);
    assert.strictEqual(await pg.eval('TKV.sel'), 'c1', 'the click picks the door mark');
    assert.strictEqual(await tags(), '3068', 'only the selected mark shows its label');
    await pg.eval("TKV.sel=null;TKV.msel=[];tkvPaint()"); await pg.sleep(150);
    assert.strictEqual(await tags(), '', 'gone again when nothing is selected');
    ok('selecting a mark shows just its label');

    const b = await X(.5, .5);
    await pg.eval("tkvMode('pan')"); await pg.sleep(100);
    await pg.eval(`(()=>{const e=new PointerEvent('pointermove',{clientX:${b[0]},clientY:${b[1]},pointerId:1,pointerType:'mouse',bubbles:true});TKV.stage.dispatchEvent(e)})()`); await pg.sleep(200);
    const tip = await pg.eval("(()=>{const t=document.querySelector('#tkHovTip');return t&&!t.hidden?t.textContent:''})()");
    assert.ok(/6070 CASED/.test(tip), 'the hover tip shows the mark\'s label: ' + tip);
    assert.strictEqual(await tags(), '', 'hovering does not write it on the plan');
    ok('hovering a mark shows its label in the tip');

    await pg.eval("tkdrSet({mkTag:'on'})"); await pg.sleep(200);
    assert.strictEqual(await tags(), '3068|6070 CASED|ROW T12', 'On shows them all');
    await pg.eval("tkdrSet({mkTag:'off'})"); await pg.sleep(200);
    assert.strictEqual(await tags(), '', 'Off hides them all');
    assert.ok(html.includes("{label:'Labels on marks',v:d.mkTag,"), 'the switch is in ⚙ settings');
    ok('⚙ Labels on marks: On shows all, Off hides');

    await pg.eval("tkDo({t:'item',v:{id:'w1',tag:null}});tkvPaint()"); await pg.sleep(100);
    await pg.eval("tkpItemCtx('w1',300,300,{d:TK.data,hide:TKV.hide},a=>tkpDo(a),()=>{})"); await pg.sleep(150);
    await pg.eval("document.querySelector('#tkCtx [data-ic=htag]').click()"); await pg.sleep(200);
    assert.strictEqual(await pg.eval("tkdrGet().mkTag"), 'on', 'turning an item\'s labels on turns the switch on so they show');
    ok('Show height labels on an item turns the switch on');
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

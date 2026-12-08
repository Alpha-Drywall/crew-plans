// Tests height / note labels on walls (Ken, Dec 5): off by default, turned on per item (item form size Off / small / medium / large, or right-click),
// the same small size on screen at any zoom, one per run, not on top of each other, and a click on one selects its wall.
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
      tkDo({t:'item',v:{id:'w1',code:'W1',unit:'LF',sec:'INTERIOR',color:'#c2185b',h:9}});tkDo({t:'item',v:{id:'w2',code:'W2',unit:'LF',sec:'INTERIOR',color:'#1e88e5',h:9}});
      tkDo([{t:'shape',v:{id:'l1',item:'w1',sheet:TKV.id,k:'line',p:[.2,.3,.3,.3],h:22}},{t:'shape',v:{id:'l2',item:'w1',sheet:TKV.id,k:'line',p:[.3,.3,.4,.3],h:22}},{t:'shape',v:{id:'l3',item:'w2',sheet:TKV.id,k:'line',p:[.22,.302,.38,.302],h:10}}]);
      tkvMode('pan');tkvSide();tkvPaint();` + CLEAN); await pg.sleep(300);
    const tags = () => pg.eval("[...document.querySelectorAll('#tkLive [data-tags] text')].map(t=>t.textContent).join('|')");
    assert.strictEqual(await tags(), '', 'height labels are off by default');
    await pg.eval("tkDo({t:'item',v:{id:'w1',tag:'M'}});tkDo({t:'item',v:{id:'w2',tag:'M'}});tkdrSet({mkTag:'on'});tkvPaint()"); await pg.sleep(150);
    assert.strictEqual(await tags(), "@22'-0\"|@10'-0\"", 'turned on: one @22 for the 2-wall run, one @10');
    const box = () => pg.eval("[...document.querySelectorAll('#tkLive [data-tags] rect')].map(r=>r.getBoundingClientRect()).map(b=>[b.left,b.top,b.right,b.bottom])");
    const fpx = () => pg.eval("document.querySelector('#tkLive [data-tags] text').getBoundingClientRect().height");
    const b = await box();
    assert.ok(!(b[0][0] < b[1][2] && b[0][2] > b[1][0] && b[0][1] < b[1][3] && b[0][3] > b[1][1]), 'the two labels do not cover each other: ' + JSON.stringify(b));
    const f1 = await fpx(); await pg.eval("TKV.t.s*=3;tkvT()"); await pg.sleep(150); const f2 = await fpx();
    assert.ok(f1 > 8 && f1 < 18 && Math.abs(f1 - f2) < 2, 'the same small size on screen at any zoom: ' + f1 + ' / ' + f2);
    await pg.eval("tkvFit()"); await pg.sleep(150);
    await pg.eval("tkDo({t:'item',v:{id:'w2',tag:'L'}});tkvPaint()"); await pg.sleep(100);
    const big = await pg.eval("[...document.querySelectorAll('#tkLive [data-tags] text')].find(t=>t.textContent.includes('10')).getBoundingClientRect().height");
    assert.ok(big > f1 + 2, 'Large makes it bigger: ' + big + ' vs ' + f1);
    ok('height labels: off by default, per item on (one per run), small and the same size at any zoom, not on top of each other, size choice');
    const c = await pg.eval("(()=>{const r=[...document.querySelectorAll('#tkLive [data-tags] rect')][0].getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()");
    await pg.eval("tkvMode('select');tkvTools()"); await pg.sleep(80);
    await pg.click(c[0], c[1]); await pg.sleep(200);
    assert.ok(['l1', 'l2'].includes(await pg.eval('TKV.sel')), 'clicking a label selects its wall: ' + await pg.eval('TKV.sel'));
    ok('clicking a height label selects its wall');
    await pg.eval("TKV.sel=null;TKV.msel=[];tkvPaint()"); // a selected mark always shows its own label (Dec 7), so unselect first
    await pg.eval("tkpItemCtx('w1',300,300,{d:TK.data,hide:TKV.hide},tkpDo,()=>{})"); await pg.sleep(80);
    assert.ok(await pg.eval("/Hide height labels/.test(document.querySelector('#tkCtx [data-ic=htag]').textContent)"), 'right-click on the item offers Hide height labels');
    await pg.eval("document.querySelector('#tkCtx [data-ic=htag]').click()"); await pg.sleep(150);
    assert.strictEqual(await tags(), "@10'-0\"", 'hidden for that item only');
    assert.ok(/Height labels on the plan/.test(html) && /\['off','Off'\],\['S','On, small'\],\['M','On, medium'\],\['L','On, large'\]/.test(html), 'the item form has Height labels Off / small / medium / large');
    ok('item right-click: Show / Hide height labels; item form: Off / small / medium / large');
    if (process.env.SHOT) await pg.shotV(process.env.SHOT);
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

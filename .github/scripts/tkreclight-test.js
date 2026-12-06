// Tests the Record light (Ken, Dec 6): green when ready, red while recording, using real mouse clicks on the Record button and the item light.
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
    await pg.eval(`if(TKE.on)tkEstSet(false);tkvwSet({by:'item'});tkDo({t:'item',v:{id:'w1',code:'362S162-20 FF14 G28',unit:'LF',sec:'INTERIOR',color:'#c2185b',h:14}});tkvSide();tkvPaint();` + CLEAN); await pg.sleep(300);
    const SEL = '#tkRb [data-rp="[data-tm=draw]"]';
    const light = () => pg.eval(`(()=>{const L=document.querySelector('${SEL} .rbled');return getComputedStyle(L).fill})()`);
    const center = sel => pg.eval(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
    const GREEN = 'rgb(46, 204, 82)', RED = 'rgb(240, 48, 42)';
    assert.strictEqual(await light(), GREEN, 'ready: the Record light is green');
    let c = await center('#tkSide [data-rec="w1"]'); await pg.click(c[0], c[1]); await pg.sleep(300);
    assert.strictEqual(await pg.eval('tkvRec()'), true, 'clicking the item light starts recording');
    assert.strictEqual(await light(), RED, 'recording (from the item light): the Record light is red');
    c = await center(SEL); await pg.click(c[0], c[1]); await pg.sleep(300);
    assert.strictEqual(await pg.eval('tkvRec()'), false, 'clicking Record stops recording');
    assert.strictEqual(await light(), GREEN, 'stopped: green again');
    await pg.click(c[0], c[1]); await pg.sleep(300);
    assert.strictEqual(await pg.eval('tkvRec()'), true, 'clicking Record again records');
    assert.strictEqual(await light(), RED, 'recording (from the Record button): red');
    await pg.click(c[0], c[1]); await pg.sleep(300);
    assert.strictEqual(await light(), GREEN, 'and green when it stops');
    await pg.key('Escape'); await pg.sleep(200);
    assert.strictEqual(await light(), GREEN, 'Esc: still green');
    ok('Record light: green when ready, red while recording, by real clicks on the item light and the Record button');
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

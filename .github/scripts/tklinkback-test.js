// Phone takeoff (390 px, real taps): tap a detail link in the takeoff, the other sheet opens with ‹ Back to <sheet>, and that button returns to the sheet
// it came from at the same zoom. The button goes away once it has taken you back.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const clickEl = async (pg, sel) => {
  const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return b.width>0?[b.left+b.width/2,b.top+b.height/2]:null})()`);
  assert.ok(r, 'on screen: ' + sel); await pg.click(r[0], r[1]);
};
(async () => {
  const B = await launch();
  if (!B) { console.log('no Chrome found: browser checks skipped'); console.log(n + ' passed'); return; }
  try {
    const pg = await openApp(B, { width: 390, height: 844, app: html, mock: MOCK, init: BASE_INIT + SEED });
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000);
    await pg.sleep(800); await pg.eval(CLEAN);
    /* s1 = A1.01 has a bubble 12/A1.02 to the second sheet; s2 = A1.02 has detail 12's title */
    await pg.eval("LNK.c.s1={v:1,refs:[{d:'12',s:'A1.02',x:.3,y:.4,r:.008}],anc:[]};LNK.c.s2={v:1,refs:[],anc:[{d:'12',x:.6,y:.7}]};tkLnkLoad()");
    await pg.sleep(400);
    assert.strictEqual(await pg.eval("TKV.id"), 's1', 'opens on A1.01');
    assert.strictEqual(await pg.eval("!!document.querySelector('#tkLnkBk')"), false, 'no Back button before any jump');
    const t0 = await pg.eval('JSON.stringify(TKV.t)');
    await clickEl(pg, '#tkBoard #lnkLayer .lnk[title="12/A1.02"]');
    await pg.wait("TKV&&TKV.id==='s2'&&TKV.W>0", 10000); await pg.sleep(400);
    const back = await pg.eval("(()=>{const b=document.querySelector('#tkLnkBk');if(!b)return null;const r=b.getBoundingClientRect();return {text:b.textContent.trim(),w:r.width,h:r.height,inStage:!!TKV.stage&&TKV.stage.contains(b)}})()");
    assert.ok(back && back.inStage, 'after the jump, the Back button is on the sheet: ' + JSON.stringify(back));
    assert.strictEqual(back.text, '‹ Back to A1.01', 'the Back button names the sheet it returns to: ' + back.text);
    assert.ok(back.w > 0 && back.h > 0, 'the Back button is visible at phone width');
    ok('phone: a link jump to A1.02 shows ‹ Back to A1.01');
    await clickEl(pg, '#tkLnkBk');
    await pg.wait("TKV&&TKV.id==='s1'&&TKV.W>0", 10000); await pg.sleep(400);
    assert.strictEqual(await pg.eval("!!document.querySelector('#tkLnkBk')"), false, 'the Back button goes away once it has returned');
    assert.strictEqual(await pg.eval('JSON.stringify(TKV.t)'), t0, 'the return is at the same zoom and place it jumped from');
    ok('phone: ‹ Back to A1.01 returns to A1.01 at the same zoom, and the button clears');
    console.log(n + ' passed');
  } finally { await B.close(); }
})().catch(e => { console.error(e); process.exit(1); });

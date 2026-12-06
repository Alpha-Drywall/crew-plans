// Takeoff, phone (390 px) with real taps: a link jump, adjust the view on the sheet it went to, tap 📌 Save this view for this link;
// the next tap on that link opens at that view. Then ‹ Back returns to the sheet it came from.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const clickEl = async (pg, sel) => {
  const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return b.width>0?[b.left+b.width/2,b.top+b.height/2]:null})()`);
  assert.ok(r, 'on screen: ' + sel); await pg.click(r[0], r[1]);
};
(async () => {
  const B = await launch();
  if (!B) { console.log('no Chrome found: browser checks skipped'); return; }
  try {
    const pg = await openApp(B, { width: 390, height: 844, app: html, mock: MOCK, init: BASE_INIT + SEED });
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000);
    await pg.sleep(800); await pg.eval(CLEAN);
    await pg.eval("LNK.c.s1={v:1,refs:[{d:'12',s:'A1.02',x:.3,y:.4,r:.008}],anc:[]};LNK.c.s2={v:1,refs:[],anc:[{d:'12',x:.6,y:.7}]};tkLnkLoad()"); await pg.sleep(400);
    await clickEl(pg, '#tkBoard #lnkLayer .lnk[title="12/A1.02"]'); await pg.wait("TKV&&TKV.id==='s2'&&TKV.W>0", 10000); await pg.sleep(400);
    assert.ok(await pg.eval("!!document.querySelector('#tkLnkSv')&&document.querySelector('#tkLnkSv').getBoundingClientRect().width>0"), 'the takeoff shows Save this view after a link jump');
    await pg.eval("(()=>{const r=TKV.stage.getBoundingClientRect();TKV.t={s:TKV.t.s*2.2,x:r.width*.4-.2*TKV.W*TKV.t.s*2.2,y:r.height*.55-.5*TKV.H*TKV.t.s*2.2};tkvT()})()"); await pg.sleep(200);
    await clickEl(pg, '#tkLnkSv'); await pg.wait("(LNK.c.s1.refs||[]).some(x=>x.z)", 8000); await pg.sleep(200);
    const z = JSON.parse(await pg.eval("JSON.stringify(LNK.c.s1.refs[0].z)"));
    assert.ok(z && z.k > 0, 'the view is saved on the link: ' + JSON.stringify(z));
    await clickEl(pg, '#tkLnkBk'); await pg.wait("TKV&&TKV.id==='s1'&&TKV.W>0", 10000); await pg.sleep(300);
    await clickEl(pg, '#tkBoard #lnkLayer .lnk[title="12/A1.02"]'); await pg.wait("TKV&&TKV.id==='s2'&&TKV.W>0", 10000); await pg.sleep(400);
    const rr = JSON.parse(await pg.eval("(()=>{const r=TKV.stage.getBoundingClientRect();return JSON.stringify({cx:(r.width/2-TKV.t.x)/(TKV.t.s*TKV.W),cy:(r.height/2-TKV.t.y)/(TKV.t.s*TKV.H),s:TKV.t.s*Math.max(TKV.W,TKV.H)/Math.min(r.width,r.height)})})()"));
    assert.ok(Math.abs(rr.cx - z.x) < .01 && Math.abs(rr.cy - z.y) < .01, 'the tap opens at the saved place: ' + JSON.stringify({ rr, z }));
    assert.ok(Math.abs(rr.s - z.k) / z.k < .02, 'and at the saved zoom: ' + JSON.stringify({ rr, z }));
    console.log('ok - takeoff at 390 px: link jump, save this view, and the next tap opens that view');
    console.log('1 passed');
  } finally { await B.close(); }
})().catch(e => { console.error(e); process.exit(1); });

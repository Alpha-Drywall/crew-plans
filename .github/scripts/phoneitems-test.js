// Tests the phone takeoff Items page (Ken, Dec 5): on a phone the takeoff opens on the plan with Items closed; Items opens the list as a full page
// (plan, sheet tabs and tools hidden) and turns into ✕ Close items; picking an item closes it so the plan is ready; with the search box in use
// only the search and the list show (room for the keyboard). Computers keep the side panel. SHOTS=<dir> saves screenshots.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222', SHOTS = process.env.SHOTS;
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
async function open(B, w, h) {
  const pg = await openApp(B, { width: w, height: h, app: html, mock: MOCK, init: BASE_INIT + SEED });
  await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
  await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
  await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
  await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000);
  await pg.sleep(800); await pg.eval(CLEAN);
  await pg.eval("TK.data.items.length=0;TK.data.shapes.length=0;['Wall A1','Wall A2','Ceiling GWB'].forEach((c,i)=>TK.data.items.push({id:'i'+i,code:c,unit:i<2?'LF':'SF',color:['#e53935','#1e88e5','#43a047'][i]}));TKV.item='i0';tkvSide();tkvTools()");
  await pg.sleep(200); return pg;
}
const VIS = "(s=>{const e=document.querySelector(s);if(!e)return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).display!=='none'})";
(async () => {
  let B = await launch();
  try {
    const pg = await open(B, 375, 740);
    try {
      const st = () => pg.eval(`({stage:${VIS}('#tkStage'),side:${VIS}('#tkSide'),tools:${VIS}('#tkv .vtools'),tabs:${VIS}('#tkv .tktabs'),lbl:document.querySelector('#tkPanT').textContent.trim(),sideH:Math.round(document.querySelector('#tkSide').getBoundingClientRect().height),vh:innerHeight})`);
      let a = await st();
      assert.deepStrictEqual([a.stage, a.side, a.tools, a.lbl], [true, false, true, '☰ Items'], 'a phone opens on the plan with Items closed: ' + JSON.stringify(a));
      ok('phone: the takeoff opens on the plan, Items closed');
      await pg.eval("document.querySelector('#tkPanT').click()"); await pg.sleep(300); a = await st();
      assert.deepStrictEqual([a.stage, a.side, a.tools, a.tabs, a.lbl], [false, true, false, false, '✕ Close items'], 'Items = full page: ' + JSON.stringify(a));
      assert.ok(a.sideH > a.vh * 0.75, 'the list takes most of the page (' + a.sideH + ' of ' + a.vh + ')');
      ok('Items opens a full page (plan, sheet tabs and tools hidden) and the button reads ✕ Close items');
      if (SHOTS) await pg.shotV(path.join(SHOTS, 'phone-items.png'));
      await pg.eval("document.querySelector('#tkQ').focus()"); await pg.sleep(200);
      const f = await pg.eval(`({hd:${VIS}('#tkSide .tkhd'),seg:${VIS}('#tkSide .tkpseg'),sort:${VIS}('#tkSide .tkpsort'),foot:${VIS}('#tkSide .tkpfoot'),q:${VIS}('#tkQ'),list:${VIS}('#tkpL'),qTop:Math.round(document.querySelector('#tkQ').getBoundingClientRect().top-document.querySelector('#tkSide').getBoundingClientRect().top)})`);
      assert.deepStrictEqual(f, { hd: false, seg: false, sort: false, foot: false, q: true, list: true, qTop: f.qTop }, 'typing: only search + list: ' + JSON.stringify(f)); assert.ok(f.qTop < 20, 'search sits at the top');
      ok('typing in the search: only the search box and the list show (room for the keyboard)');
      await pg.eval("document.querySelector('#tkQ').blur()"); await pg.sleep(100);
      await pg.eval("document.querySelector('#tkSide [data-it=i1] .grow').click()"); await pg.sleep(400); a = await st();
      assert.deepStrictEqual([a.stage, a.side, a.lbl], [true, false, '☰ Items'], 'a pick closes the list'); assert.strictEqual(await pg.eval('TKV.item'), 'i1', 'the item is picked');
      ok('picking an item closes the list and the plan is ready with that item');
      await pg.eval("document.querySelector('#tkPanT').click()"); await pg.sleep(200); await pg.eval("document.querySelector('#tkPanT').click()"); await pg.sleep(200); a = await st();
      assert.deepStrictEqual([a.stage, a.side], [true, false], 'Items again closes it');
      ok('tapping the button again closes it');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  B = await launch();
  try {
    const pg = await open(B, 1440, 900);
    try {
      const a = await pg.eval(`({stage:${VIS}('#tkStage'),side:${VIS}('#tkSide'),lbl:document.querySelector('#tkPanT').textContent.trim()})`);
      assert.deepStrictEqual(a, { stage: true, side: true, lbl: '☰ Items' }, 'computer: plan and side panel together');
      ok('computer: unchanged, plan and side panel together');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

// A link can carry its own view: after a jump, zoom the detail sheet to the view you want and tap "📌 Save this view for this link";
// the next tap on that link opens the sheet at that view. Real taps at phone width (390 px) and the computer (1440 px).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
const LINKS = "LNK.c.js1={v:1,refs:[{d:'12',s:'A501',x:.3,y:.4,r:.006}],anc:[]};LNK.c.js5={v:1,refs:[],anc:[{d:'12',x:.7,y:.75}]};LNK.c.js4={v:1,refs:[],anc:[]}";
async function withApp(B, w, fn) {
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK0, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
    await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#tabBody .grid .sheet')", 15000);
    await pg.eval(LINKS);
    return await fn(pg);
  } finally { await pg.close(); }
}
const clickEl = async (pg, sel) => {
  const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return b.width>0?[b.left+b.width/2,b.top+b.height/2]:null})()`);
  assert.ok(r, 'on screen: ' + sel); await pg.click(r[0], r[1]);
};
const open = async (pg, id) => { await pg.eval("openSheet('" + id + "')"); await pg.wait("V&&V.id==='" + id + "'&&V.W>0&&V.lnk!==undefined", 15000); await pg.sleep(200); };
async function run(B, w) {
  return withApp(B, w, async pg => {
    await pg.eval("S.tab='plans';render()"); await pg.sleep(200);
    await open(pg, 'js1');
    /* first jump: no view saved yet, so the detail opens at its title */
    await clickEl(pg, '#lnkLayer .lnk[title="12/A501"]'); await pg.wait("V&&V.id==='js5'&&V.W>0&&!LNK.pend", 10000); await pg.sleep(300);
    const saveBtn = await pg.eval("!!document.querySelector('#lnkSaveV')&&document.querySelector('#lnkSaveV').getBoundingClientRect().width>0");
    assert.ok(saveBtn, 'after a jump by link, the Save view button shows');
    /* the reader zooms to a view of its own: pinch-like change of zoom and pan (set the transform as a pan/zoom does) */
    await pg.eval("(()=>{const r=V.stage.getBoundingClientRect();V.t={s:V.t.s*2.2,x:r.width*.4-.2*V.W*V.t.s*2.2,y:r.height*.55-.5*V.H*V.t.s*2.2};applyT()})()"); await pg.sleep(200);
    const want = await pg.eval("JSON.stringify(V.t)");
    await clickEl(pg, '#lnkSaveV'); await pg.wait("(LNK.c.js1.refs||[]).some(x=>x.z)", 8000); await pg.sleep(200);
    const z = await pg.eval("JSON.stringify(LNK.c.js1.refs[0].z)");
    assert.ok(z && z !== 'null', 'the view is saved on the link: ' + z);
    /* back to A1.01, then tap the same link: it opens at the saved view, not at the title */
    await clickEl(pg, '#lnkBack'); await pg.wait("V&&V.id==='js1'&&V.W>0&&!LNK.pend", 10000); await pg.sleep(300);
    await clickEl(pg, '#lnkLayer .lnk[title="12/A501"]'); await pg.wait("V&&V.id==='js5'&&V.W>0&&!LNK.pend", 10000); await pg.sleep(400);
    const got = await pg.eval("JSON.stringify(V.t)"), g = JSON.parse(got), w0 = JSON.parse(want);
    assert.ok(Math.abs(g.s - w0.s) / w0.s < .02, 'same zoom as saved: ' + g.s + ' vs ' + w0.s);
    const rr = await pg.eval("(()=>{const r=V.stage.getBoundingClientRect();return {cx:(r.width/2-V.t.x)/(V.t.s*V.W),cy:(r.height/2-V.t.y)/(V.t.s*V.H)}})()");
    const zz = JSON.parse(z);
    assert.ok(Math.abs(rr.cx - zz.x) < .01 && Math.abs(rr.cy - zz.y) < .01, 'same place as saved: ' + JSON.stringify({ rr, zz }));
    return true;
  });
}
(async () => {
  const B = await launch();
  if (!B) { console.log('no Chrome found: browser checks skipped'); console.log(n + ' passed'); return; }
  try {
    for (const w of [390, 1440]) { await run(B, w); ok('link view at ' + w + ' px: save on the destination, the next tap opens that view (zoom and place)'); }
    console.log(n + ' passed');
  } finally { await B.close(); }
})().catch(e => { console.error(e); process.exit(1); });

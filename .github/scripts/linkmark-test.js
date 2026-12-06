// Link markers: when a link is added, the shape and color can be picked (hexagon, red, ...); the bubble is drawn that way, and the
// last pick is remembered for the next Add. Plans (computer, 1440 px) and takeoff (phone, 390 px).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
/* fill the Add link form the way a person does (the fields), then press Save link */
const fillForm = async (pg, to, sh, col) => {
  await pg.wait("!!document.querySelector('.mwrap form [name=\"to\"]')", 8000);
  const pre = await pg.eval("JSON.stringify({sh:document.querySelector('.mwrap form [name=\"sh\"]').value,col:document.querySelector('.mwrap form [name=\"col\"]').value})");
  await pg.eval(`(()=>{const f=document.querySelector('.mwrap form');f.querySelector('[name="to"]').value=${JSON.stringify(to)};f.querySelector('[name="sh"]').value=${JSON.stringify(sh)};f.querySelector('[name="col"]').value=${JSON.stringify(col)};f.requestSubmit()})()`);
  return JSON.parse(pre);
};

async function plans(B) {
  const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK0, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#tabBody .grid .sheet')", 15000);
    await pg.eval("LNK.c.js1={v:1,refs:[],anc:[]};LNK.c.js5={v:1,refs:[],anc:[]};localStorage.removeItem('acv.linkMark')");
    await pg.eval("S.tab='plans';render()"); await pg.sleep(200);
    await pg.eval("openSheet('js1')"); await pg.wait("V&&V.id==='js1'&&V.W>0&&V.lnk!==undefined", 15000); await pg.sleep(200);
    await pg.eval("setMode('link')"); await pg.sleep(200);
    /* first add: the default is a blue circle; pick a red hexagon */
    await pg.eval("setTimeout(()=>lnkAdd({x:.5,y:.5}),0)");
    const pre1 = await fillForm(pg, '12/A501', 'h', 'r');
    assert.deepStrictEqual(pre1, { sh: 'c', col: 'b' }, 'the first Add starts on the default (circle, blue)');
    await pg.wait("(LNK.c.js1.refs||[]).length===1", 8000); await pg.sleep(300);
    const ref = JSON.parse(await pg.eval("JSON.stringify(LNK.c.js1.refs[0])"));
    assert.ok(ref.sh === 'h' && ref.col === 'r', 'the link stores the picked shape and color: ' + JSON.stringify(ref));
    assert.ok(await pg.eval("!!document.querySelector('#lnkLayer .lnk.lsh-h')"), 'the bubble is drawn as a hexagon');
    assert.ok(await pg.eval("(document.querySelector('#lnkLayer .lnk.lsh-h').getAttribute('style')||'').indexOf('#dc2626')>=0"), 'and in red');
    /* the next Add starts on the last pick (no picking every time) */
    await pg.eval("setTimeout(()=>lnkAdd({x:.2,y:.2}),0)");
    const pre2 = await fillForm(pg, '13/A501', 'c', 'b');
    assert.deepStrictEqual(pre2, { sh: 'h', col: 'r' }, 'the next Add starts on the last shape and color: ' + JSON.stringify(pre2));
    await pg.wait("(LNK.c.js1.refs||[]).length===2", 8000); await pg.sleep(200);
    assert.ok(JSON.parse(await pg.eval("JSON.stringify(LNK.c.js1.refs[1])")).sh === undefined, 'a circle in the default blue is stored with no marks (same file as before)');
    /* a red hexagon's Copy carries its marks to Paste */
    const cp = JSON.parse(await pg.eval("JSON.stringify(LNK.c.js1.refs[0])"));
    await pg.eval("lnkClipSet(" + JSON.stringify(cp) + ")");
    assert.deepStrictEqual(await pg.eval("({sh:LNK_CLIP.sh,col:LNK_CLIP.col})"), { sh: 'h', col: 'r' }, 'Copy keeps the shape and color');
    return true;
  } finally { await pg.close(); }
}

async function takeoff(B) {
  const pg = await openApp(B, { width: 390, height: 844, app: html, mock: MOCK0, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000);
    await pg.sleep(800); await pg.eval(CLEAN);
    await pg.eval("LNK.c.s1={v:1,refs:[],anc:[]};localStorage.setItem('acv.linkMark',JSON.stringify({sh:'d',col:'g'}));tkLnkLoad()"); await pg.sleep(400);
    await pg.eval("setTimeout(()=>tkLnkAdd({x:.4,y:.4}),0)");
    const pre = await fillForm(pg, '14/A1.02', 'd', 'g');
    assert.deepStrictEqual(pre, { sh: 'd', col: 'g' }, 'takeoff Add starts on the last shape and color');
    await pg.wait("(LNK.c.s1.refs||[]).length===1", 8000); await pg.sleep(300);
    assert.ok(await pg.eval("!!document.querySelector('#tkBoard #lnkLayer .lnk.lsh-d')"), 'takeoff: the bubble is drawn as a diamond');
    assert.ok(JSON.parse(await pg.eval("JSON.stringify(LNK.c.s1.refs[0])")).col === 'g', 'takeoff: stored with the color');
    return true;
  } finally { await pg.close(); }
}

(async () => {
  const B = await launch();
  if (!B) { console.log('no Chrome found: browser checks skipped'); console.log(n + ' passed'); return; }
  try {
    await plans(B); ok('plans at 1440 px: pick a hexagon in red, drawn that way, next Add starts on the same pick, Copy keeps it');
    await takeoff(B); ok('takeoff at 390 px: Add link starts on the last pick, drawn as a diamond in green');
    console.log(n + ' passed');
  } finally { await B.close(); }
})().catch(e => { console.error(e); process.exit(1); });

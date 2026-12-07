// Movable link bubbles, with real mouse drags: a plain drag does not move a marker; after Move is chosen in its menu, a drag moves it
// and saves its new spot; Undo puts it back; a short press (under 6 px) does not move it. Plans in link mode (computer, 1440 px) and takeoff (phone, 390 px).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
const BID = '22222222-2222-4222-8222-222222222222';
const LINKS = "LNK.c.js1={v:1,refs:[{d:'12',s:'A501',x:.3,y:.4,r:.006}],anc:[]};LNK.c.js5={v:1,refs:[],anc:[{d:'12',x:.7,y:.75}]};LNK.c.js4={v:1,refs:[],anc:[]}";
const TLINKS = "LNK.c.s1={v:1,refs:[{d:'12',s:'A1.02',x:.3,y:.4,r:.008}],anc:[]};LNK.c.s2={v:1,refs:[],anc:[{d:'12',x:.6,y:.7}]}";
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const centre = async (pg, sel) => {
  const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return b.width>0?[b.left+b.width/2,b.top+b.height/2]:null})()`);
  assert.ok(r, 'on screen: ' + sel); return r;
};
const clickEl = async (pg, sel) => { const r = await centre(pg, sel); await pg.click(r[0], r[1]); };
const undoBtn = async pg => { const r = await pg.eval(`(()=>{const b=[...document.querySelectorAll('#toasts button')].find(x=>/undo/i.test(x.textContent));if(!b)return null;const q=b.getBoundingClientRect();return [q.left+q.width/2,q.top+q.height/2]})()`); assert.ok(r, 'an Undo button is showing'); await pg.click(r[0], r[1]); };

/* choose Move in the marker's menu (right-click), as a person does; the marker can then be dragged */
const moveOn = async (pg, bubbleSel) => {
  await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(bubbleSel)});const r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2}))})()`);
  /* the marker's own Move row comes right after its Resize row (the page also has a Move tool) */
  const pick = "(()=>{const bs=[...document.querySelectorAll('button')];const i=bs.findIndex(x=>x.textContent.trim()==='Resize');return i>=0&&bs[i+1]&&bs[i+1].textContent.trim()==='Move'})()";
  await pg.wait(pick, 8000);
  await pg.eval("(()=>{const bs=[...document.querySelectorAll('button')];const i=bs.findIndex(x=>x.textContent.trim()==='Resize');bs[i+1].click()})()"); await pg.sleep(200);
};

async function plans(B, w) {
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK0, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
    await pg.eval(CLEAN);
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#tabBody .grid .sheet')", 15000);
    await pg.eval(LINKS); await pg.eval("S.tab='plans';render()"); await pg.sleep(200);
    await pg.eval("openSheet('js1')"); await pg.wait("V&&V.id==='js1'&&V.W>0&&V.lnk!==undefined", 15000); await pg.sleep(200);
    await pg.eval("setMode('link')"); await pg.sleep(200);
    const sel = '#lnkLayer .lnk[title="12/A501"]';
    const before = JSON.parse(await pg.eval("JSON.stringify({x:LNK.c.js1.refs[0].x,y:LNK.c.js1.refs[0].y,k:V.W*V.t.s,h:V.H*V.t.s})"));
    /* a plain drag, with no Move chosen, does not move the marker */
    const cp = await centre(pg, sel); await pg.drag(cp[0], cp[1], cp[0] + 60, cp[1] + 30, 10); await pg.sleep(500);
    const plain = JSON.parse(await pg.eval("JSON.stringify({x:LNK.c.js1.refs[0].x,y:LNK.c.js1.refs[0].y})"));
    assert.ok(Math.abs(plain.x - before.x) < 1e-9 && Math.abs(plain.y - before.y) < 1e-9, 'a plain drag does not move the link');
    await moveOn(pg, sel);
    /* a short press is a tap, not a move */
    const c0 = await centre(pg, sel); await pg.drag(c0[0], c0[1], c0[0] + 3, c0[1] + 2, 3); await pg.sleep(500);
    const still = JSON.parse(await pg.eval("JSON.stringify({x:LNK.c.js1.refs[0].x,y:LNK.c.js1.refs[0].y})"));
    assert.ok(Math.abs(still.x - before.x) < 1e-9 && Math.abs(still.y - before.y) < 1e-9, 'a short press does not move the link');
    /* a real drag of 60 px right and 30 px down moves it by the same amount on the sheet */
    const c1 = await centre(pg, sel); await pg.drag(c1[0], c1[1], c1[0] + 60, c1[1] + 30, 10); await pg.wait("Math.abs(LNK.c.js1.refs[0].x-" + before.x + ")>.001", 8000); await pg.sleep(300);
    const after = JSON.parse(await pg.eval("JSON.stringify({x:LNK.c.js1.refs[0].x,y:LNK.c.js1.refs[0].y})"));
    const wantX = before.x + 60 / before.k, wantY = before.y + 30 / before.h;
    assert.ok(Math.abs(after.x - wantX) < .002 && Math.abs(after.y - wantY) < .002, 'the drag moves it by the drag distance: ' + JSON.stringify({ after, wantX, wantY }));
    assert.ok(await pg.eval("!!document.querySelector('#lnkLayer .lnk[title=\"12/A501\"]')"), 'the bubble is drawn at its new spot');
    /* the saved file has the new spot (fresh read from storage) */
    const saved = JSON.parse(await pg.eval("(async()=>JSON.stringify((await lnkGet(V.sh,true)).refs[0]))()"));
    assert.ok(Math.abs(saved.x - after.x) < 1e-9 && Math.abs(saved.y - after.y) < 1e-9, 'the new spot is saved: ' + JSON.stringify(saved));
    /* Undo puts it back */
    await undoBtn(pg); await pg.wait("Math.abs(LNK.c.js1.refs[0].x-" + before.x + ")<1e-9", 8000); await pg.sleep(300);
    const undone = JSON.parse(await pg.eval("(async()=>JSON.stringify((await lnkGet(V.sh,true)).refs[0]))()"));
    assert.ok(Math.abs(undone.x - before.x) < 1e-9 && Math.abs(undone.y - before.y) < 1e-9, 'Undo puts the link back: ' + JSON.stringify(undone));
    return true;
  } finally { await pg.close(); }
}

async function takeoff(B, w) {
  const pg = await openApp(B, { width: w, height: 844, app: html, mock: MOCK0, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000);
    await pg.sleep(800); await pg.eval(CLEAN);
    await pg.eval(TLINKS + ";tkLnkLoad()"); await pg.sleep(400);
    await pg.eval("TKV.t={s:TKV.t.s,x:TKV.t.x,y:TKV.t.y};tkvT()"); await pg.sleep(200);
    const sel = '#tkBoard #lnkLayer .lnk[title="12/A1.02"]';
    const before = JSON.parse(await pg.eval("JSON.stringify({x:LNK.c.s1.refs[0].x,y:LNK.c.s1.refs[0].y,k:TKV.W*TKV.t.s,h:TKV.H*TKV.t.s})"));
    const cp = await centre(pg, sel); await pg.drag(cp[0], cp[1], cp[0] + 40, cp[1] + 20, 10); await pg.sleep(500);
    assert.ok(Math.abs(await pg.eval("LNK.c.s1.refs[0].x") - before.x) < 1e-9, 'takeoff: a plain drag does not move the link');
    await moveOn(pg, sel);
    const c1 = await centre(pg, sel); await pg.drag(c1[0], c1[1], c1[0] + 40, c1[1] + 20, 10); await pg.wait("Math.abs(LNK.c.s1.refs[0].x-" + before.x + ")>.0005", 8000); await pg.sleep(300);
    const after = JSON.parse(await pg.eval("JSON.stringify({x:LNK.c.s1.refs[0].x,y:LNK.c.s1.refs[0].y})"));
    const wantX = before.x + 40 / before.k, wantY = before.y + 20 / before.h;
    assert.ok(Math.abs(after.x - wantX) < .002 && Math.abs(after.y - wantY) < .002, 'takeoff: the drag moves it by the drag distance (zoom ' + before.k + ' px): ' + JSON.stringify({ after, wantX, wantY }));
    await undoBtn(pg); await pg.wait("Math.abs(LNK.c.s1.refs[0].x-" + before.x + ")<1e-9", 8000); await pg.sleep(300);
    assert.ok(Math.abs(await pg.eval("LNK.c.s1.refs[0].x") - before.x) < 1e-9, 'takeoff: Undo puts it back');
    return true;
  } finally { await pg.close(); }
}

(async () => {
  const B = await launch();
  if (!B) { console.log('no Chrome found: browser checks skipped'); console.log(n + ' passed'); return; }
  try {
    await plans(B, 1440); ok('plans, link mode, computer: a real drag moves the bubble by the drag distance, a short press does not, Undo puts it back');
    await takeoff(B, 390); ok('takeoff at 390 px: a real drag moves the bubble by the drag distance, Undo puts it back');
    console.log(n + ' passed');
  } finally { await B.close(); }
})().catch(e => { console.error(e); process.exit(1); });

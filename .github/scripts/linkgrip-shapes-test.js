// Resize a link marker of every shape, with real mouse drags. No grip until the marker's menu says Resize (right-click, or press and
// hold on a phone); then only that marker shows its corner grip; a drag of 30 px wider and 10 px taller changes the saved size; a tap
// anywhere else finishes. Shapes: circle, hexagon, diamond, square, rectangle, oval, triangle, octagon.
// Plans (computer, 1440 px) and takeoff (phone, 390 px; the office sees the menu there too).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111', BID = '22222222-2222-4222-8222-222222222222';
const SHAPES = ['c', 'h', 'd', 's', 'r', 'o', 't', 'x'];
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
/* right-click (contextmenu) on the centre of a marker, the way a mouse does */
const rightClick = sel => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;const r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));return true})()`;
const pickResize = `(()=>{const b=[...document.querySelectorAll('.lnkmenu button,button')].find(x=>x.textContent.trim()==='Resize');if(!b)return false;b.click();return true})()`;
/* centre of a grip, and whether the grip is the element a real pointer would hit there */
const gripInfo = (pg, sel) => pg.eval(`(()=>{const g=document.querySelector(${JSON.stringify(sel)});if(!g)return null;const r=g.getBoundingClientRect();if(!r.width)return {w:0};const cx=r.left+r.width/2,cy=r.top+r.height/2;const hit=document.elementFromPoint(cx,cy);return {cx,cy,w:r.width,hit:!!(hit&&(hit===g||g.contains(hit)))}})()`);
const gripOn = sel => `!!document.querySelector(${JSON.stringify(sel)})`;

async function resizeFromMenu(pg, bubbleSel, gripSel) {
  assert.ok(await pg.eval(`!${gripOn(gripSel)}`), 'no corner grip until Resize is picked');
  assert.ok(await pg.eval(rightClick(bubbleSel)), 'the marker is on screen for a right-click');
  await pg.wait(`[...document.querySelectorAll('.lnkmenu button,button')].some(x=>x.textContent.trim()==='Resize')`, 8000);
  assert.ok(await pg.eval(pickResize), 'the menu has Resize');
  await pg.wait(gripOn(gripSel), 8000); await pg.sleep(200);
}

async function tapElsewhere(pg, gripSel) {
  await pg.eval("document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:5,clientY:5}))"); await pg.sleep(200);
  assert.ok(await pg.eval(`!${gripOn(gripSel)}`), 'a tap elsewhere finishes: the grip is gone');
}

async function plans(B, shape) {
  const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#tabBody .grid .sheet')", 15000);
    await pg.eval("LNK.c.js1={v:1,refs:[{d:'12',s:'A501',x:.3,y:.4,r:.008,sh:'" + shape + "',ww:.03,hh:.02}],anc:[]};LNK.c.js5={v:1,refs:[],anc:[]}");
    await pg.eval("S.tab='plans';render()"); await pg.sleep(200);
    await pg.eval("openSheet('js1')"); await pg.wait("V&&V.id==='js1'&&V.W>0&&V.lnk!==undefined", 15000); await pg.sleep(200);
    const bubble = '#lnkLayer .lnk[title="12/A501"]', sel = bubble + ' .lnkgrip';
    await resizeFromMenu(pg, bubble, sel);
    const gi = await gripInfo(pg, sel);
    assert.ok(gi && gi.w > 0, 'plans, shape ' + shape + ': the grip is on screen');
    assert.ok(gi.hit, 'plans, shape ' + shape + ': the grip is what a pointer hits there (not clipped away by the shape)');
    const before = await pg.eval("LNK.c.js1.refs[0].ww");
    const M = await pg.eval("Math.max(V.W,V.H)*V.t.s");
    await pg.drag(gi.cx, gi.cy, gi.cx + 30, gi.cy + 10, 10); await pg.wait("LNK.c.js1.refs[0].ww>" + (before + .0001), 8000); await pg.sleep(300);
    const after = await pg.eval("LNK.c.js1.refs[0].ww"), afterH = await pg.eval("LNK.c.js1.refs[0].hh");
    assert.ok(Math.abs((after - before) - 30 / M) < .003, 'plans, shape ' + shape + ': the grip resizes it by the drag: ' + (after - before) * M + ' px');
    assert.ok(afterH > .02, 'plans, shape ' + shape + ': and the height');
    await tapElsewhere(pg, sel);
    return true;
  } finally { await pg.close(); }
}

async function takeoff(B, shape) {
  const pg = await openApp(B, { width: 390, height: 844, app: html, mock: MOCK, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000);
    /* the takeoff remembers the last sheet from an earlier run in this browser: open s1 explicitly */
    await pg.eval("const tv=document.querySelector('#tkv');if(tv)tv.remove();TKV=null;tkOpen('s1')"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.id==='s1'&&TKV.W>0", 10000);
    await pg.sleep(800); await pg.eval(CLEAN);
    await pg.eval("LNK.c.s1={v:1,refs:[{d:'12',s:'A1.02',x:.3,y:.4,r:.008,sh:'" + shape + "',ww:.03,hh:.02}],anc:[]};tkLnkLoad()"); await pg.sleep(400);
    await pg.eval("TKV.t={s:TKV.t.s,x:TKV.t.x,y:TKV.t.y};tkvT()"); await pg.sleep(200);
    await pg.wait("!!document.querySelector('#tkBoard #lnkLayer .lnk[title=\"12/A1.02\"]')", 10000);
    const bubble = '#tkBoard #lnkLayer .lnk[title="12/A1.02"]', sel = bubble + ' .lnkgrip';
    await resizeFromMenu(pg, bubble, sel);
    const gi = await gripInfo(pg, sel);
    assert.ok(gi && gi.w > 0, 'takeoff, shape ' + shape + ': the grip is on screen');
    assert.ok(gi.hit, 'takeoff, shape ' + shape + ': the grip is what a pointer hits there');
    const before = await pg.eval("LNK.c.s1.refs[0].ww");
    const M = await pg.eval("Math.max(TKV.W,TKV.H)*TKV.t.s");
    await pg.drag(gi.cx, gi.cy, gi.cx + 30, gi.cy + 10, 10); await pg.wait("LNK.c.s1.refs[0].ww>" + (before + .0001), 8000); await pg.sleep(300);
    const after = await pg.eval("LNK.c.s1.refs[0].ww");
    assert.ok(Math.abs((after - before) - 30 / M) < .003, 'takeoff, shape ' + shape + ': the grip resizes it by the drag: ' + (after - before) * M + ' px');
    await tapElsewhere(pg, sel);
    return true;
  } finally { await pg.close(); }
}

(async () => {
  const B = await launch();
  if (!B) { console.log('no Chrome found: browser checks skipped'); return; }
  let n = 0;
  try {
    for (const sh of SHAPES) { await plans(B, sh); n++; console.log('ok - plans 1440 px, shape ' + sh + ': Resize from the menu, then a real drag'); }
    for (const sh of SHAPES) { await takeoff(B, sh); n++; console.log('ok - takeoff 390 px, shape ' + sh + ': Resize from the menu, then a real drag'); }
    console.log(n + ' passed');
  } finally { await B.close(); }
})().catch(e => { console.error(e); process.exit(1); });

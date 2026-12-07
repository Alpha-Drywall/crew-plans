// Link marker shapes and size, with real mouse drags: the bubble is drawn in its shape (rectangle, triangle, ...); the corner grip in
// link mode resizes it (saved, Undo puts the old size back); the next Add link starts at the last size. Plans, computer (1440 px).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const centre = async (pg, sel) => {
  const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return b.width>0?[b.left+b.width/2,b.top+b.height/2]:null})()`);
  assert.ok(r, 'on screen: ' + sel); return r;
};
const undoBtn = async pg => { const r = await pg.eval(`(()=>{const b=[...document.querySelectorAll('#toasts button')].find(x=>/undo/i.test(x.textContent));if(!b)return null;const q=b.getBoundingClientRect();return [q.left+q.width/2,q.top+q.height/2]})()`); assert.ok(r, 'an Undo button is showing'); await pg.click(r[0], r[1]); };
const fillAdd = async (pg, to) => {
  await pg.wait("!!document.querySelector('.mwrap form [name=\"to\"]')", 8000);
  await pg.eval(`(()=>{const f=document.querySelector('.mwrap form');f.querySelector('[name="to"]').value=${JSON.stringify(to)};f.requestSubmit()})()`);
};

/* Resize from the marker's menu (right-click), so its corner grip shows */
const resizeOn = async (pg, bubbleSel) => {
  await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(bubbleSel)});const r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2}))})()`);
  await pg.wait("[...document.querySelectorAll('.lnkmenu button,button')].some(x=>x.textContent.trim()==='Resize')", 8000);
  await pg.eval("[...document.querySelectorAll('.lnkmenu button,button')].find(x=>x.textContent.trim()==='Resize').click()");
  await pg.wait(`!!document.querySelector(${JSON.stringify(bubbleSel + ' .lnkgrip')})`, 8000); await pg.sleep(200);
};

(async () => {
  const B = await launch();
  if (!B) { console.log('no Chrome found: browser checks skipped'); console.log(n + ' passed'); return; }
  const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK0, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#tabBody .grid .sheet')", 15000);
    await pg.eval("LNK.c.js1={v:1,refs:[{d:'12',s:'A501',x:.3,y:.4,r:.006,sh:'r',ww:.03,hh:.012},{d:'13',s:'A501',x:.6,y:.6,r:.006,sh:'t'}],anc:[]};LNK.c.js5={v:1,refs:[],anc:[]};localStorage.removeItem('acv.linkMark')");
    await pg.eval("S.tab='plans';render()"); await pg.sleep(200);
    await pg.eval("openSheet('js1')"); await pg.wait("V&&V.id==='js1'&&V.W>0&&V.lnk!==undefined", 15000); await pg.sleep(200);

    /* shapes are drawn: a rectangle is wider than tall, a triangle has its clip */
    const rect = JSON.parse(await pg.eval("(()=>{const e=document.querySelector('#lnkLayer .lnk.lsh-r');if(!e)return null;const r=e.getBoundingClientRect();return JSON.stringify({w:r.width,h:r.height})})()") || 'null');
    assert.ok(rect && rect.w > rect.h * 2, 'a rectangle is drawn wide and short: ' + JSON.stringify(rect));
    assert.ok(await pg.eval("!!document.querySelector('#lnkLayer .lnk.lsh-t')"), 'a triangle is drawn');
    ok('rectangle and triangle are drawn in their shapes, at their own width and height');

    await pg.eval("setMode('link')"); await pg.sleep(200);
    await resizeOn(pg, '#lnkLayer .lnk[title="12/A501"]'); /* Resize in the marker's menu shows the grip on that marker */
    const before = JSON.parse(await pg.eval("JSON.stringify({ww:LNK.c.js1.refs[0].ww,hh:LNK.c.js1.refs[0].hh})"));
    const M = await pg.eval("Math.max(V.W,V.H)*V.t.s");
    /* drag the grip 40 px right and 10 px down: the rectangle gets wider and taller */
    const g = await centre(pg, '#lnkLayer .lnk[title="12/A501"] .lnkgrip');
    await pg.drag(g[0], g[1], g[0] + 40, g[1] + 10, 10); await pg.wait("LNK.c.js1.refs[0].ww>" + (before.ww + .0001), 8000); await pg.sleep(300);
    const after = JSON.parse(await pg.eval("JSON.stringify({ww:LNK.c.js1.refs[0].ww,hh:LNK.c.js1.refs[0].hh})"));
    assert.ok(Math.abs((after.ww - before.ww) - 40 / M) < .002, 'the grip resizes the width by the drag: ' + JSON.stringify({ before, after, M }));
    assert.ok(Math.abs((after.hh - before.hh) - 10 / M) < .002, 'and the height');
    assert.ok(await pg.eval("!!document.querySelector('#lnkLayer .lnk[title=\"12/A501\"].lsh-r')"), 'the bubble keeps its shape');
    ok('plans in link mode: the corner grip resizes the rectangle by the drag, and the new size is saved');

    /* the drag did not move the bubble */
    assert.ok(Math.abs(await pg.eval("LNK.c.js1.refs[0].x") - .3) < 1e-9 && Math.abs(await pg.eval("LNK.c.js1.refs[0].y") - .4) < 1e-9, 'a grip drag does not move the link');

    /* Undo puts the old size back */
    await undoBtn(pg); await pg.wait("LNK.c.js1.refs[0].ww===" + before.ww, 8000); await pg.sleep(300);
    ok('Undo puts the old size back');

    /* the next Add link starts at the last size used (remembered on this device) */
    await pg.eval("LNK.c.js1.refs[0].ww=.03;LNK.c.js1.refs[0].hh=.012;");
    await pg.eval("localStorage.setItem('acv.linkMark',JSON.stringify({sh:'r',col:'b',ww:.05,hh:.02}))");
    await pg.eval("setTimeout(()=>lnkAdd({x:.2,y:.2}),0)"); await fillAdd(pg, '14/A501');
    await pg.wait("(LNK.c.js1.refs||[]).length===3", 8000); await pg.sleep(200);
    const added = JSON.parse(await pg.eval("JSON.stringify(LNK.c.js1.refs[2])"));
    assert.ok(added.ww === .05 && added.hh === .02 && added.sh === 'r', 'the next Add link has the last size and shape: ' + JSON.stringify(added));
    ok('the next Add link starts at the last size and shape');
    console.log(n + ' passed');
  } finally { await pg.close(); await B.close(); }
})().catch(e => { console.error(e); process.exit(1); });

// Takeoff, phone (390 px), real drags: the office's corner grip on a link bubble resizes it by the drag (saved; Undo puts the old size
// back), and a drag of the grip does not move the bubble.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const centre = async (pg, sel) => {
  const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return b.width>0?[b.left+b.width/2,b.top+b.height/2]:null})()`);
  assert.ok(r, 'on screen: ' + sel); return r;
};
const undoBtn = async pg => { const r = await pg.eval(`(()=>{const b=[...document.querySelectorAll('#toasts button')].find(x=>/undo/i.test(x.textContent));if(!b)return null;const q=b.getBoundingClientRect();return [q.left+q.width/2,q.top+q.height/2]})()`); assert.ok(r, 'an Undo button is showing'); await pg.click(r[0], r[1]); };
/* Resize from the marker's menu (right-click), so its corner grip shows */
const resizeOn = async (pg, bubbleSel) => {
  await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(bubbleSel)});const r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2}))})()`);
  await pg.wait("[...document.querySelectorAll('.lnkmenu button,button')].some(x=>x.textContent.trim()==='Resize')", 8000);
  await pg.eval("[...document.querySelectorAll('.lnkmenu button,button')].find(x=>x.textContent.trim()==='Resize').click()");
  await pg.wait(`!!document.querySelector(${JSON.stringify(bubbleSel + ' .lnkgrip')})`, 8000); await pg.sleep(200);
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
    await pg.eval("LNK.c.s1={v:1,refs:[{d:'12',s:'A1.02',x:.3,y:.4,r:.008}],anc:[]};tkLnkLoad()"); await pg.sleep(400);
    await pg.eval("TKV.t={s:TKV.t.s,x:TKV.t.x,y:TKV.t.y};tkvT()"); await pg.sleep(200);
    await resizeOn(pg, '#tkBoard #lnkLayer .lnk[title="12/A1.02"]'); /* Resize in the marker's menu shows the grip on that marker */
    const before = JSON.parse(await pg.eval("JSON.stringify({x:LNK.c.s1.refs[0].x,y:LNK.c.s1.refs[0].y,ww:LNK.c.s1.refs[0].ww,hh:LNK.c.s1.refs[0].hh})"));
    const M = await pg.eval("Math.max(TKV.W,TKV.H)*TKV.t.s");
    const g = await centre(pg, '#tkBoard #lnkLayer .lnk[title="12/A1.02"] .lnkgrip');
    await pg.drag(g[0], g[1], g[0] + 30, g[1] + 15, 10); await pg.wait("LNK.c.s1.refs[0].ww>" + ((before.ww || .016) + .0001), 8000); await pg.sleep(300);
    const after = JSON.parse(await pg.eval("JSON.stringify({x:LNK.c.s1.refs[0].x,y:LNK.c.s1.refs[0].y,ww:LNK.c.s1.refs[0].ww,hh:LNK.c.s1.refs[0].hh})"));
    const base = before.ww || .016;
    assert.ok(Math.abs((after.ww - base) - 30 / M) < .003, 'the takeoff grip resizes the width by the drag: ' + JSON.stringify({ after, base, M }));
    assert.ok(Math.abs(after.x - before.x) < 1e-9 && Math.abs(after.y - before.y) < 1e-9, 'a grip drag does not move the link');
    await undoBtn(pg); await pg.wait("LNK.c.s1.refs[0].ww===undefined", 8000); await pg.sleep(300);
    console.log('ok - takeoff at 390 px: the office grip resizes the link by the drag, a grip drag does not move it, Undo restores the size');
    console.log('1 passed');
    await pg.close();
  } finally { await B.close(); }
})().catch(e => { console.error(e); process.exit(1); });

// A link added by hand on the phone (press and hold, then Add link here) stays on the sheet even when its sheet is not in the job yet,
// so it can be seen and tapped (a tap says the sheet is not in the job). Touch long-press at 390 px, Plans.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
(async () => {
  const B = await launch();
  if (!B) { console.log('no Chrome found: browser checks skipped'); return; }
  try {
    const pg = await openApp(B, { width: 390, height: 844, app: html, mock: MOCK0, init: BASE_INIT + SEED });
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#tabBody .grid .sheet')", 15000);
    await pg.eval("LNK.c.js1={v:1,refs:[],anc:[]};localStorage.removeItem('acv.linkMark')");
    await pg.eval("S.tab='plans';render()"); await pg.sleep(200);
    await pg.eval("openSheet('js1')"); await pg.wait("V&&V.id==='js1'&&V.W>0&&V.lnk!==undefined", 15000); await pg.sleep(300);
    const st = await pg.eval("(()=>{const r=V.stage.getBoundingClientRect();return [r.left+r.width*.5,r.top+r.height*.5]})()");
    await pg.eval(`(()=>{V.stage.dispatchEvent(new PointerEvent('pointerdown',{clientX:${st[0]},clientY:${st[1]},pointerId:7,pointerType:'touch',isPrimary:true,bubbles:true,button:0,buttons:1}))})()`);
    await pg.wait("!!document.querySelector('.lnkmenu')", 3000);
    await pg.eval("[...document.querySelectorAll('.lnkmenu button')].find(b=>/Add link/.test(b.textContent)).click()");
    await pg.wait("!!document.querySelector('.mwrap form [name=\"to\"]')", 8000);
    await pg.eval("window.__TO='12/A999'");
    await pg.eval("(()=>{const f=document.querySelector('.mwrap form');f.querySelector('[name=\"to\"]').value=window.__TO;f.querySelector('[name=\"sh\"]').value='d';f.requestSubmit()})()");
    await pg.wait("(LNK.c.js1.refs||[]).length===1", 8000); await pg.sleep(300);
    assert.ok(await pg.eval("!!document.querySelector('#lnkLayer .lnk.lsh-d')"), 'the hand-added diamond is drawn on the sheet, though its sheet is not in the job');
    await pg.eval("document.querySelector('#lnkLayer .lnk.lsh-d').click()"); await pg.sleep(300);
    assert.ok(await pg.eval("/not in this job/.test(document.body.textContent)"), 'a tap says the sheet is not in this job');
    await pg.eval("setTimeout(()=>lnkAdd({x:.3,y:.3}),0)"); await pg.wait("!!document.querySelector('.mwrap form [name=\"to\"]')", 8000);
    await pg.eval("(()=>{const f=document.querySelector('.mwrap form');f.querySelector('[name=\"to\"]').value='9/'+sheetNo(V.sh);f.querySelector('[name=\"sh\"]').value='s';f.requestSubmit()})()");
    await pg.wait("(LNK.c.js1.refs||[]).length===2", 8000); await pg.sleep(300);
    assert.ok(await pg.eval("document.querySelectorAll('#lnkLayer .lnk.lsh-s').length===1"), 'a hand-added link to its own sheet is drawn too, not hidden');
    console.log('ok - phone 390 px: a hand-added link to a sheet not in the job is drawn and a tap says so');
    console.log('1 passed');
    await pg.close();
  } finally { await B.close(); }
})().catch(e => { console.error(e); process.exit(1); });

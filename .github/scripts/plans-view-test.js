// Plans sheets are view, detail links and pins only (Ken + Josh, Dec 10: "we don't need all that markup stuff anymore"), for office and field alike.
//  - office on a Plans sheet: ✋ Move, 📍 Pin, 👁 Markups, ⤢ Fit; no stage colors, Select, Straight, Highlight, Area, Erase or Undo
//  - office on a Progress sheet: the drawing tools are still all there (progress marking is unchanged)
//  - a markup already saved on Plans still shows on the sheet (nothing is deleted), and 👁 still hides it
//  - a pin still drops on Plans with a real click
// Real headless Chrome (browser.js) at a computer (1366) and an iPad (820) width.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

/* ---- source ---- */
{
  const os = html.slice(html.indexOf('async function openSheet('), html.indexOf('function stepSheet('));
  assert.ok(/const mk=cw&&layer==='progress';/.test(os), 'drawing tools only on the Progress layer');
  assert.ok(/\(mk\?'<div class="trow" id="phaseRow">'/.test(os) && /\(mk\?'<button class="tb" data-mode="select">☝ Select/.test(os), 'stage colors and Select..Undo behind mk');
  assert.ok(/\(!mk&&!sup&&canPin\(\)\?'<button class="tb" data-mode="pin">📍 Pin/.test(os), 'Pin for everyone on Plans');
  ok('source: drawing tools only on Progress, Pin for everyone on Plans');
}

const MODES = "[...document.querySelectorAll('#modeRow [data-mode]')].map(b=>b.dataset.mode).sort().join(',')";
(async () => {
  const B = await launch();
  try {
    for (const w of [1366, 820]) {
      const tag = 'office ' + w + ' px';
      const pg = await openApp(B, { width: w, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
      try {
        await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
        await pg.eval("sb.from('marks').insert({id:'mk-old',job_id:'" + J0 + "',sheet_id:'js2',layer:'plans',kind:'line',phase:PHASES[0].k,pts:[0.2,0.2,0.6,0.2],w:0.006,created_by:'o1'}).then(()=>1)");
        await pg.eval("openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!S.sheets.find(s=>s.id==='js2')", 10000);
        await pg.eval("openSheet('js2','plans')"); await pg.wait("!!V&&V.id==='js2'&&V.W>0", 10000); await pg.sleep(600);
        assert.strictEqual(await pg.eval(MODES), 'pan,pin', tag + ': Plans has only Move and Pin');
        assert.ok(/^Plans · A1\.02/.test(await pg.eval("document.querySelector('#viewer .vt').textContent")), tag + ': the title says Plans');
        assert.ok(await pg.eval("!document.querySelector('#phaseRow,#undoBtn,#penBtn')"), tag + ': no stage colors, pen or Undo on Plans');
        assert.ok(await pg.eval("!!document.querySelector('#mkHide')&&!!document.querySelector('#fitBtn')"), tag + ': 👁 Markups and ⤢ Fit kept');
        await pg.wait("document.querySelectorAll('#marksG > *').length>0", 5000);
        ok(tag + ': Plans sheet = Move, Pin, 👁, Fit; the old markup still shows');
        await pg.eval("document.querySelector('#mkHide').click()"); await pg.sleep(150);
        assert.strictEqual(await pg.eval("getComputedStyle(document.querySelector('#marksG')).display"), 'none', tag + ': 👁 hides the old markup');
        await pg.eval("document.querySelector('#mkHide').click()"); await pg.sleep(150);
        // drop a pin with a real click
        await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip,#toasts > *').forEach(e=>e.remove())");
        const pb = await pg.eval("(()=>{const r=document.querySelector('#modeRow [data-mode=pin]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()");
        await pg.click(pb[0], pb[1]); await pg.wait("V.mode==='pin'", 3000);
        const c = await pg.eval("(()=>{const r=V.stage.getBoundingClientRect();return [r.left+r.width*.45,r.top+r.height*.45]})()");
        await pg.click(c[0], c[1]); await pg.wait("!!document.querySelector('.mwrap [data-save]')", 5000);
        await pg.eval("(()=>{const m=document.querySelector('.mwrap');m.querySelector('[data-text]').value='Need backing here?';m.querySelector('[data-save]').click()})()");
        await pg.wait("V.pins&&V.pins.some(p=>p.text==='Need backing here?')", 5000);
        ok(tag + ': a pin still drops on Plans');
        // Progress keeps every drawing tool
        await pg.eval("closeSheet(true)"); await pg.eval("openSheet('js2','progress')"); await pg.wait("!!V&&V.layer==='progress'&&V.W>0", 10000); await pg.sleep(300);
        const pm = await pg.eval(MODES);
        assert.ok(/^Progress · /.test(await pg.eval("document.querySelector('#viewer .vt').textContent")), tag + ': the title says Progress');
        ['box', 'erase', 'line', 'pin', 'select', 'straight'].forEach(m => assert.ok(pm.split(',').includes(m), tag + ': Progress keeps ' + m + ' (' + pm + ')'));
        assert.ok(await pg.eval("!!document.querySelector('#phaseRow')&&!!document.querySelector('#undoBtn')"), tag + ': Progress keeps stage colors and Undo');
        ok(tag + ': Progress keeps the drawing tools');
        assert.deepStrictEqual(pg.errors, [], tag + ': no page errors');
      } finally { await pg.close(); }
    }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

// Punch list (Plans tab card + Punch pins), in a real headless Chrome as a foreman on a phone (390 px):
// Plans tab shows the Punch list card -> on a sheet, a new pin picked as Punch with the GC item # and whose work -> saved as kind 'issue' + punch
// (purple P on the sheet; plain Issue pins unchanged) -> Punch list shows it, tap -> its sheet and the pin open -> Mark done asks for a done photo
// -> Done -> Report PDF has the item. Before the one-time SQL, saving a Punch pin says it needs setup. SHOTS=<dir> saves screenshots.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
const SHOTS = process.env.SHOTS || '';
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const memSeed = "window.__seedMembers=['" + J0 + "'].map(j=>({job_id:j,user_id:'u-office',role:'editor',name:'Ken'}));\n";
const mock = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]').replace('is_anonymous:false}', 'is_anonymous:false,user_metadata:{pw_set:true}}');
assert.notStrictEqual(mock, MOCK0);
const FAKEPDF = "window.__pdf=[];window.jspdf={jsPDF:function(o){const me={ops:[]};const P=new Proxy(me,{get:(t,k)=>k==='output'?()=>new Blob(['%PDF-fake'],{type:'application/pdf'}):k==='splitTextToSize'?(s=>[String(s)]):k==='text'?((s)=>{me.ops.push(['text',[].concat(s).join(' ')]);return P}):k==='addImage'?((d)=>{me.ops.push(['img',String(d).slice(0,22)]);return P}):k in t?t[k]:()=>P});window.__pdf.push(me);return P}};pdfP=Promise.resolve();1";
const CLEAN = "document.querySelectorAll('.tipb,.tipw,.tip,.ptip,.toasts>*').forEach(e=>e.remove())";
const top = "[...document.querySelectorAll('.mwrap')].pop()";

(async () => {
  const B = await launch();
  if (!B) { console.log('ok - skipped (no Chrome)'); return; }
  try {
    const init = memSeed + BASE_INIT + "if(!sessionStorage.getItem('__pu')){sessionStorage.setItem('__pu','1');Object.keys(localStorage).filter(k=>/^(crewplans\\.lastJob|acv\\.lastSheet\\.|acv\\.lang)/.test(k)).forEach(k=>localStorage.removeItem(k))}" + SEED;
    const pg = await openApp(B, { width: 390, height: 844, app: html, mock, init });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval(FAKEPDF);
      await pg.eval("__db.pins.push({id:'old1',job_id:'" + J0 + "',sheet_id:'js0',layer:'plans',x:.2,y:.2,kind:'issue',text:'plain issue',photos:[],status:'open',created_at:'2026-12-01'});S.tab='plans';openJob('" + J0 + "')");
      await pg.wait("S.view==='job'&&!!document.querySelector('#punchCard')&&/0 open/.test(document.querySelector('#punchCard').textContent)", 10000);
      if (SHOTS) { await pg.eval(CLEAN); await pg.shot(path.join(SHOTS, 'pu-1-card.png')); }
      ok('Plans tab: Punch list card (0 open · 0 total)');

      await pg.eval("openSheet('js0','plans')"); await pg.wait("V&&V.W>0&&V.pins.length===1&&!!document.querySelector('#pinLayer .pin')", 10000);
      assert.ok(await pg.eval("document.querySelector('#pinLayer .pin').classList.contains('issue')"), 'plain issue pin unchanged');
      await pg.eval("pinDialog(null,{x:.55,y:.45})");
      await pg.wait(top + ".querySelector('[data-k=punch]')");
      assert.ok(await pg.eval(top + ".querySelector('[data-punch]').hidden"), 'punch fields hidden for an Issue');
      await pg.eval("(()=>{const m=" + top + ";m.querySelector('[data-k=punch]').click();m.querySelector('[data-pno]').value='14';m.querySelector('[data-pfor]').value='Alpha';m.querySelector('[data-text]').value='Patch screw pops by door 204';return 1})()");
      assert.ok(!(await pg.eval(top + ".querySelector('[data-punch]').hidden")), 'punch fields show');
      if (SHOTS) { await pg.eval(CLEAN); await pg.shot(path.join(SHOTS, 'pu-2-pin.png')); }
      await pg.eval(top + ".querySelector('[data-save]').click()");
      await pg.wait("__db.pins.length===2", 5000);
      const p = await pg.eval("__db.pins.find(x=>x.id!=='old1')");
      assert.deepStrictEqual([p.kind, p.punch, p.punch_no, p.punch_for, p.status, p.layer], ['issue', true, '14', 'Alpha', 'open', 'plans']);
      assert.deepStrictEqual(p.done_photos, []);
      await pg.wait("!!document.querySelector('#pinLayer .pin.punch')", 5000);
      assert.strictEqual(await pg.eval("document.querySelector('#pinLayer .pin.punch').textContent"), 'P');
      const old = await pg.eval("__db.pins.find(x=>x.id==='old1')"); assert.ok(!('punch' in old), 'old pin not touched');
      ok('new pin as Punch: GC item # and whose work, saved as Issue + punch; purple P on the sheet; other pins untouched');

      // edit an Issue pin (not punch): no punch fields are written
      await pg.eval("pinDialog(V.pins.find(x=>x.id==='old1'))"); await pg.wait(top + ".querySelector('[data-save]')");
      await pg.eval(top + ".querySelector('[data-save]').click()"); await pg.sleep(400);
      assert.ok(!('punch' in (await pg.eval("__db.pins.find(x=>x.id==='old1')"))), 'saving a plain pin writes no punch columns (works before the SQL)');
      ok('saving a plain pin writes no punch columns, so it works before the one-time setup');

      // the list, tap -> back to the pin
      await pg.eval("closeSheet(true);S.tab='plans';render()"); await pg.wait("!!document.querySelector('#punchCard')&&/1 open · 1 total/.test(document.querySelector('#punchCard').textContent)", 5000);
      await pg.eval("document.querySelector('#punchList').click()"); await pg.wait("!!document.querySelector('.punrow')", 5000);
      const row = await pg.eval("document.querySelector('.punrow').textContent");
      assert.ok(/#14/.test(row) && /Patch screw pops/.test(row) && /Alpha/.test(row), row);
      if (SHOTS) { await pg.eval(CLEAN); await pg.shot(path.join(SHOTS, 'pu-3-list.png')); }
      await pg.eval("document.querySelector('.punrow').click()");
      await pg.wait("V&&V.id==='js0'&&[...document.querySelectorAll('.mwrap')].some(m=>m.querySelector('[data-done]'))", 8000);
      ok('Punch list: open items with # / note / sheet / whose; tap one -> its sheet opens on the pin');

      await pg.eval(top + ".querySelector('[data-done]').click()");
      await pg.wait("[...document.querySelectorAll('.mwrap')].some(m=>/fixed work/.test(m.textContent))", 3000);
      if (SHOTS) { await pg.eval(CLEAN); await pg.shot(path.join(SHOTS, 'pu-4-done.png')); }
      await pg.eval(top + ".querySelector('[data-ok]').click()");
      await pg.wait("__db.pins.find(x=>x.punch).status==='done'", 5000);
      const d = await pg.eval("__db.pins.find(x=>x.punch)");
      assert.ok(d.done_by && d.done_at && Array.isArray(d.done_photos));
      ok('Mark done on a punch item asks for a done photo (optional), then marks it done');

      const ops = await pg.eval("(async()=>{await punchLoad(S.job.id);const L=PUNCH.jobs[S.job.id].list;await punchPdf(L,S.job,{crop:false});return __pdf[__pdf.length-1].ops})()");
      const t = ops.filter(o => o[0] === 'text').map(o => o[1]).join(' | ');
      assert.ok(/Punch List/.test(t) && /#14\s+DONE/.test(t) && /Patch screw pops/.test(t) && /Work: Alpha/.test(t), t);
      const ops2 = await pg.eval("(async()=>{await punchPdf(PUNCH.jobs[S.job.id].list,S.job,{crop:true});return __pdf.length})()");
      assert.ok(ops2 >= 2, 'with plan pictures: no error even if a sheet picture cannot be read');
      ok('Report PDF: header, item #, DONE, note, whose work; plan pictures optional and never stop the report');

      // before the SQL: saving a Punch pin says it needs setup
      await pg.eval("closeSheet(true);1");
      await pg.eval("window.__realFrom=sb.from;sb.from=t=>{const b=window.__realFrom(t);if(t!=='pins')return b;const ins=b.insert;b.insert=v=>{const r=ins(v);r.then=(res)=>Promise.resolve({data:null,error:{code:'42703',message:'column \"punch\" of relation \"pins\" does not exist'}}).then(res);return r};return b};1");
      await pg.eval("openSheet('js0','plans')"); await pg.wait("V&&V.W>0", 8000);
      await pg.eval("pinDialog(null,{x:.3,y:.3})"); await pg.wait(top + ".querySelector('[data-k=punch]')");
      await pg.eval("(()=>{const m=" + top + ";m.querySelector('[data-k=punch]').click();m.querySelector('[data-text]').value='x';m.querySelector('[data-save]').click();return 1})()");
      await pg.wait("/one-time setup/.test((document.querySelector('#toast')||{}).textContent||'')", 4000);
      await pg.eval("sb.from=window.__realFrom;1");
      ok('before the one-time setup: saving a Punch pin says the office needs to run the setup');
      assert.deepStrictEqual(pg.errors, [], 'no page errors');
    } finally { await pg.close(); }
  } finally { B.close(); }
  console.log(n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

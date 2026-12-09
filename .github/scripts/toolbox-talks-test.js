// Toolbox talks (Daily Report tab -> 🦺 Toolbox talk): the talk library (English + Spanish, same points), which talk comes next,
// crew names from the foreman's time card, and the whole flow in a real headless Chrome as a foreman on a phone:
// card says "Not done this week" -> + Give talk -> names from the time card + one typed -> one person signs -> Save (asks: 1 hasn't signed)
// -> one safety_talks row with the PDF in storage and the signature, crew-sync nudged -> card shows the talk; Print prints only the sign-in sheet.
// Run twice: a second talk the same week is its own row. SHOTS=<dir> saves screenshots for the PR.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
const SHOTS = process.env.SHOTS || '';
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

/* ---- library and helpers, pulled out of index.html ---- */
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l)); if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1; if (!lines[i].startsWith('const ') || /=\[$/.test(lines[i])) while (j < lines.length && /^(\s|\]|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
const H = new Function(['TT_TALKS', 'ttTalk', 'ttText', 'ttSuggest', 'ttWeekStart', 'ttCrewFromCard', 'ttNoTable', 'tcDayIdx', 'tcIsJob', 'tcLineNo', 'tcKey', 'tcHrs', 'TC_ANCHOR'].map(x => { try { return grab(x); } catch (e) { return ''; } }).join('\n') +
  ';const vl=(a)=>a;return {TT_TALKS,ttText,ttSuggest,ttWeekStart,ttCrewFromCard,ttNoTable,tcDayIdx};')();
const T = H.TT_TALKS;
assert.strictEqual(T.length, 20); assert.strictEqual(new Set(T.map(x => x.id)).size, 20, 'ids unique');
T.forEach(x => {
  ['en', 'es'].forEach(L => { const k = x[L]; assert.ok(k && k.t && k.q && k.p.length >= 4, x.id + ' ' + L); k.p.forEach(p => assert.ok(p.length > 20 && p.length < 260, x.id + ' point length')); });
  assert.strictEqual(x.en.p.length, x.es.p.length, x.id + ': same number of points in English and Spanish');
  assert.notStrictEqual(x.en.t, x.es.t, x.id + ': Spanish is translated');
});
assert.ok(!/toolboxtopics/i.test(JSON.stringify(T)), 'Alpha’s own talks, not copied');
ok('20 talks, each in English and Spanish with the same points and a question for the crew');

assert.strictEqual(H.ttSuggest([]), T[0].id, 'new job: first talk');
assert.strictEqual(H.ttSuggest([{ topic: T[0].id, date: '2026-12-01' }]), T[1].id, 'next one never given here');
const all = T.map((x, i) => ({ topic: x.id, date: '2026-0' + (1 + (i % 9)) + '-1' + (i % 10) }));
const oldest = all.slice().sort((a, b) => a.date < b.date ? -1 : 1)[0].topic;
assert.strictEqual(H.ttSuggest(all), oldest, 'all given: the one given longest ago');
assert.strictEqual(H.ttWeekStart('2026-12-09'), '2026-12-07'); assert.strictEqual(H.ttWeekStart('2026-12-13'), '2026-12-07'); assert.strictEqual(H.ttWeekStart('2026-12-07'), '2026-12-07');
assert.strictEqual(H.ttText({ topic: 'ladders' }, 'es').t, 'Escaleras');
assert.ok(H.ttNoTable({ message: 'relation "public.safety_talks" does not exist' }) && !H.ttNoTable({ message: 'Failed to fetch' }));
ok('next talk = first one never given on the job, else the oldest; weeks start Monday; setup message only for a missing table');

{ const ps = '2026-12-09', d1 = H.tcDayIdx(ps, '2026-12-10');
  const card = { period_start: ps, workers: [{ name: 'Juan', days: { [d1]: [{ kind: 'job', job: '330', code: '122', hrs: 8 }] } }, { name: 'Pepe', days: { 0: [{ kind: 'job', job: '330', code: '122', hrs: 8 }] } },
    { name: 'Hugo', days: { [d1]: [{ kind: 'job', job: '999', code: '122', hrs: 8 }] } }, { name: ' Juan ', days: {} }] };
  assert.deepStrictEqual(H.ttCrewFromCard(card, '2026-12-10', '330', ''), ['Juan'], 'that day on this job');
  assert.deepStrictEqual(H.ttCrewFromCard(card, '2026-12-11', '330', ''), ['Juan', 'Pepe'], 'nobody yet that day: anyone on this job this period');
  assert.deepStrictEqual(H.ttCrewFromCard(card, '2026-12-11', '777', ''), ['Juan', 'Pepe', 'Hugo'], 'nobody on this job: whole card, names once');
  assert.deepStrictEqual(H.ttCrewFromCard(null, '2026-12-11', '330', ''), []); }
ok('crew names from the foreman’s time card: that day on this job, else this pay period, else the whole card');

/* ---- in the app ---- */
const FAKEPDF = "window.__pdf=[];window.jspdf={jsPDF:function(o){const me={ops:[]};const P=new Proxy(me,{get:(t,k)=>k==='output'?()=>new Blob(['%PDF-fake'],{type:'application/pdf'}):k==='splitTextToSize'?(s=>[String(s)]):k==='text'?((s)=>{me.ops.push(['text',String(s)]);return P}):k==='addImage'?((d)=>{me.ops.push(['img',String(d).slice(0,22)]);return P}):k in t?t[k]:()=>P});window.__pdf.push(me);return P}};pdfP=Promise.resolve();1";
const memSeed = "window.__seedMembers=['" + J0 + "'].map(j=>({job_id:j,user_id:'u-office',role:'editor',name:'Ken'}));\n";
const mock = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]').replace('is_anonymous:false}', 'is_anonymous:false,user_metadata:{pw_set:true}}');
assert.notStrictEqual(mock, MOCK0);
const CLEAN = "document.querySelectorAll('.tipb,.tipw,.tip,.ptip,.toasts>*').forEach(e=>e.remove())";
const draw = sel => `(()=>{const c=document.querySelector('${sel}');const r=c.getBoundingClientRect();const ev=(t,x,y)=>c.dispatchEvent(new PointerEvent(t,{bubbles:true,clientX:r.left+x,clientY:r.top+y,pointerId:1}));ev('pointerdown',20,40);for(let i=1;i<12;i++)ev('pointermove',20+i*15,40+(i%3)*20);ev('pointerup',200,60);return true})()`;

(async () => {
  const B = await launch();
  if (!B) { console.log('ok - skipped (no Chrome)'); return; }
  try {
    const init = memSeed + BASE_INIT + "if(!sessionStorage.getItem('__tt')){sessionStorage.setItem('__tt','1');Object.keys(localStorage).filter(k=>/^(crewplans\\.lastJob|acv\\.lastSheet\\.|acv\\.lang|acv\\.ttDraft)/.test(k)).forEach(k=>localStorage.removeItem(k))}" + SEED;
    const pg = await openApp(B, { width: 390, height: 844, app: html, mock, init });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval(FAKEPDF);
      await pg.eval(`(()=>{const j=__db.jobs.find(x=>x.id==='${J0}');j.gc_email='super@gc.test';(S.jobs||[]).forEach(x=>{if(x.id==='${J0}')x.gc_email='super@gc.test'});const ps=tcPeriodOf(today()),d=tcDayIdx(ps,today());
        __db.timecards.push({id:'tcme',owner:'u-office',foreman:'Ken',period_start:ps,status:'draft',workers:[{name:'Juan Alvarez',days:{[d<0?0:d]:[{kind:'job',job:'330',name:'U OF U',code:'122',hrs:8}]}},{name:'Pepe Adame',days:{}}]});return 1})()`);
      await pg.eval("S.tab='log';openJob('" + J0 + "')");
      await pg.wait("S.view==='job'&&!!document.querySelector('#talkBox .ttcard')", 10000); await pg.sleep(300); await pg.eval(CLEAN);
      const card0 = await pg.eval("document.querySelector('#talkBox').textContent");
      assert.ok(/Toolbox talk/.test(card0) && /Not done this week/.test(card0) && card0.includes(T[0].en.t), card0);
      assert.ok(await pg.eval("document.querySelector('#talkBox').compareDocumentPosition(document.querySelector('#logForm'))&Node.DOCUMENT_POSITION_FOLLOWING"), 'card sits above the daily report form');
      if (SHOTS) await pg.shot(path.join(SHOTS, 'tt-1-card.png'));
      ok('foreman, Daily Report tab: Toolbox talk card above the report says "Not done this week" and which talk is next');

      await pg.eval("document.querySelector('[data-ttnew]').click()");
      await pg.wait("!!document.querySelector('.tted [data-crew] .ttsrow')", 5000);
      let names = await pg.eval("[...document.querySelectorAll('.tted [data-crew] .ttsrow .grow')].map(e=>e.textContent)");
      assert.deepStrictEqual(names, ['Juan Alvarez'], 'from the time card');
      assert.strictEqual(await pg.eval("document.querySelector('.tted [name=topic]').value"), T[0].id);
      await pg.eval("(()=>{const f=document.querySelector('.tted');f.topic.value='ladders';f.topic.onchange();f.lang.value='es';f.lang.onchange();const i=f.querySelector('[data-newname]');i.value='Pepe Adame';f.querySelector('[data-addname]').click();i.value='juan alvarez';f.querySelector('[data-addname]').click();f.notes.value='Escaleras del cuarto 204';f.notes.oninput();f.send_gc.value='1';f.send_gc.onchange();return 1})()");
      names = await pg.eval("[...document.querySelectorAll('.tted [data-crew] .ttsrow .grow')].map(e=>e.textContent)");
      assert.deepStrictEqual(names, ['Juan Alvarez', 'Pepe Adame'], 'typed name added, same name not twice');
      const txt = await pg.eval("document.querySelector('.tted [data-text]').textContent");
      assert.ok(txt.includes(T.find(x => x.id === 'ladders').es.p[0]), 'talk shown in Spanish');
      assert.ok(!(await pg.eval('document.documentElement.scrollWidth>innerWidth+1')), 'no sideways scroll');
      assert.ok(!(await pg.eval("document.querySelector('.tted [name=send_gc]').disabled")) && !/No GC email/.test(await pg.eval("document.querySelector('.tted').textContent")), 'job has a GC email: Send to GC can be picked');
      if (SHOTS) { await pg.eval(CLEAN); await pg.shot(path.join(SHOTS, 'tt-2-give.png')); }
      ok('+ Give talk: crew from the time card, add a name (no duplicates), pick talk and Spanish, notes, Send to GC');

      await pg.eval("document.querySelector('.tted [data-sign=\"0\"]').click()");
      await pg.wait("!!document.querySelector('.mwrap canvas.sig')"); await pg.sleep(200);
      await pg.eval("[...document.querySelectorAll('.mwrap')].pop().querySelector('[data-ok]').click()");
      assert.ok(await pg.eval("!!document.querySelector('.mwrap canvas.sig')"), 'Done with no signature keeps the pad open');
      await pg.eval(draw('.mwrap canvas.sig'));
      if (SHOTS) { await pg.eval(CLEAN); await pg.shot(path.join(SHOTS, 'tt-3-sign.png')); }
      await pg.eval("[...document.querySelectorAll('.mwrap')].pop().querySelector('[data-ok]').click()");
      await pg.wait("!!document.querySelector('.tted [data-crew] .ttsrow img')");
      const draft = await pg.eval("JSON.parse(localStorage.getItem('acv.ttDraft.'+jobId()))");
      assert.ok(draft.crew[0].sig.startsWith('data:image/png') && !draft.crew[1].sig && draft.lang === 'es', 'draft kept on the phone with the signature');
      ok('Sign: the worker signs with a finger; blank pad refused; signature shows on the row and the draft is kept on the phone');

      // Print: only the sign-in sheet, with the signature and blank lines
      await pg.eval("window.__printed=null;window.print=()=>{window.__printed={cls:document.body.classList.contains('ttprinting'),rows:document.querySelectorAll('#ttPrint .ttpsign tbody tr').length,imgs:document.querySelectorAll('#ttPrint .ttpsign img').length,h:document.querySelector('#ttPrint h1').textContent,shown:getComputedStyle(document.querySelector('#ttPrint')).display}};document.querySelector('.tted [data-print]').click();1");
      await pg.wait('!!window.__printed', 3000);
      const pr = await pg.eval('window.__printed');
      assert.ok(pr.cls && pr.rows === 12 && pr.imgs === 1 && /Plática de Seguridad: Escaleras/.test(pr.h), JSON.stringify(pr));
      await pg.sleep(1700); assert.ok(!(await pg.eval("document.body.classList.contains('ttprinting')")), 'print mode ends');
      await B.send && pg.eval("1");
      ok('🖨 Print: the phone’s print screen gets only the sign-in sheet (talk in Spanish, signature, blank lines to 12)');

      // Save: 1 of 2 hasn't signed -> asks; Save anyway
      await pg.eval("document.querySelector('.tted button[type=submit]').click()");
      await pg.wait("[...document.querySelectorAll('.mwrap')].some(m=>/haven’t signed|no han firmado/.test(m.textContent))", 3000);
      await pg.eval("[...document.querySelectorAll('.mwrap')].pop().querySelector('[data-ok]').click()");
      await pg.wait("(__db.safety_talks||[]).length===1&&!document.querySelector('.tted')", 5000);
      const row = await pg.eval("__db.safety_talks[0]");
      assert.strictEqual(row.job_id, J0); assert.strictEqual(row.topic, 'ladders'); assert.strictEqual(row.lang, 'es'); assert.strictEqual(row.send_gc, true);
      assert.ok(row.pdf_path.startsWith(J0 + '/talks/') && row.pdf_path.endsWith('.pdf'), row.pdf_path);
      assert.deepStrictEqual(row.crew.map(c => [c.name, !!c.sig]), [['Juan Alvarez', true], ['Pepe Adame', false]]);
      assert.ok(!row.filed_at && !row.sent_at && row.notes === 'Escaleras del cuarto 204' && row.leader);
      assert.strictEqual(await pg.eval("localStorage.getItem('acv.ttDraft.'+jobId())"), null, 'draft cleared');
      const pdf = await pg.eval("__pdf[__pdf.length-1].ops");
      assert.ok(pdf.some(o => o[0] === 'text' && /Escaleras/.test(o[1])) && pdf.filter(o => o[0] === 'img' && o[1].startsWith('data:image/png')).length >= 2, 'PDF has the talk, logo and signature');
      await pg.wait("__calls.includes('fn:reports')", 4000);
      ok('Save: asks when someone hasn’t signed; one row with the PDF in storage, signatures, Spanish, Send to GC; crew-sync nudged to file it');

      await pg.wait("/Escaleras|Ladders/.test(document.querySelector('#talkBox').textContent)", 3000);
      const card1 = await pg.eval("document.querySelector('#talkBox').textContent");
      assert.ok(/1\/2 signed/.test(card1) && !/Not done this week/.test(card1), card1);
      if (SHOTS) { await pg.eval(CLEAN); await pg.shot(path.join(SHOTS, 'tt-4-saved.png')); }
      await pg.eval("document.querySelector('#talkBox [data-tt]').click()");
      await pg.wait("[...document.querySelectorAll('.mwrap')].some(m=>m.querySelector('[data-pdf]'))", 3000);
      const view = await pg.eval("[...document.querySelectorAll('.mwrap')].pop().textContent");
      assert.ok(/Juan Alvarez/.test(view) && /not signed/.test(view) && /Filing to job folder/.test(view) && /Sending to GC/.test(view) && !/Delete/.test(view), view);
      await pg.eval("[...document.querySelectorAll('.mwrap')].pop().querySelector('[data-x]').click()");
      ok('card shows this week’s talk (1/2 signed, filing status); tap it: who signed, status, Print and PDF, no Delete for a foreman');

      // a second talk the same week: its own row, fresh draft
      await pg.eval("document.querySelector('[data-ttnew]').click()");
      await pg.wait("!!document.querySelector('.tted')");
      assert.strictEqual(await pg.eval("document.querySelector('.tted [name=topic]').value"), T[0].id === 'ladders' ? T[1].id : T[0].id, 'next suggestion skips the one just given');
      await pg.eval("(()=>{const f=document.querySelector('.tted');[...f.querySelectorAll('[data-rm]')].forEach(()=>f.querySelector('[data-rm]').click());const i=f.querySelector('[data-newname]');i.value='Solo';f.querySelector('[data-addname]').click();return 1})()");
      await pg.eval("document.querySelector('.tted [data-sign=\"0\"]').click()"); await pg.wait("!!document.querySelector('.mwrap canvas.sig')"); await pg.sleep(150);
      await pg.eval(draw('.mwrap canvas.sig')); await pg.eval("[...document.querySelectorAll('.mwrap')].pop().querySelector('[data-ok]').click()");
      await pg.eval("document.querySelector('.tted button[type=submit]').click()");
      await pg.wait("(__db.safety_talks||[]).length===2", 5000);
      const ids = await pg.eval("__db.safety_talks.map(r=>r.id)"); assert.notStrictEqual(ids[0], ids[1]);
      ok('a second talk the same week saves as its own row (all signed: no question)');
      assert.deepStrictEqual(pg.errors, [], 'no page errors');
    } finally { await pg.close(); }
  } finally { B.close(); }
  console.log(n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

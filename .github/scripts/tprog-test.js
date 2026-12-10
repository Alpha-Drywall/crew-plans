// Tests for job progress marked on the takeoff (Progress tab → a sheet → 📐 Takeoff, Σ Totals): hit testing (wall segment, count, smallest area),
// joined coverage (two people marking the same piece count once), footage per piece, totals per stage / item / unit (wall SF from height, no-scale sheets,
// pieces that no longer match the takeoff), and in a real browser: tap a wall segment, tap again to take it back, hold for the whole wall run, tap an area,
// Σ Totals, view-only crew gets Totals but no Takeoff button, and the one-time setup message when docs/takeoff-progress.sql hasn't been run.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
const names = ['num', 'clamp', 'tkArcGeo', 'tkArcPx', 'tkAreaPx', 'tkFtIn', 'TP_KINDS', 'tpBase', 'tpNeedSetup', 'tpSegs', 'tpAt', 'tpDistSeg', 'tpDistPiece', 'tpInPoly', 'tpHit',
  'tpUnion', 'tpZr', 'tpFrac', 'tpKey', 'tpPieceQty', 'tpItemStages', 'tpGypClg', 'TP_CLG_FR', 'tpClgFr', 'TP_KNOWN', 'tpPert', 'TP_FR_ST', 'tpRate', 'tpTotals'];
const ctx = {}; vm.createContext(ctx); vm.runInContext(names.map(grab).join('\n') + '\n;this.X={' + names.join(',') + '}', ctx);
const X = ctx.X;
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= (e || 1e-6), (m || '') + ' ' + a + ' vs ' + b);

/* a 1000 x 1000 sheet, 0.1 ft per pixel: wall s1 = (100,100) → (500,100) → (500,400) = 40 ft + 30 ft; area s2 = 200 x 200 px box = 400 SF; count s3 */
const sheets = { sh1: { id: 'sh1', w: 1000, h: 1000, name: 'A1.01' }, sh2: { id: 'sh2', w: 1000, h: 1000, name: 'A1.02' } };
const base = X.tpBase({
  items: [{ id: 'i1', n: 1, code: 'A1', desc: 'Wall', unit: 'LF', h: 10 }, { id: 'i2', n: 2, code: 'C1', desc: 'Ceiling', unit: 'SF' }, { id: 'i3', n: 3, code: 'D', desc: 'Door', unit: 'EA' }],
  shapes: [{ id: 's1', item: 'i1', sheet: 'sh1', k: 'line', p: [.1, .1, .5, .1, .5, .4] },
    { id: 's2', item: 'i2', sheet: 'sh1', k: 'poly', p: [.6, .6, .8, .6, .8, .8, .6, .8] },
    { id: 's2b', item: 'i2', sheet: 'sh1', k: 'poly', p: [.1, .5, .9, .5, .9, .95, .1, .95] },
    { id: 's3', item: 'i3', sheet: 'sh1', k: 'count', p: [.3, .3] },
    { id: 's4', item: 'i1', sheet: 'sh2', k: 'line', p: [.1, .1, .2, .1] },
    { id: 'f1', item: 'i1', sheet: 'sh1', k: 'frame', p: [.1, .1] }, { id: 'bad', k: 'line' }],
  scales: { sh1: { fpp: .1 } }
});

{
  assert.strictEqual(base.shapes.length, 5, 'frames and broken shapes are left out');
  assert.strictEqual(JSON.stringify(X.tpBase(null)), '{"items":[],"shapes":[],"scales":{}}');
  assert.ok(X.tpNeedSetup({ code: 'PGRST202' }) && X.tpNeedSetup({ code: '42P01' }) && X.tpNeedSetup({ message: 'relation "public.takeoff_progress" does not exist' }));
  assert.ok(!X.tpNeedSetup({ code: '42501', message: 'row-level security' }));
  ok('base keeps lines, areas and counts only; the setup-missing errors are told apart from a refusal');
}
{
  const s = X.tpSegs(base.shapes[0], 1000, 1000);
  assert.strictEqual(s.length, 2); near(s[0].len, 400); near(s[1].len, 300);
  near(X.tpPieceQty(base.shapes[0], 0, sheets.sh1, base.scales.sh1), 40); near(X.tpPieceQty(base.shapes[0], 1, sheets.sh1, base.scales.sh1), 30);
  near(X.tpPieceQty(base.shapes[0], null, sheets.sh1, base.scales.sh1), 70);
  near(X.tpPieceQty(base.shapes[1], null, sheets.sh1, base.scales.sh1), 400);
  assert.strictEqual(X.tpPieceQty(base.shapes[3], null, sheets.sh1, null), 1, 'a count needs no scale');
  assert.strictEqual(X.tpPieceQty(base.shapes[4], 0, sheets.sh2, undefined), null, 'no scale, no footage');
  ok('footage per piece: wall segment LF corner to corner, whole run, area SF, count 1, null without a scale');
}
{
  const hit = (x, y, tol) => X.tpHit(base, 'sh1', { x, y }, 1000, 1000, tol || 12);
  let h = hit(300, 105); assert.strictEqual(h.sh.id, 's1'); assert.strictEqual(h.seg, 0);
  h = hit(497, 250); assert.strictEqual(h.seg, 1, 'second segment');
  h = hit(300, 302); assert.strictEqual(h.sh.id, 's3', 'count near the tap');
  h = hit(700, 700); assert.strictEqual(h.sh.id, 's2', 'the smaller area wins inside both');
  h = hit(300, 800); assert.strictEqual(h.sh.id, 's2b');
  assert.strictEqual(hit(300, 160), null, 'empty plan');
  assert.strictEqual(X.tpHit(base, 'sh2', { x: 300, y: 105 }, 1000, 1000, 12), null, 'only shapes on this sheet');
  ok('a tap hits the nearest wall segment, else a count, else the smallest area around it; nothing on empty plan or other sheets');
}
{
  assert.strictEqual(JSON.stringify(X.tpUnion([{ a: 0, b: .5 }, { a: .4, b: .8 }, { a: .9, b: 1 }]).map(v => v.map(x => +x.toFixed(2)))), '[[0,0.8],[0.9,1]]');
  near(X.tpFrac([{ a: 0, b: 1 }, { a: 0, b: 1 }]), 1, 1e-9, 'two people marking the same piece count once');
  near(X.tpFrac([]), 0);
  ok('coverage joins overlapping marks: the same piece marked twice is counted once');
}
{
  const stages = [{ k: 'framing', n: 'Framing', c: '#00f' }, { k: 'board', n: 'Board', c: '#f80' }];
  const rows = [{ shape: 's1', seg: 0, stage: 'framing', a: 0, b: 1 }, { shape: 's1', seg: 0, stage: 'framing', a: 0, b: 1 }, { shape: 's2', seg: null, stage: 'framing', a: 0, b: 1 },
    { shape: 's3', seg: null, stage: 'board', a: 0, b: 1 }, { shape: 'gone', seg: 0, stage: 'board', a: 0, b: 1 }, { shape: 's1', seg: 7, stage: 'board' }, { shape: 's1', seg: 1, stage: 'tape', a: 0, b: .5 }];
  const R = X.tpTotals(base, rows, sheets, stages);
  const fr = R.stages.find(s => s.k === 'framing'), bd = R.stages.find(s => s.k === 'board'), tp = R.stages.find(s => s.k === 'tape');
  const w = fr.items.find(r => r.id === 'i1');
  near(w.done, 40, 1e-6, 'wall done LF'); near(w.total, 70, 1e-6, 'wall total LF (sheet 2 has no scale)'); assert.strictEqual(w.pct, 57);
  near(w.wsf, 700, 1e-6, 'wall SF = LF x height'); near(w.wsfDone, 400, 1e-6);
  const c = fr.items.find(r => r.id === 'i2'); near(c.done, 400); near(c.total, 400 + 3600); assert.strictEqual(c.pct, 10);
  near(fr.units.LF.done, 40); near(fr.units.SF.total, 4000);
  assert.strictEqual(bd.items.find(r => r.id === 'i3').pct, 100, 'door count done');
  assert.ok(tp, 'a stage that is not on the job scope still shows'); near(tp.items.find(r => r.id === 'i1').done, 15);
  assert.strictEqual(R.orphans, 2, 'a removed shape and a segment past the end of the wall are flagged');
  assert.strictEqual(JSON.stringify(R.noScale), '["sh2"]');
  assert.ok(!/\$|price|cost/i.test(JSON.stringify(R)), 'footage only');
  ok('totals per stage: done vs total per item and unit, wall SF from height, double marks counted once, unscaled sheets and orphan marks reported, no $');
}
{
  assert.ok(/create table if not exists public\.takeoff_progress/.test(fs.readFileSync('docs/takeoff-progress.sql', 'utf8')));
  assert.ok(/data-mode="tk"/.test(src) && /cw&&layer==='progress'\?'<button class="tb" data-mode="tk"/.test(src), 'Takeoff mode only for people who can mark, only on Progress');
  assert.ok(/from\('takeoff_progress'\)\.update\(\{period:per\}\)\.eq\('job_id',jid\)\.is\('period',null\)/.test(src), 'Lock progress locks takeoff pieces too');
  assert.ok(/#viewer\.nomk #tpG\{display:none\}/.test(html), '👁 Markups hides them too');
  ok('source: Takeoff mode for markers on Progress only, Lock progress includes takeoff pieces, the eye button hides them');
}

/* ---- in a real browser ---- */
(async () => {
  let launch, openApp, BASE_INIT;
  try { ({ launch, openApp, BASE_INIT } = require('./browser.js')); } catch (e) { console.log('browser helpers missing: skipped browser part'); console.log(n + ' passed'); return; }
  const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const J0 = '11111111-1111-4111-8111-111111111111';
  const RPC = ";(function(){const cc=window.supabase.createClient;window.supabase.createClient=function(){const c=cc.apply(this,arguments);const r=c.rpc;c.rpc=async(n,a)=>{if(n==='takeoff_progress_base'){window.__calls.push('rpc:'+n);return window.__tpNeed?{data:null,error:{code:'PGRST202',message:'Could not find the function public.takeoff_progress_base'}}:{data:window.__tpBase,error:null}}return r(n,a)};return c}})();";
  const BASE = "window.__tpBase={items:[{id:'i1',n:1,code:'A1',desc:'Wall',unit:'LF',h:10},{id:'i2',n:2,code:'C1',desc:'Ceiling',unit:'SF'}],shapes:[{id:'s1',item:'i1',sheet:'js1',k:'line',p:[.1,.2,.4,.2,.4,.6]},{id:'s2',item:'i2',sheet:'js1',k:'poly',p:[.6,.5,.8,.5,.8,.8,.6,.8]}],scales:{js1:{fpp:.02}}};";
  const mockFor = role => { if (role === 'office') return MOCK0 + RPC;
    let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
    m = m.replace('is_anonymous:false}', 'is_anonymous:true,user_metadata:{pw_set:true}}'); return m + RPC; };
  const app = html;
  let B;
  try { B = await launch(); } catch (e) { console.log('no browser here: skipped browser part (' + e.message + ')'); console.log(n + ' passed'); return; }
  const open = async (role, extra) => {
    const init = (role === 'viewer' ? "window.__seedMembers=['" + J0 + "'].map(j=>({job_id:j,user_id:'u-office',role:'viewer',name:'Ken'}));\n" : '') + BASE_INIT + BASE + (extra || '') + SEED;
    const pg = await openApp(B, { width: 1440, height: 900, app, mock: mockFor(role), init });
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
    await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets", 10000);
    await pg.eval("S.tab='progress';render()"); await pg.sleep(300);
    await pg.eval("openSheet('js1','progress')"); await pg.wait("!!V&&V.W>0&&!!document.querySelector('#tpG')", 10000); await pg.sleep(300);
    return pg;
  };
  /* screen point of an image point given in 0..1 */
  const scr = (pg, x, y) => pg.eval(`(()=>{const r=V.stage.getBoundingClientRect();return [r.left+V.t.x+${x}*V.W*V.t.s,r.top+V.t.y+${y}*V.H*V.t.s]})()`);
  const rows = pg => pg.eval("(window.__db.takeoff_progress||[]).map(r=>r.shape+':'+(r.seg==null?'-':r.seg)+':'+r.stage).sort().join()");
  try {
    const pg = await open('office');
    try {
      await pg.wait("V.mode==='tk'&&TPG&&TPG.ok", 5000);
      ok('browser: a progress sheet with takeoff on it opens in Takeoff mode for the office / foremen');
      const btns = await pg.eval("[...document.querySelectorAll('#modeRow [data-mode=tk],#tpTot')].map(b=>b.id||b.dataset.mode).join()");
      assert.strictEqual(btns, 'tk,tpTot');
      await pg.eval("document.querySelector('#modeRow [data-mode=tk]').click()"); await pg.wait("V.mode==='tk'&&TPG&&TPG.ok");
      await pg.sleep(200);
      const gray = await pg.eval("document.querySelectorAll('#tpG line,#tpG polygon').length"); assert.ok(gray >= 3, 'takeoff shows in gray: ' + gray);
      let [x, y] = await scr(pg, .25, .2); await pg.click(x, y); await pg.wait("(window.__db.takeoff_progress||[]).length===1", 5000);
      assert.strictEqual(await rows(pg), 's1:0:framing');
      const row = await pg.eval("window.__db.takeoff_progress[0]"); assert.strictEqual(row.job_id, J0); assert.strictEqual(row.sheet_id, 'js1'); assert.strictEqual(row.a, 0); assert.strictEqual(row.b, 1);
      assert.ok(await pg.eval("document.querySelectorAll('#tpG polyline[stroke=\"'+PHASES[0].c+'\"]').length===1"), 'done piece drawn in the stage color');
      ok('browser: Takeoff mode shows the takeoff in gray; a click on a wall segment marks it done for the picked stage');
      await pg.sleep(300); await pg.click(x, y); await pg.wait("(window.__db.takeoff_progress||[]).length===0", 5000);
      ok('browser: clicking a done piece takes it back');
      await pg.sleep(300); [x, y] = await scr(pg, .4, .45); await pg.drag(x, y, x, y, 1, 800); await pg.wait("(window.__db.takeoff_progress||[]).length===2", 5000);
      assert.strictEqual(await rows(pg), 's1:0:framing,s1:1:framing');
      ok('browser: holding on a wall marks its whole run (every segment)');
      await pg.eval("document.querySelector('#phaseRow [data-ph=\"'+PHASES[1].k+'\"]').click()"); assert.strictEqual(await pg.eval('V.mode'), 'tk', 'picking a stage keeps Takeoff mode');
      await pg.sleep(300); [x, y] = await scr(pg, .7, .65); await pg.click(x, y); await pg.wait("(window.__db.takeoff_progress||[]).length===3", 5000);
      assert.ok((await rows(pg)).includes('s2:-:' + await pg.eval('PHASES[1].k')));
      assert.ok(await pg.eval("!!document.querySelector('#tpG polygon[fill=\"'+PHASES[1].c+'\"]')"), 'done area filled in the stage color');
      ok('browser: a click inside an area marks the whole area for the new stage, filled in its color');
      await pg.eval("document.querySelector('#tpTot').click()"); await pg.wait("!!document.querySelector('.mwrap details.tpst')", 5000);
      const tt = await pg.eval("document.querySelector('.mwrap').innerText");
      assert.ok(/Framing\s+100%/.test(tt), 'framing 100%: ' + tt);
      assert.ok(!/\$/.test(tt), 'no dollars');
      ok('browser: Σ Totals adds up done vs total per stage (footage only)');
      assert.deepStrictEqual(pg.errors, []);
    } finally { await pg.close(); }
    const pv = await open('viewer');
    try {
      const b = await pv.eval("[...document.querySelectorAll('#modeRow [data-mode=tk],#tpTot')].map(b=>b.id||b.dataset.mode).join()");
      assert.strictEqual(b, 'tpTot', 'view-only crew: Totals only');
      await pv.sleep(500); assert.strictEqual(await pv.eval('V.mode'), 'pan', 'view-only crew stays on Move');
      ok('browser: view-only crew gets Σ Totals but no Takeoff button');
    } finally { await pv.close(); }
    const pn = await open('office', 'window.__tpNeed=1;');
    try {
      await pn.eval("document.querySelector('#modeRow [data-mode=tk]').click()"); await pn.wait("!!document.querySelector('.mwrap')&&/one-time setup/.test(document.querySelector('.mwrap').innerText)", 5000);
      assert.strictEqual(await pn.eval('V.mode'), 'pan');
      ok('browser: before docs/takeoff-progress.sql is run, Takeoff says it needs a one-time setup and goes back to Move');
    } finally { await pn.close(); }
  } finally { await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

// One side of a wall (Ken, Dec 9): Sides button in 📐 Takeoff mode (Both / One, stays set). With One, a tap marks the face of the wall on the side of the
// line you tap (board / tape / finish only). One face = half the wall; both faces (or an old mark with no side) = all of it. A wall with board on one face
// only (1S, or GYP<n> about one face of its height) is marked whole. Sides: Both on a one-face spot finishes the other face.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const lines = html.split('\n');
const grab = name => { const re = new RegExp('^(async )?function ' + name + '\\(|^const ' + name + '='); const i = lines.findIndex(l => re.test(l)); if (i < 0) throw new Error(name);
  let j = i + 1; if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++; return lines.slice(i, j).join('\n'); };
const names = ['num', 'clamp', 'tpUnion', 'tpZr', 'tpFrac', 'tpFaces'];
const ctx = {}; vm.createContext(ctx); vm.runInContext(names.map(grab).join('\n') + '\n;this.X={' + names.join(',') + '}', ctx); const X = ctx.X;
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, (m || '') + ' ' + a + ' vs ' + b);
near(X.tpFrac([{ a: 0, b: 1 }], 10), 1, 'old row = both sides');
near(X.tpFrac([{ a: 0, b: 1, side: 1 }], 10), .5, 'one face = half');
near(X.tpFrac([{ a: 0, b: 1, side: 1 }, { a: 0, b: 1, side: 2 }], 10), 1, 'two faces = whole');
near(X.tpFrac([{ a: 0, b: 1, side: 1 }, { a: 0, b: 1 }], 10), 1, 'face + both counted once');
near(X.tpFrac([{ a: 0, b: 1, side: 1, z0: 0, z1: 5 }], 10), .25, 'half the height on one face = a quarter');
near(X.tpFrac([{ a: 0, b: .5, side: 2 }], 10, 0, 1, 2), .5, 'only face 2 asked');
near(X.tpFrac([{ a: 0, b: 1, side: 1 }], 10, 0, 1, 2), 0, 'face 1 does not cover face 2');
near(X.tpFrac([{ a: 0, b: 1, side: 1 }], 10, 0, 1, 0), 1, 'one-face wall: sides ignored');
ok('coverage per face: one face = half, both = whole, old rows unchanged, height works inside a face');
assert.strictEqual(X.tpFaces({ code: 'EW1 GYP32 HT17', h: 17 }), 2);
assert.strictEqual(X.tpFaces({ code: 'FW1 362S162-20 HT10 GYP10', h: 10 }), 1);
assert.strictEqual(X.tpFaces({ code: 'P1 362S162-43 HT11 GYP21 R13', h: 11 }), 2);
assert.strictEqual(X.tpFaces({ code: '600S162-43 28\' EXT WALL - 7/16 OSB EXT / 5/8 GYP 1S TO 24\'' }), 1);
assert.strictEqual(X.tpFaces({ code: 'GYP ONLY 10\' 5/8 2S (2X4 WOOD BY OTHERS)' }), 2);
assert.strictEqual(X.tpFaces({ code: 'G1', h: 10 }), 2, 'a wall type tag alone is not a board factor');
assert.strictEqual(X.tpFaces({ code: '362S162-43 SW10 SB G2', h: 10 }), 2, 'Dalling: G2 on a 10 ft wall is not one face');
assert.strictEqual(X.tpFaces({ code: '600S162-54 FH32 DG38 GYP24', h: 32 }), 1, 'Elko: gyp inside, DG outside');
assert.strictEqual(X.tpFaces({ code: '600S162-54 FH20 GYP40', h: 20 }), 2, 'Elko: gyp both faces');
assert.strictEqual(X.tpFaces({ code: 'GYP10', h: 10 }), 1, 'Elko: GYP10 alone on a 10 ft wall');
assert.strictEqual(X.tpFaces({ code: 'GYP20', h: 10 }), 2, 'Elko: GYP20 on 10 ft');
assert.strictEqual(X.tpFaces({ code: '600S162-54 FH32 DG38 GYP4', h: 32 }), 1, 'Elko: a 4 ft strip on one face');
ok('one-face walls read from the code (1S, GYP<n> about one face of the height); else two faces');
(async () => {
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const J0 = '11111111-1111-4111-8111-111111111111';
  const RPC = ";(function(){const cc=window.supabase.createClient;window.supabase.createClient=function(){const c=cc.apply(this,arguments);const r=c.rpc;c.rpc=async(n,a)=>n==='takeoff_progress_base'?{data:window.__tpBase,error:null}:r(n,a);return c}})();";
  const BASE = "window.__tpBase={items:[{id:'i1',n:1,code:'EW1 GYP32 HT16',desc:'Wall',unit:'LF',h:16},{id:'i2',n:2,code:'FW1 GYP10 HT10',desc:'Furring',unit:'LF',h:10}],shapes:[{id:'s1',item:'i1',sheet:'js1',k:'line',p:[.1,.2,.5,.2]},{id:'s2',item:'i2',sheet:'js1',k:'line',p:[.1,.6,.5,.6]}],scales:{js1:{fpp:.02}}};";
  let B; try { B = await launch(); } catch (e) { console.log('no browser here: skipped'); return; }
  const pg = await openApp(B, { width: 1280, height: 900, app: html, mock: MOCK + RPC, init: BASE_INIT + BASE + SEED + "localStorage.removeItem('acv.tpZ');localStorage.removeItem('acv.tpSd');" });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded", 15000); await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets"); await pg.eval("S.tab='progress';render()"); await pg.sleep(300);
    await pg.eval("openSheet('js1','progress')"); await pg.wait("V&&V.W>0"); await pg.eval("setMode('tk')"); await pg.wait("TPG&&TPG.ok&&V.mode==='tk'"); await pg.sleep(200);
    const board = await pg.eval("(PHASES.find(p=>p.k==='board')||PHASES.find(p=>/hang|board/.test(p.k))||PHASES[0]).k");
    await pg.eval("V.phase='" + board + "'");
    assert.ok(/Sides: Both/.test(await pg.eval("document.querySelector('#tpSd').textContent")));
    await pg.eval("document.querySelector('#tpSd').click()"); await pg.sleep(100);
    assert.ok(/Sides: One/.test(await pg.eval("document.querySelector('#tpSd').textContent")));
    ok('the Sides button switches Both / One');
    const scr = (x, y, dy) => pg.eval(`(()=>{const r=V.stage.getBoundingClientRect();return [r.left+V.t.x+${x}*V.W*V.t.s,r.top+V.t.y+${y}*V.H*V.t.s+${dy || 0}]})()`);
    const db = () => pg.eval("window.__db.takeoff_progress||[]");
    let [x, y] = await scr(.3, .2, -6);/* above the line = left of the way it was drawn (left to right) = side 1 */
    await pg.click(x, y); await pg.wait("(window.__db.takeoff_progress||[]).length===1", 5000);
    assert.strictEqual((await db())[0].side, 1);
    const pct = () => pg.eval(`tpTotals(TPG.base,TPG.rows,Object.fromEntries(S.sheets.map(s=>[s.id,s])),PHASES).stages.find(s=>s.k==='${board}').items.find(i=>i.id==='i1')`);
    let it = await pct(); near(it.done / it.total, .5, 'one face of the wall = half');
    ok('a tap above the wall marks that one side: half the wall in Totals');
    assert.ok(await pg.eval("document.querySelectorAll('#tpG polyline').length>0"), 'drawn');
    [x, y] = await scr(.3, .2, 6); await pg.sleep(300);
    await pg.click(x, y); await pg.wait("(window.__db.takeoff_progress||[]).length===2", 5000);
    assert.strictEqual((await db())[1].side, 2); it = await pct(); near(it.done / it.total, 1, 'both faces');
    ok('a tap below marks the other side: the whole wall');
    await pg.sleep(300); await pg.click(x, y); await pg.wait("(window.__db.takeoff_progress||[]).length===1", 5000);
    assert.strictEqual((await db())[0].side, 1);
    ok('tapping a done side again takes back only that side');
    await pg.eval("document.querySelector('#tpSd').click()"); await pg.sleep(300);
    [x, y] = await scr(.3, .2); await pg.click(x, y); await pg.wait("(window.__db.takeoff_progress||[]).length===2", 5000);
    assert.strictEqual((await db())[1].side, 2); it = await pct(); near(it.done / it.total, 1, 'finished');
    ok('Sides: Both on a wall done on one side finishes the other side');
    await pg.eval("document.querySelector('#tpSd').click()"); await pg.sleep(300);
    [x, y] = await scr(.3, .6, -6); await pg.click(x, y); await pg.wait("(window.__db.takeoff_progress||[]).length===3", 5000);
    assert.strictEqual((await db())[2].side, undefined); 
    it = await pg.eval(`tpTotals(TPG.base,TPG.rows,Object.fromEntries(S.sheets.map(s=>[s.id,s])),PHASES).stages.find(s=>s.k==='${board}').items.find(i=>i.id==='i2')`);
    near(it.done / it.total, 1, 'one-face furring wall whole');
    ok('a wall with board on one face only (GYP10 on a 10 ft wall) is marked whole');
    const fr = await pg.eval("(PHASES.find(p=>p.k==='framing')||{}).k||''");
    if (fr) { await pg.eval("V.phase='framing'"); [x, y] = await scr(.4, .2, -6); await pg.click(x, y); await pg.wait("(window.__db.takeoff_progress||[]).length===4", 5000);
      assert.strictEqual((await db())[3].side, undefined); ok('framing has no sides: marked whole'); }
    assert.deepStrictEqual(pg.errors, []);
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

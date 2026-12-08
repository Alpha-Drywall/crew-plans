// Tests for partial walls in Progress → 📐 Takeoff: where a point falls along a wall run, corner snapping, a dragged range split per segment,
// and in a real browser: drag along a wall (around a corner) saves just the part dragged, an end dot drags to push a piece further,
// a tap on a done part takes that piece back, a tap on the not-done part of the same segment marks the segment, and the footage shows while dragging.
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
const names = ['num', 'clamp', 'tkArcGeo', 'tkArcPx', 'tpSegs', 'tpAt', 'tpProj', 'tpSnap', 'tpRange', 'tpCovering'];
const ctx = {}; vm.createContext(ctx); vm.runInContext(names.map(grab).join('\n') + '\n;this.X={' + names.join(',') + '}', ctx);
const X = ctx.X;
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= (e || 1e-3), a + ' vs ' + b);
const J = x => JSON.parse(JSON.stringify(x));

const wall = { id: 's1', k: 'line', p: [.1, .1, .5, .1, .5, .4] }; /* 1000 x 1000: 400 px then 300 px */
{
  let pr = X.tpProj(wall, { x: 200, y: 112 }, 1000, 1000); assert.strictEqual(pr.seg, 0); near(pr.f, .25); near(pr.d, 12);
  pr = X.tpProj(wall, { x: 530, y: 250 }, 1000, 1000); assert.strictEqual(pr.seg, 1); near(pr.f, .5); near(pr.s, 1.5);
  const segs = X.tpSegs(wall, 1000, 1000);
  assert.strictEqual(X.tpSnap(.99, segs, 2), 1); assert.strictEqual(X.tpSnap(1.01, segs, 2), 1); assert.strictEqual(X.tpSnap(.5, segs, 2), .5);
  assert.strictEqual(X.tpSnap(.04, segs, 20), 0, 'within the pixel snap');
  ok('a finger position projects onto the wall run (segment + fraction) and ends snap to corners');
}
{
  assert.deepStrictEqual(J(X.tpRange(.25, 1.5, 2)), [{ seg: 0, a: .25, b: 1 }, { seg: 1, a: 0, b: .5 }]);
  assert.deepStrictEqual(J(X.tpRange(1.5, .25, 2)), [{ seg: 0, a: .25, b: 1 }, { seg: 1, a: 0, b: .5 }], 'dragging backwards is the same');
  assert.deepStrictEqual(J(X.tpRange(0, 2, 2)), [{ seg: 0, a: 0, b: 1 }, { seg: 1, a: 0, b: 1 }]);
  assert.deepStrictEqual(J(X.tpRange(1, 1.003, 2)), [], 'a sliver is nothing');
  const rows = [{ shape: 's1', seg: 0, stage: 'framing', a: 0, b: .5 }, { shape: 's1', seg: 0, stage: 'board', a: 0, b: 1 }];
  assert.strictEqual(X.tpCovering(rows, 's1', 0, 'framing', .3).length, 1); assert.strictEqual(X.tpCovering(rows, 's1', 0, 'framing', .7).length, 0);
  ok('a dragged range becomes one piece per segment (either direction); a tap finds only the piece under it for the stage picked');
}

(async () => {
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const J0 = '11111111-1111-4111-8111-111111111111';
  const RPC = ";(function(){const cc=window.supabase.createClient;window.supabase.createClient=function(){const c=cc.apply(this,arguments);const r=c.rpc;c.rpc=async(n,a)=>n==='takeoff_progress_base'?{data:window.__tpBase,error:null}:r(n,a);return c}})();";
  const BASE = "window.__tpBase={items:[{id:'i1',n:1,code:'A1',desc:'Wall',unit:'LF',h:10}],shapes:[{id:'s1',item:'i1',sheet:'js1',k:'line',p:[.1,.2,.4,.2,.4,.6]}],scales:{js1:{fpp:.02}}};";
  let B; try { B = await launch(); } catch (e) { console.log('no browser here: skipped browser part'); console.log(n + ' passed'); return; }
  const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK0 + RPC, init: BASE_INIT + BASE + SEED });
  const scr = (x, y) => pg.eval(`(()=>{const r=V.stage.getBoundingClientRect();return [r.left+V.t.x+${x}*V.W*V.t.s,r.top+V.t.y+${y}*V.H*V.t.s]})()`);
  const rows = () => pg.eval("(window.__db.takeoff_progress||[]).map(r=>r.seg+':'+(+r.a).toFixed(2)+'-'+(+r.b).toFixed(2)).sort().join()");
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded", 15000); await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets"); await pg.eval("S.tab='progress';render()"); await pg.sleep(300);
    await pg.eval("openSheet('js1','progress')"); await pg.wait("V&&V.W>0"); await pg.sleep(300);
    await pg.eval("setMode('tk')"); await pg.wait("TPG&&TPG.ok&&V.mode==='tk'"); await pg.sleep(200);
    /* seg 0 runs x .1 -> .4 at y .2 (1080 px), seg 1 runs y .2 -> .6 at x .4 (960 px); drag from 1/3 along seg 0 around the corner to half of seg 1 */
    let [x0, y0] = await scr(.2, .2), [x1, y1] = await scr(.4, .4);
    const t0 = await pg.eval('V.t.x'); 
    await pg.drag(x0, y0, x1, y1, 12); await pg.wait("(window.__db.takeoff_progress||[]).length===2", 5000);
    assert.strictEqual(await rows(), '0:0.33-1.00,1:0.00-0.50');
    assert.strictEqual(await pg.eval('V.t.x'), t0, 'the sheet did not pan');
    ok('browser: dragging along a wall around its corner saves just the part dragged (one piece per segment) and doesn\'t move the sheet');
    /* the end dot on seg 0 sits at 1/3: drag it back to the start of the wall */
    const dots = await pg.eval("document.querySelectorAll('#tpG .tpdot').length"); assert.strictEqual(dots, 2, 'two end dots (the corner ends have none)');
    [x0, y0] = await scr(.2, .2); const [xs] = await scr(.1, .2); await pg.drag(x0, y0, xs - 30, y0, 8); await pg.sleep(400);
    assert.strictEqual(await rows(), '0:0.00-1.00,1:0.00-0.50');
    ok('browser: dragging an end dot pushes the piece to the corner');
    /* tap the not-done half of seg 1: marks the whole segment; tap it again: takes back the pieces under the tap */
    await pg.sleep(300); [x0, y0] = await scr(.4, .55); await pg.click(x0, y0); await pg.wait("(window.__db.takeoff_progress||[]).length===3", 5000);
    assert.strictEqual(await rows(), '0:0.00-1.00,1:0.00-0.50,1:0.00-1.00');
    await pg.sleep(300); await pg.click(x0, y0); await pg.wait("(window.__db.takeoff_progress||[]).length===2", 5000);
    assert.strictEqual(await rows(), '0:0.00-1.00,1:0.00-0.50');
    ok('browser: a tap on the not-done part marks the segment; a tap on a done part takes back that piece only');
    /* footage while dragging */
    [x0, y0] = await scr(.4, .5); [x1, y1] = await scr(.4, .6);
    const txt = await pg.eval(`(async()=>{const st=V.stage,o={bubbles:true,pointerId:7,pointerType:'mouse',isPrimary:true,button:0,buttons:1};st.dispatchEvent(new PointerEvent('pointerdown',{...o,clientX:${x0},clientY:${y0}}));
      st.dispatchEvent(new PointerEvent('pointermove',{...o,clientX:${x0},clientY:${y1}}));const t=document.querySelector('#hint').textContent;st.dispatchEvent(new PointerEvent('pointercancel',{...o,clientX:${x0},clientY:${y1}}));return t})()`);
    assert.ok(/^Framing: 4'-\d+" of 40'-10"/.test(txt), 'footage shown: ' + txt);
    await pg.sleep(200); assert.strictEqual(await rows(), '0:0.00-1.00,1:0.00-0.50', 'a cancelled drag saves nothing');
    ok('browser: the footage shows while dragging ("Framing: 4\'-x" of 40\'-10""); a cancelled drag saves nothing');
    assert.deepStrictEqual(pg.errors, []);
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

// Tests for drawing an arc segment (right-click while drawing -> Arc to next point): the pen state, the saved arc entries, undo, the collinear fallback, lengths.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const src = (fs.readFileSync('index.html', 'utf8').match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
const names = ['tkArcGeo', 'tkArcPx', 'tkArcClean', 'tkArcOk', 'tkArcClick', 'tkArcUndo', 'tkArcDraftNorm', 'tkArcAdded', 'tkLenPx', 'tkAreaPx', 'tkExtendLine', 'tkReadout', 'tkFtIn', 'tkFlat', 'tkArcFlat'];
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { Math, Number, Array, isFinite, Object, JSON });
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const plain = x => JSON.parse(JSON.stringify(x));
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, (msg || '') + ' expected ' + b + ', got ' + a);
const W = 1000, H = 800;
const pen = () => ({ draft: [], dArc: [], arcP: null });
const click = (st, x, y) => T.tkArcClick(st, { x, y });
/* what Finish saves: normalized points and the tidy arc list */
const save = (st, k) => { const d = st.draft, np = []; d.forEach(p => np.push(p.x / W, p.y / H)); return { p: np, arc: T.tkArcClean(T.tkArcDraftNorm(st.dArc, d.length, W, H), d.length, k) }; };

t('a line: the arc entry lands on the segment that was chosen, others stay straight, nothing on the last point', () => {
  const st = pen(); click(st, 100, 400); click(st, 300, 400);
  st.arcP = 'want';                                  // right-click -> Arc to next point (from the last corner, 300,400)
  assert.strictEqual(click(st, 400, 300), 'mid');    // a point ON the arc: no corner yet
  assert.strictEqual(st.draft.length, 2);
  assert.strictEqual(click(st, 500, 400), 'arc');    // the end point
  assert.strictEqual(st.draft.length, 3);
  click(st, 700, 400);                               // a straight one after it
  const r = save(st, 'line');
  assert.strictEqual(r.arc.length, 4);
  assert.strictEqual(r.arc[0], null);
  assert.deepStrictEqual(plain(r.arc[1]), [0.4, 0.375]);
  assert.strictEqual(r.arc[2], null);
  assert.strictEqual(r.arc[3], null, 'a line has nothing on its last point');
  // the arc point sits on the circle through its ends
  const g = T.tkArcGeo({ x: 300, y: 400 }, { x: 400, y: 300 }, { x: 500, y: 400 });
  near(g.r, 100); near(g.len, Math.PI * 100);
});

t('an area: the arc entry is on the right side, the closing side can be an arc too', () => {
  const st = pen(); click(st, 100, 100);
  st.arcP = 'want'; click(st, 300, 60); assert.strictEqual(click(st, 500, 100), 'arc'); // first side bows up
  click(st, 500, 500); click(st, 100, 500);
  let r = save(st, 'poly');
  assert.strictEqual(r.arc.length, 4);
  assert.ok(r.arc[0] && !r.arc[1] && !r.arc[2] && !r.arc[3]);
  // close with an arc (the middle point is placed, then the click near the first corner closes it)
  st.arcP = { mid: { x: 60, y: 300 } };
  assert.ok(T.tkArcOk(st.draft[st.draft.length - 1], st.arcP.mid, st.draft[0]));
  st.dArc[st.draft.length - 1] = st.arcP.mid; st.arcP = null;
  r = save(st, 'poly');
  assert.ok(r.arc[0] && r.arc[3], 'the closing side keeps its arc');
  // the area counts the bowed sides: bigger than the 400x400 box minus the inward bow, never the plain box
  const plainA = T.tkAreaPx(r.p, W, H), arcA = T.tkAreaPx(r.p, W, H, r.arc);
  assert.ok(Math.abs(arcA - plainA) > 100, 'arcs change the area');
});

t('straight segments after cancelling the arc stay null (no arc key at all)', () => {
  const st = pen(); click(st, 100, 100); click(st, 300, 100);
  st.arcP = 'want'; assert.strictEqual(T.tkArcUndo(st, 0), 'want'); assert.strictEqual(st.arcP, null);
  click(st, 500, 100);
  assert.strictEqual(save(st, 'line').arc, null);
});

t('collinear fallback: three points in a line make a straight segment', () => {
  const st = pen(); click(st, 100, 100); st.arcP = 'want'; click(st, 300, 100);
  assert.strictEqual(click(st, 500, 100), 'flat');
  assert.strictEqual(st.draft.length, 2); assert.strictEqual(st.arcP, null);
  assert.strictEqual(save(st, 'line').arc, null);
  // nearly in a line (under a pixel off the chord) also falls back
  const s2 = pen(); click(s2, 100, 100); s2.arcP = 'want'; click(s2, 300, 100.4);
  assert.strictEqual(click(s2, 500, 100), 'flat');
  // and a real bow is an arc
  const s3 = pen(); click(s3, 100, 100); s3.arcP = 'want'; click(s3, 300, 140);
  assert.strictEqual(click(s3, 500, 100), 'arc');
});

t('Esc / Backspace take the arc step back cleanly', () => {
  const st = pen(); click(st, 100, 400); click(st, 300, 400);
  st.arcP = 'want'; click(st, 400, 300);                       // middle placed
  assert.strictEqual(T.tkArcUndo(st, 0), 'mid'); assert.strictEqual(st.arcP, 'want');
  assert.strictEqual(T.tkArcUndo(st, 0), 'want'); assert.strictEqual(st.arcP, null);
  assert.strictEqual(st.draft.length, 2, 'no corner was lost');
  // undo of a corner that ended an arc takes the arc with it
  st.arcP = 'want'; click(st, 400, 300); click(st, 500, 400);
  assert.ok(st.dArc[1]);
  assert.strictEqual(T.tkArcUndo(st, 0), 'point'); assert.strictEqual(st.draft.length, 2);
  assert.ok(!st.dArc.some(Boolean), 'the arc into the removed corner is gone');
  click(st, 600, 400); assert.strictEqual(save(st, 'line').arc, null);
  // Extend line: the old corners stay
  const e = pen(); click(e, 100, 100); click(e, 200, 100); e.arcP = 'want';
  assert.strictEqual(T.tkArcUndo(e, 2), 'want'); assert.strictEqual(T.tkArcUndo(e, 2), '');
});

t('an arc segment is longer than its chord, in the readout and the saved length', () => {
  const st = pen(); click(st, 100, 400); st.arcP = 'want'; click(st, 300, 300); click(st, 500, 400);
  const r = save(st, 'line'), chord = Math.hypot(400, 0), g = T.tkArcGeo({ x: 100, y: 400 }, { x: 300, y: 300 }, { x: 500, y: 400 });
  near(T.tkLenPx(r.p, W, H, r.arc), g.len, 'saved length is the arc'); assert.ok(g.len > chord);
  const pts = st.draft, ro = T.tkReadout('line', pts, W, H, 0.1, { arc: r.arc });
  assert.strictEqual(ro.main, T.tkFtIn(g.len * 0.1)); assert.ok(/arc/.test(ro.sub));
  assert.strictEqual(T.tkReadout('line', pts, W, H, 0.1).main, T.tkFtIn(chord * 0.1), 'no arc: the chord as before');
});

t('Extend line: arcs drawn while extending are kept at the end and at the front, old arcs stay', () => {
  const p = [.1, .5, .3, .5], old = [[.2, .4], null];
  // two corners added at the end; the segment into the first one is an arc
  let e = plain(T.tkExtendLine(p, old, [.5, .5, .7, .5], false, [[.4, .6], null]));
  assert.deepStrictEqual(e.p, [.1, .5, .3, .5, .5, .5, .7, .5]);
  assert.deepStrictEqual(e.arc, [[.2, .4], [.4, .6], null, null]);
  // the same at the front: the list runs the other way round
  e = plain(T.tkExtendLine(p, old, [.05, .5, 0, .2], true, [[.07, .6], [.02, .3]]));
  assert.deepStrictEqual(e.p, [0, .2, .05, .5, .1, .5, .3, .5]);
  assert.deepStrictEqual(e.arc, [[.02, .3], [.07, .6], [.2, .4], null]);
  // no arcs given = as before
  assert.deepStrictEqual(plain(T.tkExtendLine(p, null, [.5, .5], false)).arc, null);
  // tkArcAdded picks the arcs of the added segments out of the pen (3 corners were there)
  const a = T.tkArcAdded([null, null, { x: 400, y: 100 }, null], 3, 2, W, H);
  assert.deepStrictEqual(plain(a), [[.4, .125], null]);
});

console.log('\n' + n + ' arc drawing tests passed');

// Tests for plan selection -> item list: selecting a mark on the plan lights its list row (display only, never arms / records), scrolls it into view, clears with the selection; tapping empty plan in Move unselects.
const fs = require('fs');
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
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
function row(it, its) { const cl = new Set(['tkit']); return { dataset: Object.assign({ it }, its ? { its } : {}), classList: { add: c => cl.add(c), remove: c => cl.delete(c), has: c => cl.has(c) }, cl, scrolled: 0, scrollIntoView(o) { this.scrolled++; this.opt = o; } }; }
function world(over) {
  const rows = [row('i1'), row('i2'), row('i2', 'sB')];
  const root = { querySelector: s => rows.find(r => r.cl.has('ps')) || null };
  const ctx = Object.assign({
    rows, painted: 0,
    TK: { data: { items: [{ id: 'i1' }, { id: 'i2' }], shapes: [{ id: 'a', item: 'i1', sheet: 'sA' }, { id: 'b', item: 'i2', sheet: 'sA' }, { id: 'c', item: 'i2', sheet: 'sA' }, { id: 'd', item: 'i1', sheet: 'sB' }] } },
    TKV: { id: 'sA', sel: null, msel: [], draft: [], item: null, hl: null, mode: 'pan', mine: [] },
    $: () => root, $$: (s, r) => rows.filter(x => s === '.tkit.ps' ? x.cl.has('ps') : true),
    hit: null, tkvPaint() { this.painted++ },
  }, over);
  ctx.tkvEM = () => ctx.TKV.mode; ctx.tkvImg = (x, y) => ({ x, y }); ctx.tkvHit = () => ctx.hit; ctx.tkvGridPick = () => {}; ctx.tkvSelTap = () => {};
  ctx.globalThis = ctx;
  vm.runInNewContext(['tkvSelIds', 'tkvSelItem', 'tkvSelSync', 'tkvTap'].map(grab).join('\n') + '\n;globalThis.f={tkvSelIds,tkvSelItem,tkvSelSync,tkvTap}', ctx);
  return ctx;
}
t('selected mark -> its item; several marks of one item -> that item; mixed items or other sheet -> none', () => {
  const w = world(); w.TKV.sel = 'a'; assert.strictEqual(w.f.tkvSelItem(), 'i1');
  w.TKV.sel = null; w.TKV.msel = ['b', 'c']; assert.strictEqual(w.f.tkvSelItem(), 'i2');
  w.TKV.msel = ['a', 'b']; assert.strictEqual(w.f.tkvSelItem(), null);
  w.TKV.msel = ['d']; assert.strictEqual(w.f.tkvSelItem(), null, 'mark on another sheet');
  w.TKV.msel = []; assert.strictEqual(w.f.tkvSelItem(), null);
});
t('list row lights (class ps) and scrolls into view; only the current sheet row; clears with the selection', () => {
  const w = world(); w.TKV.sel = 'b'; w.f.tkvSelSync();
  assert(w.rows[1].cl.has('ps') && !w.rows[0].cl.has('ps') && !w.rows[2].cl.has('ps'));
  assert.strictEqual(w.rows[1].scrolled, 1); assert.strictEqual(w.rows[1].opt.block, 'nearest');
  w.f.tkvSelSync(); assert.strictEqual(w.rows[1].scrolled, 1, 'no repeat scroll while unchanged');
  w.TKV.sel = 'a'; w.f.tkvSelSync(); assert(!w.rows[1].cl.has('ps') && w.rows[0].cl.has('ps'));
  w.TKV.sel = null; w.f.tkvSelSync(); assert(!w.rows.some(r => r.cl.has('ps')));
});
t('highlighting never arms or records (item, mode, draft untouched)', () => {
  const w = world(); w.TKV.sel = 'b'; w.f.tkvSelSync();
  assert.strictEqual(w.TKV.item, null); assert.strictEqual(w.TKV.mode, 'pan'); assert.strictEqual(w.TKV.draft.length, 0); assert.strictEqual(w.TKV.hl, null);
});
t('Move: tap on empty plan unselects; tap on a mark selects; shift-tap on empty keeps', () => {
  const w = world(); w.TKV.W = 100; w.TKV.H = 100; w.TKV.sel = 'a'; w.TKV.msel = ['a', 'b'];
  w.hit = null; w.f.tkvTap(10, 10, false, true); assert.strictEqual(w.TKV.sel, 'a');
  w.f.tkvTap(10, 10, false, false); assert.strictEqual(w.TKV.sel, null); assert.strictEqual(w.TKV.msel.length, 0);
  w.hit = 'b'; w.f.tkvTap(10, 10, false, false); assert.strictEqual(w.TKV.sel, 'b');
});
t('empty tap does not unselect while placing points', () => {
  const w = world(); w.TKV.W = 100; w.TKV.H = 100; w.TKV.sel = 'a'; w.TKV.draft = [1, 2];
  w.f.tkvTap(10, 10, false, false); assert.strictEqual(w.TKV.sel, 'a');
});
t('row styling + panel wiring in the source', () => {
  assert(/\.tkit\.hl,\.tkit\.ps\{/.test(src.length ? html : ''));
  assert(/ps:tkvSelItem\(\),hide:TKV\.hide/.test(src), 'docked panel gets ps');
  assert(/\(cur&&c\.ps===it\.id\?' ps':''\)/.test(src), 'row renders ps');
  assert(/tkvSelSync\(\);\s*\n\}/.test(src), 'tkvPaint syncs the list');
});
t('Take off tool on but not recording: crosshair cursor class, selects like Move, never records', () => {
  const w = world(); const f = vm.runInNewContext(grab('tkvArmedTool') + '\n;tkvArmedTool', w);
  w.TKV.mode = 'draw'; w.TKV.arm = true; assert.strictEqual(f(), true);
  w.TKV.arm = false; assert.strictEqual(f(), false, 'recording uses the draw crosshair already');
  w.TKV.mode = 'pan'; w.TKV.arm = true; assert.strictEqual(f(), false, 'Move unchanged');
  w.TKV.mode = 'select'; assert.strictEqual(f(), false);
  assert(/classList\.toggle\('tkarm',tkvArmedTool\(\)\)/.test(src), 'tkvTools sets the class from the tool, not the item');
  assert(/#tkStage\.tkarm\[data-m=pan\][^{]*\{cursor:crosshair\}/.test(html));
  const g = world(); g.TKV.mode = 'draw'; g.TKV.arm = true; g.TKV.W = 100; g.TKV.H = 100; g.TKV.sel = 'a'; g.TKV.msel = ['a'];
  g.tkvEM = () => (g.TKV.mode === 'draw' && g.TKV.arm ? 'pan' : g.TKV.mode); // same rule as tkvEM
  g.hit = null; g.f.tkvTap(10, 10, false, false); assert.strictEqual(g.TKV.sel, null); assert.strictEqual(g.TKV.draft.length, 0);
  g.hit = 'b'; g.f.tkvTap(10, 10, false, false); assert.strictEqual(g.TKV.sel, 'b'); assert.strictEqual(g.TKV.draft.length, 0); assert.strictEqual(g.TKV.arm, true);
});
t('recording off (red dot again / Stop) keeps the Take off tool on, armed, not Move', () => {
  const w = world(); w.TKV.mode = 'draw'; w.TKV.arm = false; w.TKV.item = 'i1'; w.TKV.draft = [1, 2]; w.log = [];
  w.tkvFinish = () => { w.TKV.draft = []; w.log.push('finish'); }; w.tkvTools = () => {}; w.tkvMode = m => { w.log.push('mode:' + m); w.TKV.mode = m; };
  const f = vm.runInNewContext(grab('tkvPauseRec') + '\n;tkvPauseRec', w); f();
  assert.strictEqual(w.TKV.mode, 'draw'); assert.strictEqual(w.TKV.arm, true); assert.strictEqual(w.TKV.item, 'i1'); assert.deepStrictEqual(w.log, ['finish']);
  const rec = new Function('TKV', 'return !!TKV&&TKV.mode===\'draw\'&&!TKV.arm'); assert.strictEqual(rec(w.TKV), false);
  assert(!/tkvRec\(\)&&TKV\.item===it\.id&&s\.id===TKV\.id\)\{[^}]*tkvMode\('pan'\)/.test(src), 'red dot no longer switches to Move');
  assert(/tkvRec\(\)&&TKV\.item===it\.id&&s\.id===TKV\.id\)\{tkvPauseRec\(\)/.test(src));
  assert(/tkvCancel\(\);if\(TKV\.mode==='draw'\)tkvPauseRec\(\);else tkvMode\('pan'\)/.test(src), 'context-menu Stop');
});
console.log(n + ' tests passed');

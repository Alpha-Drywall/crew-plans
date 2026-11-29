// Tests for Undo everywhere: the takeoff history (tkInv inverse ops, tkDo recording, undo / redo, redo cleared by a new edit), the Undo toast mechanism
// (stacking, 9 s window, commit when the window ends without Undo, newest-first Ctrl+Z), and the Undo line at the top of menus.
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
// ---- a tiny DOM: enough for toasts ----
function el(tag) {
  const e = { tag, children: [], style: { setProperty() {} }, attrs: {}, className: '', textContent: '', parent: null, onclick: null, disabled: false };
  e.appendChild = c => { if (c.parent) c.parent.children = c.parent.children.filter(x => x !== c); c.parent = e; e.children.push(c); return c };
  e.remove = () => { if (e.parent) e.parent.children = e.parent.children.filter(x => x !== e); e.parent = null };
  e.setAttribute = (k, v) => { e.attrs[k] = v };
  return e;
}
const body = el('body'); let byId = {};
const timers = []; let now = 0;
const doc = { body, createElement: el, addEventListener() {} };
const $ = sel => { if (sel === '#toasts') return byId.toasts || null; if (sel === '#toast') return byId.toast || null; return null };
const $$ = () => [];
const toasts = [];
const S = { tab: 'takeoff', roT: 0 };
const ctx = {
  Math, Date, String, Number, Set, Object, Array, JSON, RegExp, Error, Promise, S, document: doc, window: { addEventListener() {} }, $, $$,
  setTimeout: (f, ms) => { timers.push({ f, at: now + ms }); return timers.length }, clearTimeout: id => { if (timers[id - 1]) timers[id - 1].f = null }, roMsg: () => 'ro',
  errMsg: e => String(e && e.message || e), tkvPaint() {}, tkEstDirty() {}, tkRenderBody() {}, tkDirty() {}, tkFlush() {}, TKV: null, tkpPush() {},
};
const names = ['esc', 'tkArcClean', 'tkApply', 'tkInv', 'tkOpLabel', 'tkDo', 'tkHistTop', 'tkHistBtns', 'tkHistStep', 'tkUndoNow', 'tkUndoToast',
  'toastBox', 'toast', 'UT_MAX', 'undoToast', 'undoNewest', 'undoFlushAll', 'undoCtx', 'undoMenuBtn', 'tkNew'];
ctx.byIdSet = (k, e) => { byId[k] = e };
const code = names.map(grab).join('\n').replace("document.body.appendChild(b)", "document.body.appendChild(b);byIdSet('toasts',b)").replace("t=document.createElement('div');t.id='toast'", "t=document.createElement('div');byIdSet('toast',t);t.id='toast'");
const T = vm.runInNewContext('let toastT=null;let TK=null;\n'+code+'\n\n;({tkInv,tkApply,tkDo,tkHistStep,tkHistTop,tkOpLabel,tkNew,undoToast,undoNewest,undoCtx,undoMenuBtn,toast,setTK:t=>{TK=t},getTK:()=>TK,UT})', ctx);
const advance = ms => { now += ms; timers.filter(t => t.f && t.at <= now).forEach(t => { const f = t.f; t.f = null; f() }) };
let n = 0; const t = (name, fn) => Promise.resolve(fn()).then(() => { n++; console.log('ok - ' + name) });
const J = x => JSON.parse(JSON.stringify(x));
const item = (id, o) => Object.assign({ id, code: id, unit: 'LF', color: '#ff0000', sec: 'INTERIOR' }, o);
const shape = (id, it, o) => Object.assign({ id, item: it, sheet: 's1', k: 'line', p: [0.1, 0.1, 0.5, 0.5] }, o);
const base = () => T.tkApply({}, [{ t: 'item', v: item('i1') }, { t: 'item', v: item('i2') }, { t: 'shape', v: shape('a', 'i1') }, { t: 'shape', v: shape('b', 'i1') }, { t: 'scale', sheet: 's1', v: { px: 10, ft: 1 } }]);
const fresh = () => { const T0 = T.tkNew('job1'); T0.data = base(); T.setTK(T0); return T0 };
const clean = o => JSON.parse(JSON.stringify(o, (k, v) => v === null ? undefined : v)); // a key put back as null counts as absent (the app treats both the same)
const srt = l => l.slice().sort((p, q) => p.id < q.id ? -1 : 1);
const same = (a, b) => { assert.deepStrictEqual(J(clean(srt(a.items).map(({ n, ...x }) => x))), J(clean(srt(b.items).map(({ n, ...x }) => x)))); assert.deepStrictEqual(J(clean(srt(a.shapes))), J(clean(srt(b.shapes)))); assert.deepStrictEqual(J(clean(a.scales)), J(clean(b.scales))) };

(async () => {
  await t('tkInv: every op type is reversed (apply ops then the inverse gives the original data)', () => {
    const d0 = base();
    const cases = [
      [{ t: 'shape', v: shape('c', 'i2') }],                                  // add mark
      [{ t: 'shape', v: { id: 'a', p: [0.2, 0.2, 0.9, 0.9] } }],              // move / edit mark
      [{ t: 'shape', v: { id: 'a', note: 'x', h: 9 } }],                      // keys that did not exist
      [{ t: 'del_shape', id: 'a' }],                                          // delete mark
      [{ t: 'del_shape', id: 'a' }, { t: 'del_shape', id: 'b' }],             // delete several
      [{ t: 'item', v: item('i3') }],                                         // add item
      [{ t: 'item', v: { id: 'i1', code: 'NEW', color: '#00ff00' } }],        // edit item
      [{ t: 'del_item', id: 'i1' }],                                          // delete item and its marks
      [{ t: 'scale', sheet: 's1', v: { px: 20, ft: 2 } }],                    // change scale
      [{ t: 'scale', sheet: 's2', v: { px: 5, ft: 1 } }],                     // new scale
      [{ t: 'scale', sheet: 's1', v: null }],                                 // clear scale
      [{ t: 'item', v: item('i3') }, { t: 'shape', v: shape('d', 'i3') }, { t: 'del_shape', id: 'a' }, { t: 'shape', v: { id: 'b', p: [0.3, 0.3, 0.4, 0.4] } }], // mixed batch
    ];
    cases.forEach((ops, i) => {
      const inv = T.tkInv(d0, ops);
      const d1 = T.tkApply(d0, ops); const d2 = T.tkApply(d1, inv);
      try { same(d2, d0) } catch (e) { console.log('case', i, JSON.stringify(ops)); throw e }
    });
  });
  await t('tkInv: deleting an item brings back its marks (same ids, points)', () => {
    const d0 = base(), ops = [{ t: 'del_item', id: 'i1' }];
    const d1 = T.tkApply(d0, ops); assert.strictEqual(d1.shapes.length, 0);
    const d2 = T.tkApply(d1, T.tkInv(d0, ops)); assert.deepStrictEqual(J(d2.shapes.map(s => s.id).sort()), ['a', 'b']);
    assert.deepStrictEqual(J(d2.shapes.find(s => s.id === 'a').p), [0.1, 0.1, 0.5, 0.5]);
  });
  await t('tkDo records history; undo and redo walk it and queue the save ops (raw, not recorded)', () => {
    const TK = fresh(); const d0 = J(TK.data);
    T.tkDo({ t: 'shape', v: shape('c', 'i2') });
    T.tkDo({ t: 'del_shape', id: 'a' });
    T.tkDo({ t: 'scale', sheet: 's1', v: { px: 20, ft: 2 } });
    assert.strictEqual(TK.hist.u.length, 3); assert.strictEqual(T.tkHistTop(false).label, 'Set scale');
    assert.strictEqual(TK.ops.length, 3);
    T.tkHistStep(false); assert.deepStrictEqual(J(TK.data.scales.s1), { px: 10, ft: 1 }); assert.strictEqual(TK.hist.r.length, 1);
    T.tkHistStep(false); assert(TK.data.shapes.some(s => s.id === 'a'));
    T.tkHistStep(false); assert(!TK.data.shapes.some(s => s.id === 'c'));
    same(TK.data, d0);
    assert.strictEqual(TK.hist.u.length, 0); assert.strictEqual(TK.ops.length, 6, 'undo steps are saved like edits');
    T.tkHistStep(true); T.tkHistStep(true); T.tkHistStep(true);
    assert(TK.data.shapes.some(s => s.id === 'c') && !TK.data.shapes.some(s => s.id === 'a')); assert.deepStrictEqual(J(TK.data.scales.s1), { px: 20, ft: 2 });
    assert.strictEqual(T.tkHistStep(true), false, 'nothing left to redo');
  });
  await t('a new edit clears redo; auto scale (nohist) and Sent are not undoable; labels', () => {
    const TK = fresh();
    T.tkDo({ t: 'del_shape', id: 'a' }); T.tkHistStep(false); assert.strictEqual(TK.hist.r.length, 1);
    T.tkDo({ t: 'shape', v: { id: 'b', note: 'hi' } }); assert.strictEqual(TK.hist.r.length, 0);
    const u = TK.hist.u.length; T.tkDo({ t: 'scale', sheet: 's2', v: { px: 1, ft: 1 } }, { nohist: true }); T.tkDo({ t: 'sent', v: { at: 'x' } });
    assert.strictEqual(TK.hist.u.length, u);
    assert.strictEqual(T.tkOpLabel(TK.data, [{ t: 'del_shape', id: 'a' }, { t: 'del_shape', id: 'b' }]), 'Delete 2 marks');
    assert.strictEqual(T.tkOpLabel(TK.data, [{ t: 'del_item', id: 'i1' }]), 'Delete item');
    assert.strictEqual(T.tkOpLabel(TK.data, [{ t: 'item', v: item('zz') }]), 'Add item');
    assert.strictEqual(T.tkOpLabel(TK.data, [{ t: 'shape', v: { id: 'a', p: [] } }]), 'Edit mark');
  });
  await t('history is capped at 200 steps', () => {
    const TK = fresh(); for (let i = 0; i < 230; i++)T.tkDo({ t: 'shape', v: { id: 'a', note: 'n' + i } });
    assert.strictEqual(TK.hist.u.length, 200);
  });
  await t('Undo toast: Undo button runs fn once and removes the toast; the commit does not run', async () => {
    let did = 0, committed = 0; const r = T.undoToast('Deleted.', { fn: () => { did++ }, commit: () => { committed++ } });
    assert.strictEqual(T.UT.list.length, 1); assert.strictEqual(r.t.children[1].textContent, 'Undo');
    r.t.children[1].onclick(); r.t.children[1].onclick(); await Promise.resolve(); await Promise.resolve();
    assert.strictEqual(did, 1); assert.strictEqual(committed, 0); assert.strictEqual(T.UT.list.length, 0);
    advance(20000); assert.strictEqual(committed, 0);
  });
  await t('Undo toast: window of about 9 s, then the commit runs once and the toast goes', async () => {
    let did = 0, committed = 0; const r = T.undoToast('Sheet deleted.', { fn: () => { did++ }, commit: () => { committed++ } });
    advance(8000); await Promise.resolve(); assert.strictEqual(committed, 0, 'still undoable at 8 s'); assert.strictEqual(T.UT.list.length, 1);
    advance(1500); await Promise.resolve(); await Promise.resolve(); assert.strictEqual(committed, 1); assert.strictEqual(did, 0); assert.strictEqual(T.UT.list.length, 0);
  });
  await t('Undo toasts stack (max 3): the oldest one is committed when a 4th arrives; Ctrl+Z / undoNewest undoes the newest', async () => {
    const log = []; const mk = k => T.undoToast('Item ' + k, { fn: () => log.push('undo' + k), commit: () => log.push('commit' + k) });
    mk(1); mk(2); mk(3); assert.strictEqual(T.UT.list.length, 3); mk(4); await Promise.resolve(); await Promise.resolve();
    assert.deepStrictEqual(log, ['commit1']); assert.strictEqual(T.UT.list.length, 3);
    assert.strictEqual(byId.toasts.children.length >= 3, true);
    assert.strictEqual(T.undoNewest(), true); await Promise.resolve(); await Promise.resolve(); assert.deepStrictEqual(log, ['commit1', 'undo4']);
    T.UT.list.slice().forEach(x => x.finish(false)); await Promise.resolve(); await Promise.resolve();
    assert.strictEqual(T.undoNewest(), false);
  });
  await t('plain toast and toast(msg,{fn}) both work; read-only deny does not swallow its own message', () => {
    T.toast('Saved.'); assert.strictEqual(byId.toast.textContent, 'Saved.');
    const before = T.UT.list.length; T.toast('Gone.', { fn() {} }); assert.strictEqual(T.UT.list.length, before + 1);
    T.UT.list.slice().forEach(x => x.finish(false));
  });
  await t('menus: Undo line is disabled with nothing to undo, shows the action when there is one (takeoff history, else newest toast)', () => {
    const TK = fresh(); ctx.S.tab = 'takeoff';
    assert.strictEqual(T.undoCtx(), null); assert(/disabled/.test(T.undoMenuBtn('data-undo', 'btn')) && /Nothing to undo/.test(T.undoMenuBtn()));
    T.tkDo({ t: 'del_shape', id: 'a' });
    const u = T.undoCtx(); assert.strictEqual(u.label, 'Delete mark'); assert(!/disabled/.test(T.undoMenuBtn()) && /Undo: Delete mark/.test(T.undoMenuBtn()));
    u.run(); assert(TK.data.shapes.some(s => s.id === 'a'));
    ctx.S.tab = 'jobs'; let did = 0; T.undoToast('Bid deleted.', { fn: () => { did++ } });
    const u2 = T.undoCtx(); assert.strictEqual(u2.label, 'Bid deleted'); u2.run();
    T.UT.list.slice().forEach(x => x.finish(false));
  });
  await t('app wiring: Undo is first in the context menus, shortcuts and buttons exist', () => {
    assert(/A\.push\('<button data-c="hundo"'[\s\S]{0,200}\n    if\(TKV\.gpick\)\{add\('gdone'/.test(src), 'viewer right-click menu starts with Undo');
    assert(/<button data-ic="undo"'\+\(c\.u\?'':' disabled'\)/.test(src) && /m\.innerHTML='<button data-ic="undo"/.test(src), 'item panel menu starts with Undo');
    ['jobMenu', 'bidMenu', 'areaMenu', 'tkItemMenu', 'tkvShapeMenu'].forEach(f => { const i = src.indexOf('function ' + f + '('); assert(i > 0 && src.slice(i, i + 3000).includes("undoMenuBtn('data-undo','btn')"), f + ' has Undo at the top') });
    assert(src.includes('id="tkHU"') && src.includes('id="tkHR"') && src.includes('id="tkHU2"'), 'Undo / Redo buttons in the viewer and the item list');
    assert(/document\.addEventListener\('keydown',undoKey\)/.test(src));
    assert(!/confirmBox\('Delete "'\+it\.code/.test(src), 'takeoff item delete no longer asks first');
  });
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1) });

// Tests for the pinned armed item in the sheet viewer's By sheet list: a new / armed item shows under the open sheet with 0 marks there, stays while that sheet is open, drops off when another sheet opens, never changes items that have marks.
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
function world() {
  const LS = {};
  const ctx = {
    TK: { data: { items: [{ id: 'i1', n: 1 }, { id: 'i2', n: 2 }], shapes: [{ id: 'a', item: 'i1', sheet: 'sA' }], scales: {} } },
    TKV: { id: 'sA', item: null },
    TKQ: '', LS: LS, lsGet: k => LS[k] || null,
    tkpBy: () => 'sheet', tkpShOpen: () => true, tkIsColl: () => false, tkHideAnyOn: () => true, tkScaleTag: () => '', esc: x => String(x),
    tkpMatch: (it, q) => !q || it.id.includes(q),
    tkSheetQty: (d, sheets) => { const r = { sheets: {}, items: {} }; d.shapes.forEach(s => { (r.sheets[s.sheet] = r.sheets[s.sheet] || {})[s.item] = { qty: 1, marks: 1 }; }); return r; },
    tkTotals: () => ({}),
    tkpRow: (c, it, o) => '[row ' + it.id + '@' + o.sheet + ' marks=' + o.t.marks + ']',
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(['TKP_SORTS', 'tkpSort', 'tkpCmp', 'tkvPinSync', 'tkpPinned', 'tkpList'].map(grab).join('\n') + '\n;globalThis.f={tkvPinSync,tkpList,tkpSort}', ctx);
  ctx.ctxFor = (sid) => ({ d: ctx.TK.data, sheets: [{ id: 'sA', name: 'A' }, { id: 'sB', name: 'B' }], sid, item: ctx.TKV.item, hide: {}, pin: ctx.f.tkvPinSync() });
  return ctx;
}
t('item with no marks on the open sheet is not listed until armed / added', () => {
  const w = world(); const h = w.f.tkpList(w.ctxFor('sA'));
  assert(h.includes('[row i1@sA') && !h.includes('i2@sA'));
});
t('armed new item with 0 marks shows under the open sheet (and the sheet counts it)', () => {
  const w = world(); w.TKV.item = 'i2'; const h = w.f.tkpList(w.ctxFor('sA'));
  assert(h.includes('[row i2@sA marks=0]'), h); assert(h.includes('2 items'));
  assert(h.includes('[row i1@sA marks=1]'), 'items with marks unchanged');
});
t('stays pinned while the sheet is open, even after arming another item', () => {
  const w = world(); w.TKV.item = 'i2'; w.f.tkpList(w.ctxFor('sA')); w.TKV.item = 'i1';
  const h = w.f.tkpList(w.ctxFor('sA')); assert(h.includes('i2@sA marks=0') && h.includes('i1@sA'));
});
t('switching sheets drops the pin when the item still has no marks there', () => {
  const w = world(); w.TKV.item = 'i2'; w.f.tkpList(w.ctxFor('sA'));
  w.TKV = { id: 'sB', item: null }; /* tkGo rebuilds the viewer without the pin */
  const h = w.f.tkpList(w.ctxFor('sB')); assert(!h.includes('i2@'), h);
  assert(!w.f.tkpList(w.ctxFor('sB')).includes('i2@sA'));
});
t('pinned item only shows under the open sheet, not other sheets', () => {
  const w = world(); w.TKV.item = 'i2'; const h = w.f.tkpList(w.ctxFor('sA')); assert(!h.includes('i2@sB'));
});
t('deleted item is not pinned; item that gets marks keeps a single row', () => {
  const w = world(); w.TKV.item = 'i2'; w.f.tkvPinSync(); w.TK.data.items = w.TK.data.items.filter(i => i.id !== 'i2');
  assert(!w.f.tkvPinSync().includes('i2'));
  const w2 = world(); w2.TKV.item = 'i2'; w2.f.tkvPinSync(); w2.TK.data.shapes.push({ id: 'z', item: 'i2', sheet: 'sA' });
  const h = w2.f.tkpList(w2.ctxFor('sA')); assert.strictEqual(h.split('i2@sA').length - 1, 1);
});
t('new item has the highest n, so it lands last (Entered order) and is flagged for auto-scroll', () => {
  const w = world(); w.f.tkvPinSync(); w.TK.data.items.push({ id: 'i3', n: 3, code: 'AAA' }); w.TKV.item = 'i3'; w.f.tkvPinSync();
  assert.strictEqual(w.TKV.pinScroll, 'i3');
  const h = w.f.tkpList(w.ctxFor('sA')); assert(h.indexOf('i1@sA') < h.indexOf('i3@sA'), h);
  w.TKV.pinScroll = null; w.f.tkvPinSync(); assert.strictEqual(w.TKV.pinScroll, null, 'no repeat scroll');
});
t('first sync on a sheet does not flag a scroll (sheet switch keeps the list place)', () => {
  const w = world(); w.TKV.item = 'i2'; w.f.tkvPinSync(); assert(!w.TKV.pinScroll);
});
t('Sort: Entered (default), A-Z by code, On this sheet first; bad stored value falls back', () => {
  const w = world(); w.TK.data.items[0].code = 'ZZ'; w.TK.data.items[1].code = 'AA';
  const order = h => [h.indexOf('i1@sA'), h.indexOf('i2@sA')];
  w.TKV.item = 'i2'; w.f.tkvPinSync();
  let o = order(w.f.tkpList(w.ctxFor('sA'))); assert(o[0] < o[1], 'entered');
  w.LS['acv.tkSort'] = 'az'; o = order(w.f.tkpList(w.ctxFor('sA'))); assert(o[1] < o[0], 'az');
  w.LS['acv.tkSort'] = 'here'; o = order(w.f.tkpList(w.ctxFor('sA'))); assert(o[0] < o[1], 'marked here first');
  w.LS['acv.tkSort'] = 'junk'; assert.strictEqual(w.f.tkpSort(), 'entered');
});
t('creating two items in a row keeps both visible (a set), in entered order, until the sheet is left', () => {
  const w = world(); w.f.tkvPinSync();
  w.TK.data.items.push({ id: 'i3', n: 3 }); w.TKV.item = 'i3'; w.f.tkvPinSync();
  w.TK.data.items.push({ id: 'i4', n: 4 }); w.TKV.item = 'i4'; w.f.tkvPinSync();
  const h = w.f.tkpList(w.ctxFor('sA'));
  assert(h.includes('i3@sA marks=0') && h.includes('i4@sA marks=0') && h.includes('i1@sA'), h);
  assert(h.indexOf('i3@sA') < h.indexOf('i4@sA')); assert(h.includes('3 items'));
  w.TKV = { id: 'sB', item: null };
  const h2 = w.f.tkpList(w.ctxFor('sB')); assert(!h2.includes('i3@') && !h2.includes('i4@'), h2);
});
console.log(n + ' tests passed');

// Tests for the takeoff Estimate view: rows per item, per-sheet breakdown, filter, sort, section groups and subtotals, export table.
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
const names = ['tkDupText', 'tkOffsetLine', 'tkSideOff', 'TK_SECS', 'TK_PAPER', 'TK_SCALES', 'tkFeet', 'tkFtIn', 'tkLenPx', 'tkAreaPx', 'tkShapeQty', 'tkPresetFpp', 'tkGuessPaper', 'tkEvenUp', 'tkCodeHeight', 'tkCodeWidth', 'tkItemWidthIn', 'tkInches', 'tkInStr', 'tkParseScales',
  'tkApply', 'tkTotals', 'tkSheetQty', 'tkHeightSplits', 'tkRows', 'tkCopyShapes', 'tkSplitLine', 'tkInsertCorner', 'tkMoveCorner', 'tkDeleteCorner', 'tkCoincident', 'tkArcGeo', 'tkArcPx', 'tkArcFlat', 'tkFlat', 'tkSegPoly', 'tkArcD', 'tkArcCanvas', 'tkArcClean', 'tkArcMake', 'tkArcInsert', 'tkArcDelete', 'tkArcSplitLine', 'tkOffsetShapes',
  'tkSnapVerts', 'tkEndPick', 'tkExtendLine', 'tkNearVertex', 'tkOrtho', 'tkSnapPick', 'tkEnds', 'tkEndMark', 'tkReadout', 'tkScaleRead', 'tkAutoScale', 'tkSideShape', 'tkSideInv', 'tkSideVerts',
  'TK_FR_DEF', 'tkFrRot', 'tkFrUn', 'tkFrIv', 'tkFrUnion', 'tkFrClip', 'tkFrSwap', 'tkFrExt', 'tkFrAuto', 'tkFrAngle', 'tkFrPc', 'tkFrame', 'tkFrSum', 'tkFrameOf', 'tkFrRows', 'tkFrItem',
  'TK_LAY_DEF', 'TK_LAY_NAME', 'tkLayPre', 'tkLayF', 'tkLayArea', 'tkLayPos', 'tkLayCut', 'tkLayWires', 'tkLayAct', 'tkLayCrc', 'tkLayRc', 'tkLayDwg', 'tkLayAt', 'tkLayOrg', 'tkEdNear', 'tkEdRuns', 'tkEdAt',
  'tkInPoly', 'tkMemFlangeIn', 'tkBulkLayOps', 'tkEndCol', 'tkTabOpen', 'tkTabClose', 'tkTabMove', 'tkTabStep', 'tkTabsClean', 'tkHideBulk', 'tkHideAnyOn', 'TK_PAL', 'TK_COLORS', 'tkNextColor', 'tkColorName', 'tkColorOpts', 'tkFmtQty', 'tkSumText', 'TK_EST_COLS', 'tkEstRows', 'tkEstFilter', 'tkEstSort', 'tkEstGroups', 'tkEstSumText', 'tkEstTable', 'tkEstColOrder'];
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { Math, Date, String, Number, Set, Object, Array, JSON, isFinite, parseFloat, NaN, Infinity });
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const eq = (a, b, m) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, (msg || '') + ' expected ' + b + ', got ' + a);

// two sheets: A1 scaled (1 px = 0.01 ft on a 1000 x 1000 sheet), A2 not scaled
const SH = [{ id: 's1', name: 'A1 - FLOOR PLAN', w: 1000, h: 1000 }, { id: 's2', name: 'A2 - ENLARGED', w: 1000, h: 1000 }];
const SC = { s1: { fpp: 0.01 } };
const items = [
  { id: 'w1', n: 1, code: '362S162-25 FF14 G28', desc: 'Corridor', sec: 'INTERIOR', unit: 'LF', h: 14, color: '#e53935' },
  { id: 'w2', n: 2, code: 'FUR 600S FH10', desc: '', sec: 'EXTERIOR', unit: 'LF', h: 10, color: '#1e88e5' },
  { id: 'c1', n: 3, code: 'GYP CLG C1', desc: 'Gyp ceiling', sec: 'CEILINGS', unit: 'SF', color: '#43a047' },
  { id: 'd1', n: 4, code: 'HM FRAME 3070', desc: 'Door frames', sec: 'HMDFS', unit: 'EA', color: '#fb8c00' },
  { id: 'w3', n: 5, code: 'ALT WALL', desc: 'alt', sec: 'ALTERNATES', unit: 'LF', h: 9, color: '#8e24aa' },
  { id: 'e0', n: 6, code: 'NO MARKS', desc: 'nothing yet', sec: 'INTERIOR', unit: 'LF', h: 10, color: '#00acc1' }
];
const shapes = [
  { id: 'a', item: 'w1', sheet: 's1', k: 'line', p: [0, 0, 0.5, 0] },        // 500 px = 5 ft... x 0.01 fpp
  { id: 'b', item: 'w1', sheet: 's1', k: 'line', p: [0, 0.1, 1, 0.1] },      // 10 ft
  { id: 'c', item: 'w1', sheet: 's2', k: 'line', p: [0, 0, 1, 0] },          // no scale on s2
  { id: 'd', item: 'w2', sheet: 's1', k: 'line', p: [0, 0.2, 0.2, 0.2] },    // 2 ft
  { id: 'e', item: 'c1', sheet: 's1', k: 'poly', p: [0, 0, 1, 0, 1, 1, 0, 1] }, // 100 SF... 10ft x 10ft
  { id: 'f', item: 'd1', sheet: 's1', k: 'count', p: [0.5, 0.5] },
  { id: 'g', item: 'd1', sheet: 's2', k: 'count', p: [0.5, 0.5] },
  { id: 'h', item: 'w3', sheet: 's2', k: 'line', p: [0, 0, 1, 0] }
];
const D = T.tkApply({ items, shapes, scales: SC }, []);

t('tkEstRows: one row per item with qty, units, sheets, shapes, height and the no-scale flag', () => {
  const R = T.tkEstRows(D, SH), by = {}; R.forEach(r => by[r.id] = r);
  assert.strictEqual(R.length, 6, 'items with no marks are listed too');
  near(by.w1.qty, 15); assert.strictEqual(by.w1.unit, 'LF'); assert.strictEqual(by.w1.sheets, 2); assert.strictEqual(by.w1.shapes, 3);
  assert.strictEqual(by.w1.unscaled, 1, 'the mark on the unscaled sheet is flagged'); assert.strictEqual(by.w1.h, 14);
  near(by.c1.qty, 100); assert.strictEqual(by.c1.h, 0, 'SF items have no wall height');
  near(by.d1.qty, 2); assert.strictEqual(by.d1.h, 0);
  assert.strictEqual(by.e0.qty, 0); assert.strictEqual(by.e0.shapes, 0); assert.strictEqual(by.e0.per.length, 0);
  near(by.w1.wsf, 15 * 14, 'wall SF from LF x even height');
  assert.strictEqual(by.w2.sec, 'EXTERIOR');
});
t('tkEstRows: the totals are the same numbers the items list and the bid sheet use', () => {
  const tot = T.tkTotals(D, SH);
  T.tkEstRows(D, SH).forEach(r => { near(r.qty, tot[r.id].qty, r.id); assert.strictEqual(r.shapes, tot[r.id].shapes); assert.strictEqual(r.sheets, tot[r.id].sheets) });
});
t('tkEstRows: per-sheet breakdown in plan order adds up to the item total', () => {
  const r = T.tkEstRows(D, SH).find(x => x.id === 'w1');
  eq(r.per.map(p => p.id), ['s1', 's2']); assert.strictEqual(r.per[0].name, 'A1 - FLOOR PLAN');
  near(r.per[0].qty, 15); assert.strictEqual(r.per[0].marks, 2); assert.strictEqual(r.per[0].unscaled, 0);
  assert.strictEqual(r.per[1].unscaled, 1); near(r.per[1].qty, 0);
  near(r.per.reduce((a, p) => a + p.qty, 0), r.qty);
});
t('tkEstRows: filtering by a sheet keeps only items marked on it, with that sheet\'s numbers', () => {
  const R = T.tkEstRows(D, SH, 's2'), ids = R.map(r => r.id).sort();
  eq(ids, ['d1', 'w1', 'w3']);
  const w1 = R.find(r => r.id === 'w1'); near(w1.qty, 0); assert.strictEqual(w1.shapes, 1); assert.strictEqual(w1.sheets, 1); assert.strictEqual(w1.unscaled, 1); assert.strictEqual(w1.per.length, 1); assert.strictEqual(w1.per[0].id, 's2');
  assert.strictEqual(R.find(r => r.id === 'd1').qty, 1);
  assert.strictEqual(T.tkEstRows(D, SH, 'nope').length, 0);
});
t('tkEstRows: a shape on a sheet that is no longer in the plans is ignored; unknown section lands in INTERIOR', () => {
  const D2 = T.tkApply({ items: [{ id: 'x', n: 1, code: 'X', sec: 'WEIRD', unit: 'LF', color: '#000' }], shapes: [{ id: 'q', item: 'x', sheet: 'gone', k: 'line', p: [0, 0, 1, 0] }], scales: {} }, []);
  const R = T.tkEstRows(D2, SH); assert.strictEqual(R[0].sec, 'INTERIOR'); assert.strictEqual(R[0].shapes, 0);
});
t('tkEstFilter: text (code, description, section) and sections', () => {
  const R = T.tkEstRows(D, SH);
  eq(T.tkEstFilter(R, { q: 'corridor' }).map(r => r.id), ['w1']);
  eq(T.tkEstFilter(R, { q: ' gyp ' }).map(r => r.id), ['c1']);
  eq(T.tkEstFilter(R, { q: 'hmdfs' }).map(r => r.id), ['d1'], 'section name matches');
  eq(T.tkEstFilter(R, { secs: ['INTERIOR', 'CEILINGS'] }).map(r => r.id).sort(), ['c1', 'e0', 'w1']);
  eq(T.tkEstFilter(R, { secs: ['INTERIOR'], q: 'nothing' }).map(r => r.id), ['e0']);
  assert.strictEqual(T.tkEstFilter(R, {}).length, 6); assert.strictEqual(T.tkEstFilter(R).length, 6);
});
t('tkEstSort: by name, qty, sheets; descending; item order is the default and breaks ties', () => {
  const R = T.tkEstRows(D, SH), ids = (k, d) => T.tkEstSort(R, k, d).map(r => r.id);
  eq(ids('n'), ['w1', 'w2', 'c1', 'd1', 'w3', 'e0']);
  eq(ids('qty', 1).slice(-1), ['c1']); eq(ids('qty', -1)[0], 'c1');
  eq(ids('name', 1), ['w1', 'w3', 'w2', 'c1', 'd1', 'e0'], 'numbers first, then A to Z');
  eq(ids('name', -1), ['e0', 'd1', 'c1', 'w2', 'w3', 'w1']);
  eq(ids('sheets', -1)[0], 'w1'); eq(ids('shapes', -1)[0], 'w1');
  eq(ids('unit', 1).slice(0, 1), ['d1'], 'EA before LF before SF');
  eq(R.map(r => r.id), ['w1', 'w2', 'c1', 'd1', 'w3', 'e0']);
  eq(ids('bogus', 1), JSON.parse(JSON.stringify(ids('n', 1))));
});
t('tkEstGroups: sections in app order, empty ones left out, subtotals per unit', () => {
  const G = T.tkEstGroups(T.tkEstRows(D, SH));
  eq(G.map(g => g.sec), ['INTERIOR', 'EXTERIOR', 'CEILINGS', 'HMDFS', 'ALTERNATES']);
  near(G[0].sums.LF, 15); assert.strictEqual(G[0].rows.length, 2); near(G[2].sums.SF, 100); near(G[3].sums.EA, 2);
  const only = T.tkEstGroups(T.tkEstFilter(T.tkEstRows(D, SH), { secs: ['CEILINGS'] })); assert.strictEqual(only.length, 1);
  eq(T.tkEstGroups([]), []);
});
t('tkEstSumText: "15 LF · 100 SF · 2 EA" like the other lists', () => {
  const R = T.tkEstRows(D, SH); assert.strictEqual(T.tkEstSumText(R), '17 LF · 100 SF · 2 EA');
  assert.strictEqual(T.tkEstSumText(R.filter(r => r.sec === 'CEILINGS')), '100 SF'); assert.strictEqual(T.tkEstSumText([]), '');
});
t('tkEstTable: export rows follow the table order and the visible columns, always with Section', () => {
  const G = T.tkEstGroups(T.tkEstSort(T.tkEstRows(D, SH), 'n', 1)), X = T.tkEstTable(G, ['sheets']);
  eq(X.head, ['Name (code)', 'Section', 'Qty', 'Units', 'Sheets']);
  assert.strictEqual(X.rows.length, 6); eq(X.rows[0], ['362S162-25 FF14 G28', 'INTERIOR', 15, 'LF', 2]);
  const X2 = T.tkEstTable(G, ['desc', 'h', 'shapes', 'wsf', 'sheets']);
  eq(X2.head, ['Name (code)', 'Description', 'Section', 'Height', 'Qty', 'Units', 'Sheets', 'Shapes', 'Wall SF']);
  eq(X2.rows[0], ['362S162-25 FF14 G28', 'Corridor', 'INTERIOR', 14, 15, 'LF', 2, 3, 210]);
  assert.strictEqual(X2.rows[3][3], null, 'no height for SF items'); assert.strictEqual(X2.rows[3][8], null);
  eq(X.by.head, ['Name (code)', 'Sheet', 'Qty', 'Units', 'Shapes', 'Note']);
  eq(X.by.rows.filter(r => r[0].startsWith('362')), [['362S162-25 FF14 G28', 'A1 - FLOOR PLAN', 15, 'LF', 2, ''], ['362S162-25 FF14 G28', 'A2 - ENLARGED', 0, 'LF', 1, 'No scale']]);
});
t('tkEstColOrder: wide = Qty/Units after Height; phone = Qty/Units last so they stay pinned at the right', () => {
  const on = ['desc', 'sheets', 'h'];
  eq(T.tkEstColOrder(on, false), ['name', 'desc', 'h', 'qty', 'unit', 'sheets']);
  eq(T.tkEstColOrder(on, true), ['name', 'desc', 'h', 'sheets', 'qty', 'unit']);
  eq(T.tkEstColOrder([], true), ['name', 'qty', 'unit']); eq(T.tkEstColOrder([], false), ['name', 'qty', 'unit']);
  eq(T.tkEstColOrder(['wsf', 'shapes', 'sec'], true).slice(-2), ['qty', 'unit']);
});
t('phone layout: Qty/Units pinned (sticky right), table scroller pans both ways, ribbon scrolls, subtotals stay in view', () => {
  const css = src.slice(0, 0) + fs.readFileSync('index.html', 'utf8');
  assert.ok(/\.tkes-sc\{[^}]*touch-action:pan-x pan-y/.test(css), 'table scroller allows touch panning');
  assert.ok(/max-width:760px\)\{\.tkes-bar\{[^}]*overflow-x:auto[^}]*touch-action:pan-x/.test(css), 'ribbon scrolls sideways on phones');
  assert.ok(/\.tkes \.c-qty,\.tkes \.c-unit\{position:sticky/.test(css) && /\.tkes \.c-qty\{right:38px/.test(css) && /\.tkes \.c-unit\{right:0/.test(css), 'Qty and Units are pinned at the right');
  assert.ok(/class="gi"/.test(src) && /\.tkes \.gi\{position:sticky;left:0/.test(css), 'section subtotals and the total stay in view when scrolled sideways');
});
t('the Estimate view is wired to the takeoff access check and the app\'s own Undo / selection / edit flows', () => {
  const html = src;
  assert.ok(/const on=!!\(TKE\.on&&tkOk\(\)\)/.test(html), 'only users who can open takeoffs get the view');
  assert.ok(/tkDo\(\{t:'del_item',id:it\.id\}\)[^]*tkUndoToast/.test(html.slice(html.indexOf('async function tkEstDelete'))), 'delete goes through tkDo + the undo toast');
  assert.ok(/confirmBox\(/.test(html.slice(html.indexOf('async function tkEstDelete'), html.indexOf('async function tkEstDelete') + 700)), 'delete asks first');
  assert.ok(/tkpDo\(\{t:'pick',id\}\)/.test(html) && /tkpDo\(\{t:'editf',id:n\.dataset\.id\}\)/.test(html), 'click = list pick, double-click = the item form');
  assert.ok(/tkEstDirty\(\);if\(!TKV\|\|!TKV\.W/.test(html) && /tkHistBtns\(\);tkEstDirty\(\)/.test(html), 'the table refreshes on every edit and undo');
});
console.log(n + ' estimate tests passed.');

// Legend first (lib/symbols.json is the national catalog): a legend page names the callout kinds the architect uses,
// the job's legend is read once and saved, and the catalog is the fallback when a job has no legend.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=|let ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!/^(async )?function /.test(lines[i])) { if (!lines[i].endsWith(';')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++; }
  else while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(['lnkLegend'].map(grab).join('\n') + '\n;globalThis.f={lnkLegend}', ctx);
const { lnkLegend } = ctx.f;

// items as pageTextItems makes them: each text run is one item with .s
const items = text => text.split(/\s{2,}|\n/).map(s => ({ s }));

// catalog from lib/symbols.json, the same file the app fetches
const cat = JSON.parse(fs.readFileSync('lib/symbols.json', 'utf8')).entries;

{ // catalog is well formed: unique ids, every entry names at least one legend phrase, and a format
  const ids = cat.map(e => e.id);
  assert.strictEqual(new Set(ids).size, ids.length, 'catalog ids are unique');
  cat.forEach(e => { assert.ok(e.name && e.format, e.id + ' has name and format'); assert.ok(e.terms && e.terms.length, e.id + ' has terms'); assert.strictEqual(e.terms.join(' ').toUpperCase(), e.terms.join(' '), e.id + ' terms are uppercase'); });
  ok('catalog is well formed (unique ids, uppercase terms, names and formats)');
}

{ // University Town Center G002 general-notes legend (reference callouts block)
  const t = 'LEGEND DETAIL CALLOUT SHEET NUMBER BUILDING SECTION CALLOUT SECTION DESIGNATION WALL SECTION CALLOUT ENLARGED PLAN/DETAIL CALLOUT VIEW DESIGNATION INTERIOR ELEVATION ELEVATION CALLOUT(S) EXTERIOR ELEVATION ELEVATION DESIGNATIONS';
  const r = lnkLegend(items(t), cat);
  assert.ok(r, 'G002 block is read as a legend');
  ['wall_section', 'building_section', 'interior_elevation', 'exterior_elevation', 'enlarged_plan'].forEach(k => assert.ok(r.kinds.includes(k), 'G002 names ' + k));
  assert.ok(r.bubbles.includes('wall_section') && !r.bubbles.includes('photo'), 'bubble kinds only');
  ok('University Town Center G002 callout block gives its kinds');
}

{ // Accordia EE002 electrical legend: reference line symbols
  const t = 'REFERENCE AND LINE SYMBOLS DETAIL INDICATOR: A5 INDICATES DETAIL NUMBER ELEVATION OR SECTION INDICATOR, INTERIOR: A5 INDICATES ELEVATION OR SECTION NUMBER';
  const r = lnkLegend(items(t), cat);
  assert.ok(r && r.kinds.includes('detail') && r.kinds.includes('interior_elevation'), 'EE002 reference block gives detail and interior elevation');
  ok('Accordia EE002 reference symbols give detail and interior elevation');
}

{ // Nordic 00G003: cross referencing system
  const t = 'LEGEND AND SYMBOLS CROSS REFERENCING SYSTEM SECTION CUTS DETAIL CALLOUT NON-STANDARD DETAIL CALLOUTS STANDARD DETAIL CALLOUTS BY CALLOUT ENLARGED PLAN BY CALLOUT ELEVATION MARKERS PHOTO INDICATORS PLAN TITLE SECTION TITLE DETAIL TITLE STANDARD DETAIL TITLE PHOTO TITLE';
  const r = lnkLegend(items(t), cat);
  assert.ok(r && r.kinds.includes('section_cut') && r.kinds.includes('by_callout') && r.kinds.includes('exterior_elevation'), 'Nordic block gives sections, by callout and elevation markers');
  ok('Nordic 00G003 cross referencing block gives its kinds');
}

{ // an ordinary sheet that mentions symbols is not a legend
  assert.strictEqual(lnkLegend(items('SYMBOL SCHEDULE DOOR TYPES WINDOW TYPES'), cat), null);
  assert.strictEqual(lnkLegend(items('FIRST FLOOR PLAN SHEET NO. A101 DETAIL 12'), cat), null);
  ok('ordinary sheets are not read as legends');
}

console.log(n + ' legend checks passed');

// exterior elevation markers: a sheet number with N / E / S / W under it, found only when the kinds name exterior_elevation
{
  const names = ['clamp', 'SHEET_NO', 'NOT_SHEET_NO', 'tbZone', 'textLines', 'LNK_DET', 'lnkKey', 'lnkSheetTok', 'lnkR4', 'lnkFind'];
  const c2 = {}; c2.globalThis = c2;
  vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={lnkFind}', c2);
  const it = (s, x, y, size) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
  const W = 2592, H = 1728;
  const marker = [it('10A301', 900, 600, 12), it('N', 904, 640, 12), it('10A302', 1100, 600, 12), it('E', 1104, 640, 12)];
  const withKinds = c2.f.lnkFind(marker, W, H, ['exterior_elevation']);
  assert.strictEqual(withKinds.refs.length, 2, 'two elevation markers');
  assert.ok(withKinds.refs.every(r => r.d === '' && /^10A30[12]$/.test(r.s)), 'marker links to its sheet, no detail');
  const without = c2.f.lnkFind(marker, W, H, ['detail']);
  assert.strictEqual(without.refs.length, 0, 'no elevation markers when the kinds do not name them');
  ok('elevation markers link to their sheet only when the legend names them');
}
console.log('compass checks passed');

// enlarged plan callouts: "SEE DRAWING A101" on one line links to that sheet with no detail, only when the kinds name enlarged_plan
{
  const names = ['clamp', 'SHEET_NO', 'NOT_SHEET_NO', 'tbZone', 'textLines', 'LNK_DET', 'lnkKey', 'lnkSheetTok', 'lnkR4', 'lnkFind'];
  const c3 = {}; c3.globalThis = c3;
  vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={lnkFind}', c3);
  const it = (s, x, y, size) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
  const W = 2592, H = 1728;
  const callout = [it('SEE DRAWING A101', 900, 600, 12)];
  const on = c3.f.lnkFind(callout, W, H, ['enlarged_plan']);
  assert.strictEqual(on.refs.length, 1, 'one enlarged plan callout');
  assert.ok(on.refs[0].d === '' && on.refs[0].s === 'A101', 'links to A101, no detail');
  assert.strictEqual(c3.f.lnkFind(callout, W, H, ['detail']).refs.length, 0, 'not read unless the kinds name enlarged_plan');
  ok('enlarged plan callout links to its sheet only when the legend names it');
}
console.log('callout checks passed');

// title block sheet numbers: digit-first Nordic numbers are read; ordinary ones still are
{
  const names = ['clamp', 'SHEET_NO', 'SHEET_NO_DIG'];
  const c4 = {}; c4.globalThis = c4;
  vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={SHEET_NO,SHEET_NO_DIG}', c4);
  assert.ok(c4.f.SHEET_NO_DIG.test('10S202') && c4.f.SHEET_NO_DIG.test('10A301'), 'Nordic numbers match');
  assert.ok(!c4.f.SHEET_NO_DIG.test('12') && !c4.f.SHEET_NO_DIG.test('2A') && !c4.f.SHEET_NO_DIG.test('10'), 'plain numbers do not');
  ok('title block: digit-first sheet numbers are read, plain numbers are not');
}
console.log('title block checks passed');

// interior elevation 4-way markers: a sheet number with the elevation numbers above, below, left and right links each number to that sheet,
// only when the kinds name interior_elevation (Canyon Creek 2-5/A-226A style)
{
  const names = ['clamp', 'SHEET_NO', 'NOT_SHEET_NO', 'tbZone', 'textLines', 'LNK_DET', 'lnkKey', 'lnkSheetTok', 'lnkR4', 'lnkFind'];
  const c5 = {}; c5.globalThis = c5;
  vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={lnkFind,lnkSheetTok}', c5);
  const it = (s, x, y, size) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
  const W = 2592, H = 1728;
  const four = [it('A-226A', 900, 600, 12), it('4', 904, 520, 12), it('5', 980, 604, 12), it('2', 904, 680, 12), it('3', 820, 604, 12)];
  const on = c5.f.lnkFind(four, W, H, ['interior_elevation']);
  assert.strictEqual(on.refs.length, 4, 'four elevation numbers around one sheet');
  const want = c5.f.lnkSheetTok('A-226A');
  assert.ok(on.refs.every(r => want && r.s === want), 'each number links to the sheet A-226A');
  assert.strictEqual(JSON.stringify(on.refs.map(r => r.d).sort()), JSON.stringify(['2', '3', '4', '5']), 'numbers 2, 3, 4, 5 are the details');
  assert.strictEqual(c5.f.lnkFind(four, W, H, ['detail']).refs.length, 0, 'not read unless the kinds name interior_elevation');
  const one = [it('A-226A', 900, 600, 12), it('5', 980, 604, 12)];
  const r1 = c5.f.lnkFind(one, W, H, ['interior_elevation']).refs;
  assert.ok(r1.length === 1 && r1[0].d === '5' && r1[0].s === want, 'one side only (an outside wall) links its number');
  const two = [it('A-226A', 900, 600, 12), it('4', 904, 520, 12), it('5', 980, 604, 12)];
  assert.strictEqual(c5.f.lnkFind(two, W, H, ['interior_elevation']).refs.length, 2, 'two sides link both numbers');
  const diag = [it('A-226A', 900, 600, 12), it('7', 1000, 500, 12)];
  assert.strictEqual(c5.f.lnkFind(diag, W, H, ['interior_elevation']).refs.length, 0, 'a number off the sheet number line is not a marker');
  ok('interior elevation markers: one to four sides link each number to its sheet, only when the legend names them');
}
console.log('interior elevation checks passed');

// exterior elevation numbers beside the sheet number (Nordic 20A201: 1 above 20A302, 1 below 20A304, 1 left of 20A301, 1 right of 20A303)
{
  const names = ['clamp', 'SHEET_NO', 'NOT_SHEET_NO', 'tbZone', 'textLines', 'LNK_DET', 'lnkKey', 'lnkSheetTok', 'lnkR4', 'lnkFind'];
  const c6 = {}; c6.globalThis = c6;
  vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={lnkFind,lnkSheetTok}', c6);
  const it = (s, x, y, size) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
  const W = 2448, H = 1584;
  const sides = [it('20A302', 940, 260, 12), it('1', 958, 300, 12), it('20A304', 940, 1200, 12), it('1', 958, 1150, 12),
    it('20A301', 1700, 800, 12), it('1', 1680, 806, 12), it('20A303', 190, 800, 12), it('1', 260, 806, 12)];
  const ex = c6.f.lnkFind(sides, W, H, ['exterior_elevation']);
  assert.strictEqual(ex.refs.length, 4, 'one number on each of four sides of the building');
  const sh = c6.f.lnkSheetTok('20A302');
  assert.ok(ex.refs.every(r => r.d === '1'), 'each side links its number 1');
  assert.strictEqual(JSON.stringify(ex.refs.map(r => r.s).sort()), JSON.stringify(['20A301', '20A302', '20A303', '20A304'].map(c6.f.lnkSheetTok).sort()), 'each side links its own sheet');
  assert.ok(sh && ex.refs.some(r => r.s === sh), 'sheet 20A302 is linked');
  assert.strictEqual(c6.f.lnkFind(sides, W, H, ['detail']).refs.length, 0, 'not read unless the kinds name an elevation');
  ok('exterior elevation numbers: a number on each side of the sheet number links that sheet, only when the legend names exterior elevations');
}
console.log('exterior elevation number checks passed');

// outside elevation markers: a circle with the sheet number inside and one letter at the pointer (Nordic 10A301 with B below, 10A302 with C at the right)
// links to the sheet with no detail, only when the kinds name exterior_elevation
{
  const names = ['clamp', 'SHEET_NO', 'NOT_SHEET_NO', 'tbZone', 'textLines', 'LNK_DET', 'lnkKey', 'lnkSheetTok', 'lnkR4', 'lnkFind'];
  const c6 = {}; c6.globalThis = c6;
  vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={lnkFind,lnkSheetTok}', c6);
  const it = (s, x, y, size) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
  const W = 2592, H = 1728;
  const below = [it('10A301', 900, 600, 12), it('B', 904, 660, 12)];
  const on = c6.f.lnkFind(below, W, H, ['exterior_elevation']).refs;
  assert.ok(on.length === 1 && on[0].d === '' && on[0].s === c6.f.lnkSheetTok('10A301'), 'a sheet with a letter at the pointer below links to that sheet');
  const right = [it('10A302', 900, 600, 12), it('C', 960, 604, 12)];
  const r2 = c6.f.lnkFind(right, W, H, ['exterior_elevation']).refs;
  assert.ok(r2.length === 1 && r2[0].s === c6.f.lnkSheetTok('10A302'), 'a letter at the right point links too');
  assert.strictEqual(c6.f.lnkFind(below, W, H, ['detail']).refs.length, 0, 'not read unless the kinds name exterior_elevation');
  const far = [it('10A301', 900, 600, 12), it('B', 904, 800, 12)];
  assert.strictEqual(c6.f.lnkFind(far, W, H, ['exterior_elevation']).refs.length, 0, 'a letter far away is not the pointer');
  ok('outside elevation markers link to their sheet at the pointer letter, only when the legend names them');
}
console.log('outside elevation checks passed');

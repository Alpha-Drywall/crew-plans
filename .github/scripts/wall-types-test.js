// Wall type lists the readers missed at 10 of 20 architects (tag library, Dec 8): bare-code titles (9A, M6, EX1), a letter next to
// "PARTITION TYPE - 2 HR", a two-line WALL / TYPE header, a "WALL TYPE(S): 9A4a, 9A4" caption, and plan tags that carry a type plus
// a modifier (A1-S, B5K, C.4, M6AA) linking to their type. Frame zone letters, board TYPE X, sheet numbers and grid bubbles never match.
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
const names = ['clamp', 'lnkR4', 'lnkKey', 'lnkTxtMid', 'LNK_WT_NAME', 'LNK_WT_RE', 'LNK_WT_PAGE', 'lnkWtBoard', 'lnkMedSize', 'lnkWallCol', 'lnkWallBig', 'lnkWallCap', 'lnkWallAnchors', 'lnkWallCode', 'lnkWallBoxMatch'];
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={' + names.join(',') + '}', ctx);
const f = ctx.f;
let n = 0; const ok = s => { n++; console.log('ok - ' + s) };
const W = 2592, H = 1728;
const it = (s, x, y, size) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
const notes = (k) => Array.from({ length: k }, (_, i) => it('5/8" GWB EACH SIDE ' + i, 300 + (i % 5) * 300, 300 + Math.floor(i / 5) * 40, 10));
const codes = a => JSON.parse(JSON.stringify(a.map(o => o.d).sort()));
const J = x => JSON.parse(JSON.stringify(x));

{ // AJC: ASSEMBLIES sheet, codes 9A..9J as big titles; frame zone letters along the border; TYPE "X" board
  const items = [...notes(30), it('ASSEMBLIES -', 2358, 1011, 20.5), it('9A', 2275, 1252, 23.5), it('9B', 2275, 838, 23.5), it('3G', 2274, 1660, 23.5), it('9J', 1413, 1252, 23.5),
    it('A', 30, 400, 24), it('B', 30, 800, 24), it('5/8" TYPE X GWB, PAINTED', 2170, 1005, 10), it('A011', 2408, 1700, 50)];
  assert.deepStrictEqual(codes(f.lnkWallAnchors(items, W, H)), ['3G', '9A', '9B', '9J']);
  ok('bare-code titles on an ASSEMBLIES sheet are wall types; border zone letters, TYPE X board and the sheet number are not');
}
{ // Line 29: letter beside "PARTITION TYPE - 2 HR"; LDA: ASSEMBLY TYPES title block, EX1 / M6A
  const tps = [...notes(30), it('PARTITION TYPE - 2 HR', 1524, 1284, 26.4), it('L', 1491, 1300, 26.4), it('PARTITION TYPE - NON RATED', 2395, 1284, 26.4), it('C', 2360, 1300, 26.4), it('FIRE:', 2227, 1311, 14.4), it('2HR', 868, 2046, 14.4)];
  assert.deepStrictEqual(codes(f.lnkWallBig(tps, 3024, 2160)), ['C', 'L']);
  const lda = [...notes(30), it('ASSEMBLY TYPES', 2408, 1558, 15.5), it('EX1', 121, 1179, 19), it('M6A', 1933, 1620, 19), it('C16', 1573, 1179, 19)];
  assert.deepStrictEqual(codes(f.lnkWallBig(lda, W, H)), ['C16', 'EX1', 'M6A']);
  const plan = [...notes(30), it('DIMENSION + WALL TYPE PLAN', 2400, 1600, 20), it('A', 300, 60, 24), it('B', 700, 60, 24), it('E1', 900, 400, 20)];
  assert.deepStrictEqual(J(f.lnkWallBig(plan, W, H)), [], 'a WALL TYPE PLAN is a plan, not a types sheet');
  assert.ok(f.LNK_WT_NAME.test('A001 - ASSEMBLY TYPES') && f.LNK_WT_NAME.test('A030 PARTITION TYPES') && !f.LNK_WT_NAME.test('A110.2 DIMENSION + WALL TYPE PLAN'));
  ok('a letter titled PARTITION TYPE and codes on an ASSEMBLY TYPES sheet are read; a WALL TYPE PLAN is not a types sheet');
}
{ // Nelsen: two-line WALL / TYPE header over A6, A10; MINT caption
  const nel = [it('WALL', 230, 1982, 9.5), it('TYPE', 230, 1993, 9.5), it('A6', 237, 2010, 9.5), it('A10', 234, 2028, 9.5)];
  assert.deepStrictEqual(codes(f.lnkWallCol(nel, 3024, 2160)), ['A10', 'A6']);
  const mint = [it('WALL TYPE(S):', 2043, 835, 18.9), it('9A4a, 9A4, 9A6a, 9A6', 2158, 835, 18.9)];
  assert.deepStrictEqual(codes(f.lnkWallCap(mint, W, H)), ['9A4', '9A4A', '9A6', '9A6A']);
  ok('a two-line WALL / TYPE header and a WALL TYPE(S): caption list are read');
}
{ // plan tags with a modifier link to their type; never a sheet number, an equipment code or a grid bubble
  const L = ['A', 'B', 'H5', 'M6', 'C', 'F', '9A'];
  const t = (c, sh) => f.lnkWallCode(c, L, sh || 'r');
  assert.deepStrictEqual(['A1', 'A1-S', 'B5K', 'AB1', 'H5', 'M6AA', 'C.4', '9A'].map(c => t(c)), ['A', 'A', 'B', null, 'H5', 'M6', 'C', '9A']);
  assert.deepStrictEqual(['FEC-1', 'A501', 'E9-3401', '101', 'F'].map(c => t(c)), [null, null, null, null, 'F']);
  assert.deepStrictEqual([t('B.3', 'c'), t('A', 'c'), t('A1', 'c'), t('A', 'h')], [null, null, null, null], 'circles (grid bubbles) never match a bare letter or a cut code; other shapes need a digit for a bare letter');
  const raw = [{ d: 'A1-S', x: .2, y: .2, boxed: true, k: 'r', sh: 'r' }, { d: 'A', x: .3, y: .3, boxed: true, k: 'c', sh: 'c' }, { d: 'B5K', x: .4, y: .4, boxed: true, k: 'r', sh: 'r' }, { d: 'W01', x: .5, y: .5, boxed: true, k: 'r', sh: 'r' }];
  const m = f.lnkWallBoxMatch(raw, L.concat('W01'), 'A00.33', 'A02.01', ['W01']);
  assert.deepStrictEqual(J(m.map(r => r.d + '@' + r.x)), ['A@0.2', 'B@0.4'], 'the window code W01 is left for windows');
  assert.ok(m.every(r => r.wb && r.s === 'A00.33'));
  ok('A1-S, B5K, C.4 and M6AA link to their type; FEC-1, A501, equipment codes, room numbers and grid bubbles do not');
}
{ // Midvale A1.2: equipment E1, E2, E4 ... E10 in boxes are not wall type E (Ken, Dec 8), even E1 which is also a type; real wall tags still link
  const L = ['A1', 'A2', 'C1', 'C2', 'D', 'E1', 'A', 'C', 'E'];
  assert.strictEqual(f.lnkWallCode('E2', L, 'r'), null, 'E2 is not type E when the list numbers its E types');
  const box = (d, x) => ({ d, x, y: .5, boxed: true, k: 'r', sh: 'r' });
  const raw = ['E1', 'E2', 'E4', 'E5', 'E7', 'E8', 'E10'].map((d, i) => box(d, .1 + i * .05)).concat([box('A1', .8), box('C1', .85)]);
  assert.deepStrictEqual(J(f.lnkWallBoxMatch(raw, L, 'G0.2', 'A1.2', []).map(r => r.d)), ['A1', 'C1']);
  const mav = ['A3', 'A6', 'B3', 'B6', 'C3', 'D6'].map((d, i) => box(d, .1 + i * .05));
  assert.strictEqual(f.lnkWallBoxMatch(mav, ['A3', 'A6', 'B3', 'B6', 'C3', 'C6', 'D3', 'D6', 'D8'], 'A5.01', 'A1.01', []).length, 6, 'a series the list has (Maverik) still links');
  ok('an equipment series (E1..E10) the wall list mostly lacks is not wall tags; Maverik-style typed series still link');
}
console.log('1..' + n);

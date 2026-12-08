// Window / storefront type sheets the readers missed (tag library, Dec 8): a type number beside its title (1 EXTERIOR STOREFRONT - LOBBY, AJC),
// W-1 STOREFRONT under WINDOW & FRAME TYPE - GRAPHICAL SCHEDULE (Babcock), lone S1..S8 labels and GUESTROOM WINDOW A (Line 29), letter-spaced titles.
// Detail titles (A4 INTERIOR H.M. FRAME - HEAD/JAMB), table cells repeated down a column, LEVEL 1 and the drawing frame letters are not types.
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
const names = ['clamp', 'lnkR4', 'lnkTxtMid', 'lnkWinCode', 'lnkWinKey', 'lnkWinSched'];
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={lnkWinSched}', ctx);
const f = ctx.f; let n = 0; const ok = s => { n++; console.log('ok - ' + s) };
const W = 3456, H = 2592;
const it = (s, x, y, size) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
const codes = r => r ? JSON.parse(JSON.stringify(r.codes.slice().sort())) : null;

{ const r = f.lnkWinSched([it('WINDOW TYPES -', 2358, 1011, 20.5), it('1', 1500, 1663, 20.5), it('EXTERIOR STOREFRONT - LOBBY', 1527, 1651, 20.5), it('7', 1062, 1249, 20.5), it('EXTERIOR WINDOW - SOUTH TELLER WINDOW', 1089, 1237, 20.5), it('3', 400, 400, 20.5), it('EXTERIOR STOREFRONT SILL DETAIL', 427, 390, 20.5)], 2598, 1728);
  assert.deepStrictEqual(codes(r), ['1', '7']); ok('AJC: a type number beside its EXTERIOR STOREFRONT / WINDOW title is a type; a sill detail is not'); }
{ const r = f.lnkWinSched([it('WINDOW & FRAME TYPE - GRAPHICAL SCHEDULE', 138, 59, 18.9), it('W-1', 219, 445, 12.5), it('STOREFRONT', 247, 437, 12.5), it('W-10', 1500, 445, 12.5), it('STOREFRONT', 1531, 437, 12.5), it('A4', 1378, 1608, 9.6), it('INTERIOR H.M. FRAME - HEAD/JAMB', 1411, 1606, 12.5), it('B', 21, 1070, 25)], W, H);
  assert.deepStrictEqual(codes(r), ['W1', 'W10']); ok('Babcock: W-1 STOREFRONT on a graphical schedule; frame details and border letters are not'); }
{ const its = [it('GLAZING SCHEDULE', 2502, 67, 18.9), it('A', 143, 375, 12.5), it('GUESTROOM WINDOW A', 162, 368, 12.5), it('1', 120, 2104, 12.5), it('STOREFRONT ELEVATION - EXTERIOR', 136, 2104, 12.5),
    it('S1', 2635, 2079, 9.6), it('S2', 2274, 2079, 9.6), it('S3', 1787, 2078, 9.6), it('P4', 895, 163, 9.6), it('P4', 895, 178, 9.6), it('P4', 895, 193, 9.6), it('P4', 895, 208, 9.6)];
  assert.deepStrictEqual(codes(f.lnkWinSched(its, 3024, 2160)), ['A', 'S1', 'S2', 'S3']); ok('Line 29: GUESTROOM WINDOW A and a lone S1, S2, S3 series; a view number and a repeated table cell (P4) are not'); }
{ const r = f.lnkWinSched([it('W I N D O W', 1684, 86, 19), it('S C H E D U L E', 1847, 86, 19), it('W-2', 400, 400, 12), it('STOREFRONT', 430, 392, 12), it('STOREFRONT - LEVEL 1', 900, 900, 14)], 3024, 2160);
  assert.deepStrictEqual(codes(r), ['W2']); ok('a letter-spaced W I N D O W  S C H E D U L E title counts; LEVEL 1 is not a type'); }
{ const r = f.lnkWinSched([it('FLOOR PLAN - LEVEL 1', 2000, 2000, 20), it('SEE WINDOW SCHEDULE', 400, 400, 10), it('1', 300, 300, 12), it('EXTERIOR WINDOW', 320, 300, 12), it('S1', 100, 900, 10), it('S2', 600, 900, 10), it('S3', 1200, 900, 10)], W, H);
  assert.strictEqual(codes(r), null); ok('a plan that only says SEE WINDOW SCHEDULE is not a window sheet'); }
console.log('1..' + n);

// Elevation markers that hold only the sheet number, with the view number(s) outside (tag library, Dec 8): Babcock A203 in a circle with 2 beside it,
// Maverik / Interior Architects A2.52 in a box with 7, 8, 9 around it (one link per view), LDA A201 in a hugging box over a pointer with 1 under it.
// A box with other text inside, a lone sheet number with no view number, and a hugging box without a pointer are not markers.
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
const names = ['clamp', 'lnkR4', 'SHEET_NO', 'NOT_SHEET_NO', 'lnkSheetTok', 'lnkTxtMid', 'lnkSheetMarks'];
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={lnkSheetMarks}', ctx);
const f = ctx.f; let n = 0; const ok = s => { n++; console.log('ok - ' + s) };
const J = x => JSON.parse(JSON.stringify(x));
const W = 3456, H = 2592;
const it = (s, x, y, size) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
/* text at (x, y) is its baseline-left: a centred token of width w at cx, cy has x = cx - w/2, y = cy + size*0.35 */
const at = (s, cx, cy, size) => { const o = it(s, 0, 0, size); o.x = cx - o.w / 2; o.y = cy + size * 0.35; return o };
const sq = (x0, y0, x1, y1) => ({ closed: true, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
const circ = (cx, cy, r) => ({ closed: true, pts: Array.from({ length: 24 }, (_, i) => [cx + r * Math.cos(i / 24 * 2 * Math.PI), cy + r * Math.sin(i / 24 * 2 * Math.PI)]) });

{ const r = f.lnkSheetMarks([at('A203', 129, 1558, 8), at('2', 160, 1557, 8)], [circ(128, 1557, 18)], W, H);
  assert.deepStrictEqual(J(r.map(x => x.d + '/' + x.s + ':' + x.sh)), ['2/A203:c']); assert.ok(r[0].el);
  ok('Babcock: a circle holding A203 with 2 beside it links 2/A203'); }
{ const r = f.lnkSheetMarks([at('A2.52', 1805, 490, 9.6), at('7', 1838, 490, 9.6), at('8', 1805, 522, 9.6), at('9', 1772, 490, 9.6)], [sq(1788, 482, 1822, 498)], W, H);
  assert.deepStrictEqual(J(r.map(x => x.d + '/' + x.s).sort()), ['7/A2.52', '8/A2.52', '9/A2.52']); ok('Maverik: a box with A2.52 and 7, 8, 9 around it gives one link per view'); }
{ const its = [at('A201', 1094, 457, 9.5), at('1', 1093, 488, 9.5)];
  assert.deepStrictEqual(J(f.lnkSheetMarks(its, [sq(1083, 451, 1106, 463), { closed: true, pts: [[1080, 469], [1106, 469], [1093, 482], [1080, 469]] }], W, H).map(x => x.d + '/' + x.s)), ['1/A201']);
  assert.deepStrictEqual(J(f.lnkSheetMarks(its, [sq(1083, 451, 1106, 463)], W, H)), [], 'a hugging box with no pointer is only a text mask');
  ok('LDA: A201 in a hugging box over a pointer with 1 under it; without the pointer it is not a marker'); }
{ assert.deepStrictEqual(J(f.lnkSheetMarks([at('A501', 500, 500, 9), at('5', 500, 490, 9), at('3', 540, 500, 9)], [circ(500, 495, 16)], W, H)), [], 'a detail bubble with its number inside');
  assert.deepStrictEqual(J(f.lnkSheetMarks([at('A203', 500, 500, 9)], [circ(500, 500, 18)], W, H)), [], 'no view number');
  assert.deepStrictEqual(J(f.lnkSheetMarks([at('A203', 500, 500, 9), at('2', 620, 500, 9)], [circ(500, 500, 18)], W, H)), [], 'a number far away');
  ok('a detail bubble (number inside), a sheet number with no view number nearby, or a far number are not markers'); }
console.log('1..' + n);

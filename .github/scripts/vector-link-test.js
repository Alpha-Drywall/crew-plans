// Vector detail bubbles (lnkVecFind): a bubble drawn as open arcs with a horizontal divider, read from the text inside it.
// Checks use synthetic drawing operators in PDF points (y up) and the text items as pageTextItems makes them (y down, scale 1).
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
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(['clamp', 'SHEET_NO', 'NOT_SHEET_NO', 'lnkR4', 'lnkSheetTok', 'lnkVecSubs', 'lnkVecFind'].map(grab).join('\n') + '\n;globalThis.f={lnkVecFind}', ctx);
const { lnkVecFind } = ctx.f;
const OPS = { save: 10, restore: 11, transform: 12, moveTo: 13, lineTo: 14, curveTo: 15, curveTo2: 16, curveTo3: 17, closePath: 18, rectangle: 19, constructPath: 91 };
const W = 2592, H = 1728;
const tf = [1, 0, 0, -1, 0, H];
/* a bubble centred at (cx, cy) in PDF points, radius r: two open half-circles plus the divider line through the centre */
function bubble(cx, cy, r, divider = true) {
  const f = [OPS.constructPath], a = [], pts = [], pops = [];
  const arc = (a0, a1) => { for (let k = 0; k <= 36; k++) { const t = (a0 + (a1 - a0) * k / 36) * Math.PI / 180; const x = cx + r * Math.cos(t), y = cy + r * Math.sin(t); if (k === 0) { pops.push(OPS.moveTo); pts.push(x, y); } else { pops.push(OPS.lineTo); pts.push(x, y); } } };
  arc(0, 180); arc(180, 360);
  if (divider) { pops.push(OPS.moveTo, OPS.lineTo); pts.push(cx - r, cy, cx + r, cy); }
  return { f: [OPS.constructPath], a: [[pops, pts]] };
}
const run = (parts, items) => {
  const fns = [], args = [];
  for (const p of parts) { fns.push(...p.f); args.push(...p.a); }
  return lnkVecFind(fns, args, OPS, tf, items, W, H);
};
/* text as pageTextItems makes it: viewport x, y (y down), size; the label sits inside the bubble centred at (cx, H-cy) */
const lab = (s, x, y) => ({ s, x, y, dx: 1, dy: 0, w: s.length * 4, size: 8 });
const inside = (cx, cy, d, sh) => [lab(d, cx - 5, cy - 4), lab(sh, cx - 9, cy + 6)];
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

{
  const refs = run([bubble(300, 1200, 20)], inside(300, 528, '12', 'A501'));
  assert.strictEqual(refs.length, 1, 'one bubble with divider and the label 12 / A501 is found: ' + JSON.stringify(refs));
  assert.strictEqual(refs[0].d, '12'); assert.strictEqual(refs[0].s, 'A501');
  assert.ok(Math.abs(refs[0].x - 300 / W) < 0.001 && Math.abs(refs[0].y - 528 / H) < 0.001, 'centre as a fraction of the sheet');
  assert.ok(Math.abs(refs[0].r - 20 / Math.max(W, H)) < 0.0005, 'radius as a fraction of the sheet size');
  ok('a divided circle with 12 / A501 inside is a bubble, at its centre and radius');
}
{
  const refs = run([bubble(300, 1200, 20, false)], inside(300, 528, '12', 'A501'));
  assert.strictEqual(refs.length, 0, 'a circle without the divider is not a bubble');
  ok('a plain circle with no divider is not a bubble');
}
{
  const refs = run([bubble(300, 1200, 20)], inside(300, 528, '12', 'NOTES'));
  assert.strictEqual(refs.length, 0, 'a label without a sheet number is not a bubble');
  ok('a label with no sheet number is not a bubble');
}
{
  const refs = run([bubble(300, 1200, 20), bubble(700, 1200, 20)], [...inside(300, 528, '3', 'A5.02'), ...inside(700, 528, '14', 'A501')]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(refs.map(r => r.d + '/' + r.s).sort())), ['14/A501', '3/A5.02'], 'two bubbles, two references');
  ok('two bubbles on one sheet give two references, incl. a sheet number with a dot');
}
{
  const refs = run([bubble(300, 1200, 20), bubble(300, 1200, 20)], inside(300, 528, '12', 'A501'));
  assert.strictEqual(refs.length, 1, 'the same bubble drawn twice is counted once');
  ok('a duplicate drawing of the same bubble is counted once');
}
console.log(n + ' passed');

// Boxed elevation markers: a box with the sheet number, a small pointer triangle on one edge and the view number just outside (AJC Architects).
// Checks use the functions in index.html with synthetic text (view points, y down) and drawing operators (PDF points, y up).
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
const names = ['SHEET_NO', 'NOT_SHEET_NO', 'lnkSheetTok', 'lnkBoxRefs', 'clamp', 'lnkR4', 'lnkKey', 'lnkVecSubs', 'lnkDoorCode', 'lnkWinCode', 'lnkWinKey', 'lnkTxtMid', 'lnkDoorSched', 'lnkShapeOf', 'lnkShapeAt', 'lnkDoorLegend', 'lnkDoorRaw', 'lnkDoorMatch', 'lnkWinSched', 'lnkWinMatch', 'lnkMergeRefs'];
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={' + names.join(',') + '}', ctx);
const f = ctx.f;
const eq = (a, b, msg) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), msg);
let n = 0; const ok = name => { n++; console.log('ok - ' + name) };
const OPS = { save: 10, restore: 11, transform: 12, moveTo: 13, lineTo: 14, curveTo: 15, curveTo2: 16, curveTo3: 17, closePath: 18, rectangle: 19, constructPath: 91 };
const W = 2592, H = 1728, tf = [1, 0, 0, -1, 0, H];
/* text as pageTextItems makes it: x, y = start of the baseline in view points (y down) */
const T = (s, x, y, size = 9.5) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
/* drawing pieces given in view points; converted to PDF points for the operator list */
const P = (x, y) => [x, H - y];
function ops(pieces) {
  const fns = [], args = [];
  for (const pts of pieces) {
    const pops = [OPS.moveTo], co = [...P(...pts[0])];
    for (let i = 1; i < pts.length; i++) { pops.push(OPS.lineTo); co.push(...P(...pts[i])) }
    fns.push(OPS.constructPath); args.push([pops, co]);
  }
  return f.lnkVecSubs(fns, args, OPS, tf);
}
/* a pill round the box x0..x1, y0..y1 drawn as two lines and two arcs (12 points each) */
function pill(x0, y0, x1, y1) {
  const r = (y1 - y0) / 2, cy = (y0 + y1) / 2, arc = (cx, a0) => Array.from({ length: 12 }, (_, i) => { const a = a0 + Math.PI * i / 11; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] });
  return [[[x0, y0], [x1, y0]], [[x0, y1], [x1, y1]], arc(x1, -Math.PI / 2), arc(x0, Math.PI / 2)];
}
/* a hexagon split by a line across its middle, drawn as seven strokes */
function splitHex(cx, cy, rx, ry) {
  const p = [[cx - rx, cy], [cx - rx / 2, cy - ry], [cx + rx / 2, cy - ry], [cx + rx, cy], [cx + rx / 2, cy + ry], [cx - rx / 2, cy + ry]];
  return p.map((q, i) => [q, p[(i + 1) % 6]]).concat([[[cx - rx, cy], [cx + rx, cy]]]);
}
/* a circle (one closed path of 24 points) */
const circle = (cx, cy, r) => [Array.from({ length: 25 }, (_, i) => [cx + r * Math.cos(i * Math.PI / 12), cy + r * Math.sin(i * Math.PI / 12)])];

const box = (x0, y0, x1, y1) => [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]];
const tri = pts => [pts.concat([pts[0]])];

/* 1. A410 in a box, triangle on the left, 5 past it: links 5/A410. A200 with the triangle under it and 4 below. */
{
  const items = [T('A410', 702, 458.4, 13.5), T('5', 685, 458, 8.5), T('A200', 995, 1045, 13.5), T('4', 1007, 1065, 8.5)];
  const subs = ops([...box(699, 443, 736, 465), ...tri([[695, 454], [699, 459], [699, 449]]), ...box(992, 1029, 1028, 1051), ...tri([[1005, 1051], [1015, 1051], [1010, 1056]])]);
  const r = f.lnkBoxRefs(items, subs, W, H);
  eq(r.map(x => x.d + '/' + x.s).sort(), ['4/A200', '5/A410']);
  assert.ok(r.every(x => x.a === 1 && x.sh === 'r'));
  ok('a boxed sheet number with a pointer triangle links to the view number past the triangle');
}

/* 2. no triangle (a boxed room number A100), no number past it, or no box: nothing */
{
  const items = [T('A100', 702, 458.4, 13.5), T('5', 685, 458, 8.5), T('A300', 1202, 458.4, 13.5), T('A301', 1502, 458.4, 13.5), T('2', 1485, 458, 8.5)];
  const subs = ops([...box(699, 443, 736, 465), ...box(1199, 443, 1236, 465), ...tri([[1195, 454], [1199, 459], [1199, 449]]), ...tri([[1495, 454], [1499, 459], [1499, 449]])]);
  eq(f.lnkBoxRefs(items, subs, W, H), [], 'room box, marker with no view number, triangle with no box');
  ok('boxed room numbers, a marker without a view number, and a loose triangle are not links');
}
console.log('1..' + n);

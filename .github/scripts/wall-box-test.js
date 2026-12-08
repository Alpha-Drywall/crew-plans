// Wall tags in boxes: a WALL TYPE column on the wall-types sheet lists codes (B3, B6); a plan tag with one of those codes in a box, pill or circle links to it.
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
const names = ['clamp', 'lnkR4', 'lnkKey', 'lnkVecSubs', 'lnkDoorCode', 'lnkWinCode', 'lnkWinKey', 'lnkTxtMid', 'lnkDoorSched', 'lnkShapeOf', 'lnkShapeAt', 'lnkDoorLegend', 'lnkDoorRaw', 'lnkDoorMatch', 'lnkWinSched', 'lnkWinMatch', 'LNK_WT_RE', 'LNK_WT_PAGE', 'lnkWtBoard', 'lnkMedSize', 'lnkWallCol', 'lnkWallBig', 'lnkWallCap', 'lnkWallAnchors', 'lnkWallCode', 'lnkWallBoxMatch', 'lnkMergeRefs'];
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

const box = (x0, y0, x1, y1) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]];
const L = (s, cx, cy, size = 10) => T(s, cx - s.length * size * 0.55 / 2, cy + size * 0.35, size);

/* 1. the WALL TYPE column: codes stacked under the header, each anchored; text below a gap or a note ends the column */
{
  const items = [T('WALL TYPE', 623, 739, 9.6), T('B3', 634, 764, 9.6), T('B6', 634, 790, 9.6), T('WALL TYPE', 1432, 738, 9.6), T('D3', 1443, 763, 9.6), T('D6', 1443, 789, 9.6), T('D8', 1443, 816, 9.6),
    T('STUD SIZE', 700, 739, 9.6), T('SEE NOTES', 634, 900, 9.6), T('B9', 634, 960, 9.6)];
  const c = f.lnkWallCol(items, W, H);
  eq(c.map(a => a.d), ['B3', 'B6', 'D3', 'D6', 'D8']);
  eq(f.lnkWallAnchors(items, W, H).map(a => a.d).sort(), ['B3', 'B6', 'D3', 'D6', 'D8'], 'the anchors include the column');
  eq(f.lnkWallCol([T('WALL TYPE', 100, 100), T('101', 100, 120), T('102', 100, 140)], W, H), [], 'plain numbers under the header are not read');
  ok('wall types from a WALL TYPE column (Maverik), each anchored at its code');
}

/* 2. plan tags: B3 in a box links; the grid bubble B.3, an unlisted code, a plain B3 and a door or window code do not */
{
  const items = [L('B3', 1577, 687), L('B.3', 754, 207), L('C6', 1000, 600), L('Z9', 1200, 600), L('B3', 400, 400), L('D8', 1400, 900)];
  const subs = ops([...box(1565, 678, 1589, 696), ...circle(754, 207, 13), ...box(988, 591, 1012, 609), ...box(1188, 591, 1212, 609), ...box(1388, 891, 1412, 909)]);
  const raw = f.lnkDoorRaw(items, subs, W, H, true);
  const m = f.lnkWallBoxMatch(raw, ['B3', 'C6', 'D8'], 'A5.01', 'A1.01', ['D8']);
  eq(m.map(r => r.d + ':' + r.sh).sort(), ['B3:r', 'C6:r'], 'boxed listed codes only; D8 is a door code here');
  assert.ok(m.every(r => r.s === 'A5.01' && r.a === 1));
  eq(f.lnkWallBoxMatch(raw, ['B3', 'C6'], 'A5.01', 'A5.01', []), [], 'nothing on the wall-types sheet itself');
  ok('boxed wall tags link; grid bubbles, plain text, unlisted and door codes do not');
}

/* 3. Find links twice gives the same wall links and keeps hand links */
{
  const auto = [{ d: 'B3', s: 'A5.01', x: .6084, y: .3976, r: .005, a: 1, wb: 1 }];
  const hand = { d: 'C6', s: 'A5.01', x: .2, y: .2, r: .005, m: 1 };
  const once = f.lnkMergeRefs([hand], auto), twice = f.lnkMergeRefs(once, auto);
  eq(twice, once); assert.ok(twice.some(r => r.m === 1));
  ok('Find links twice gives the same wall links, and hand links are kept');
}
console.log('1..' + n);

// Wall tags: a diamond (a square turned on its point) with a whole number inside is found by lnkDiamondFind. Checks use synthetic
// drawing operators in PDF points (y up). Squares drawn flat, tags with no number, and tags with a letter are not wall tags.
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
vm.runInNewContext(['clamp', 'lnkR4', 'lnkVecSubs', 'lnkJoinQuads', 'lnkJoinCycles', 'lnkDiamondFind', 'LNK_WT_RE', 'LNK_WT_PAGE', 'lnkWtBoard', 'lnkMedSize', 'lnkWallCol', 'lnkWallBig', 'lnkWallCap', 'lnkWallAnchors'].map(grab).join('\n') + '\n;globalThis.f={lnkDiamondFind,lnkWallAnchors}', ctx);
const { lnkDiamondFind, lnkWallAnchors } = ctx.f;
const OPS = { save: 10, restore: 11, transform: 12, moveTo: 13, lineTo: 14, curveTo: 15, curveTo2: 16, curveTo3: 17, closePath: 18, rectangle: 19, constructPath: 91 };
const W = 2592, H = 1728, tf = [1, 0, 0, -1, 0, H];
/* a closed polygon of points (PDF points) as one constructPath */
function poly(pts, close = true) {
  const pops = [OPS.moveTo], co = [pts[0][0], pts[0][1]];
  for (let i = 1; i < pts.length; i++) { pops.push(OPS.lineTo); co.push(pts[i][0], pts[i][1]) }
  if (close) pops.push(OPS.closePath);
  return { f: [OPS.constructPath], a: [[pops, co]] };
}
/* a diamond (square on its point) centred at (cx, cy) in PDF points, half-diagonal h */
const diamond = (cx, cy, h) => poly([[cx, cy + h], [cx + h, cy], [cx, cy - h], [cx - h, cy]]);
const flat = (cx, cy, h) => poly([[cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h]]);
/* the same outline drawn as separate strokes, one per side (how many CAD tags are drawn) */
const strokes = pts => ({ parts: pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return { f: [OPS.constructPath], a: [[[OPS.moveTo, OPS.lineTo], [p[0], p[1], q[0], q[1]]]] } }) });
const lab = (s, x, y) => ({ s, x, y, dx: 1, dy: 0, w: s.length * 4, size: 8 });
/* text as pageTextItems makes it: view x, view y (y down) of the tag centre */
const run = (parts, items, types) => {
  const fns = [], args = [];
  for (const p of parts) { fns.push(...p.f); args.push(...p.a) }
  return lnkDiamondFind(fns, args, OPS, tf, items, W, H, types);
};
const at = (cx, cy) => [cx, H - cy]; /* view point of PDF point (cx, cy) */
let n = 0; const ok = name => { n++; console.log('ok - ' + name) };

/* a diamond with 7 inside is found, at its centre */
{
  const [vx, vy] = at(400, 500);
  const r = run([diamond(400, 500, 12)], [lab('7', vx - 2, vy - 4)]);
  assert.strictEqual(r.length, 1, 'one diamond found: ' + JSON.stringify(r));
  assert.strictEqual(r[0].d, '7');
  assert.ok(Math.abs(r[0].cx - vx) < 0.01 && Math.abs(r[0].cy - vy) < 0.01, 'centre is the diamond centre');
  ok('a diamond with a number inside is found, with its number and centre');
}
/* a five-point path (the closing point repeated) is still a diamond */
{
  const [vx, vy] = at(300, 300);
  const r = run([poly([[300, 312], [312, 300], [300, 288], [288, 300], [300, 312]])], [lab('3', vx - 2, vy - 4)]);
  assert.strictEqual(r.length, 1, 'closed with a repeated point still found');
  ok('a diamond drawn with its first point repeated is found');
}
/* a square drawn flat is not a wall tag */
{
  const [vx, vy] = at(400, 500);
  assert.strictEqual(run([flat(400, 500, 12)], [lab('7', vx - 2, vy - 4)]).length, 0, 'flat square ignored');
  ok('a square drawn flat (not on its point) is ignored');
}
/* a diamond with a letter, or no number, is not a wall tag */
{
  const [vx, vy] = at(400, 500);
  assert.strictEqual(run([diamond(400, 500, 12)], [lab('AB', vx - 2, vy - 4)], ['A1', '1']).length, 0, 'a code the sheet does not list is dropped');
  assert.strictEqual(run([diamond(400, 500, 12)], []).length, 0, 'empty diamond ignored');
  ok('a diamond with a code the sheet does not list, or with nothing inside, is ignored');
}
/* letter-first codes (A1, C1) and letter-only codes (E) are wall tags when the sheet lists them */
{
  const [vx, vy] = at(400, 500);
  const a1 = run([diamond(400, 500, 12)], [lab('A', vx - 4, vy - 4), lab('1', vx + 1, vy - 4)], ['A1', 'A2', 'E']);
  assert.strictEqual(a1.length, 1, 'A1 found'); assert.strictEqual(a1[0].d, 'A1');
  const e = run([diamond(400, 500, 12)], [lab('E', vx - 2, vy - 4)], ['A1', 'E']);
  assert.strictEqual(e.length, 1, 'E found'); assert.strictEqual(e[0].d, 'E');
  assert.strictEqual(run([diamond(400, 500, 12)], [lab('C', vx - 4, vy - 4), lab('1', vx + 1, vy - 4)], ['A1', 'E']).length, 0, 'C1 not on sheet dropped');
  assert.strictEqual(run([diamond(400, 500, 12)], [lab('A', vx - 4, vy - 4), lab('1', vx + 1, vy - 4)]).length, 1, 'A1 kept with no list (raw)');
  /* any code format: a dash or dot inside the code, and a mixed code, are matched the same way */
  const w = run([diamond(400, 500, 12)], [lab('W-04', vx - 6, vy - 4)], ['W-04', 'W-05']);
  assert.strictEqual(w.length, 1, 'W-04 found'); assert.strictEqual(w[0].d, 'W-04');
  const d = run([diamond(400, 500, 12)], [lab('092900.A', vx - 2, vy - 4)], ['092900.A']);
  assert.strictEqual(d.length, 1, 'dotted code found'); assert.strictEqual(d[0].d, '092900.A');
  ok('letter-first and letter-only codes are kept when the sheet lists them, dropped when not');
  ok('codes with a dash or dot (W-04, 092900.A) match the same way');
}
/* a diamond that is too big (a room outline, not a tag) is ignored */
{
  const [vx, vy] = at(400, 500);
  assert.strictEqual(run([diamond(400, 500, 60)], [lab('7', vx - 2, vy - 4)]).length, 0, 'large diamond ignored');
  ok('a large diamond is ignored');
}
/* the same digit drawn three times on top of itself (bold) is one number; a letter after it is kept as a suffix */
{
  const [vx, vy] = at(400, 500);
  const r = run([diamond(400, 500, 12)], [lab('1', vx - 2, vy - 4), lab('1', vx - 2, vy - 4), lab('1', vx - 2, vy - 4)]);
  assert.strictEqual(r.length, 1, 'a digit drawn three times is found');
  assert.strictEqual(r[0].d, '1');
  const r2 = run([diamond(400, 500, 12)], [lab('1', vx - 2, vy - 4), lab('B', vx + 2, vy + 4)]);
  assert.strictEqual(r2.length, 1, 'a number with a letter is found');
  assert.strictEqual(r2[0].d, '1B'); assert.strictEqual(r2[0].sfx, 'B');
  ok('a digit drawn more than once counts once; a number with a letter keeps its number and suffix');
}
/* the wall types the sheet lists: a tag outside that list is dropped */
{
  const [vx, vy] = at(400, 500);
  const items = [lab('12', vx - 4, vy - 4)];
  assert.strictEqual(run([diamond(400, 500, 12)], items, ['1', '2', '3']).length, 0, 'a number not on the sheet is dropped');
  assert.strictEqual(run([diamond(400, 500, 12)], items, ['11', '12']).length, 1, 'a number on the sheet is kept');
  /* a lettered tag links to its exact type when the sheet lists it, else to the number's type */
  const [lx, ly] = at(400, 500);
  const t1A = run([diamond(400, 500, 12)], [lab('1', lx - 2, ly - 4), lab('A', lx + 2, ly + 4)], ['1A', '1']);
  assert.strictEqual(t1A[0].d, '1A', 'exact lettered type');
  const t1B = run([diamond(400, 500, 12)], [lab('1', lx - 2, ly - 4), lab('B', lx + 2, ly + 4)], ['1', '1A']);
  assert.strictEqual(t1B[0].d, '1', 'no 1B on the sheet: the number type');
  ok('a lettered tag links to its exact type when listed, else to the number type');
  ok('only wall types the sheet lists are kept');
}
/* wall-type sheets that say PLAN TYPE A1 (not WALL TYPE 1) are anchored at each label */
{
  const w = (s, x, y) => ({ s, x, y });
  const items = [w('PLAN', 100, 50), w('TYPE', 120, 50), w('A1', 140, 50), w('INTERIOR', 160, 50),
    w('PLAN', 100, 90), w('TYPE', 120, 90), w('E', 140, 90), w('WALL', 160, 90)];
  const a = lnkWallAnchors(items, W, H);
  assert.strictEqual(JSON.stringify(a.map(o => o.d)), '["A1","E"]', 'both PLAN TYPE labels anchored');
  assert.ok(Math.abs(a[0].x - 140 / W) < 0.001 && Math.abs(a[0].y - 50 / H) < 0.001, 'anchor at its own label');
  ok('PLAN TYPE labels (A1, E) are anchored where drawn');
}
/* a tag drawn as four separate strokes (one per side) is found; a flat square drawn as strokes is not */
{
  const [vx, vy] = at(400, 500);
  const d = run(strokes([[400, 512], [412, 500], [400, 488], [388, 500]]).parts, [lab('C1', vx - 4, vy - 4)], ['C1', 'A1']);
  assert.strictEqual(d.length, 1, 'diamond drawn as four strokes found'); assert.strictEqual(d[0].d, 'C1');
  const f = run(strokes([[388, 488], [412, 488], [412, 512], [388, 512]]).parts, [lab('C1', vx - 4, vy - 4)], ['C1']);
  assert.strictEqual(f.length, 0, 'flat square of strokes ignored');
  ok('a diamond drawn as four separate strokes is found; a flat square of strokes is ignored');
}
/* hexagon tags (six strokes): a code on the wall-type list is a wall tag with the hexagon shape; a room number is not */
{
  const hex = (cx, cy, r) => { const pts = []; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]) } return strokes(pts).parts };
  const [vx, vy] = at(400, 500);
  const h = run(hex(400, 500, 12), [lab('C1', vx - 4, vy - 4)], ['C1', 'A1']);
  assert.strictEqual(h.length, 1, 'hexagon with a listed code found'); assert.strictEqual(h[0].d, 'C1'); assert.strictEqual(h[0].sh, 'h');
  const room = run(hex(400, 500, 12), [lab('A107', vx - 8, vy - 4)], ['C1', 'A1']);
  assert.strictEqual(room.length, 0, 'a room number in a hexagon is not a wall tag');
  ok('a hexagon tag with a listed code is a wall tag (shape h); a room number in a hexagon is not');
}
console.log(n + ' passed');

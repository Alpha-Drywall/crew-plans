// Window tags: the job's window sheet names its window and storefront types; a tag on a plan whose code is one of them links to that type.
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
const names = ['clamp', 'lnkR4', 'lnkKey', 'lnkVecSubs', 'lnkDoorCode', 'lnkWinCode', 'lnkWinKey', 'lnkTxtMid', 'lnkDoorSched', 'lnkShapeOf', 'lnkShapeAt', 'lnkDoorLegend', 'lnkDoorRaw', 'lnkDoorMatch', 'lnkWinSched', 'lnkWinMatch', 'lnkMergeRefs'];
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

/* a hexagon (six strokes), a diamond and a box */
function hex(cx, cy, rx, ry) { const p = [[cx - rx, cy], [cx - rx / 2, cy - ry], [cx + rx / 2, cy - ry], [cx + rx, cy], [cx + rx / 2, cy + ry], [cx - rx / 2, cy + ry]]; return p.map((q, i) => [q, p[(i + 1) % 6]]) }
const diamond = (cx, cy, r) => [[[cx - r, cy], [cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]]];
/* a letter placed so its centre is at cx, cy */
const L = (s, cx, cy, size = 9.5) => T(s, cx - s.length * size * 0.55 / 2, cy + size * 0.35, size);

/* 1. window types: WINDOW TYPE - A titles; on a WINDOW SCHEDULES / STOREFRONT TYPES sheet the larger codes under each drawing */
{
  const mid = f.lnkWinSched([T('DOOR TYPE - A', 871, 345, 24.9), T('WINDOW TYPE - A', 1994, 345, 24.9), T('WINDOW TYPE - B', 1679, 345, 24.9), T('GLAZING TYPES', 871, 544, 24.8), T('NOTES', 100, 900)], W, H);
  eq([...mid.codes], ['A', 'B'], 'window titles only, not the door type');
  assert.strictEqual(mid.anc[0].d, 'A');
  const items = [T('STOREFRONT TYPES', 400, 100, 18), T('STOREFRONT SCHEDULE', 2300, 100, 18), T('SF01 A', 188, 587, 12.6), T('SF05', 980, 1149, 12.6), T('SF9-A', 1659, 1551, 12.6),
    T('SF05', 944, 1180, 9.6), T('01', 300, 300, 9.6), T('02', 320, 300, 9.6), T('ALUMINUM STOREFRONT SYSTEM', 500, 500, 9.6), T('A603', 2500, 1650, 24)];
  for (let i = 0; i < 20; i++) items.push(T('NOTE TEXT', 100, 700 + i * 12, 9.6));
  const sf = f.lnkWinSched(items, W, H);
  eq([...sf.codes], ['SF1A', 'SF5', 'SF9A'], 'titles; no S from STOREFRONT TYPES, no glass numbers, no sheet number');
  assert.strictEqual(f.lnkWinSched([T('DOOR SCHEDULE', 100, 100, 18), T('101A', 100, 140, 14)], W, H), null, 'a door sheet has no window types');
  assert.strictEqual(f.lnkWinKey('SF01-A'), f.lnkWinKey('SF1 A'));
  assert.strictEqual(f.lnkWinKey('SF07'), 'SF7');
  ok('window types: WINDOW TYPE titles and storefront titles, keys match SF01-A to SF1A');
}

/* 2. on a plan: a letter in a hexagon is a window; the same letter in a grid circle or a wall-tag diamond is not; a door number stays a door */
{
  const ws = { codes: ['A', 'B', 'SF5'], anc: [{ d: 'A', k: 'A', x: .5, y: .2 }, { d: 'B', k: 'B', x: .6, y: .2 }, { d: 'SF05', k: 'SF5', x: .7, y: .2 }] };
  const items = [L('A', 1236, 750), L('B', 1109, 700), L('A', 1752, 208), L('B', 900, 900), L('SF05', 1795, 724), L('C', 600, 600), L('A', 300, 1000), L('106A', 1400, 400)];
  const subs = ops([...hex(1236, 750, 11.5, 10), ...hex(1109, 700, 11.5, 10), ...circle(1752, 208, 11.5), ...diamond(900, 900, 12), ...hex(600, 600, 11.5, 10), ...pill(1380, 392, 1420, 408)]);
  const raw = f.lnkDoorRaw(items, subs, W, H, true);
  const m = f.lnkWinMatch(raw, ws, 'A1.0', 'A10.1', ['106A']);
  eq(m.map(r => r.d + ':' + r.sh).sort(), ['A:h', 'B:h', 'SF05:r'], 'hexagon A and B, SF05 by its type label; not the grid circle, the diamond, C (no type), plain A, or the door');
  assert.ok(m.every(r => r.a === 1 && r.s === 'A10.1'));
  eq(f.lnkWinMatch(raw, ws, 'A10.1', 'A10.1', []), [], 'nothing on the window sheet itself');
  eq(f.lnkWinMatch(raw, { codes: ['A', 'B', 'SF5', '106A'], anc: ws.anc.concat([{ d: '106A', k: '106A', x: .1, y: .1 }]) }, 'A1.0', 'A10.1', ['106A']).map(r => r.d).includes('106A'), false, 'a door number stays a door');
  const dr = f.lnkDoorRaw(items, subs, W, H);
  assert.ok(!dr.some(r => r.d === 'A'), 'the door reader still skips single letters');
  ok('window tags on a plan: hexagon letters and storefront codes link; grid circles, diamonds, plain letters and doors do not');
}

/* 3. Find links twice gives the same window links and keeps hand links */
{
  const auto = [{ d: 'A', s: 'A10.1', x: .4769, y: .434, r: .005, a: 1, wn: 1 }];
  const hand = { d: 'C', s: 'A10.1', x: .2, y: .2, r: .005, m: 1 };
  const once = f.lnkMergeRefs([hand], auto), twice = f.lnkMergeRefs(once, auto);
  eq(twice, once); assert.ok(twice.some(r => r.m === 1 && r.d === 'C'));
  ok('Find links twice gives the same window links, and hand links are kept');
}
console.log('1..' + n);

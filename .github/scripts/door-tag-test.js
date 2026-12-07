// Door tags: the job's door schedule lists its door numbers; a tag on a plan whose code is on that list links to the schedule row.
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
const names = ['clamp', 'lnkR4', 'lnkKey', 'lnkVecSubs', 'lnkDoorCode', 'lnkTxtMid', 'lnkDoorSched', 'lnkShapeOf', 'lnkShapeAt', 'lnkDoorLegend', 'lnkDoorRaw', 'lnkDoorMatch', 'lnkMergeRefs'];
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

/* 1. the schedule's number column, under its header, gives the codes and an anchor for each row */
{
  const items = [T('DOOR AND FRAME SCHEDULE', 391, 77), T('NUMBER', 103, 110), T('WIDTH', 137, 121), T('HARDWARE SET', 300, 121),
    T('106A', 102, 134), T("3' - 0\"", 140, 134), T('110A', 102, 158), T('115B', 102, 171), T('1', 300, 134), T('2', 300, 158)];
  const s = f.lnkDoorSched(items, W, H);
  eq([...s.codes], ['106A', '110A', '115B']);
  assert.strictEqual(s.anc.length, 3); assert.strictEqual(s.anc[0].d, '106A');
  assert.strictEqual(f.lnkDoorSched([T('FLOOR PLAN', 100, 100), T('NUMBER', 100, 120), T('101', 100, 140), T('102', 100, 160)], W, H), null, 'no door schedule on the page');
  ok('door schedule: the number column under its header gives the door codes, each anchored at its row');
}
/* 2. a numbered NOTES list under a door schedule title is not the schedule; codes ending in a dot are list numbers */
{
  const items = [T('DOOR SCHEDULE NOTES:', 100, 100), T('2.', 100, 120), T('3.', 100, 135), T('4.', 100, 150),
    T('DOOR SCHEDULE', 600, 100, 30), T('DOOR', 600, 130), T('1', 605, 150), T('2', 605, 170), T('3', 605, 190)];
  const s = f.lnkDoorSched(items, W, H);
  eq([...s.codes], ['1', '2', '3']);
  ok('door schedule: plain numbered doors (1, 2, 3) are read, a NOTES list is not');
}
/* 3. a DOOR # column wins over a TAG column (equipment), and a table with no header still gives its long code column */
{
  const items = [T('DOOR SCHEDULE', 500, 100), T('DOOR #', 114, 141), T('1263A', 108, 168), T('1265', 108, 181), T('1265A', 108, 194),
    T('TAG', 1207, 119), ...['E01', 'E02', 'E07', 'E08', 'E10', 'E11'].map((c, i) => T(c, 1201, 128 + i * 9))];
  eq([...f.lnkDoorSched(items, W, H).codes], ['1263A', '1265', '1265A']);
  const hl = [T('DOOR SCHEDULE', 1908, 109), T('LOCATION', 1294, 157), T('GUESTROOMS', 1171, 175), ...['01', '01A', '02', '03', '04', '05'].map((c, i) => T(c, 1183, 193 + i * 17))];
  eq([...f.lnkDoorSched(hl, W, H).codes], ['01', '01A', '02', '03', '04', '05']);
  ok('door schedule: DOOR # beats a TAG column; a schedule with no number header gives its leftmost long code column');
}
const sched = { codes: ['106A', '110A', '115B', '3', '12', '22'], anc: [{ d: '106A', x: 0.04, y: 0.08 }] };
/* 4. on a plan: a code in a pill links; a room label (name centred above) does not; a single letter does not; codes not listed do not */
{
  const items = [T('106A', 1140, 430), T('OFFICE', 400, 380), T('110A', 410, 400), T('A', 1233, 760), T('999Z', 900, 900), T('115B', 1550, 453)];
  const subs = ops([...pill(1137, 418, 1166, 432)]);
  const raw = f.lnkDoorRaw(items, subs, W, H);
  const m = f.lnkDoorMatch(raw, sched, 'A1.0', 'A10.1', null);
  eq(m.map(r => r.d).sort(), ['106A', '115B'], 'pill tag and plain-text tag link; room label 110A and letter A do not');
  const p = m.find(r => r.d === '106A');
  assert.strictEqual(p.sh, 'o', 'the pill is marked as an oval'); assert.strictEqual(p.s, 'A10.1'); assert.strictEqual(p.a, 1);
  ok('plan: pill and plain-text door codes link to the schedule; room labels, single letters and unlisted codes do not');
}
/* 5. short numbers: only the top of a split tag (number over door type) is a door; a plain 3, a 12 in a circle and a detail bubble are not */
{
  const items = [T('3', 1879, 439), T('3', 1879, 453), T('12', 600, 600), T('3', 800, 800), T('22', 1200, 300), T('A5.1', 1196, 314)];
  const subs = ops([...splitHex(1882, 441, 13, 14), ...circle(606, 597, 12), ...splitHex(1205, 302, 14, 15).slice(0, 7)]);
  const raw = f.lnkDoorRaw(items, subs, W, H);
  const m = f.lnkDoorMatch(raw, sched, 'A2.1', 'A2.9', null);
  eq(m.map(r => r.d), ['3'], 'only the split tag 3 over 3 links, once');
  assert.ok(Math.abs(m[0].y * H - 441) < 3, 'marked at the tag centre');
  ok('plan: a short number is a door only on top of a split tag; plain numbers, circled numbers and detail bubbles are not');
}
/* 6. the title block strip and the schedule's own column on its own sheet are skipped */
{
  const items = [T('106A', W * 0.97, 500), T('110A', 400, H * 0.98), T('106A', 101, 140)];
  const raw = f.lnkDoorRaw(items, [], W, H);
  assert.strictEqual(raw.filter(r => r.cy > H * 0.96 || r.cx > W * 0.95).length, 0, 'title block strip skipped');
  const own = f.lnkDoorMatch(raw, sched, 'A10.1', 'A10.1', null);
  assert.strictEqual(own.length, 0, 'the schedule row itself is not a tag on its own sheet');
  ok('the title block strip and the schedule\'s own rows are not door tags');
}
/* 7. Find links run twice: the automatic door links are redone, not doubled; a link placed by hand stays */
{
  const auto = [{ d: '106A', s: 'A10.1', x: 0.44, y: 0.25, r: 0.006, a: 1 }];
  const hand = { d: '12', s: 'A501', x: 0.8, y: 0.8, r: 0.008, m: 1 };
  const once = f.lnkMergeRefs([hand], auto);
  const twice = f.lnkMergeRefs(once, auto);
  assert.strictEqual(twice.length, 2); assert.ok(twice.some(r => r.m), 'hand link kept');
  ok('Find links twice gives the same door links, and hand links are kept');
}
console.log('1..' + n);

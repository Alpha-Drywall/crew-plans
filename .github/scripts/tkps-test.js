// Import PlanSwift job (Takeoff > File > PlanSwift): reads a .SwiftJob's XMLData.XML + page TIFFs, lines pages up with app sheets, builds takeoff ops.
// Made-up XML, made-up TIFFs and made-up drawings only (no company files).
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const a = html.indexOf('/* ===== Import PlanSwift job'), b = html.indexOf('async function tkPsLoad(');
assert.ok(a > 0 && b > a, 'PlanSwift import code found');
let id = 0;
const ctx = { uuid: () => 'u' + (++id), TextDecoder, console, tpItemStages: i => /R13|SND/.test(i.code) ? ['framing', 'insulation', 'board'] : ['framing', 'blocking', 'board', 'layout'] }; vm.createContext(ctx);
vm.runInContext(html.split('\n').find(l => l.startsWith('const SCOPE_CATALOG=')).replace('const ', 'var '), ctx);
vm.runInContext(html.slice(a, b) + '\n;this.X={psXml,psItemOf,psQty,psNo,psTiff,psTiffDark,psAlign,psOps,psSheetFor,psTxt,psScopeAdds,psScopeMerge,psOnSheets}', ctx); const X = ctx.X;
let n = 0; const ok = m => { n++; console.log('ok - ' + m); };
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const dig = pts => esc('<Points>' + pts.map(([x, y]) => '<Point X="' + x + '" Y="' + y + '" PointType="Normal"/>').join('') + '</Points>');
const sec = (cls, page, pts) => '<Item Class="' + cls + ' Section" Name="s"><Properties><Property Name="PageGUID">' + page + '</Property><Property Name="DigitizerData">' + dig(pts) + '</Property></Properties></Item>';
const item = (cls, name, color, secs) => '<Item Class="' + cls + '" Name="x"><Properties><Property Name="Name">' + name + '</Property><Property Name="Color">' + color + '</Property></Properties><Items>' + secs.join('') + '</Items></Item>';
const page = (g, name, sc) => '<Item Class="Page" Name="p"><Properties><Property Name="GUID">' + g + '</Property><Property Name="Name">' + name + '</Property><Property Name="ScaleX">' + sc + '</Property></Properties></Item>';
const xml = '<?xml version="1.0" encoding="Windows-1252"?><Job>' + page('{P1}', 'A1.1 FLOOR PLAN', 25) + page('{P2}', 'A2.0 CEILING', 25) +
  item('Segment', 'WALL A-3.5X10&apos;/G2/FRM 7', 255, [sec('Segment', '{P1}', [[0, 0], [250, 0], [250, 500]])]) +
  item('Area', 'GYP CEILING &amp; SOFFIT', 0x00ff00, [sec('Area', '{P2}', [[0, 0], [250, 0], [250, 250], [0, 250]])]) +
  item('Count', 'HMDF 3070', 0xff0000, [sec('Count', '{P1}', [[10, 10], [20, 20], [30, 30]])]) +
  item('Segment', 'EMPTY', 0, []) + '</Job>';
const J = X.psXml(xml);
assert.strictEqual(J.items.length, 3, 'items with marks only');
assert.deepStrictEqual(Object.keys(J.pages).sort(), ['{P1}', '{P2}']);
assert.strictEqual(J.pages['{P1}'].scale, 25);
assert.strictEqual(J.items[0].name, "WALL A-3.5X10'/G2/FRM 7", 'entities decoded in names');
assert.strictEqual(J.items[1].name, 'GYP CEILING & SOFFIT');
assert.deepStrictEqual(Array.from(J.items[0].secs[0].pts), [0, 0, 250, 0, 250, 500], 'escaped point XML read once');
assert.strictEqual(J.items[0].color, '#ff0000'); assert.strictEqual(J.items[2].color, '#0000ff'); ok('XML: items, pages, points, names, BGR colors');
const f0 = X.psItemOf(J.items[0]), f1 = X.psItemOf(J.items[1]), f2 = X.psItemOf(J.items[2]);
assert.strictEqual(f0.h, 10); assert.strictEqual(f0.unit, 'LF'); assert.strictEqual(f0.sec, 'INTERIOR');
assert.strictEqual(f1.unit, 'SF'); assert.strictEqual(f1.sec, 'CEILINGS'); assert.strictEqual(f2.unit, 'EA'); assert.strictEqual(f2.sec, 'HMDFS');
assert.strictEqual(X.psItemOf({ name: "EXT-6'' 16GX12.5'/R13X1", k: 'line', color: '#000' }).h, 12.5);
assert.strictEqual(X.psItemOf({ name: "EXT-6'' 16GX12.5'/R13X1", k: 'line', color: '#000' }).sec, 'EXTERIOR'); ok('item fields from names');
assert.strictEqual(Math.round(X.psQty(J.items[0], J.pages)), 30); assert.strictEqual(Math.round(X.psQty(J.items[1], J.pages)), 100); assert.strictEqual(X.psQty(J.items[2], J.pages), 3); ok('PlanSwift quantities');
assert.strictEqual(X.psNo('3.50 – ROOF'), X.psNo('3.5 ROOF')); assert.strictEqual(X.psNo('A-101 FLOOR'), 'A101'); assert.notStrictEqual(X.psNo('A1.1'), X.psNo('A1.2'));
const sheets = [{ id: 's1', name: 'A1.10 FLOOR PLAN', w: 1000, h: 700 }, { id: 's2', name: 'A1.1 FLOOR PLAN', w: 1000, h: 700 }, { id: 's3', name: 'A2.00', w: 1000, h: 700 }];
assert.strictEqual(X.psSheetFor('A1.1 FLOOR PLAN', sheets).id, 's2', 'exact name first'); assert.strictEqual(X.psSheetFor('A2.0 CEILING', sheets).id, 's3', 'same number');
assert.strictEqual(X.psSheetFor('M1.1', sheets), null);
const sh2 = [{ id: 'a', name: 'A2.01 – SECOND FLOOR PLAN' }, { id: 's', name: 'S2.01 – SECOND FLOOR FRAMING' }, { id: 'b', name: 'A3.01 ELEVATIONS' }];
assert.strictEqual(X.psSheetFor('201 FLOOR PLAN', sh2).id, 'a', 'same digits: the A sheet');
assert.strictEqual(X.psSheetFor('301', sh2).id, 'b', 'same digits, one sheet');
assert.strictEqual(X.psSheetFor('2', sh2), null, 'one digit is too little to guess');
assert.strictEqual(X.psSheetFor('201 FRAMING', [{ id: 's1', name: 'S2.01 FLOOR FRAMING' }, { id: 's2', name: 'M2.01 MECH' }]).id, 's1', 'no A sheet: most title words');
assert.strictEqual(X.psSheetFor('201', [{ id: 's1', name: 'S2.01' }, { id: 's2', name: 'M2.01' }]), null, 'a tie stays unplaced');
ok('page to sheet match (name, number, then same digits)');
assert.strictEqual(X.psTxt(new Uint8Array([0x3c, 0x61, 0xe9, 0x3e])), '<aé>', 'Windows-1252'); ok('XML text decoding');
// --- TIFFs: a made-up drawing written as PackBits TIFFs (1, 4, 8 bit) ---
const W = 400, H = 280, img = new Uint8Array(W * H).fill(255);
const rect = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) img[y * W + x] = 0; };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let k = 0; k < 40; k++) { const x = Math.floor(rnd() * (W - 60)), y = Math.floor(rnd() * (H - 60)); if (rnd() < .5) rect(x, y, x + 4 + Math.floor(rnd() * 50), y + 3); else rect(x, y, x + 3, y + 4 + Math.floor(rnd() * 50)); }
rect(20, 20, 380, 23); rect(20, 20, 23, 260); rect(300, 100, 340, 140);
const packbits = u => { const o = []; for (let i = 0; i < u.length;) { let r = 1; while (i + r < u.length && r < 128 && u[i + r] === u[i]) r++;
  if (r > 1) { o.push(257 - r, u[i]); i += r; } else { let j = i; while (j < u.length && j - i < 128 && !(j + 1 < u.length && u[j + 1] === u[j])) j++; if (j === i) j = i + 1; o.push(j - i - 1, ...u.subarray(i, j)); i = j; } } return o; };
const tiff = bps => { const rb = Math.ceil(W * bps / 8), mx = (1 << bps) - 1; let data = [];
  for (let y = 0; y < H; y++) { const row = new Uint8Array(rb); for (let x = 0; x < W; x++) { const v = Math.round(img[y * W + x] / 255 * mx), bit = x * bps; row[bit >> 3] |= v << (8 - bps - (bit & 7)); } data = data.concat(packbits(row)); }
  const tags = [[256, 3, W], [257, 3, H], [258, 3, bps], [259, 3, 32773], [262, 3, 1], [273, 4, 8], [277, 3, 1], [279, 4, data.length]];
  const ifd = 8 + data.length + (data.length & 1), buf = new ArrayBuffer(ifd + 2 + tags.length * 12 + 4), v = new DataView(buf), u = new Uint8Array(buf);
  u[0] = u[1] = 0x49; v.setUint16(2, 42, true); v.setUint32(4, ifd, true); u.set(data, 8); v.setUint16(ifd, tags.length, true);
  tags.forEach(([t, ty, val], i) => { const e = ifd + 2 + i * 12; v.setUint16(e, t, true); v.setUint16(e + 2, ty, true); v.setUint32(e + 4, 1, true); if (ty === 3) v.setUint16(e + 8, val, true); else v.setUint32(e + 8, val, true); }); return buf; };
const truth = (SW, src = img, sw = W, sh = H) => { const f = sw / SW, SH = Math.round(sh / f), a = new Float32Array(SW * SH), c = new Float32Array(SW * SH);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const i = Math.min(SH - 1, Math.floor(y / f)) * SW + Math.min(SW - 1, Math.floor(x / f)); a[i] += 1 - src[y * sw + x] / 255; c[i]++; }
  for (let i = 0; i < a.length; i++) a[i] = c[i] ? a[i] / c[i] : 0; return { w: SW, h: SH, a }; };
for (const bps of [1, 4, 8]) { const buf = tiff(bps), t = X.psTiff(buf); assert.strictEqual(t.w, W); assert.strictEqual(t.bps, bps);
  const P = X.psTiffDark(buf, 200); assert.ok(P, bps + '-bit read'); assert.strictEqual(P.w, 200); const T = truth(200); let m = 0, s = 0; for (let i = 0; i < T.a.length; i++) { m = Math.max(m, Math.abs(T.a[i] - P.a[i])); s += P.a[i]; }
  assert.ok(m < .3 && s > 10, bps + '-bit darkness close (max diff ' + m.toFixed(2) + ')'); }
ok('PackBits TIFF read at 1, 4 and 8 bit');
const P = X.psTiffDark(tiff(8), 200);
let r = X.psAlign(P, truth(200)); assert.strictEqual(r.how, 'same'); ok('same frame found');
// the app sheet = the page shrunk to 95% on bigger paper with an 8% / 4% margin
const BW = 460, BH = 320, big = new Uint8Array(BW * BH).fill(255), S = .95, OX = 36, OY = 13;
for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) { const sx = Math.floor((x - OX) / S), sy = Math.floor((y - OY) / S); if (sx >= 0 && sy >= 0 && sx < W && sy < H) big[y * BW + x] = img[sy * W + sx]; }
r = X.psAlign(P, truth(230, big, BW, BH)); assert.strictEqual(r.how, 'fit');
const ex = { sx: S * W / BW, sy: S * H / BH, dx: OX / BW, dy: OY / BH };
for (const k of ['sx', 'sy', 'dx', 'dy']) assert.ok(Math.abs(r.tf[k] - ex[k]) < .012, k + ' ' + r.tf[k].toFixed(3) + ' vs ' + ex[k].toFixed(3));
ok('other crop / paper size lined up (scale + shift found)');
// --- ops ---
const data = { items: [{ id: 'old1', code: "WALL A-3.5X10'/G2/FRM 7", n: 1 }], shapes: [{ id: 'z1', by: 'PlanSwift', item: 'old1' }, { id: 'z2', by: 'Ken', item: 'old1' }] };
const plan = { items: J.items.map(it => ({ ...it, on: it.k !== 'poly' })), pages: { '{P1}': { sheet: 's2', tf: { sx: .5, sy: .5, dx: .1, dy: .2 }, tw: 500, th: 500, scale: 25, setScale: true, sheetW: 1000 } } };
const o = X.psOps(data, plan), ops = o.ops;
assert.strictEqual(ops.filter(x => x.t === 'del_shape').map(x => x.id).join(), 'z1', 'only the last import\'s lines go');
assert.ok(!ops.some(x => x.t === 'item' && x.v.code.startsWith('WALL')), 'same code reuses the item');
const wall = ops.find(x => x.t === 'shape' && x.v.item === 'old1'); assert.deepStrictEqual(Array.from(wall.v.p), [.1, .2, .35, .2, .35, .7], 'points moved by the line-up'); assert.strictEqual(wall.v.by, 'PlanSwift');
assert.strictEqual(ops.filter(x => x.t === 'shape' && x.v.k === 'count').length, 3, 'one count mark per point');
assert.ok(!ops.some(x => x.t === 'item' && x.v.code.startsWith('GYP')), 'unchecked item left out');
const sc = ops.find(x => x.t === 'scale'); assert.strictEqual(sc.sheet, 's2'); assert.ok(Math.abs(sc.v.fpp - 500 / (25 * .5 * 1000)) < 1e-9, 'scale from PlanSwift');
assert.strictEqual(o.shapes, 4); ok('ops: replace last import, reuse items, line-up, counts, scale');
{ const d2 = { items: [{ id: 'k1', code: 'OLD WALL' }, { id: 'k2', code: "WALL A-3.5X10'/G2/FRM 7" }, { id: 'k3', code: 'OTHER SHEET' }],
    shapes: [{ id: 'a1', item: 'k1', sheet: 's2', by: 'Claude' }, { id: 'a2', item: 'k2', sheet: 's2' }, { id: 'a3', item: 'k3', sheet: 's9' }] };
  const keep = X.psOps(d2, plan); assert.ok(!keep.ops.some(x => x.t === 'del_shape'), 'no replace: old lines stay');
  const rp = X.psOps(d2, { ...plan, replace: true }), dels = rp.ops.filter(x => x.t === 'del_shape').map(x => x.id).sort().join();
  assert.strictEqual(dels, 'a1,a2', 'replace: every line on the picked sheets goes, other sheets stay');
  assert.strictEqual(rp.ops.filter(x => x.t === 'del_item').map(x => x.id).join(), 'k1', 'emptied item goes; the reused item and other-sheet item stay');
  assert.strictEqual(rp.gone, 2); assert.strictEqual(X.psOnSheets(d2, ['s2']), 2); ok('Replace what is already on these sheets'); }
assert.strictEqual(X.psItemOf({ name: 'GYP X 20', k: 'line', color: '#000' }).h, 20, 'GYP X 20 height');
for (const nm of ['ACOUSTIC GRID', 'SUSPENDED GYP LID', 'SUS GYP CLG', 'ACT 2X4']) assert.strictEqual(X.psItemOf({ name: nm, k: 'poly', color: '#000' }).sec, 'CEILINGS', nm + ' goes in Ceilings');
assert.strictEqual(X.psItemOf({ name: 'GYP X 10', k: 'line', color: '#000' }).sec, 'INTERIOR'); assert.strictEqual(X.psItemOf({ name: "GYP X 18'", k: 'line', color: '#000' }).h, 18);
ok('heights written with spaces');
plan.pages['{P1}'].setScale = false; assert.ok(!X.psOps(data, plan).ops.some(x => x.t === 'scale'), 'scale kept when not asked'); ok('sheet scale kept unless picked');
assert.ok(/inp\.accept='[^']*\.SwiftJob/.test(html) && /swiftjob\|zip\)\$\/i\.test\(f\.name\)\)tkPsLoad\(f\)/.test(html), 'Open job takes a .SwiftJob'); assert.ok(/id="tvPs"/.test(html), 'Versions box button'); ok('File > Open job takes a .SwiftJob; Versions box has Import PlanSwift job');
{ const its = [{ name: "EXT-6'' 16GX12'/R13X1", k: 'line', on: true, secs: [{ page: 'A' }] }, { name: 'GYP CLG', k: 'poly', on: true, secs: [{ page: 'B' }] }, { name: 'SOUND-3.5X10/SND/G2', k: 'line', on: false, secs: [{ page: 'A' }] }];
  const pgs = { A: { sheet: 's1' }, B: { sheet: '' } }, job = { scope: [{ k: 'framing', n: 'Framing', c: '#000', w: 5 }, { k: 'board', n: 'Board', c: '#111', w: 0, lvl: 5 }, { k: 'custom-x', n: 'X', c: '#222', w: 0 }] };
  assert.strictEqual(X.psScopeAdds(its, pgs, job).join(), 'insulation', 'only stages of checked items with a sheet, only real scope items, not already there');
  assert.strictEqual(X.psScopeAdds(its.concat([{ name: 'BLOCKING 2X6', k: 'line', on: true, secs: [{ page: 'A' }] }]), pgs, job).join(), 'blocking,insulation', 'blocking only from a blocking item');
  assert.strictEqual(X.psScopeAdds(its, pgs, { scope: [] }).length, 0, 'job with no scope list left alone');
  const m = X.psScopeMerge(job.scope, ['insulation']);
  assert.strictEqual(m.map(x => x.k).join(), 'framing,insulation,board,custom-x', 'added in scope-list order, custom items last');
  assert.strictEqual(m[0].w, 5); assert.strictEqual(m[2].lvl, 5); ok('import adds missing Scope items (Insulation for R13 walls), keeps the rest'); }
console.log(n + ' checks passed');

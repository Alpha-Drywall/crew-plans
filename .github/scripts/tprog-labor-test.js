// Billing "% from takeoff" weighted by bid labor read from the takeoff codes (Ken, Dec 9): FR<n> = frame labor $ per unit, GYP<n> (+HH for hang) = board SF per LF.
// Codes below are generic examples in Ken's tag style (no job data).
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const lines = html.split('\n');
const grab = name => { const re = new RegExp('^(async )?function ' + name + '\\(|^const ' + name + '='); const i = lines.findIndex(l => re.test(l)); if (i < 0) throw new Error(name);
  let j = i + 1; if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++; return lines.slice(i, j).join('\n'); };
const names = ['num', 'clamp', 'tkArcGeo', 'tkArcPx', 'tkAreaPx', 'tkFtIn', 'TP_KINDS', 'tpBase', 'tpSegs', 'tpAt', 'tpUnion', 'tpZr', 'tpFrac', 'tpKey', 'tpPieceQty',
  'tpItemStages', 'tpGypClg', 'TP_CLG_FR', 'tpClgFr', 'TP_KNOWN', 'tpPert', 'TP_FR_ST', 'tpRate', 'tpTotals', 'tpStagePcts'];
const ctx = {}; vm.createContext(ctx); vm.runInContext(names.map(grab).join('\n') + '\n;this.X={' + names.join(',') + '}', ctx); const X = ctx.X;
let n = 0; const ok = m => { n++; console.log('ok - ' + m); };
const R = (code, k, extra) => X.tpRate(Object.assign({ code, unit: 'LF', h: 10 }, extra || {}), k);
assert.strictEqual(R('P1 362S162-43 HT11 GYP21 R13 FR8', 'framing'), 8);
assert.strictEqual(R('OPNG 362S162-43(36) HT11 FR40', 'framing', { unit: 'EA' }), 40);
assert.strictEqual(R('EW1 GYP32 HH32 FT16 R25 HT16', 'framing'), null);
assert.strictEqual(R('EW1 GYP32 HH32 FT16 R25 HT16', 'board'), 64, 'hang = both layers');
assert.strictEqual(R('EW1 GYP32 HH32 FT16 R25 HT16', 'tape'), 32, 'tape = finished faces, no HH / FT');
assert.strictEqual(R('X1 600S162-54 FH32 DG38 GYP24', 'board', { h: 32 }), 24, 'DG is sheathing, not board');
assert.strictEqual(R('GYP CLG', 'board', { unit: 'SF' }), 1, 'SF board item = one layer');
assert.strictEqual(R('362S162-43 SW10 SB G2', 'board'), null, 'G2 on a 10 ft wall is not a face count');
assert.strictEqual(R('P1 362S162-43 HT11 GYP21 R13 FR8', 'insulation'), null);
ok('rates from the code: FR $ for framing, board SF for hang (with HH), finished faces for tape');
// sheet 1000 x 1000 px, scale 0.1 ft/px: a line .1 -> .2 across = 100 px = 10 LF
const sh = (id, item, y) => ({ id, item, sheet: 'a', k: 'line', p: [.1, y, .2, y] });
const base = { items: [{ id: 'p', n: 1, code: 'P1 362S162-43 HT10 GYP20 FR8', unit: 'LF', h: 10 }, { id: 'e', n: 2, code: 'EW1 GYP32 HH32 HT16', unit: 'LF', h: 16 },
  { id: 'q', n: 3, code: 'P9 362S162-43 HT10 GYP20', unit: 'LF', h: 10 }],
  shapes: [sh('s1', 'p', .1), sh('s2', 'e', .3), sh('s3', 'q', .5)], scales: { a: { fpp: .1 } } };
const sheets = { a: { w: 1000, h: 1000 } };
const row = (shape, stage) => ({ shape, stage, seg: 0, a: 0, b: 1 });
const P = rows => X.tpStagePcts(X.tpTotals(base, rows, sheets, [{ k: 'framing' }, { k: 'board' }]));
let p = P([row('s2', 'framing')]);
assert.strictEqual(p.framing.u, '$'); assert.strictEqual(Math.round(p.framing.done), 0, 'framing marked on a wall with no FR and no studs counts $0');
assert.strictEqual(Math.round(p.framing.total), 160, 'P1 $80 + P9 at the average $80');
assert.deepStrictEqual([...p.framing.avg], [3], 'P9 has studs but no FR: average rate, listed');
p = P([row('s1', 'framing')]); assert.strictEqual(p.framing.pct, 50);
ok('framing % = FR $ done / FR $ total; walls with no framing count 0; a framing item with no FR gets the average and is listed');
p = P([row('s2', 'board')]);
assert.strictEqual(p.board.u, 'BSF'); assert.strictEqual(Math.round(p.board.total), 200 + 640 + 200); assert.strictEqual(Math.round(p.board.done), 640);
ok('board % by board SF (GYP + HH layers x LF)');
const base2 = { items: [{ id: 'p', n: 1, code: 'X 362S162-43 HT10', unit: 'LF', h: 10 }], shapes: [sh('s1', 'p', .1)], scales: { a: { fpp: .1 } } };
const p2 = X.tpStagePcts(X.tpTotals(base2, [row('s1', 'framing')], sheets, [{ k: 'framing' }]));
assert.strictEqual(p2.framing.u, 'SF'); assert.strictEqual(p2.framing.pct, 100);
ok('a job whose codes carry no FR keeps the wall SF %');
console.log(n + ' passed');

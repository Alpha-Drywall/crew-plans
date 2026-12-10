// Progress stages list only their own takeoff items, read from the item code (Ken, Dec 8): batts only where the code calls for them
// (R-13, R-19, SB sound batts, INS), frames only in Doors & Frames, board / tape / finish = every item with board (walls, column wraps,
// gyp ceilings), framing = items with studs. An item the code says nothing about counts everywhere. Codes from 328 Dalling and 320 Elko.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const grab = name => { const i = html.indexOf('function ' + name + '('); assert.ok(i >= 0, name); let d = 0, j = html.indexOf('{', i); for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}' && !--d) break; } return html.slice(i, j + 1); };
const known = html.match(/const TP_KNOWN=\[[^\]]*\];/)[0].replace('const ', 'var ');
const ctx = {}; vm.createContext(ctx); vm.runInContext(known + grab('tpItemStages') + grab('tpGypClg') + grab('tpPert'), ctx);
let n = 0; const ok = s => { n++; console.log('ok - ' + s); };
const st = code => ctx.tpItemStages({ code, desc: '' });
const has = (code, k) => ctx.tpPert({ code, desc: '' }, k);
// Dalling
assert.strictEqual(JSON.stringify(st('Hmdf')), '["frames"]'); ok('HM door frames: Doors & Frames only');
['framing', 'insulation', 'board', 'tape'].forEach(k => assert.ok(!has('Hmdf', k), k)); ok('no frames in batts, board or tape');
assert.ok(has('P1 362S162-43 HT11 GYP21 R13 FR8', 'insulation') && has('P1 362S162-43 HT11 GYP21 R13 FR8', 'framing') && has('P1 362S162-43 HT11 GYP21 R13 FR8', 'tape')); ok('R-13 partition: framing, batts, board, tape');
assert.ok(has('362S162-43 SW10 SB G2', 'insulation') && has('362S162-43 SW10 SB G2', 'board')); ok('SB = sound batts; G2 = board');
assert.ok(!has('L1 362S162-33 HT10 GYP10 FR6', 'insulation') && has('L1 362S162-33 HT10 GYP10 FR6', 'board')); ok('liner wall with no R-value: not in batts');
assert.ok(!has('OPNG 362S162-43(36) HT11 FR40', 'board') && has('OPNG 362S162-43(36) HT11 FR40', 'framing')); ok('openings: framing only');
const cw = 'COLWRAP 250VS125-18 HT16 GYP32 HH32 FT16 FR15';
assert.ok(has(cw, 'framing') && has(cw, 'board') && has(cw, 'tape') && !has(cw, 'insulation')); ok('column wraps: framing, board, tape');
assert.ok(has('INS3 R19 HT1', 'insulation') && !has('INS3 R19 HT1', 'board')); ok('R-19 ceiling batts: insulation only');
assert.ok(has('DECK 3/4PLY1 FR1', 'sheathing') && !has('DECK 3/4PLY1 FR1', 'tape')); ok('ply deck: sheathing');
// Elko
assert.ok(!has('GYP20', 'framing') && has('GYP20', 'board') && has('GYP20', 'finish')); ok('board-only wood walls: no framing');
const ex = '600S162-54 FH32 DG38 GYP24';
assert.ok(has(ex, 'framing') && has(ex, 'sheathing') && has(ex, 'board') && !has(ex, 'insulation')); ok('exterior wall: framing, DG sheathing, board');
assert.ok(has('GYP CLG', 'board') && has('ACT', 'act') && !has('ACT', 'board') && JSON.stringify(st('SET DOOR FRAMES')) === '["frames"]'); ok('gyp ceilings in board, ACT and set frames on their own');
assert.ok(has('600S200-54 RAFTERS', 'framing') && !has('600S200-54 RAFTERS', 'board')); ok('rafters: framing');
// unknown code / custom stage
assert.strictEqual(st('Columns misc'), null); assert.ok(has('Columns misc', 'insulation')); ok('code says nothing: every stage');
assert.ok(has('Hmdf', 'suspended-gyp-ceilings-x')); ok('a stage the rules do not know takes every item');
console.log(n + ' checks passed');

// Bid-sheet style wall names (Josh's TAKEOFF tab names, Dec 10) must count for framing in Progress / Billing on any job:
// stud width x height (3.5X16'), gauge x height (16GX12.5') and FRM <n> = framing $ per LF. Generic examples, no job data.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const lines = html.split('\n');
const grab = name => { const re = new RegExp('^(async )?function ' + name + '\\(|^const ' + name + '='); const i = lines.findIndex(l => re.test(l)); if (i < 0) throw new Error(name);
  let j = i + 1; if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++; return lines.slice(i, j).join('\n'); };
const names = ['tpItemStages', 'TP_KNOWN', 'tpPert', 'TP_FR_ST', 'tpRate'];
const ctx = { tpLevel: () => 4 }; vm.createContext(ctx); vm.runInContext(names.map(grab).join('\n') + '\n;this.X={' + names.join(',') + '}', ctx); const X = ctx.X;
let n = 0; const ok = m => { n++; console.log('ok - ' + m); };
const S = code => X.tpItemStages({ code, unit: 'LF', h: 10 }) || [];
const F = code => X.tpRate({ code, unit: 'LF', h: 10 }, 'framing');
for (const c of ["TYPICAL-3.5X16'/SND/CLK/G2/FRM 7.25", "TYP B-6X14'/SND/CLK/G2/FRM 6.25", 'TYPE D-1.5X10/G1', "EXT-6'' 16GX12.5'/CRC/R13X1/FRM 12",
  "EXT-WIND 6'' 16GX3'/BXBM STDX3  WELD/R13X1/FRM 15", "FPLACE-6'' 16GX24'/FRM 12.5", "SOFFIT-3.5X8'G1/FRM 7.25"]) assert.ok(S(c).includes('framing'), c);
ok('stud size x height, gauge x height and FRM n read as framing');
assert.ok(S("TYPICAL-3.5X16'/SND/CLK/G2/FRM 7.25").includes('board'), 'G2 still board');
assert.ok(S("TYPICAL-3.5X16'/SND/CLK/G2/FRM 7.25").includes('insulation'), 'SND = sound batts');
assert.ok(S("EXT-6'' 16GX12.5'/CRC/R13X1/FRM 12").includes('insulation'), 'R13X1 = batts');
ok('SND and R13X1 read as insulation, board stays');
for (const c of ["GYPX8'", "MR GYPX8'", 'GYP CEILINGS', '4X8 PLY', 'EW1 GYP32 HH32 FT16 R25 HT16']) assert.ok(!S(c).includes('framing'), c);
ok('board-only and sheathing sizes do not pick up framing');
assert.strictEqual(F("TYPICAL-3.5X16'/SND/CLK/G2/FRM 7.25"), 7.25);
assert.strictEqual(F("FP RADIUS  LOW WALL-6'' 16GX2'/FRM14"), 14);
assert.strictEqual(F('P1 362S162-43 HT11 GYP21 R13 FR8'), 8, 'old FR tag unchanged');
assert.strictEqual(F('TYPE D-1.5X10/G1'), null);
assert.strictEqual(X.tpRate({ code: "TYPICAL-3.5X16'/SND/CLK/G2/FRM 7.25", unit: 'LF', h: 16 }, 'board'), null, 'G2 on a 16 ft wall is not a face count');
ok('FRM n is the framing $ per LF; FR n still works');
// Rob's bid-sheet tags (CAVA Provo): 5/8P24 = 5/8" FR plywood (priced per SF), DR24 = 5/8 Durarock (per SF)
assert.ok(S('362S125-33 12LF ST K4 5/8P24 SB12  FR6.50 BRACED').includes('sheathing'), '5/8P = plywood sheathing');
assert.ok(!S('362S125-33 12LF ST K4 5/8P24 SB12  FR6.50 BRACED').includes('board'), 'plywood is not board');
const dr = S('362S125-33 12LF ST K4 DR24 SB12 FR6.50 BRACED');
assert.ok(dr.includes('board') && !dr.includes('tape') && dr.includes('framing') && dr.includes('insulation'), 'Durarock = board only, plus studs and batts');
assert.strictEqual(X.tpRate({ code: '362S125-33 12LF ST K4 DR24 SB12 FR6.50', unit: 'LF', h: 12 }, 'board'), 24, 'DR24 board SF per LF');
assert.strictEqual(F('362S125-33 12LF ST K4 DR24 SB12 FR6.50'), 6.5, 'FR6.50');
ok("Rob's 5/8P (plywood) and DR (Durarock) tags");
console.log(n + ' checks passed');

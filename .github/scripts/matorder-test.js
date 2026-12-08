// Tests for lib/matorder.js: material orders built from the takeoff (pure logic, no app, no database).
// Every quantity rule, Ken's stick rule and per-job length override, alternates and thermal insulation kept off the PO, vendor names,
// prices carried through, CHECK flags, the 35-line PO tab split, the template cells, determinism, and the match rate against the real
// Dalling Hangar POs (328-001/002/003, read with the app's own poParse) and the First Watch family totals.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert');
const root = path.join(__dirname, '..', '..');
const LIB = path.join(root, 'lib', 'matorder.js');
const M = require(LIB);
const fx = n => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8'));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const plain = x => JSON.parse(JSON.stringify(x));
const one = (lines, f) => { const L = lines.filter(f); assert.strictEqual(L.length, 1, 'expected one line, got ' + L.length + ': ' + JSON.stringify(L.map(l => l.id))); return L[0]; };
const row = (code, qty, unit, extra) => Object.assign({ id: String(code).split(' ')[0], sec: 'INTERIOR', code, qty, unit: unit || 'LF' }, extra || {});
const build = (rows, o) => M.moBuild(rows, o);
const isCheck = l => l.flags.some(f => /^CHECK: /.test(f));

/* ---------- interface ---------- */
const FIELDS = ['id', 'grp', 'kind', 'part', 'item', 'desc', 'len', 'cut', 'qty', 'unit', 'cost_code', 'price', 'price_per', 'loc', 'alt', 'scope', 'off', 'src', 'calc', 'flags', 'co', 'lenKeys'];
t('the module loads as a plain script too (window.MatOrder / globalThis.MatOrder, no module system), and exports the agreed API', () => {
  const ctx = { globalThis: null }; ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(LIB, 'utf8'), ctx);
  assert.ok(ctx.MatOrder && typeof ctx.MatOrder.moBuild === 'function', 'attached to the global object when there is no module');
  for (const k of ['MO_VERSION', 'MO_DEF', 'MO_GRP', 'MO_MISSING', 'moStick', 'moParse', 'moBuild', 'moSplit', 'moToPoTabs', 'moTrackOf', 'moDeflOf']) assert.ok(k in M, 'exports ' + k);
  assert.strictEqual(M.MO_VERSION, 1);
  assert.deepStrictEqual(M.MO_GRP, ['FRAMING', 'BOARD / SHEATHING', 'INSULATION', 'FINISHING', 'FASTENERS']);
});
t('pure: no DOM, database, network, clock or randomness in the module', () => {
  const src = fs.readFileSync(LIB, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const bad of [/\bdocument\b/, /\bwindow\./, /\bfetch\(/, /supabase/i, /\brequire\(/, /\bDate\b/, /Math\.random/, /localStorage/, /XMLHttpRequest/, /\bimport\b/]) assert.ok(!bad.test(src), 'uses ' + bad);
});
t('every line has exactly the documented fields, and docs/MATERIAL-ORDERS.md documents each one and every export', () => {
  const G = build(fx('matorder-dalling-rows.json'), { prices: { '5/8" DRYWALL': 0.38 } });
  G.forEach(l => assert.deepStrictEqual(Object.keys(l).sort(), FIELDS.slice().sort(), l.id));
  G.forEach(l => { assert.ok(M.MO_GRP.includes(l.grp)); assert.ok(Number.isInteger(l.qty) && l.qty > 0, l.id + ' qty ' + l.qty); assert.ok(Array.isArray(l.src) && l.src.length, l.id); });
  assert.strictEqual(new Set(G.map(l => l.id)).size, G.length, 'ids unique');
  const doc = fs.readFileSync(path.join(root, 'docs', 'MATERIAL-ORDERS.md'), 'utf8');
  for (const f of FIELDS) assert.ok(new RegExp('`' + f + '`').test(doc), 'docs/MATERIAL-ORDERS.md documents line field ' + f);
  for (const f of ['moBuild', 'moSplit', 'moToPoTabs', 'moParse', 'moStick', 'MO_VERSION', 'lenOverride', 'codeMap', 'scope', 'prices']) assert.ok(doc.includes(f), 'doc mentions ' + f);
  const head = fs.readFileSync(LIB, 'utf8').slice(0, 6000);
  for (const f of FIELDS) assert.ok(head.includes(f), 'module header documents ' + f);
});

/* ---------- Ken's stick rule ---------- */
t('stick rule: 10\' and over round up to even feet; under 10\' a multiple of the piece with the cut', () => {
  const S = x => plain(M.moStick(x));
  assert.deepStrictEqual(S(11), { len: 12, cut: 1 }, '11\' wall -> 12\' stud');
  assert.deepStrictEqual(S(19.4), { len: 20, cut: 1 });
  assert.deepStrictEqual(S(21), { len: 22, cut: 1 });
  assert.deepStrictEqual(S(10), { len: 10, cut: 1 });
  assert.deepStrictEqual(S(12), { len: 12, cut: 1 });
  assert.deepStrictEqual(S(16), { len: 16, cut: 1 });
  assert.deepStrictEqual(S(4), { len: 12, cut: 3 });
  assert.deepStrictEqual(S(6), { len: 12, cut: 2 });
  assert.deepStrictEqual(S(7 + 1 / 12), { len: 16, cut: 2 }, '7\'-1" -> 16 cut 2');
  assert.deepStrictEqual(S(3 + 2 / 12), { len: 10, cut: 3 }, '3\'-2" -> 10 cut 3');
  assert.deepStrictEqual(S(5 + 11 / 12), { len: 12, cut: 2 }, '5\'-11" -> 12 cut 2');
  assert.deepStrictEqual(S(2), { len: 10, cut: 5 });
  assert.deepStrictEqual(S(0), { len: null, cut: 1 }); assert.deepStrictEqual(S(-3), { len: null, cut: 1 }); assert.deepStrictEqual(S('x'), { len: null, cut: 1 });
});

/* ---------- studs and track ---------- */
t('studs: LF x 12 / spacing + 1 per run, at the wall height by the stick rule; track 2 x LF in 20\' sticks', () => {
  const G = build([row('P1 362S162-43 HT11 GYP21 FR8', 80)]);
  const s = one(G, l => l.kind === 'STUD');
  assert.strictEqual(s.part, '362S162-43'); assert.strictEqual(s.item, '362S162-43'); assert.strictEqual(s.desc, '362S162-43 STUD');
  assert.strictEqual(s.len, 12, '11\' wall -> 12\' stud'); assert.strictEqual(s.qty, 68, '80 x 12 / 16 = 60 + 8 runs (no marks: 1 per 10 LF)');
  assert.strictEqual(s.cost_code, 111); assert.strictEqual(s.unit, 'PCS'); assert.deepStrictEqual(s.lenKeys, ['STUD:362S162-43@11']);
  assert.ok(/80 LF x 12 \/ 16" \+ 8 ends = 68 @ 11'/.test(s.calc.basis), s.calc.basis);
  const tr = one(G, l => l.kind === 'TRACK'); assert.strictEqual(tr.part, '362T125-43'); assert.strictEqual(tr.len, 20); assert.strictEqual(tr.qty, 8, '160 LF / 20');
  assert.ok(!isCheck(s) && !isCheck(tr), 'plain stud and track lines are not CHECK lines');
  assert.strictEqual(one(build([row('P1 362S162-43 HT11', 80, 'LF', { marks: 3 })]), l => l.kind === 'STUD').qty, 63, 'marks = runs when the row has them');
  assert.strictEqual(one(build([row('P1 362S162-43 HT11', 80, 'LF', { note: '2 marks at 12\'' })]), l => l.kind === 'STUD').qty, 62, 'tkRows height-split note gives the runs');
  assert.strictEqual(one(build([row('P1 362S162-43 HT11', 80)], { sp: 24 }), l => l.kind === 'STUD').qty, 48, '24" OC');
  assert.strictEqual(one(build([row('P1 362S162-43 HT11', 80)], { studWaste: 10 }), l => l.kind === 'STUD').qty, 75, '+10% waste');
  const dbl = build([row('DW1 362S162-43 HT10 BOXED', 40)]);
  assert.strictEqual(one(dbl, l => l.kind === 'STUD').qty, 68, 'boxed: (30 + 4) x 2'); assert.strictEqual(one(dbl, l => l.kind === 'TRACK').qty, 8, 'boxed: 2 x 2 x 40 LF');
  const sh = build([row('S1 362S162-43 HT4', 30)]); const st = one(sh, l => l.kind === 'STUD');
  assert.strictEqual(st.len, 12); assert.strictEqual(st.cut, 3); assert.strictEqual(st.qty, 9, '26 pieces / 3 per stick'); assert.strictEqual(st.desc, '362S162-43 STUD CUT 3');
  assert.strictEqual(one(build([row('V1 250VS125-18 HT10', 20)]), l => l.kind === 'TRACK').part, '250VT125-18', 'Viper stud -> Viper track');
  assert.strictEqual(one(build([row('P9 362S162-43 362T200-43 HT10', 20)]), l => l.kind === 'TRACK').part, '362T200-43', 'a track part in the code wins');
});
t('no height in the code: uses the row height (tkRows), else assumes 10\' with a CHECK flag', () => {
  assert.strictEqual(one(build([row('P1 362S162-43', 40, 'LF', { h: 14 })]), l => l.kind === 'STUD').len, 14);
  const s = one(build([row('P1 362S162-43', 40)]), l => l.kind === 'STUD');
  assert.strictEqual(s.len, 10); assert.ok(s.flags.some(f => /CHECK: no height/.test(f)));
  assert.strictEqual(one(build([row('P1 362S162-43 HT11', 40, 'LF', { h: 12 })]), l => l.kind === 'STUD').lenKeys[0], 'STUD:362S162-43@11', 'height in the code wins over the evened-up row height');
});
t('per-line stick length override (kept per job in settings.lenOverride): Dalling 11\' walls ordered at 10\', longer sticks cut, track / board lengths', () => {
  const R = [row('P1 362S162-43 HT11', 80)];
  const k = one(build(R), l => l.kind === 'STUD').lenKeys[0];
  const s10 = one(build(R, { lenOverride: { [k]: 10 } }), l => l.kind === 'STUD');
  assert.strictEqual(s10.len, 10); assert.strictEqual(s10.qty, 68); assert.ok(s10.flags.some(f => /CHECK: stick length 10' set by hand is shorter than the 11' piece/.test(f)));
  assert.ok(/length set by hand/.test(s10.calc.rule));
  const s24 = one(build(R, { lenOverride: { [k]: 24 } }), l => l.kind === 'STUD'); assert.strictEqual(s24.len, 24); assert.strictEqual(s24.cut, 2); assert.strictEqual(s24.qty, 34);
  const tr = one(build(R, { lenOverride: { 'TRACK:362T125-43': 10 } }), l => l.kind === 'TRACK'); assert.strictEqual(tr.len, 10); assert.strictEqual(tr.qty, 16);
  const bd = one(build([row('P1 362S162-43 HT10 GYP20', 100)], { lenOverride: { 'BOARD:GYP': 10 } }), l => l.kind === 'BOARD'); assert.strictEqual(bd.len, 10); assert.strictEqual(bd.qty, 53, '2,100 SF / 40');
  assert.strictEqual(one(build(R, { lenOverride: { [k]: 'abc' } }), l => l.kind === 'STUD').len, 12, 'junk override ignored');
  assert.strictEqual(one(build(R, { lenOverride: { other: 10 } }), l => l.kind === 'STUD').len, 12, 'other keys ignored');
  const two = build([row('P1 362S162-43 HT11', 80), row('P2 362S162-43 HT12', 40)]);
  const L12 = one(two, l => l.kind === 'STUD'); assert.deepStrictEqual(L12.lenKeys, ['STUD:362S162-43@11', 'STUD:362S162-43@12'], 'same stick from two heights: one line, both keys');
  assert.strictEqual(L12.qty, 68 + 34);
});
t('deflection track: CST / SLT walls get 1 x LF bottom track plus the deep-leg track in 10\' sticks', () => {
  const G = build([row('P1 362S162-43 HT14 CST GYP28', 100)]);
  assert.strictEqual(one(G, l => l.kind === 'TRACK').qty, 5, '100 LF / 20');
  const d = one(G, l => l.kind === 'DEFLECTION TRACK'); assert.strictEqual(d.part, '362CST250-43'); assert.strictEqual(d.len, 10); assert.strictEqual(d.qty, 10);
  assert.strictEqual(one(build([row('P1 600S162-54 600CST300-54 HT14', 50)]), l => l.kind === 'DEFLECTION TRACK').part, '600CST300-54', 'part in the code wins');
  assert.ok(one(build([row('P1 362S162-43 HT12 SLT', 50)]), l => l.kind === 'DEFLECTION TRACK').flags.some(f => /CHECK: slotted/.test(f)));
});
t('openings: the (n) studs at the row height and about 5.8 LF of header / sill track per opening', () => {
  const G = build([row('OPNG 362S162-43(36) HT11 FR40', 9, 'EA')]);
  const s = one(G, l => l.kind === 'STUD'); assert.strictEqual(s.qty, 36); assert.strictEqual(s.len, 12);
  const tr = one(G, l => l.kind === 'TRACK'); assert.strictEqual(tr.qty, 3, '9 x 5.8 = 52.2 LF / 20'); assert.ok(isCheck(tr));
  assert.strictEqual(one(build([row('OPNG 362S162-43 HT10', 5, 'EA')]), l => l.kind === 'STUD').qty, 20, 'no (n): 4 per opening');
});
t('shaft walls: CH studs and J-track go with the metal (FRAMING), shaftliner with the board', () => {
  const G = build([row('SH1 250CH-25 HT12 SL12 GYP12', 40)]);
  const ch = one(G, l => l.kind === 'CH STUD'); assert.strictEqual(ch.grp, 'FRAMING'); assert.strictEqual(ch.qty, 24, '40 x 12 / 24 + 4'); assert.strictEqual(ch.len, 12); assert.ok(isCheck(ch));
  const j = one(G, l => l.kind === 'J-TRACK'); assert.strictEqual(j.grp, 'FRAMING'); assert.strictEqual(j.part, '250J-25'); assert.strictEqual(j.qty, 4); assert.ok(isCheck(j), 'made-up J part is a CHECK');
  assert.ok(!isCheck(one(build([row('SH1 250CH-25 250J-25 HT12 SL12', 40)]), l => l.kind === 'J-TRACK')), 'J part in the code: no CHECK');
  const sl = one(G, l => l.part === 'SL'); assert.strictEqual(sl.grp, 'BOARD / SHEATHING'); assert.strictEqual(sl.item, '1" SHAFTLINER'); assert.strictEqual(sl.qty, 21, '480 SF + 5% / (2 x 12)');
  assert.strictEqual(one(build([row('SH1 250CH-25 HT12 LINER12', 40)]), l => l.part === 'SL').qty, 21, 'LINER<n> = shaftliner');
  assert.ok(!G.some(l => /SHAFT/.test(l.grp)), 'no shaft section');
  assert.ok(M.moSplit(G).find(x => x.cat === 'studs').lines.some(l => l.kind === 'CH STUD'), 'CH studs on the studs tab');
  assert.ok(M.moSplit(G).find(x => x.cat === 'board').lines.some(l => l.part === 'SL'), 'shaftliner on the board tab');
});
t('joists (LF / 20\'), layout rows use the layout\'s own pieces, hat channel (LF / 12\' or run up a furring wall), flat strap, CRC rows', () => {
  assert.strictEqual(one(build([row('JOIST 800S200-54 FR2', 800)]), l => l.kind === 'JOIST').qty, 40);
  const lay = build([{ id: 'it7:j', sec: 'CEILINGS', code: '600S162-43', desc: 'Ceiling joists 600S162-43 @16" OC – 30 pcs', qty: 420, unit: 'LF', h: null, pcs: 30 },
    { id: 'it8:c', sec: 'CEILINGS', code: '150U50-54 CRC', desc: "Suspended ceiling – CRC 150U50-54 CRC @4' OC – 12 pcs @16'", qty: 180, unit: 'LF', h: null, pcs: 12 },
    { id: 'it8:w', sec: 'CEILINGS', code: 'Hanger wire 12ga', desc: 'Hanger wire', qty: 40, unit: 'EA', h: null }]);
  const j = one(lay, l => l.kind === 'JOIST'); assert.strictEqual(j.qty, 30); assert.strictEqual(j.len, 14, '420 / 30 = 14\''); assert.ok(isCheck(j), 'length from the layout average is a CHECK');
  const c = one(lay, l => l.part === '150U50-54 CRC'); assert.strictEqual(c.qty, 12); assert.strictEqual(c.len, 16);
  assert.strictEqual(one(lay, l => l.part === 'Hanger wire 12ga').qty, 40);
  assert.ok(!lay.some(l => l.kind === 'STUD'), 'a layout member is never read as a wall stud');
  const h = one(build([row('HAT 7/8 Hat-20G FR1', 1323)]), l => l.kind === 'HAT'); assert.strictEqual(h.qty, 111); assert.strictEqual(h.len, 12); assert.strictEqual(h.item, '7/8 Hat-20G');
  const fw = one(build([row('FUR1 7/8 Hat-20G HT9 GYP9', 30)]), l => l.kind === 'HAT'); assert.strictEqual(fw.len, 10, '9\' -> 10\''); assert.strictEqual(fw.qty, 26); assert.ok(isCheck(fw));
  const fs_ = one(build([row('BKG FS200-33 HT5 FR3', 100)]), l => l.kind === 'FLAT STRAP'); assert.strictEqual(fs_.qty, 100); assert.strictEqual(fs_.unit, 'LF');
  const crc = one(build([row('P1 362S162-25 HT14 (3)CRC GYP28', 64)]), l => l.kind === 'CRC'); assert.strictEqual(crc.qty, 12, '3 x 64 / 16'); assert.ok(isCheck(crc));
});

/* ---------- board, ply ---------- */
t('board: SF = LF x n (or SF x n), + 5% waste, / stock SF, one line per board type; ply SF / 32 (gyp: when the office picks one stock; else How board is hung)', () => {
  const G = build([row('P1 362S162-43 HT10 GYP20', 100), row('P2 362S162-43 HT10 GYP10 MR10', 50), row('XS1 DG32 HT16', 77), row('CLG1 GYP1', 400, 'SF')], { boardStock: '4x12' });
  const g = one(G, l => l.part === 'GYP'); assert.strictEqual(g.qty, Math.ceil((2000 + 500 + 400) * 1.05 / 48)); assert.strictEqual(g.desc, '5/8" DRYWALL 4x12'); assert.strictEqual(g.len, 12);
  assert.strictEqual(one(G, l => l.part === 'MR').qty, 11); assert.strictEqual(one(G, l => l.part === 'DG').item, '5/8" DENSGLASS SHEATHING');
  assert.strictEqual(one(build([row('P1 GYP20 HT10', 100)], { boardStock: '4x8' }), l => l.kind === 'BOARD').qty, 66, '2,100 / 32');
  assert.strictEqual(one(build([row('P1 GYP20 HT10', 100)], { boardWaste: 0, boardStock: '4x12' }), l => l.kind === 'BOARD').qty, 42);
  assert.strictEqual(one(build([row('P1 GYP20 HT10', 100)], { boardWaste: 0, hang: false }), l => l.kind === 'BOARD').qty, 42, 'hang: false = the flat SF / stock math');
  const H = build([row('P1 362S162-43 HT10 GYP20', 100), row('P2 362S162-43 HT10 GYP10 MR10', 50), row('XS1 DG32 HT16', 77), row('CLG1 GYP1', 400, 'SF')]);
  assert.strictEqual(one(H, l => l.part === 'GYP' && l.len === 10).qty, Math.ceil((100 * 2 / 4 + 50 * 1 / 4) * 1.05), 'default: 10\' walls stand-up on 10\' sheets (sheets = LF x sides / 4)');
  assert.strictEqual(one(H, l => l.part === 'GYP' && l.len === 12).qty, Math.ceil(400 * 1.05 / 48), 'ceiling SF rows keep the SF / stock math');
  assert.strictEqual(one(H, l => l.part === 'MR').qty, 11, 'other boards unchanged'); assert.strictEqual(one(H, l => l.part === 'DG').qty, one(G, l => l.part === 'DG').qty);
  const ply = one(build([row('DECK 3/4PLY1 FR1', 650, 'SF')]), l => l.part === 'PLY'); assert.strictEqual(ply.qty, 22, '682.5 / 32'); assert.strictEqual(ply.len, 8); assert.strictEqual(ply.item, '3/4PLY');
  assert.strictEqual(one(build([row('P1 G20 HT10', 100)]), l => l.kind === 'BOARD').part, 'GYP', 'bare G<n> = gypsum');
});

/* ---------- alternates and the contract switches ---------- */
t('alternates are listed grey and kept OFF the PO until accepted: sound batts + sealant, ACT, wood, ALTERNATES section', () => {
  const R = [row('W8 362S162-33 HT10 GYP20 SB10', 30), { id: 'A1', sec: 'ALTERNATES', code: 'ACT1 ACT tile 2x4', qty: 900, unit: 'SF' },
    { id: 'A2', sec: 'ALTERNATES', code: 'WB1 WOOD BLOCKING', qty: 60, unit: 'LF' }, { id: 'A3', sec: 'ALTERNATES', code: 'BK1 3/4FTP4 HT8', qty: 20, unit: 'LF' },
    { id: 'A4', sec: 'ALTERNATES', code: 'SB1 SB10 HT10', qty: 40, unit: 'LF' }, { id: 'A5', sec: 'ALTERNATES', code: 'ZZ9 something else', qty: 5, unit: 'EA' },
    { id: 'it9:m', sec: 'CEILINGS', code: "ACT main tee 12'", desc: "ACT grid – main tee @4' OC – 10 pcs @12'", qty: 120, unit: 'LF', pcs: 10 },
    { id: 'it9:w', sec: 'CEILINGS', code: 'Hanger wire 12ga', desc: 'Hanger wire', qty: 30, unit: 'EA' }];
  const G = build(R);
  const sb = G.filter(l => l.part === 'SB'); assert.ok(sb.length >= 1); sb.forEach(l => { assert.ok(l.alt && l.off); assert.strictEqual(l.scope, 'batts'); assert.strictEqual(l.grp, 'INSULATION'); });
  const seal = one(G, l => l.kind === 'SEALANT'); assert.ok(seal.alt && seal.off); assert.strictEqual(seal.qty, 70, 'LF of sound-rated walls: 30 + 40'); assert.ok(isCheck(seal));
  const act = G.filter(l => l.scope === 'act'); assert.strictEqual(act.length, 3, 'ACT tile, the ACT grid member and the hanger wire of the same ACT layout'); act.forEach(l => assert.ok(l.alt && l.off));
  const wood = G.filter(l => l.scope === 'wood'); assert.strictEqual(wood.length, 2, 'wood blocking + FTP backing'); wood.forEach(l => assert.ok(l.alt && l.off));
  const other = one(G, l => l.src.includes('A5')); assert.strictEqual(other.scope, 'alt'); assert.ok(other.off);
  G.filter(l => l.off).forEach(l => assert.ok(l.flags.some(f => /off the PO/.test(f)), l.id));
  assert.ok(!G.filter(l => !l.off).some(l => l.alt), 'nothing alternate on the PO by default');
  const tabs = M.moSplit(G); tabs.forEach(tb => tb.lines.forEach(l => assert.ok(!l.off && !l.alt, 'off line on a PO tab: ' + l.id)));
  assert.ok(!tabs.some(tb => tb.cat === 'insul'), 'no insulation tab: the batts are an alternate');
  assert.ok(!G.filter(l => !l.off).some(l => l.src.some(s => /^A/.test(s))), 'no alternate row adds base fasteners');
  const on = build(R, { scope: { batts: true } });
  on.filter(l => l.scope === 'batts').forEach(l => { assert.ok(l.alt, 'still an alternate'); assert.ok(!l.off, 'accepted: goes on the PO'); });
  assert.ok(on.filter(l => l.scope === 'act').every(l => l.off), 'ACT still off');
  assert.ok(M.moSplit(on).some(tb => tb.cat === 'insul'), 'accepted sound batts get the insulation tab');
  assert.ok(build(R, { scope: { act: true, wood: true, alt: true } }).filter(l => /act|wood|alt/.test(l.scope)).every(l => !l.off));
  assert.ok(build([row('W8 362S162-33 HT10 SAB', 30)]).some(l => l.part === 'SB' && l.qty === 300 && l.off), 'SAB = sound batts at the wall height');
});
t('thermal insulation: a per-job "in contract" switch, off by default (Dalling had it in base)', () => {
  const R = [row('P1 362S162-43 HT11 GYP21 R13', 80), row('INS3 R19 HT1', 575, 'SF')];
  const G = build(R);
  const r13 = one(G, l => l.part === 'R13'); assert.strictEqual(r13.scope, 'insul'); assert.strictEqual(r13.alt, false, 'not an alternate'); assert.strictEqual(r13.off, true);
  assert.strictEqual(r13.qty, 880, '80 LF x 11\''); assert.strictEqual(r13.item, 'R-13'); assert.strictEqual(r13.desc, 'R-13 BATTS (WALLS)');
  const r19 = one(G, l => l.part === 'R19'); assert.strictEqual(r19.desc, 'R-19 BATTS (CEILINGS)'); assert.ok(r19.off);
  assert.ok(r13.flags.some(f => /Thermal insulation: off the PO/.test(f)));
  const on = build(R, { scope: { insul: true } }); on.filter(l => l.grp === 'INSULATION').forEach(l => assert.ok(!l.off));
  assert.deepStrictEqual(M.moSplit(on).map(x => x.cat), ['studs', 'track', 'board', 'insul']);
});

/* ---------- names, prices ---------- */
t('vendor item names default to the MASTER QUOTES names; the per-job codeMap renames them', () => {
  const R = fx('matorder-dalling-rows.json');
  const G = build(R);
  assert.strictEqual(one(G, l => l.part === 'DG').item, '5/8" DENSGLASS SHEATHING');
  const gl = G.filter(l => l.part === 'GYP'); assert(gl.length >= 1); gl.forEach(l => assert.strictEqual(l.item, '5/8" DRYWALL', l.id + ' (one line per direction and sheet length)'));
  assert.strictEqual(one(G, l => l.kind === 'HAT').item, '7/8 Hat-20G');
  assert.strictEqual(one(G, l => l.kind === 'FLAT STRAP').item, 'FS200-33');
  assert.strictEqual(one(G, l => l.kind === 'JOIST').item, '800S200-54');
  const C = build(R, { codeMap: { DG: '5/8" TYPE X GYP (EXT)', '250VS125-18': '250S125-18' } });
  assert.strictEqual(one(C, l => l.part === 'DG').item, '5/8" TYPE X GYP (EXT)'); assert.strictEqual(one(C, l => l.part === 'DG').desc, '5/8" TYPE X GYP (EXT) 4x12');
  assert.strictEqual(one(C, l => l.part === '250VS125-18').desc, '250S125-18 STUD');
});
t('prices: carried through from the quote only (per LF metal, per SF board), never multiplied; no quote = CHECK: not on quote', () => {
  const G = build([row('P1 362S162-43 HT10 GYP20', 100)], { prices: { '362S162-43': 1.675, '5/8" drywall': { price: 0.38, per: 'SF' } } });
  const s = one(G, l => l.kind === 'STUD'); assert.strictEqual(s.price, 1.675); assert.strictEqual(s.price_per, 'LF');
  const b = one(G, l => l.kind === 'BOARD'); assert.strictEqual(b.price, 0.38); assert.strictEqual(b.price_per, 'SF');
  const tr = one(G, l => l.kind === 'TRACK'); assert.strictEqual(tr.price, null); assert.ok(tr.flags.includes('CHECK: not on quote'));
  G.forEach(l => assert.ok(!('ext' in l) && !('total' in l), 'no extended dollars'));
  const np = build([row('P1 362S162-43 HT10 GYP20', 100)]); np.forEach(l => { assert.strictEqual(l.price, null); assert.strictEqual(l.price_per, null); assert.ok(!l.flags.includes('CHECK: not on quote')); });
});

/* ---------- rule-of-thumb lines and CHECK flags ---------- */
t('fasteners and finishing come from rules of thumb and every one is a CHECK line', () => {
  const G = build(fx('matorder-dalling-rows.json'));
  const R = G.filter(l => l.grp === 'FASTENERS' || l.grp === 'FINISHING');
  assert.deepStrictEqual(R.map(l => l.kind).sort(), ['CORNER BEAD', 'MUD', 'MUD', 'SCREWS', 'SCREWS', 'SCREWS', 'SCREWS', 'SCREWS', 'TAPE']);
  R.forEach(l => { assert.ok(isCheck(l), l.id + ' is a CHECK line'); assert.deepStrictEqual(l.src, ['rule']); });
  assert.strictEqual(one(G, l => /PAN FRAMING/.test(l.item)).cost_code, 111);
  assert.strictEqual(one(G, l => /#6x1-1\/4/.test(l.item)).cost_code, 121);
  assert.strictEqual(one(G, l => l.kind === 'TAPE').cost_code, 131);
  assert.ok(!build([row('P1 362S162-43 HT10', 40)]).some(l => l.grp === 'FINISHING'), 'no board, no finishing');
});
t('CHECK flags: unknown codes and EA rows pass through as typed, assumed gauge, unknown slash parts; known lines stay clean', () => {
  const G = build(fx('matorder-firstwatch-rows.json'), { trackLen: 10 });
  const post = one(G, l => l.kind === 'ITEM'); assert.strictEqual(post.qty, 15); assert.strictEqual(post.unit, 'EA'); assert.strictEqual(post.item, 'X2 midwall posts'); assert.ok(isCheck(post));
  G.filter(l => l.kind === 'STUD').forEach(l => assert.ok(l.flags.includes('CHECK: gauge not in the code, assumed 33 mil'), l.id));
  assert.ok(G.some(l => l.flags.some(f => /SHT MTL in W10 is not ordered/.test(f))), 'sheet metal in the slash code is called out');
  assert.ok(one(G, l => l.part === 'PLY').flags.some(f => /FRT plywood/.test(f)));
  const fg = G.filter(l => l.part === 'GYP'); assert.ok(fg.length >= 1); fg.forEach(l => assert.ok(!l.flags.some(f => /gauge|FRT/.test(f)), 'stud / ply flags stay on their own lines: ' + l.id));
  const u = build([row('ZZ1 MYSTERY THING', 25), row('ZZ2 STUFF', 100, 'SF')]);
  assert.strictEqual(u.length, 2); u.forEach(l => { assert.ok(l.flags.includes('CHECK: code not recognized, passed through as typed')); assert.strictEqual(l.kind, 'ITEM'); });
  assert.strictEqual(build([row('P1 362S162-43 HT10', 0), row('P2 362S162-43 HT10', -5), null, row('P3 x', NaN)]).length, 0, 'zero / bad rows make nothing');
  assert.deepStrictEqual(build([]), []); assert.deepStrictEqual(build(null), []);
});
t('moParse reads Ken\'s Tag Legend codes and the older slash form', () => {
  const p = M.moParse('P1 362S162-43 HT11 GYP21 R13 FR8', { unit: 'LF' });
  assert.strictEqual(p.stud, '362S162-43'); assert.strictEqual(p.h, 11); assert.deepStrictEqual(plain(p.boards), [{ k: 'GYP', n: 21 }]); assert.deepStrictEqual(plain(p.batts), [{ k: 'R13', n: null, sound: false }]);
  const c = M.moParse('COLWRAP 250VS125-18 HT16 GYP32 HH32 FT16 FR15', {}); assert.strictEqual(c.stud, '250VS125-18'); assert.ok(c.colwrap); assert.strictEqual(c.h, 16);
  const o = M.moParse('OPNG 362S162-43(36) HT11 FR40', {}); assert.ok(o.open); assert.strictEqual(o.each, 36);
  const w = M.moParse("W12 TYP G3 FULL HT (KN 12)-3.5X16'X2/CMNTX1'/GX24'/FRM 12", {});
  assert.strictEqual(w.stud, '362S162-33'); assert.strictEqual(w.h, 16); assert.ok(w.dbl); assert.deepStrictEqual(plain(w.boards), [{ k: 'GYP', n: 24 }, { k: 'CMNT', n: 1 }]);
  assert.strictEqual(M.moParse("W8 TYP D-3.5X10'/CMNTX4'/GX6'/SNDX10'/FRM 5.5", {}).batts[0].k, 'SB');
  assert.strictEqual(M.moParse('X', { h: 9 }).h, 9); assert.strictEqual(M.moParse('X', { h: 9 }).hFrom, 'row');
  assert.strictEqual(M.moTrackOf('362S162-43'), '362T125-43'); assert.strictEqual(M.moDeflOf('600S162-54'), '600CST250-54'); assert.strictEqual(M.moTrackOf('junk'), null);
});

/* ---------- PO tabs ---------- */
t('PO tab split: 001 studs, 002 track + accessories + framing screws, 003 board + finishing + board screws, 004 insulation', () => {
  const G = build(fx('matorder-dalling-rows.json'), { scope: { insul: true } });
  const T = M.moSplit(G);
  assert.deepStrictEqual(T.map(x => [x.no, x.cat]), [['001', 'studs'], ['002', 'track'], ['003', 'board'], ['004', 'insul']]);
  assert.ok(T[0].lines.every(l => /STUD|JOIST/.test(l.kind)));
  assert.ok(T[1].lines.some(l => /PAN FRAMING/.test(l.item)) && T[1].lines.some(l => l.kind === 'TRACK') && T[1].lines.some(l => l.kind === 'HAT'));
  assert.ok(T[2].lines.some(l => /#6x1-1\/4/.test(l.item)) && T[2].lines.some(l => l.kind === 'TAPE') && T[2].lines.some(l => l.part === 'PLY'));
  assert.strictEqual(T.reduce((a, x) => a + x.lines.length, 0), G.filter(l => !l.off).length, 'every on-PO line on exactly one tab');
  assert.deepStrictEqual(M.moSplit(G, { start: 5 }).map(x => x.no), ['005', '006', '007', '008'], 'numbers run on from the next free PO #');
  assert.deepStrictEqual(M.moSplit(build(fx('matorder-dalling-rows.json'))).map(x => x.cat), ['studs', 'track', 'board'], 'thermal off by default: no insulation tab');
});
t('35 lines max per PO tab: the overflow goes on the next tab, flagged, and later tabs renumber', () => {
  const R = []; for (let i = 0; i < 80; i++) R.push(row('S' + i + ' ' + (100 + i * 2) + 'S162-43 HT10', 20));
  const G = build(R.concat([row('B1 GYP20 HT10', 100)]));
  assert.strictEqual(G.filter(l => l.kind === 'STUD').length, 80);
  const T = M.moSplit(G);
  assert.deepStrictEqual(T.map(x => [x.no, x.cat, x.lines.length, x.cont]),
    [['001', 'studs', 35, false], ['002', 'studs', 35, true], ['003', 'studs', 10, true], ['004', 'track', 35, false], ['005', 'track', 35, true], ['006', 'track', 11, true], ['007', 'board', 5, false]]);
  T.filter(x => x.cat !== 'board').forEach(x => assert.ok(x.flags.some(f => /^CHECK: .*more than 35/.test(f)), x.no));
  assert.deepStrictEqual(T.find(x => x.cat === 'board').flags, []);
  T.forEach(x => assert.ok(x.lines.length <= 35));
  assert.strictEqual(M.moSplit(G, { max: 50 }).filter(x => x.cat === 'studs').length, 2);
  assert.deepStrictEqual(M.moSplit([]), []); assert.deepStrictEqual(M.moSplit(null), []);
});
t('template cells: Start Here D4-D13, vendor B5-B8, C11, A13, C13, lines in rows 15-49 (A qty, B description, G length, H cost code, I price, J location), B50 note', () => {
  const G = build([row('P1 362S162-43 HT11 GYP21', 80)], { prices: { '362S162-43': 1.675 } });
  const X = M.moToPoTabs(M.moSplit(G), { job_no: '331', job_name: 'NORDIC VALLEY WWTP', addr1: '1 Main St', addr2: 'Eden, UT', pm: 'KVS', pm_title: 'Project Manager',
    requested_by: 'KVS', ordered_by: 'KEN VANSICKLE', site_contact: '', site_phone: '', vendor: { name: 'LKL', addr1: '123 Rd', city: 'SLC, UT', phone: '801' },
    vendor_contact: 'Sam', date_ordered: '2026-11-29', date_wanted: '2027-04-01', note: 'Ship board top off truck' });
  assert.deepStrictEqual(Object.keys(X.startHere), ['D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13']);
  assert.strictEqual(X.startHere.D4, 'NORDIC VALLEY WWTP'); assert.strictEqual(X.startHere.D5, '331');
  assert.deepStrictEqual(X.tabs.map(x => x.po_no), ['331-001', '331-002', '331-003']);
  const a = X.tabs[0]; assert.strictEqual(a.sheet, '001');
  assert.deepStrictEqual(a.cells, { B5: 'LKL', B6: '123 Rd', B7: 'SLC, UT', B8: '801', C11: 'Sam', A13: '2026-11-29', C13: '2027-04-01', B50: 'Ship board top off truck' });
  assert.deepStrictEqual(a.rows[0], { r: 15, A: 68, B: '362S162-43 STUD', G: '12\'', H: 111, I: 1.675, J: 'P1' });
  assert.strictEqual(X.tabs[1].rows[0].I, null, 'no price: blank');
  const big = M.moToPoTabs([{ no: '009', lines: Array.from({ length: 40 }, (_, i) => ({ id: 'x' + i, qty: 1, desc: 'X', len: null, cost_code: 141, price: null, loc: '' })) }], {});
  assert.strictEqual(big.tabs[0].rows.length, 35); assert.strictEqual(big.tabs[0].rows[34].r, 49); assert.strictEqual(big.tabs[0].po_no, '009');
});

/* ---------- determinism ---------- */
t('deterministic: same rows -> same JSON; row order and option object order do not change the result', () => {
  const R = fx('matorder-dalling-rows.json'), F = fx('matorder-firstwatch-rows.json');
  for (const [rows, o] of [[R, { scope: { insul: true } }], [F, { trackLen: 10 }]]) {
    const a = JSON.stringify(build(rows, o)), b = JSON.stringify(build(JSON.parse(JSON.stringify(rows)), JSON.parse(JSON.stringify(o))));
    assert.ok(a === b, 'same rows, same JSON');
    const shuffled = rows.map((r, i) => [((i * 7919) % 31), r]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
    assert.ok(JSON.stringify(build(shuffled, o)) === a, 'shuffled rows give the same JSON');
    assert.strictEqual(JSON.stringify(M.moSplit(build(shuffled, o))), JSON.stringify(M.moSplit(JSON.parse(a))));
  }
  const o1 = { sp: 16, boardWaste: 5, scope: { insul: true, batts: false } }, o2 = { scope: { batts: false, insul: true }, boardWaste: 5, sp: 16 };
  assert.ok(JSON.stringify(build(R, o1)) === JSON.stringify(build(R, o2)), 'option key order does not matter');
  const before = JSON.stringify(R); build(R, o1); assert.strictEqual(JSON.stringify(R), before, 'input rows not changed');
  build(R, { scope: { insul: true, act: true }, codeMap: { DG: 'X' }, lenOverride: { 'BOARD:GYP': 8 } });
  assert.deepStrictEqual(plain(M.MO_DEF.scope), { insul: false, batts: false, act: false, wood: false, alt: false }, 'defaults not changed by a build');
  assert.deepStrictEqual(plain(M.MO_DEF.codeMap), {}); assert.deepStrictEqual(plain(M.MO_DEF.lenOverride), {});
});

/* ---------- match rates against the real orders ---------- */
// Dalling Hangar: the actual lines are the three real PO PDFs read by the app's own poParse (same as materials-test.js).
const appSrc = (fs.readFileSync(path.join(root, 'index.html'), 'utf8').match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const appLines = appSrc.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = appLines.findIndex(l => re.test(l)); if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1; if (!appLines[i].startsWith('const ')) while (j < appLines.length && /^(\s|\})/.test(appLines[j])) j++;
  return appLines.slice(i, j).join('\n');
}
const PN = ['num', 'MAT_UNITS', 'MAT_SYN', 'MAT_STOP', 'matUnit', 'matQ', 'matPO', 'matPOEq', 'MAT_MON', 'matDay', 'matDays', 'matTok', 'matCat', 'matScore', 'matParseText', 'matParsePaste', 'poRows', 'poDate', 'poColKey', 'poParse'];
const A = vm.runInNewContext(PN.map(grab).join('\n') + '\n;({' + PN.join(',') + '})', { Math, Date, String, Number, Set, Object, Array, JSON });
const DR = fx('matorder-dalling-rows.json');
const DG = build(DR, { scope: { insul: true } });              // Dalling's contract had thermal insulation in base
const sum = (f, v) => DG.filter(f).reduce((a, l) => a + v(l), 0);
const pcs = (part, kind, len) => sum(l => l.part === part && l.kind === kind && (len == null || l.len === len), l => l.qty);
const lf = (part, kind) => sum(l => l.part === part && l.kind === kind, l => l.qty * l.len);
const item = re => sum(l => re.test(l.item), l => l.qty);
// actual PO line -> what the module made for it. lfLen: compare LF, and the stick length Ken used (a different length = CLOSE, not MATCH)
const MAP = [
  [/EXT/, () => pcs('DG', 'BOARD')], [/#6x1-1\/4/, () => item(/#6x1-1\/4/)], [/#6x1-5\/8/, () => item(/#6x1-5\/8/)],
  [/^362S162-43 STUD/, () => lf('362S162-43', 'STUD'), 'lf'], [/^362S162-33 STUD/, () => pcs('362S162-33', 'STUD', 10)], [/^600S162-43 STUD/, () => pcs('600S162-43', 'STUD', 10)],
  [/ HDR /, () => 0], [/^250S125-18 STUD/, () => lf('250VS125-18', 'STUD'), 'lf'], [/^800S200-54 JOIST/, () => pcs('800S200-54', 'JOIST', 20)],
  [/^362T125-43 TRACK/, () => pcs('362T125-43', 'TRACK', 20)], [/^362T125-33 TRACK/, () => pcs('362T125-33', 'TRACK', 20)], [/^600T125-43 TRACK/, () => pcs('600T125-43', 'TRACK', 20)],
  [/^250T125-18 TRACK/, () => pcs('250VT125-18', 'TRACK', 20)], [/RIM TRACK/, () => 0], [/HAT CHANNEL/, () => pcs('7/8 Hat-20G', 'HAT', 12)], [/ANGLE/, () => 0],
  [/FS200-33/, () => sum(l => l.kind === 'FLAT STRAP', l => l.qty)], [/^SIMPSON/, () => 0], [/#7x7\/16/, () => item(/#7x7\/16/)], [/#10x3\/4/, () => item(/#10x3\/4/)], [/^162VT125-15/, () => 0],
  [/^5\/8" TYPE X GYP 4x12 12'$/, () => build(DR.filter(r => /^(P1|P2|P3|L1)$/.test(r.id))).filter(l => l.part === 'GYP').reduce((x, l) => x + l.qty, 0)],  // all gyp sheets of those walls (one line per direction / sheet length)
  [/FRT T&G PLY/, () => pcs('PLY', 'BOARD')], [/WING TEK/, () => item(/WING TEK/)], [/PAPER TAPE/, () => item(/PAPER TAPE/)], [/CORNER BEAD/, () => item(/CORNER BEAD/)],
  [/^R-13/, () => sum(l => l.part === 'R13', l => l.qty)],
  [/^R-19/, (a) => sum(l => l.part === 'R19' && (/wall/i.test(a.loc) ? / \(WALLS\)/ : / \(CEILINGS\)/).test(l.desc), l => l.qty)]];
function dallingScore() {
  const out = []; let match = 0, close = 0, miss = 0, prod = 0, prodMatch = 0, prodClose = 0;
  for (const k of [1, 2, 3]) {
    const P = A.poParse(fx('po-dalling-00' + k + '.json'));
    for (const a of P.lines) {
      const m = MAP.find(x => x[0].test(a.item)); assert.ok(m, 'every real PO line has a matcher: ' + a.item);
      const stick = +((/(\d+)'$/.exec(a.item) || [])[1] || 0);
      const act = m[2] === 'lf' ? a.qty * stick : a.qty, gen = m[1](a), r = act ? gen / act : 0;
      let s;
      if (!gen) s = 'MISS (not in takeoff)';
      else if (Math.abs(r - 1) <= 0.10 + 1e-9) s = m[2] === 'lf' && DG.some(l => l.part === (/^250/.test(a.item) ? '250VS125-18' : a.item.split(' ')[0]) && l.kind === 'STUD' && l.len !== stick) ? 'CLOSE (LF ok, stick length differs)' : 'MATCH';
      else if (Math.abs(r - 1) <= 0.25 + 1e-9) s = 'CLOSE'; else s = 'MISS (qty off)';
      if (gen) { prod++; if (s === 'MATCH') prodMatch++; else if (s.startsWith('CLOSE')) prodClose++; }
      if (s === 'MATCH') match++; else if (s.startsWith('CLOSE')) close++; else miss++;
      out.push([P.po, a.qty + ' ' + (a.unit ? a.unit + ' ' : '') + a.item, act, gen, (r * 100).toFixed(0) + '%', s, a.item]);
    }
  }
  return { out, match, close, miss, total: out.length, prod, prodMatch, prodClose };
}
t('Dalling Hangar (328-001/002/003): match rate does not regress (15+ of 32 within 10%; 24 producible lines, 63%+ within 10%)', () => {
  const S = dallingScore();
  S.out.forEach(r => console.log('    ' + r.slice(0, 6).join(' | ')));
  console.log('    Dalling: ' + S.total + ' PO lines, match ' + S.match + ', close ' + S.close + ', miss ' + S.miss + ' => ' + (S.match / S.total * 100).toFixed(0) + '% within 10%, ' +
    ((S.match + S.close) / S.total * 100).toFixed(0) + '% within 25%; producible ' + S.prod + ': ' + (S.prodMatch / S.prod * 100).toFixed(0) + '% within 10%, ' + ((S.prodMatch + S.prodClose) / S.prod * 100).toFixed(0) + '% within 25%');
  assert.strictEqual(S.total, 32);
  assert.ok(S.match >= 15, 'match ' + S.match + ' >= 15');
  assert.ok(S.prod >= 24, 'producible ' + S.prod + ' >= 24');
  assert.ok(S.prodMatch / S.prod >= 0.63 - 1e-9, 'producible match ' + S.prodMatch + '/' + S.prod + ' >= 63%');
  assert.ok(S.prodMatch + S.prodClose >= 21, 'producible within 25%: 21+ of 24 (88%)');
  // the lines section 4 of the design calls matches stay matches
  const must = [/EXT/, /^362S162-33/, /^600S162-43 STUD/, /JOIST/, /^362T125-43/, /^362T125-33/, /^600T125-43/, /HAT/, /FLAT STRAP/, /FRT T&G PLY/, /WING TEK/, /CORNER BEAD/, /#7x7/, /#10x3/];
  assert.strictEqual(S.out.find(x => /^R-19/.test(x[6]) && x[2] === 600)[5], 'MATCH', 'R-19 ceilings still a MATCH');
  must.forEach(re => { const r = S.out.find(x => re.test(x[6])); assert.ok(r && r[5] === 'MATCH', 'still a MATCH: ' + (r ? r.slice(0, 6).join(' | ') : re)); });
});
t('First Watch Remodel (326 PO#2-#4 family totals): studs and 10\' track within 10%, tape, framing screws, mud, midwall posts; alternates off', () => {
  const P = fx('matorder-firstwatch-po.json'), G = build(fx('matorder-firstwatch-rows.json'), { trackLen: P.trackLen });
  const on = G.filter(l => !l.off), s = (f, v) => on.filter(f).reduce((a, l) => a + v(l), 0);
  const studLf = s(l => l.kind === 'STUD', l => l.qty * l.len), trackLf = s(l => /TRACK/.test(l.kind), l => l.qty * l.len), gyp = s(l => l.part === 'GYP', l => l.qty);
  const tape = s(l => l.kind === 'TAPE', l => l.qty), pan = s(l => /PAN FRAMING/.test(l.item), l => l.qty), plus3 = s(l => /PLUS 3/.test(l.item), l => l.qty), ap = s(l => /ALL PURPOSE/.test(l.item), l => l.qty);
  const post = s(l => /midwall/i.test(l.item), l => l.qty);
  console.log('    First Watch: stud LF ' + studLf + ' vs ' + P.studLf + ' (' + (studLf / P.studLf * 100).toFixed(0) + '%), track LF ' + trackLf + ' vs ' + P.trackLf + ' (' + (trackLf / P.trackLf * 100).toFixed(0) + '%), 5/8 X ' + gyp + ' vs ' + P.gypSheets +
    ' sheets (' + (gyp / P.gypSheets * 100).toFixed(0) + '%), tape ' + tape + ' vs ' + P.tapeRolls + ', framing screws ' + pan + ' vs ' + P.framingScrewBoxes + ', Plus 3 ' + plus3 + ' vs ' + P.plus3Ctn + ', AP ' + ap + ' vs ' + P.apBkt +
    ', midwall posts ' + post + ' vs ' + P.midwallPostsEa + ', corner bead 0 vs ' + P.cornerBeadPcs + ' (no corners in the takeoff)');
  const within = (g, a, p) => Math.abs(g / a - 1) <= p + 1e-9;
  assert.ok(within(studLf, P.studLf, 0.10), 'stud LF'); assert.ok(within(trackLf, P.trackLf, 0.10), 'track LF');
  assert.ok(gyp <= 90 && gyp >= P.gypSheets, '5/8 X sheets no worse than the prototype (90 vs 70): ' + gyp);
  assert.strictEqual(tape, P.tapeRolls); assert.strictEqual(pan, P.framingScrewBoxes); assert.strictEqual(post, P.midwallPostsEa);
  assert.ok(within(plus3, P.plus3Ctn, 0.10), 'Plus 3 ' + plus3); assert.ok(within(ap, P.apBkt, 0.10), 'AP ' + ap);
  assert.ok(G.filter(l => l.part === 'SB' || l.kind === 'SEALANT').every(l => l.off), 'sound batts and sealant were alternates and stay off'); assert.ok(!on.some(l => l.scope === 'act'));
});

/* ---------- IFA Elko test (app item codes typed as long words, gyp on wood walls by others) ---------- */
const ER = fx('matorder-elko-rows.json');
const WOODROWS = ['I1a', 'I1b', 'I2', 'I3', 'I4', 'S8', 'S9', 'P1'];
t('IFA Elko long-word codes: board and studs are never dropped; heights and board factors read from the words, flagged CHECK', () => {
  const G = build(ER, { hang: false });   // the flat SF / stock math: checks every row's SF factor read from the words
  const gyp = one(G, l => l.part === 'GYP' && !l.off), osb = one(G, l => l.part === 'OSB' && !l.off);
  const gypSf = 737 * 24 + (80 + 6) * 48 + (77 + 105 + 83 + 41) * 20 + 67 * 32 + 10 * 14 + 13 * 10 + 7 * 16 + 28 * 13 + 7 * 13 + 8 * 28 + 11 * 24 + 6 * 6 + 15 * 20 + 15 * 6 + 426;
  assert.strictEqual(gyp.qty, Math.ceil(gypSf * 1.05 / 48), '5/8 gyp: 1S TO 24\' = 24, 2S 24\' = 48, GYP ONLY 10\' 2S = 20, GYP CEILING SF x 1 ... (' + gypSf + ' SF)');
  assert.strictEqual(osb.qty, Math.ceil((737 * 28 + 10 * 18 + 13 * 14 + 7 * 20 + 28 * 17 + 7 * 17) * 1.05 / 48), 'OSB at the wall height, 1 side');
  assert.ok(gyp.flags.includes('CHECK: GYP read from the words in the code (sides x height): confirm') && isCheck(osb), 'board from words is a CHECK line');
  const D = build(ER), dg = D.filter(l => l.part === 'GYP' && !l.off);
  assert(dg.reduce((x, l) => x + l.qty * 4 * l.len, 0) >= gypSf, 'hung by Ken\'s rules: at least the takeoff SF of gyp, nothing dropped');
  assert.deepStrictEqual(dg.map(l => [l.len, l.calc.hang && l.calc.hang.dir]).sort(), [[10, 'standup'], [12, 'laydown'], [12, 'standup']].sort(), 'walls over 12\' and the pony wall laid down, the 10\' wood walls stand-up on 10\' sheets, the 12\' soffit stand-up on 12\' sheets');
  assert(one(D, l => l.part === 'GYP' && l.len === 12 && l.calc.hang.dir === 'standup').src.includes('C1'), 'the ceiling (SF, by the stock math) is the same 4x12 sheet line');
  const ld = one(D, l => l.part === 'GYP' && l.calc.hang && l.calc.hang.dir === 'laydown');
  assert.strictEqual(ld.desc, '5/8" DRYWALL (LAID DOWN) 4x12'); assert(ld.src.includes('E1') && ld.src.includes('P1'), 'E1 (24\' high) and the 3\' pony wall are laid down');
  assert(ld.flags.some(f => /^CHECK: board direction from the default rule/.test(f)), 'direction by default is a CHECK');
  for (const id of ['E1', 'E2', 'E3', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']) assert.ok(G.some(l => l.kind === 'STUD' && l.src.includes(id)), 'studs for ' + id);
  assert.deepStrictEqual(G.filter(l => l.kind === 'STUD').map(l => l.len), [28, 24, 20, 18, 14, 12], 'stud lengths from the feet in the code (soffits have no row height)');
  assert.ok(one(G, l => l.kind === 'STUD' && l.len === 18).flags.some(f => /CHECK: wall height read from the words/.test(f)), 'height from words with no row height: CHECK');
  assert.ok(!one(G, l => l.kind === 'STUD' && l.len === 28).flags.some(f => /wall height read/.test(f)), 'words agree with the row height: no flag');
  assert.ok(G.filter(l => !l.off).every(l => l.kind !== 'ITEM'), 'no row passed through unread');
  assert.deepStrictEqual(M.moSplit(G).map(x => x.cat), ['studs', 'track', 'board'], 'board goes on the PO');
  assert.ok(M.moSplit(G).find(x => x.cat === 'board').lines.some(l => l.part === 'GYP'));
  assert.ok(one(G, l => l.kind === 'STUD' && l.len === 28).loc === 'E1', 'long-word codes use the row id as the PO location tag');
  // the module before this fix ordered no board at all from these rows, and put the wood-wall gyp rows off the PO as the wood alternate
  const p = M.moParse("600S162-43 28' EXT WALL - 7/16 OSB EXT / 5/8 GYP 1S TO 24'", { unit: 'LF', h: 28 });
  assert.strictEqual(p.stud, '362S162-43'.replace('362', '600')); assert.strictEqual(p.h, 28);
  assert.deepStrictEqual(plain(p.boards).map(b => [b.k, b.n]), [['GYP', 24], ['OSB', 28]]);
  assert.deepStrictEqual(plain(M.moParse("SOFFIT 600S162-43 18' OSB EXT / 5/8 GYP 1S 14' FR6.5", { unit: 'LF' }).boards).map(b => [b.k, b.n]), [['GYP', 14], ['OSB', 18]]);
  assert.deepStrictEqual(plain(M.moParse("SOFFIT 600S162-43 14' 5/8 GYP 2S FR6.5", { unit: 'LF' }).boards).map(b => [b.k, b.n]), [['GYP', 28]]);
});
t('gyp on walls framed by others (GYP ONLY, 2X4 WOOD BY OTHERS, wood framing by others): BOARD ONLY, never the wood alternate, never framing', () => {
  const G = build(ER);
  for (const id of WOODROWS) {
    const L = G.filter(l => l.src.includes(id));
    assert.ok(L.length >= 1, id + ' makes a line');
    L.forEach(l => { assert.strictEqual(l.kind, 'BOARD', id + ' gives board only: ' + l.id); assert.strictEqual(l.part, 'GYP'); assert.ok(!l.off && !l.alt && l.scope !== 'wood', id + ' is base scope, on the PO'); });
  }
  assert.ok(!G.some(l => l.scope === 'wood'), 'no wood alternate anywhere');
  assert.ok(G.filter(l => WOODROWS.some(id => l.src.includes(id))).every(l => l.flags.includes('board only: the framing is by others (no studs, no wood)')));
  const p = M.moParse("GYP ONLY 10' 5/8 2S (2X4 WOOD BY OTHERS) MAIN FLR", { unit: 'LF' });
  assert.ok(p.boardOnly); assert.ok(!p.wood, '2X4 / WOOD text does not make it the wood alternate'); assert.ok(!p.stud && !p.track);
  assert.deepStrictEqual(plain(p.boards).map(b => [b.k, b.n]), [['GYP', 20]]);
  const x = build([row("W5 362S162-43 HT10 GYP ONLY 2S (STUDS BY OTHERS)", 50), { id: 'W6', sec: 'INTERIOR', code: 'W6 GYP20 HT10', desc: 'wood framing by others', qty: 40, unit: 'LF' }]);
  assert.deepStrictEqual(x.filter(l => l.grp === 'FRAMING').length, 0, 'never framing on a by-others row');
  assert.ok(!x.some(l => l.scope === 'wood'));
  assert.strictEqual(one(build([row("W5 362S162-43 HT10 GYP ONLY 2S (STUDS BY OTHERS)", 50), { id: 'W6', sec: 'INTERIOR', code: 'W6 GYP20 HT10', desc: 'wood framing by others', qty: 40, unit: 'LF' }], { boardStock: '4x12' }), l => l.part === 'GYP').qty, Math.ceil((50 * 20 + 40 * 20) * 1.05 / 48), 'office-picked stock: SF / 48');
  assert.strictEqual(one(x, l => l.part === 'GYP').qty, Math.ceil((50 * 2 + 40 * 2) / 4 * 1.05), 'default: 10\' walls stand-up on 10\' sheets');
  // the real wood alternate is untouched
  assert.ok(build([{ id: 'A2', sec: 'ALTERNATES', code: 'WB1 WOOD BLOCKING', qty: 60, unit: 'LF' }, row('WD1 2X6 NAILER', 30)]).every(l => l.scope === 'wood' && l.off));
});
t('GYP is gypsum in every spelling the fixtures use (GYP21, bare G20, /GX20\', 5/8 GYP 2S, GYP ONLY, GYPSUM, GWB, GYP CEILING)', () => {
  const k = (code, qty, unit, ex) => build([row(code, qty || 10, unit, ex)]).filter(l => l.kind === 'BOARD').map(l => l.part);
  for (const c of ['P1 362S162-43 HT10 GYP20', 'P1 G20 HT10', "W1 TYP A-3.5X10'/GX20'/FRM 5.5", "P2 362S162-43 10' 5/8 GYP 2S", "GYP ONLY 10' 5/8 2S (2X WOOD BY OTHERS)",
    "W3 GYPSUM BOARD 1S 12'", 'W4 5/8" GWB 2S 10\'', 'W5 DRYWALL 2 SIDES 9\'']) assert.deepStrictEqual(k(c), ['GYP'], c);
  assert.deepStrictEqual(k('GYP CEILING 5/8 ON MEZZ STRUCTURE', 426, 'SF'), ['GYP']);
  assert.strictEqual(one(build([row('GYP CEILING 5/8 ON MEZZ STRUCTURE', 480, 'SF')]), l => l.kind === 'BOARD').qty, Math.ceil(480 * 1.05 / 48), 'SF row: 1 layer');
  assert.deepStrictEqual(k("W6 362S162-43 10' 5/8 MR GYP 1S"), ['MR'], 'MR GYP is MR board, not gyp too');
  assert.deepStrictEqual(k('P1 362S162-43 HT11 GYP21 R13 FR8').length, 1, 'Tag Legend GYP21 read once (words never add a second gyp)');
});
t('anything the rules cannot read is passed through with a CHECK, never dropped; corner bead with no count is a qty-0 CHECK line kept off the PO', () => {
  const u = one(build([row('6" MTL STUD WALL 12\'', 40)]), l => l.kind === 'ITEM');
  assert.ok(u.flags.includes('CHECK: code not recognized, passed through as typed'));
  assert.ok(u.flags.some(f => /CHECK: studs named in the code but no stud part/.test(f)), 'says the studs were not read');
  assert.ok(build([row('X1 EXT SHEATHING', 40)]).some(l => l.flags.some(f => /CHECK: board named in the code but no board type/.test(f))));
  const fw = build(fx('matorder-firstwatch-rows.json'), { trackLen: 10 });
  const cb = one(fw, l => l.kind === 'CORNER BEAD');
  assert.strictEqual(cb.qty, 0); assert.ok(cb.flags.includes('CHECK: corner bead: no count in takeoff')); assert.deepStrictEqual(cb.src, ['rule']); assert.ok(!cb.off);
  assert.ok(!M.moSplit(fw).some(x => x.lines.some(l => l.kind === 'CORNER BEAD')), 'a qty-0 line never goes on a PO tab');
  const el = one(build(ER), l => l.kind === 'CORNER BEAD'); assert.strictEqual(el.qty, 0);
  const dl = one(build(fx('matorder-dalling-rows.json')), l => l.kind === 'CORNER BEAD'); assert.ok(dl.qty > 0, 'Dalling col wraps still give a count');
  assert.ok(!build([row('P1 362S162-43 HT10', 40)]).some(l => l.kind === 'CORNER BEAD'), 'no finished board, no corner bead line');
  assert.strictEqual(JSON.stringify(build(ER)), JSON.stringify(build(ER.slice().reverse())), 'Elko deterministic');
});

/* ---------- How board is hung (Ken's rules for gyp walls) ---------- */
t('hanging: stand-up when one 9\' / 10\' / 12\' sheet reaches; a 12\' wall stands up on 12\' sheets; 13\' and 14\' walls are laid down in 4\' courses of 12\' sheets', () => {
  const h = (w, o) => plain(M.moHang(w, o));
  const s12 = h({ lf: 40, h: 12 }); assert.strictEqual(s12.dir, 'standup'); assert.deepStrictEqual(s12.parts, [{ dir: 'standup', len: 12, raw: 10, qty: 10 }], '40 LF / 4\' wide = 10 sheets 4x12');
  assert.strictEqual(h({ lf: 40, h: 9 }).parts[0].len, 9); assert.strictEqual(h({ lf: 40, h: 9.5 }).parts[0].len, 10); assert.strictEqual(h({ lf: 40, h: 11 }).parts[0].len, 12);
  const l13 = h({ lf: 24, h: 13 }); assert.strictEqual(l13.dir, 'laydown'); assert.strictEqual(l13.courses, 3.5, '3 full courses + a 1\' strip (half a course)');
  assert.deepStrictEqual(l13.parts, [{ dir: 'laydown', len: 12, raw: 7, qty: 7 }], '3.5 courses x 24 LF / 12\' sheets');
  const l14 = h({ lf: 24, h: 14 }); assert.strictEqual(l14.dir, 'laydown'); assert.strictEqual(l14.courses, 3.5, '14\' = 3 courses + a 2\' strip (half)');
  assert.strictEqual(h({ lf: 24, h: 15 }).courses, 4, '15\' = 3 courses + a 3\' strip (full course: the offcut makes no other piece)');
  assert.strictEqual(h({ lf: 24, h: 16, sides: 2 }).courses, 8, 'both sides');
  assert.strictEqual(h({ lf: 24, h: 8 }).dir, 'laydown', '8\' and under: partial height, laid down');
  [s12, l13, l14].forEach(x => { assert.strictEqual(x.stated, false); assert(x.flags.some(f => /^CHECK: board direction from the default rule/.test(f))); });
  const ov = h({ lf: 24, h: 13, dir: 'standup' }); assert.strictEqual(ov.dir, 'standup'); assert.strictEqual(ov.parts[0].len, 14); assert(!ov.flags.some(f => /default rule/.test(f)), 'stated: no direction CHECK');
  assert.strictEqual(h({ lf: 40, h: 10, dir: 'laydown' }).courses, 2.5, 'override wins: a 10\' wall laid down = 2 courses + a 2\' strip');
});
t('hanging: openings 4\' or less are picture-framed; wider ones get laid-down sill and head strips; strip pairing (3\' + 1\' = one course, 2.5\' = a full course, two 2\' strips = one sheet)', () => {
  const h = w => plain(M.moHang(w));
  const narrow = h({ lf: 20, h: 10, openings: [{ w: 3, sill: 3, head: 2 }] });
  assert.deepStrictEqual(narrow.parts, [{ dir: 'standup', len: 10, raw: 5, qty: 5 }], 'window 3\' wide: board stands straight through (routed out), nothing taken off');
  const wide = h({ lf: 20, h: 10, openings: [{ w: 6, sill: 3, head: 2 }] });
  assert.deepStrictEqual(wide.parts, [{ dir: 'standup', len: 10, raw: 3.5, qty: 4 }, { dir: 'laydown', len: 12, raw: 0.75, qty: 1 }],
    'window 6\' wide: stand-ups stop at it (14 LF / 4), 3\' sill = full course + 2\' head = half course, 1.5 x 6\' / 12\' sheets');
  assert.strictEqual(M.moCourses([3, 1]), 1, 'pony 3\' + header 1\' of one opening: one 4\' course');
  assert.deepStrictEqual(h({ lf: 4, pieces: [3, 1] }).parts, [{ dir: 'laydown', len: 12, raw: 1 / 3, qty: 1 }], '= one sheet');
  assert.strictEqual(M.moCourses([2.5]), 1, 'a 2.5\' strip takes a full course');
  assert.deepStrictEqual(h({ lf: 12, pieces: [2.5] }).parts[0].qty, 1);
  assert.strictEqual(M.moCourses([2, 2]), 1, 'two 2\' strips out of one sheet'); assert.strictEqual(h({ lf: 12, pieces: [2, 2] }).parts[0].qty, 1);
  assert.strictEqual(M.moCourses([2]), 0.5); assert.strictEqual(M.moCourses([3, 2]), 1.5, '3\' + 2\' = 5\' > 4\': a full course and a half');
  assert.strictEqual(h({ lf: 12, h: 3 }).dir, 'laydown', 'a 3\' pony wall is laid down');
});
t('hanging in moBuild: one gyp line per direction and sheet length, the override (settings.hangOverride, kept per job) wins, words in the code state it, the office\'s one stock turns it off', () => {
  const R = [row('W12 362S162-43 HT12 GYP12', 40), row('W13 362S162-43 HT13 GYP13', 24), row('W14 362S162-43 HT14 GYP14', 24)];
  const G = build(R, { boardWaste: 0 });
  const su = one(G, l => l.part === 'GYP' && l.calc.hang && l.calc.hang.dir === 'standup'), ld = one(G, l => l.part === 'GYP' && l.calc.hang && l.calc.hang.dir === 'laydown');
  assert.strictEqual(su.qty, 10); assert.strictEqual(su.len, 12); assert.strictEqual(su.desc, '5/8" DRYWALL 4x12'); assert.strictEqual(su.id, 'BOARD|GYP|12|1||', 'stand-up lines keep their id');
  assert.strictEqual(ld.qty, 14, '13\' and 14\' walls: 3.5 courses x 24 LF / 12 each'); assert.strictEqual(ld.desc, '5/8" DRYWALL (LAID DOWN) 4x12');
  assert.deepStrictEqual(ld.calc.hang, { dir: 'laydown', keys: ['HANG:W13', 'HANG:W14'] }, 'the keys the screens set to override each wall');
  assert(isCheck(su) && su.flags.some(f => /default rule/.test(f)));
  const O = build(R, { boardWaste: 0, hangOverride: { 'HANG:W13': 'standup' } });
  assert.deepStrictEqual(O.filter(l => l.part === 'GYP').map(l => [l.len, l.calc.hang.dir, l.qty]).sort(), [[12, 'laydown', 7], [12, 'standup', 10], [14, 'standup', 6]].sort(), 'override wins (13\' wall stood up on 14\' sheets)');
  const W = build([row('W13 362S162-43 HT13 GYP13 STAND UP', 24)], { boardWaste: 0 }); const w = one(W, l => l.part === 'GYP');
  assert.strictEqual(w.calc.hang.dir, 'standup'); assert(!w.flags.some(f => /default rule/.test(f)), 'stated in the code: no direction CHECK');
  assert.strictEqual(one(build([row("E9 600S162-43 20' EXT WALL - 5/8 GYP 1S LAID DOWN", 30)]), l => l.part === 'GYP').calc.hang.dir, 'laydown');
  const F = build(R, { boardStock: '4x12', boardWaste: 0 }); const f = one(F, l => l.part === 'GYP');
  assert.strictEqual(f.qty, Math.ceil((40 * 12 + 24 * 13 + 24 * 14) / 48)); assert(!f.calc.hang, 'one stock picked by the office: flat SF / stock math');
  const V = M.moHangRows(R.concat([row('P9 362S162-43 HT10', 10), row('CLG1 GYP1', 100, 'SF')]), { hangOverride: { 'HANG:W13': 'standup' } });
  assert.deepStrictEqual(V.map(x => [x.key, x.dir, x.stated, x.override]), [['HANG:W12', 'standup', false, null], ['HANG:W13', 'standup', true, 'standup'], ['HANG:W14', 'laydown', false, null]], 'per-wall view for the screens (gyp walls only)');
  assert.strictEqual(M.moHangKey({ id: 'it4@12', code: 'X' }), 'HANG:it4@12');
  assert.strictEqual(JSON.stringify(build(R)), JSON.stringify(build(R.slice().reverse())), 'deterministic');
});

t('hanging: 8\' walls are laid down with 12\' sheets; with each wall\'s length known, small rooms (walls under 8\' long) stand up and 8\'-12\' walls take one sheet a course; without lengths, a CHECK', () => {
  const h = w => plain(M.moHang(w));
  const d8 = h({ lf: 24, h: 8 }); assert.strictEqual(d8.dir, 'laydown'); assert.deepStrictEqual(d8.parts, [{ dir: 'laydown', len: 12, raw: 4, qty: 4 }], '2 courses x 24 LF / 12\' sheets');
  assert(d8.flags.includes('CHECK: small rooms under 8 ft long may be stood up: set those walls to stand-up (the row total does not give each wall\'s length)'), 'row total only: nothing guessed, flagged');
  const r = h({ lf: 36, h: 8, runs: [6, 10, 20] });
  assert.deepStrictEqual(r.parts.map(x => [x.dir, x.len, Math.round(x.raw * 1000) / 1000]), [['standup', 8, 1.5], ['laydown', 12, 5.333]], '6\' wall stood up (1.5 sheets of 8\'), 10\' wall 2 courses x 1 sheet, 20\' wall 2 x 20 / 12');
  assert(!r.flags.some(f => /small rooms/.test(f)), 'lengths known: no small-room CHECK');
  assert.deepStrictEqual(h({ lf: 36, h: 8, runs: [6, 10, 20], dir: 'standup' }).parts, [{ dir: 'standup', len: 8, raw: 9, qty: 9 }], 'the per-wall override still wins');
  assert.strictEqual(h({ lf: 12, h: 3, runs: [6] }).parts[0].dir, 'laydown', 'a 3\' pony wall is never stood up');
  assert.strictEqual(h({ lf: 40, h: 10, runs: [6] }).parts[0].dir, 'standup', 'walls over 8\' are unchanged');
  const G = build([row('W8 362S162-43 HT8 GYP8', 30, 'LF', { runs: [6, 24] })], { boardWaste: 0 });
  assert.deepStrictEqual(G.filter(l => l.part === 'GYP').map(l => [l.len, l.calc.hang.dir, l.qty]).sort(), [[12, 'laydown', 4], [8, 'standup', 2]].sort(), 'row runs (from the marks) are used by moBuild');
});
t('board lengths consolidated: a small minority length is ordered at the dominant length (noted, extra SF shown, override un-folds); never across board types; studs untouched', () => {
  const base = [row('W1 362S162-43 HT12 GYP12', 160), row('W2 362S162-43 HT8 GYP8', 8)];
  const o = { boardWaste: 0, hangOverride: { 'HANG:W2': 'standup' } };
  const G = build(base, o), g = G.filter(l => l.part === 'GYP');
  assert.strictEqual(g.length, 1); assert.strictEqual(g[0].len, 12); assert.strictEqual(g[0].qty, 42, '40 x 12\' + 2 x 8\' -> 42 x 12\'');
  assert.deepStrictEqual(g[0].calc.folded, [{ key: 'FOLD:GYP@8', len: 8, qty: 2, extra_sf: 32, dir: 'standup' }]);
  assert(g[0].flags.includes('8\' x 2 folded into 12\' (+32 SF); to order them apart set foldOverride["FOLD:GYP@8"] = false'), 'noted, not silent');
  assert(!g[0].flags.some(f => /^CHECK:.*folded/.test(f)), 'the fold note is not a CHECK');
  assert.deepStrictEqual(g[0].src, ['W1', 'W2']); assert.deepStrictEqual(g[0].calc.hang.keys, ['HANG:W1', 'HANG:W2']);
  const U = build(base, Object.assign({ foldOverride: { 'FOLD:GYP@8': false } }, o)).filter(l => l.part === 'GYP');
  assert.deepStrictEqual(U.map(l => [l.len, l.qty]).sort(), [[12, 40], [8, 2]].sort(), 'override un-folds');
  assert.strictEqual(build(base, Object.assign({ boardConsolidate: false }, o)).filter(l => l.part === 'GYP').length, 2, 'boardConsolidate: false');
  // Ken's cases: n12 sheets of 12' (n12 x 4 LF of 12' wall) with n8 sheets of 8' (n8 x 4 LF of 8' wall, stood up)
  const fold = (n12, n8) => build([row('W1 362S162-43 HT12 GYP12', n12 * 4), row('W2 362S162-43 HT8 GYP8', n8 * 4)], { boardWaste: 0, hangOverride: { 'HANG:W2': 'standup' } })
    .filter(l => l.part === 'GYP').map(l => [l.len, l.qty]).sort((a, b) => b[0] - a[0]);
  assert.deepStrictEqual(fold(6, 6), [[12, 6], [8, 6]], '6 x 12\' + 6 x 8\' stays separate');
  assert.deepStrictEqual(fold(112, 6), [[12, 118]], '6 x 8\' with 112 x 12\' folds');
  assert.deepStrictEqual(fold(40, 2), [[12, 42]], '2 x 8\' with 40 x 12\' folds');
  assert.deepStrictEqual(fold(20, 15), [[12, 20], [8, 15]], '15 x 8\' with 20 x 12\' stays');
  assert.deepStrictEqual(fold(80, 8), [[12, 88]], '8 x 8\' with 80 x 12\' folds (exactly 10%)');
  assert.deepStrictEqual(fold(80, 9), [[12, 80], [8, 9]], 'just over 10% stays');
  assert.deepStrictEqual(fold(19, 1), [[12, 19], [8, 1]], 'small orders (main length under 20 sheets) never fold');
  assert.deepStrictEqual(build([row('W1 362S162-43 HT12 GYP12', 160), row('W2 362S162-43 HT8 GYP8', 32)], { boardWaste: 0, hangOverride: { 'HANG:W2': 'standup' }, boardFoldPct: 25 }).filter(l => l.part === 'GYP').map(l => l.qty), [48], 'boardFoldPct setting');
  const T = build([row('W1 362S162-43 HT12 GYP12', 160), row('W3 362S162-43 HT8 MR8', 8)], { boardWaste: 0, lenOverride: { 'BOARD:MR': 8 } });
  assert.deepStrictEqual(T.filter(l => l.kind === 'BOARD').map(l => [l.part, l.len, l.qty]).sort(), [['GYP', 12, 40], ['MR', 8, 2]].sort(), 'different board types never merge');
  assert(!T.some(l => l.calc.folded));
  const S = build([row('S1 362S162-43 HT12', 400), row('S2 362S162-43 HT8', 8)]);
  assert.strictEqual(S.filter(l => l.kind === 'STUD').length, 2, 'studs keep their own lengths (the stick rule)');
});

/* ---------- SQL (docs only, never run here) ---------- */
t('docs/material-orders.sql: office-only RLS, no delete policy, connector drafts only, 35 lines max; not run by any check', () => {
  const sql = fs.readFileSync(path.join(root, 'docs', 'material-orders.sql'), 'utf8'), code = sql.replace(/--.*$/gm, '');
  assert.ok(/create table if not exists public\.material_orders/.test(code));
  assert.ok(/alter table public\.material_orders enable row level security/.test(code));
  assert.ok(!/for delete[\s\S]{0,40}using \(public\.mo_is_office/.test(code) && !/as permissive[\s\S]{0,30}for delete/.test(code), 'no permissive delete policy');
  assert.ok(/"material orders office read"[\s\S]*?for select using \(public\.mo_is_office\(\)\)/.test(code));
  assert.ok(/connector_guard_mo_insert[\s\S]*?as restrictive for insert[\s\S]*?status = 'draft'/.test(code), 'connector may only insert drafts');
  assert.ok(/connector_guard_mo_update[\s\S]*?as restrictive for update[\s\S]*?using \(not public\.is_connector_session\(\) or status = 'draft'\)[\s\S]*?with check \(not public\.is_connector_session\(\) or status = 'draft'\)/.test(code), 'connector may only edit drafts and keep them drafts');
  assert.ok(/connector_guard_no_delete on public\.material_orders as restrictive for delete/.test(code));
  assert.ok(/jsonb_array_length\(lines\) <= 35/.test(code));
  assert.ok(!/drop table/i.test(code), 'no drop table outside comments');
  const wf = fs.readFileSync(path.join(root, '.github', 'workflows', 'check.yml'), 'utf8');
  assert.ok(/node \.github\/scripts\/run-tests\.js/.test(wf) && !/^\s*\/\/\s*ci:\s*skip\b/m.test(fs.readFileSync(__filename, 'utf8').split('\n').slice(0, 5).join('\n')), 'registered in check.yml (run-tests.js runs every *-test.js)'); assert.ok(!/material-orders\.sql/.test(wf), 'the SQL is never run by CI');
});

console.log(n + ' material order tests passed');

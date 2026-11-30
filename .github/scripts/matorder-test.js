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
t('board: SF = LF x n (or SF x n), + 5% waste, / stock SF, one line per board type; ply SF / 32', () => {
  const G = build([row('P1 362S162-43 HT10 GYP20', 100), row('P2 362S162-43 HT10 GYP10 MR10', 50), row('XS1 DG32 HT16', 77), row('CLG1 GYP1', 400, 'SF')]);
  const g = one(G, l => l.part === 'GYP'); assert.strictEqual(g.qty, Math.ceil((2000 + 500 + 400) * 1.05 / 48)); assert.strictEqual(g.desc, '5/8" DRYWALL 4x12'); assert.strictEqual(g.len, 12);
  assert.strictEqual(one(G, l => l.part === 'MR').qty, 11); assert.strictEqual(one(G, l => l.part === 'DG').item, '5/8" DENSGLASS SHEATHING');
  assert.strictEqual(one(build([row('P1 GYP20 HT10', 100)], { boardStock: '4x8' }), l => l.kind === 'BOARD').qty, 66, '2,100 / 32');
  assert.strictEqual(one(build([row('P1 GYP20 HT10', 100)], { boardWaste: 0 }), l => l.kind === 'BOARD').qty, 42);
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
  assert.strictEqual(one(G, l => l.part === 'GYP').item, '5/8" DRYWALL');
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
  assert.ok(!one(G, l => l.part === 'GYP').flags.some(f => /gauge|FRT/.test(f)), 'stud / ply flags stay on their own lines');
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
  [/^5\/8" TYPE X GYP 4x12 12'$/, () => one(build(DR.filter(r => /^(P1|P2|P3|L1)$/.test(r.id))), l => l.part === 'GYP').qty],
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
  assert.ok(/node \.github\/scripts\/matorder-test\.js/.test(wf), 'registered in check.yml'); assert.ok(!/material-orders\.sql/.test(wf), 'the SQL is never run by CI');
});

console.log(n + ' material order tests passed');

// Change orders (Ken, Dec 10): a CO = its own pay app line + its own takeoff items + their progress.
// CO numbers from pay app line names, the CO list + pay app line it makes, Excel loads not duplicating or dropping an app-added CO line,
// base vs CO takeoff split (CO work never in the base %; "Out per CO" work counts as done once that CO is approved), and the CO's own % weighted by the base labor lines.
// Generic example codes and amounts only (public repo: no job data).
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const lines = html.split('\n');
const grab = name => { const re = new RegExp('^(async )?function ' + name + '\\(|^const ' + name + '='); const i = lines.findIndex(l => re.test(l)); if (i < 0) throw new Error(name);
  let j = i + 1; if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++; return lines.slice(i, j).join('\n'); };
const names = ['num', 'r2', 'clamp', 'tkArcGeo', 'tkArcPx', 'tkAreaPx', 'tkFtIn', 'TP_KINDS', 'tpBase', 'tpSegs', 'tpAt', 'tpUnion', 'tpZr', 'tpFrac', 'tpKey', 'tpPieceQty',
  'tpItemStages', 'tpGypClg', 'TP_CLG_FR', 'tpClgFr', 'TP_KNOWN', 'tpPert', 'TP_FR_ST', 'tpRate', 'tpTotals', 'tpStagePcts', 'BILL_MAT', 'PCT_SKIP', 'pctGroupName', 'TP_LINE_ST', 'tpLineStages',
  'billIsCO', 'coNoOf', 'CO_ST', 'coClean', 'coAll', 'tpNoOut', 'tpCoBases', 'tpCoW', 'tpCoPct', 'billKey', 'billPcts', 'coBilled', 'coMerge', 'payAppBilling', 'billMonth'];
const ctx = { vl: e => e }; vm.createContext(ctx);
vm.runInContext(names.map(grab).join('\n') + '\n;this.X={' + names.join(',') + '}', ctx);
const X = ctx.X;
let n = 0; const ok = m => { n++; console.log('ok - ' + m); };

// CO # from pay app line names (GC pay apps write them many ways); trade words never read as a CO
[['C.O.#1 Exterior gypsum', '1'], ['CO # 2 - Added soffit', '2'], ['Change Order 3', '3'], ['C.O. 004 Corridor', '4'], ['CO#12', '12']].forEach(([s, w]) => assert.strictEqual(X.coNoOf(s), w, s));
['Corridor framing labor', 'Common area hanging', 'Hanging labor', 'COLUMN WRAPS'].forEach(s => assert.strictEqual(X.coNoOf(s), null, s));
ok('CO # read from C.O.#1 / CO # 2 / Change Order 3 / C.O. 004; Corridor / Common / Column are not COs');

// CO lines get no trade stages (Dec 9 bug: "C.O.#1 Exterior gypsum" picked up hanging's helpers)
assert.strictEqual(X.tpLineStages('C.O.#1 Exterior gypsum'), null);
assert.deepStrictEqual([...X.tpLineStages('Hanging labor')], ['board']);
ok('a CO line has no base-trade stages');

// the CO list: saved records + CO lines loaded from the GC pay app (approved, no record)
const all = X.coAll([{ no: '2', d: 'Soffit', amt: 4250, st: 'pending' }], [{ n: 'Framing labor', v: 10000 }, { n: 'C.O.#1 Exterior gypsum', v: -1500 }]);
assert.deepStrictEqual(JSON.parse(JSON.stringify(all.map(c => [c.no, c.st, c.d]))), [['1', 'approved', 'Exterior gypsum'], ['2', 'pending', 'Soffit']]);
ok('CO list = saved COs + pay app CO lines, by number');

// saving a CO: approved with an amount adds its pay app line; editing it re-prices the app line; pending again takes it off (nothing billed yet)
const L0 = { billing: { lines: [{ n: 'Framing labor', v: 10000 }], history: [{ period: '2026-11', pcts: [50], names: ['Framing labor'] }] } };
let m = X.coMerge(L0, { no: '2', d: 'Soffit', amt: 4250, st: 'approved' }, 't1', 'me');
assert.deepStrictEqual(JSON.parse(JSON.stringify(m.bill.lines.map(l => [l.n, l.v, !!l.a]))), [['Framing labor', 10000, false], ['C.O.#2 Soffit', 4250, true]]);
assert.strictEqual(L0.billing.lines.length, 1, 'the saved billing is not changed in place');
m = X.coMerge({ cos: m.cos, billing: m.bill }, { no: '2', d: 'Soffit', amt: 5000, st: 'approved' }, 't2', 'me');
assert.deepStrictEqual([...m.bill.lines.map(l => l.v)], [10000, 5000]); assert.strictEqual(m.cos.length, 1);
const m2 = X.coMerge({ cos: m.cos, billing: m.bill }, { no: '2', st: 'pending' }, 't3', 'me');
assert.strictEqual(m2.bill.lines.length, 1, 'not approved any more and never billed: its line comes off');
const billed = { cos: m.cos, billing: Object.assign({}, m.bill, { history: [{ period: '2026-12', pcts: [60, 40], names: m.bill.lines.map(l => l.n) }] }) };
assert.strictEqual(X.coMerge(billed, { no: '2', st: 'pending' }, 't4', 'me').bill.lines.length, 2, 'a line already billed stays');
const xl = { billing: { lines: [{ n: 'CO # 1 - Exterior gypsum', v: -1500 }], history: [] } };
assert.deepStrictEqual(JSON.parse(JSON.stringify(X.coMerge(xl, { no: '1', d: 'Ext gyp', amt: -1600, st: 'approved' }, 't', 'me').bill.lines)), [{ n: 'CO # 1 - Exterior gypsum', v: -1500 }], 'a GC pay app line is never changed by the app');
ok('approved CO = its own pay app line; re-priced, taken off only if never billed; GC pay app lines left alone');

// Load pay app (.xlsx): an app-added CO line stays until the workbook has its own C.O. # line (no duplicate, nothing dropped); history follows by CO #
const old = { lines: [{ n: 'Framing labor', v: 10000 }, { n: 'C.O.#2 Soffit', v: 5000, a: 1 }], history: [{ period: '2026-11', pcts: [50, 20], names: ['Framing labor', 'C.O.#2 Soffit'] }] };
let b = X.payAppBilling(old, { lines: [{ n: 'Framing labor', v: 10000, pct: 70 }], period: '2026-12', source: 'Pay App 2' }, 'me', 'now');
assert.deepStrictEqual([...b.lines.map(l => l.n)], ['Framing labor', 'C.O.#2 Soffit']);
assert.deepStrictEqual([...b.history.find(h => h.period === '2026-12').pcts], [70, 20], 'kept CO line carries its last %');
b = X.payAppBilling(old, { lines: [{ n: 'Framing labor', v: 10000, pct: 70 }, { n: 'CO # 2 - Added soffit', v: 5000, pct: 40 }], period: '2026-12', source: 'Pay App 2' }, 'me', 'now');
assert.deepStrictEqual([...b.lines.map(l => l.n)], ['Framing labor', 'CO # 2 - Added soffit'], 'the workbook line takes its place, no duplicate');
assert.deepStrictEqual([...b.history.find(h => h.period === '2026-11').pcts], [50, 20], 'November % follows the CO # to the renamed line');
ok('pay app load keeps an app CO line until the GC adds it, matched by CO #, with its %s');

// takeoff split: CO work only on its own line; "Out per CO" work = done on the base lines once that CO is approved
const sh = (id, item, y) => ({ id, item, sheet: 'a', k: 'line', p: [.1, y, .2, y] });
const B = X.tpBase({ items: [{ id: 'p', n: 1, code: 'P1 362S162-43 HT10 GYP20', unit: 'LF', h: 10 }, { id: 'c', n: 2, code: 'S1 362S162-43 HT10 GYP20', unit: 'LF', h: 10, co: '2' },
  { id: 'o', n: 3, code: 'P2 362S162-43 HT10 GYP20', unit: 'LF', h: 10, out: '1' }],
  shapes: [sh('s1', 'p', .1), sh('s2', 'c', .3), sh('s3', 'o', .5)], scales: { a: { fpp: .1 } }, cos: [{ no: '2', d: 'Soffit', st: 'pending' }] });
assert.deepStrictEqual([...X.tpNoOut(B).items.map(i => i.id)], ['p', 'c'], 'out-per-CO work is off the progress sheets');
const sheets = { a: { w: 1000, h: 1000 } }, st = [{ k: 'framing' }, { k: 'board' }];
const row = (shape, stage) => ({ shape, stage, seg: 0, a: 0, b: 1 });
const rows = [row('s2', 'framing')];
let sp = X.tpCoBases(B, () => false);
assert.strictEqual(X.tpStagePcts(X.tpTotals(sp.base, rows, sheets, st)).framing.pct, 0, 'CO framing does not move the base %');
assert.strictEqual(X.tpStagePcts(X.tpTotals(sp.co['2'], rows, sheets, st)).framing.pct, 100, 'it moves the CO % only');
sp = X.tpCoBases(B, n => n === '1');
assert.strictEqual(X.tpStagePcts(X.tpTotals(sp.base, [], sheets, st)).framing.pct, 50, 'approved CO 1 took P2 out: counted done on the base line');
ok('CO items count only on their CO line; out-per-CO work counts done on the base lines once approved');

// a CO's % = its stages weighted by the base contract labor lines ($ per stage); no base line for a stage = average weight
const w = X.tpCoW([{ n: 'Framing labor', v: 30000 }, { n: 'Hanging labor', v: 10000 }, { n: 'Framing material', v: 99999 }, { n: 'C.O.#2 Soffit', v: 5000 }]);
assert.deepStrictEqual(JSON.parse(JSON.stringify(w)), { framing: 30000, board: 10000 });
let x = X.tpCoPct({ framing: { pct: 100, total: 10 }, board: { pct: 0, total: 10 } }, w);
assert.strictEqual(x.pct, 75, 'framing 3x hanging: 100% framed, 0% hung = 75%');
x = X.tpCoPct({ framing: { pct: 100, total: 10 }, board: { pct: 0, total: 10 } }, {});
assert.strictEqual(x.pct, 50); assert.ok(x.even, 'no base lines: stages split evenly');
ok('CO % weighted by the base labor lines, even split when there are none');

// 📝 Change order on a pin: office only (billTabOk), never on a new or read-only pin; field users flag extra work with the existing "Extra work" pin kind (no $)
const pd = grab('pinDialog');
assert.ok(/!isNew&&!ro&&typeof billTabOk==='function'&&billTabOk\(\)&&pin\.kind!=='prev'\?'<button type="button" class="btn" data-copin>/.test(pd), 'pin box: office-only Change order button');
assert.ok(/data-copin\]',m\);if\(cpb\)cpb\.onclick=\(\)=>\{m\.close\(\);coFromPin\(pin\)\}/.test(pd));
assert.ok(/\{k:'extra',n:'Extra work'/.test(html), 'Extra work pin kind still there for the field');
ok('pin box: 📝 Change order for the office; field keeps the Extra work pin');

console.log('co-test: ' + n + ' ok');

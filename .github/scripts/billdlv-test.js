// Tests for Billing "% delivered" (office): delivered qty per PO line (Materials tab) × the bid sheet MASTER QUOTES unit price,
// per job cost material code, ÷ Est. Cost. Unmatched items are listed as not priced, the PM's % is never filled in,
// and the crew-sync labor sync reads MASTER QUOTES into labor.cost_dollars.mq (keeping the last good read).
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
const names = ['num', 'clamp', 'esc', 'money', 'f0', 'isAdminRole', 'canEditLaborRate', 'LABOR_CODES', 'codeHrs', 'weekEnd', 'LABOR_SHOW_TC', 'laborCalc',
  'PCT_SKIP', 'pctGroupName', 'pctCode', 'HRS_CODES', 'lineCode', 'hoursByCode', 'BILL_MAT', 'billHoursPct', 'billMonth', 'billAdd', 'billSel', 'billMonthText',
  'r2', 'laborCut', 'billCut', 'billHoursByCode', 'billHrsNote', 'billKey', 'billPcts', 'billCtx', 'billDraft', 'BILL_VIEW_K', 'billView', 'billToggleHtml', 'billingCard',
  'tpBillOk', 'billHrsOff', 'MAT_CODES', 'matLineCode', 'billCostPct', 'billMat', 'billMatTab', 'billCostNote', 'billCostCell',
  'MAT_UNITS', 'matUnit', 'mqThk', 'mqKind', 'mqName', 'mqConsumable', 'mqLineCode', 'mqQty', 'mqPrice', 'billDlvPct', 'billDlvNote', 'billDlvCell', 'billMq'];
const S = { loaded: {}, role: 'admin' };
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { S, Math, Date, String, Number, Set, Object, Array, RegExp, isFinite, parseFloat, who: id => 'U', fmtWhen: v => String(v), lsGet: () => null, vl: en => en });
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

t('same item on a PO and on MASTER QUOTES: metal parts (VS = S), flat strap, hat, batts, board kinds and thickness', () => {
  const k = T.mqKind;
  assert.strictEqual(k('250S125-18 STUD 2-1/2" 25GA 18\''), k('250VS125-18'));
  assert.strictEqual(k('250T125-18 TRACK 20\''), k('250VT125-18'));
  assert.strictEqual(k('362CST250-43'), 'P:362CST250-43');
  assert.notStrictEqual(k('362S162-43 STUD'), k('362S162-33'));
  assert.strictEqual(k('2" FLAT STRAP FS200-33 COIL'), k('FS200-33'));
  assert.strictEqual(k('7/8" HAT CHANNEL 20GA 12\''), k('7/8 Hat-20G'));
  assert.strictEqual(k('R-13 UNFACED 3-1/2"x15"'), k('R-13'));
  assert.notStrictEqual(k('R-19 UNFACED'), k('R-13'));
  assert.strictEqual(k('5/8" TYPE X GYP 4x12'), k('5/8" DRYWALL'));
  assert.notStrictEqual(k('1/2" GYP 4x12'), k('5/8" DRYWALL'), 'thickness must agree');
  assert.strictEqual(k('5/8" DENSGLASS 4x8'), k('5/8" DENSGLASS SHEATHING'));
  assert.strictEqual(k('3/4" FRT T&G PLY 4x8'), k('3/4PLY'));
  assert.strictEqual(k('#6x1-1/4" BUGLE DRILL PT'), null, 'screws: no quote kind');
});
t('PO line code from COST CODE, else from its words', () => {
  assert.strictEqual(T.mqLineCode({ code: '121', item: 'stud' }), '121');
  assert.strictEqual(T.mqLineCode({ item: '362S162-43 STUD' }), '111');
  assert.strictEqual(T.mqLineCode({ item: 'R-19 UNFACED' }), '161');
  assert.strictEqual(T.mqLineCode({ item: 'PAPER TAPE 500\'' }), '131');
  assert.strictEqual(T.mqLineCode({ item: '5/8 GYP 4x12' }), '121');
  assert.strictEqual(T.mqLineCode({ code: '111', item: 'SIMPSON HOLD-DOWN KIT' }), '141', 'hardware is Misc whatever the PO code');
  assert.strictEqual(T.mqLineCode({ code: '111', item: 'STIFFCLIP AL' }), '141');
  assert.strictEqual(T.mqLineCode({ code: '111', item: 'L2x2x16GA ANGLE 10\'' }), '141');
  assert.strictEqual(T.mqLineCode({ code: '121', item: 'METAL CORNER BEAD 10\'' }), '131', 'bead is Finishing');
  assert.strictEqual(T.mqLineCode({ code: '121', item: '#6x1-1/4" BUGLE DRILL PT' }), '121', 'screws keep their code');
});
t('an item not on MASTER QUOTES takes the Current Avg Prices price (Simpson model, clips, exact name)', () => {
  const avg = [{ n: 'Simpson S/HDU4', u: 'EA', p: 30 }, { n: 'STIFFCLIP AL', u: 'EA', p: 2.5 }, { n: '362S162-43', u: 'LF', p: 9 }];
  const P = J(T.mqPrice([{ id: 'a', item: 'SIMPSON HDU4 HOLD DOWN', unit: 'EA', got: 2 }, { id: 'b', item: 'STIFFCLIP AL', unit: 'EA', got: 10 },
    { id: 'c', item: '362S162-43 STUD 10\'', unit: 'PCS', got: 1 }, { id: 'd', item: 'SIMPSON RCKW3', unit: 'EA', got: 1 }], [{ n: '362S162-43', u: 'LF', p: 2 }], avg));
  assert.deepStrictEqual(P.map(x => [x.code, x.dol, x.avg]), [['141', 60, true], ['141', 25, true], ['111', 20, false], ['141', 0, false]], 'MASTER QUOTES wins when it has the item');
  assert.strictEqual(P[3].price, null);
});
t('delivered qty in the quote unit: pieces × length = LF, sheets × 4x12 = SF, same unit as is, else none', () => {
  assert.strictEqual(T.mqQty({ item: '362S162-43 STUD 10\'', unit: '' }, 16, 'LF'), 160);
  assert.strictEqual(T.mqQty({ item: 'TRACK 10\' 6"', unit: 'PCS' }, 2, 'LF'), 21);
  assert.strictEqual(T.mqQty({ item: 'FLAT STRAP', unit: 'LF' }, 100, 'LF'), 100);
  assert.strictEqual(T.mqQty({ item: '5/8" TYPE X GYP 4x12 12\'', unit: 'SHT' }, 10, 'SF'), 480);
  assert.strictEqual(T.mqQty({ item: 'R-13 UNFACED 3-1/2"x15"', unit: 'SF' }, 950, 'SF'), 950);
  assert.strictEqual(T.mqQty({ item: 'R-13 UNFACED', unit: 'BAG' }, 9, 'SF'), null, 'bags: can\'t tell SF');
  assert.strictEqual(T.mqQty({ item: 'STUD', unit: 'PCS' }, 5, 'LF'), null, 'no length');
  assert.strictEqual(T.mqQty({ item: 'HOLD DOWN', unit: 'EA' }, 5, 'EA'), 5);
});
const Q = [{ n: '362S162-43', u: 'LF', p: 2 }, { n: '362T125-43', u: 'LF', p: 1 }, { n: '5/8" DRYWALL', u: 'SF', p: 0.5 }, { n: 'R-13', u: 'SF', p: 0.4 }];
const PO = [
  { id: 'a', item: '362S162-43 STUD 10\'', unit: 'PCS', code: '111', qty: 100, got: 50 },
  { id: 'b', item: '362T125-43 TRACK 10\'', unit: 'PCS', code: '111', qty: 20, got: 20 },
  { id: 'c', item: '1000S162-43 HDR', unit: 'EA', code: '111', qty: 10, got: 4 },
  { id: 'd', item: '5/8" TYPE X GYP 4x12', unit: 'SHT', code: '121', qty: 100, got: 25 },
  { id: 'e', item: 'R-13 UNFACED', unit: 'SF', code: '161', qty: 500, got: 0 }];
const M = { '111': { est: 4000, act: 0 }, '121': { est: 1200, act: 0 }, '161': { est: 200, act: 0 } };
t('% delivered = delivered $ (cost-weighted, not piece count) ÷ Est. Cost; items with no quote are listed, not counted', () => {
  const P = J(T.mqPrice(PO, Q));
  assert.strictEqual(P.length, 4, 'only lines with something delivered');
  const L = [{ n: 'Framing Material' }, { n: 'Drywall Material' }, { n: 'Insulation Material' }, { n: 'Framing Labor' }];
  const f = J(T.billDlvPct(L[0], M, L, P));
  assert.strictEqual(f.dol, 50 * 10 * 2 + 20 * 10 * 1); assert.strictEqual(f.pct, 30);
  assert.deepStrictEqual(f.miss, ['1000S162-43 HDR']);
  const d = J(T.billDlvPct(L[1], M, L, P)); assert.strictEqual(d.dol, 25 * 48 * 0.5); assert.strictEqual(d.pct, 50);
  assert.strictEqual(J(T.billDlvPct(L[2], M, L, P)).pct, 0, 'nothing delivered yet');
  assert.strictEqual(T.billDlvPct(L[3], M, L, P), null, 'labor: none');
  assert.strictEqual(T.billDlvPct(L[0], M, L, null), null, 'no deliveries read');
  const over = J(T.billDlvPct(L[1], { '121': { est: 100 } }, L, P)); assert.strictEqual(over.pct, 100); assert.ok(over.over);
  assert.ok(T.billDlvCell({ dlv: f }).includes('1 delivered item not priced'));
});
t('screws, tape, mud, bead never count (not $, not "not priced"); "don\'t count" lines drop out; Finishing line gets no %', () => {
  ['1 BX #6x1-1/4" BUGLE DRILL PT (8M)', '#12-24x2-1/2" WING TEK', 'PAPER TAPE 500\'', 'METAL CORNER BEAD 10\'', 'ALL PURPOSE MUD', 'PLUS 3 JOINT COMPOUND', 'FRAMING SCREWS'].forEach(x => assert.ok(T.mqConsumable(x), x));
  ['362S162-43 STUD', 'SIMPSON TITEN HD', '5/8" TYPE X GYP 4x12', 'R-13 UNFACED'].forEach(x => assert.ok(!T.mqConsumable(x), x));
  const P = J(T.mqPrice([{ id: 'a', item: '362S162-43 STUD 10\'', unit: 'PCS', got: 5 }, { id: 'b', item: '#6x1-1/4" BUGLE DRILL PT', unit: 'BX', got: 1 },
    { id: 'c', item: '1000S162-43 HDR 14\'', unit: '', got: 1, nodlv: true }, { id: 'd', item: 'PAPER TAPE', unit: 'ROLL', got: 3 }], [{ n: '362S162-43', u: 'LF', p: 2 }]));
  assert.deepStrictEqual(P.map(x => x.id), ['a']);
  const L = [{ n: 'Framing Material' }, { n: 'Finishing Material' }];
  assert.deepStrictEqual(J(T.billDlvPct(L[0], { '111': { est: 1000 } }, L, P)).miss, []);
  assert.strictEqual(T.billDlvPct(L[1], { '131': { est: 1000 } }, L, P), null, 'Finishing: –');
  assert.ok(/name="nodlv"/.test(html) && html.includes("(isAdminRole()?'<label class=\"mshort\" style=\"margin:0 0 10px\"><input type=\"checkbox\" name=\"nodlv\""), 'office-only box on the PO line');
  assert.ok(/if\(nd===true\)o\.nodlv=true;else if\(nd===false\)delete o\.nodlv/.test(html), 'saving twice is the same; a foreman save (no box) leaves it alone');
});
t('billing card: "% delivered" column only with quotes + an order; PM\'s % untouched; footer lines up; not on past months', () => {
  S.loaded = { billing: true, labor: true }; S.job = { id: 'j', pm: null }; S.role = 'admin'; S.laborLogs = [];
  S.billing = { lines: [{ n: 'Mobilization', v: 1000 }, { n: 'Framing Material', v: 5000 }, { n: 'Drywall Material', v: 3000 }], history: [{ period: T.billAdd(T.billMonth(), -1), pcts: [100, 20, 30] }] };
  S.labor = { cost_dollars: { tab: '11.24.26', codes: {}, mat: M } }; S.billDlv = null;
  const h0 = T.billingCard(); assert.ok(!h0.includes('% delivered'), 'no quotes / deliveries: no column');
  const v0 = [...h0.matchAll(/data-bp="(\d+)"[^>]*value="([\d.]+)"/g)].map(x => +x[2]);
  S.labor = { cost_dollars: { tab: '11.24.26', codes: {}, mat: M, mq: { file: 'BID SHEET.xlsx', items: Q } } }; S.billDlv = { job: 'j', lines: PO };
  const h = T.billingCard();
  assert.ok(h.includes('<th>% delivered</th>'));
  assert.ok(/data-bdlv="1">30%/.test(h), 'framing 30%'); assert.ok(/data-bdlv="2">50%/.test(h), 'drywall 50%'); assert.ok(/data-bdlv="0">–/.test(h), 'Mob: –');
  assert.ok(h.includes('(BID SHEET.xlsx)'));
  assert.strictEqual(h.match(/<tfoot><tr>(.*?)<\/tr>/)[1].split('<th').length, h.match(/<thead><tr>(.*?)<\/tr>/)[1].split('<th').length, 'footer lines up');
  assert.deepStrictEqual([...h.matchAll(/data-bp="(\d+)"[^>]*value="([\d.]+)"/g)].map(x => +x[2]), v0, 'never fills in the PM\'s %');
  S.billDlv = { job: 'other', lines: PO }; assert.ok(!T.billingCard().includes('<th>% delivered</th>'), 'another job\'s read is ignored');
  S.billDlv = { job: 'j', lines: PO }; S.billPer = T.billAdd(T.billMonth(), -1); S.billPerJob = 'j'; assert.ok(!T.billingCard().includes('<th>% delivered</th>'), 'this month only'); S.billPer = null;
});
t('Billing reads deliveries only for the office Billing tab, and only when quotes and an order exist', () => {
  const f = html.slice(html.indexOf('async function billDlvRead('), html.indexOf('\n', html.indexOf('async function billDlvRead(') + 300));
  assert.ok(/L\.cost_dollars&&L\.cost_dollars\.mq/.test(f) && /\.eq\('job_id',id\)/.test(f));
  assert.ok(/billDlvRead\(id,L\)/.test(html.slice(html.indexOf('async function loadBilling('), html.indexOf('async function loadBilling(') + 800)));
});
t('crew-sync: MASTER QUOTES parsed from the bid sheet (unit price right after UOM, sections, stops at TOTAL MATERIAL)', () => {
  const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
  let js = ts.slice(ts.indexOf('export type MqItem'), ts.indexOf('/** Read MASTER QUOTES'));
  js = 'const num = (v) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[$,\\s]/g, "")); return isFinite(n) ? n : 0; };\n' +
    js.replace(/^export type .*$/m, '').replace(/^export /gm, '').replace(/\(values: unknown\[\]\[\]\): MqItem\[\] \| null/g, '(values)')
      .replace(/\(v: unknown\)/g, '(v)').replace(/const out: MqItem\[\]/g, 'const out').replace(/as unknown\[\]/g, '').replace(/files: any\[\]/, 'files');
  const X = vm.runInNewContext(js + '\n;({parseMasterQuotes, parseAvgPrices, pickBidSheet})', { parseFloat, isFinite, String, Math });
  const V = [['PROJECT NAME:', 'TEST JOB'], ['MATERIALS QUOTE'], ['FRAMING', 'AMOUNT', 'UOM', 'VENDOR A', 'EXT', 'VENDOR B'],
    [' 362S162-43 ', ' 1,000 ', ' LF ', ' 1.500 ', ' 1,500 ', ' 1.6 '], [' 250CST250-18 ', 62, 'LF', ' -   ', '-'], ['', '', '', '', 9999],
    [' BOARD / SHEATHING / INSULATION '], [' 5/8" DRYWALL ', 9000, 'SF', 0.4], [' R-13 ', 1000, 'SF', 0.45], [' TOTAL MATERIAL ', '', '', '', 1], ['AFTER', 1, 'LF', 9]];
  const R = J(X.parseMasterQuotes(V));
  assert.deepStrictEqual(R, [{ n: '362S162-43', u: 'LF', p: 1.5, q: 1000, sec: 'FRAMING' }, { n: '5/8" DRYWALL', u: 'SF', p: 0.4, q: 9000, sec: 'BOARD / SHEATHING / INSULATION' }, { n: 'R-13', u: 'SF', p: 0.45, q: 1000, sec: 'BOARD / SHEATHING / INSULATION' }]);
  const W = [['FRAMING', 'AMOUNT', 'UOM', 'V1', 'V1 WINS', 'V2', 'V2 EXT', 'CURRENT AVERAGE'], ['362S162-43', 1000, 'LF', 1.7, 1700, 1.8, 1800, 1.5, 1500], ['250CST250-18', 10, 'LF', 1.48, 14.8, 1.5, 15, '-', '-'], ['TOTAL MATERIAL']];
  assert.deepStrictEqual(J(X.parseMasterQuotes(W)).map(x => [x.n, x.p]), [['362S162-43', 1.5], ['250CST250-18', 1.48]], 'CURRENT AVERAGE (what the budget used), else the vendor price');
  assert.strictEqual(X.parseMasterQuotes([['nothing']]), null);
  assert.deepStrictEqual(J(X.parseAvgPrices([['Snapshot'], [], ['Category', 'Subcategory', 'Material', 'UOM', 'Avg Unit Price', 'Min'], ['', '', 'STIFFCLIP AL', 'EA', 2.4206, 1.8], ['', '', 'NO PRICE', 'EA', '']])),
    [{ n: 'STIFFCLIP AL', u: 'EA', p: 2.4206, q: 0, sec: 'AVG' }]);
  const f = X.pickBidSheet([{ file: {}, name: 'JOB BID SHEET-ORIGINAL BID.xlsx', lastModifiedDateTime: '2026-12' }, { file: {}, name: 'JOB BID SHEET.xlsx', lastModifiedDateTime: '2026-11' }, { file: {}, name: 'BID SHEET TEMPLATE.xlsx', lastModifiedDateTime: '2026-12' }]);
  assert.strictEqual(f.name, 'JOB BID SHEET.xlsx');
  assert.ok(/if \(mq \|\| old\) \(labor\.cost_dollars as any\)\.mq = mq \|\| old;/.test(ts), 'a failed read keeps the last good quotes');
});
console.log(n + ' passed');

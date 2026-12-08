// Tests for the Billing "% from cost" column (office): a pay app MATERIAL line -> job cost material code from its last trade word
// (111 framing, 121 board, 131 finishing, 141 misc, 151 acoustical, 161 insulation; no trade word = all material codes),
// % = Act. Cost / Est. Cost on the newest job cost tab (capped at 100, "over budget"), labor / Mob lines get none, never fills in the PM's %,
// and the crew-sync labor sync stores those material rows in labor.cost_dollars.mat.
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
  'tpBillOk', 'billHrsOff', 'MAT_CODES', 'matLineCode', 'billCostPct', 'billMat', 'billMatTab', 'billCostNote', 'billCostCell'];
const S = { loaded: {}, role: 'admin' };
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { S, Math, Date, String, Number, Set, Object, Array, RegExp, isFinite, parseFloat, who: id => 'U', fmtWhen: v => String(v), lsGet: () => null, vl: en => en });
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

t('material line -> job cost material code from its last trade word; labor, Mob and Submittals get none', () => {
  const c = T.matLineCode;
  assert.strictEqual(c('Framing Material'), '111');
  assert.strictEqual(c('Bldg A Metal Stud Framing Materials'), '111');
  assert.strictEqual(c('Drywall Material'), '121');
  assert.strictEqual(c('Material - Hanging'), '121');
  assert.strictEqual(c('Taping & Finishing Material'), '131');
  assert.strictEqual(c('Insulation Material'), '161');
  assert.strictEqual(c('Acoustical Ceiling Material'), '151');
  assert.strictEqual(c('Misc Material'), '141');
  assert.strictEqual(c('Materials'), 'all', 'one material line: every material code');
  assert.strictEqual(c('Framing Labor'), null);
  assert.strictEqual(c('Mobilization'), null);
  assert.strictEqual(c('Submittals'), null);
});
const M = { '111': { est: 50000, act: 17000 }, '121': { est: 6000, act: 6500 }, '131': { est: 1200, act: 0 }, '161': { est: 0, act: 50 } };
t('% = Act. / Est., capped at 100 with "over budget"; no Est. = none; "whole job" when a trade has lines in two areas', () => {
  const L = [{ n: 'Framing Material' }, { n: 'Drywall Material' }, { n: 'Finishing Material' }, { n: 'Insulation Material' }, { n: 'Bldg A Board Material' }];
  const f = J(T.billCostPct(L[0], M, L)); assert.strictEqual(f.pct, 34); assert.strictEqual(f.over, false); assert.strictEqual(f.multi, false);
  const d = J(T.billCostPct(L[1], M, L)); assert.strictEqual(d.pct, 100); assert.strictEqual(d.over, true); assert.strictEqual(d.multi, true);
  assert.strictEqual(J(T.billCostPct(L[2], M, L)).pct, 0);
  assert.strictEqual(T.billCostPct(L[3], M, L), null, 'no estimate: –');
  assert.strictEqual(T.billCostPct({ n: 'Framing Labor' }, M, L), null);
  assert.strictEqual(T.billCostPct(L[0], null, L), null, 'no job cost material yet');
  const all = J(T.billCostPct({ n: 'Materials' }, M, [{ n: 'Materials' }]));
  assert.strictEqual(all.pct, Math.round((17000 + 6500) / (50000 + 6000 + 1200) * 100));
  assert.ok(/ of .* · over budget · whole job$/.test(T.billCostNote(J(T.billCostPct(L[1], M, L)))));
});
t('billing card: "% from cost" column only when the job cost sheet has material; the PM\'s % stays as before', () => {
  S.loaded = { billing: true, labor: true }; S.job = { id: 'j', pm: null }; S.role = 'admin'; S.laborLogs = []; S.labor = {};
  S.billing = { lines: [{ n: 'Mobilization', v: 1000 }, { n: 'Framing Labor', v: 10000 }, { n: 'Framing Material', v: 5000 }, { n: 'Drywall Material', v: 3000 }], history: [{ period: T.billAdd(T.billMonth(), -1), pcts: [100, 10, 20, 30] }] };
  const h0 = T.billingCard(); assert.ok(!h0.includes('% from cost'), 'no job cost material: no column');
  const v0 = [...h0.matchAll(/data-bp="(\d+)"[^>]*value="([\d.]+)"/g)].map(x => +x[2]);
  S.labor = { cost_dollars: { tab: '11.24.26', codes: {}, mat: M } }; const h = T.billingCard();
  assert.ok(h.includes('<th>% from cost</th>'));
  assert.ok(/data-bcost="2">34%<div[^>]*>[^<]*17,000[^<]*50,000[^<]*<\/div>/.test(h), 'framing material line: 34% with $ of $');
  assert.ok(/data-bcost="3">100%<div[^>]*>[^<]*over budget/.test(h), 'drywall material over budget');
  assert.ok(/data-bcost="0">–/.test(h) && /data-bcost="1">–/.test(h), 'Mob and labor: –');
  assert.ok(h.includes('(11.24.26)'), 'says which job cost tab');
  assert.strictEqual(h.match(/<tfoot><tr>(.*?)<\/tr>/)[1].split('<th').length, h.match(/<thead><tr>(.*?)<\/tr>/)[1].split('<th').length, 'footer lines up');
  assert.deepStrictEqual([...h.matchAll(/data-bp="(\d+)"[^>]*value="([\d.]+)"/g)].map(x => +x[2]), v0, 'never fills in the PM\'s %');
  S.billPer = T.billAdd(T.billMonth(), -1); S.billPerJob = 'j'; assert.ok(!T.billingCard().includes('<th>% from cost</th>'), 'only this month, like % from hours'); S.billPer = null;
  S.labor = { cost_dollars: { tab: 'x', codes: {} } }; assert.ok(!T.billingCard().includes('% from cost'), 'old sync (no mat): no column');
});
t('form view line sheet offers a "% from cost" quick button for material lines', () => {
  assert.ok(/r\.cost\?'<button type="button" class="btn" data-pfq="'\+r\.cost\.pct\+'">'\+esc\(vl\('% from cost','% por costo'\)\)/.test(html));
});
t('crew-sync labor sync stores material Est. / Act. Cost from the newest tab in cost_dollars.mat', () => {
  const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
  let js = ts.slice(ts.indexOf('export const LABOR_MAP'), ts.indexOf('export function jobNumber'));
  js = js.replace(/^export /gm, '')
    .replace(/: \[string, RegExp\]\[\]/g, '').replace(/: Record<string, string>/g, '')
    .replace(/\): Record<string, \{ est: number; act: number \}> \| null \{/, ') {')
    .replace(/const out: Record<string, \{ est: number; act: number \}>/, 'const out')
    .replace(/sheets: \{ name: string; values: unknown\[\]\[\] \}\[\]/, 'sheets').replace(/values: unknown\[\]\[\]/g, 'values')
    .replace(/rate: number, file: string, prev: Record<string, unknown> = \{\}/, 'rate, file, prev = {}')
    .replace(/const hours: Record<string, number>/, 'const hours').replace(/const used: Record<string, number>/, 'const used')
    .replace(/\): string \| null \{/, ') {').replace(/\(v: unknown\)/, '(v)').replace(/name: string/g, 'name').replace(/(\w)!(?=[\s.),<])/g, '$1').replace(/ as any/g, '');
  const X = vm.runInNewContext(js + '\n;({buildLabor, parseCostTab})', {});
  const tab = [['', '', '', 'Est. Cost', '', 'Act. Cost'], ['', 'Service'],
    ['', '', '111-Framing Material', 9000, '', 1000], ['', '', '112-Framing Labor', 8000, '', 300], ['', '', '121-Drywall Material', '6,000', '', 0],
    ['', '', '161-Insulation', 3000, '', 0], ['', '', '162-Insulation Labor', 1000, '', 0], ['', '', '141-Misc Material', 4000, '', 250]];
  const old = [['', '', '', 'Est. Cost', '', 'Act. Cost'], ['', '', '111-Framing Material', 9000, '', 10], ['', '', '112-Framing Labor', 8000, '', 30]];
  const L = J(X.buildLabor([{ name: '11.24.26', values: tab }, { name: '10.01.26', values: old }], 30, 'Job Cost.xlsx', { billing: { lines: [] } }));
  assert.deepStrictEqual(L.cost_dollars.mat, { '111': { est: 9000, act: 1000 }, '121': { est: 6000, act: 0 }, '141': { est: 4000, act: 250 }, '161': { est: 3000, act: 0 } }, 'newest tab, material codes only');
  assert.strictEqual(L.cost_dollars.tab, '11.24.26');
  assert.deepStrictEqual(L.cost_dollars.codes['161'], { est: 1000, act: 0 }, 'labor 161 key still comes from 162 Insulation Labor');
  assert.ok(!('111' in L.cost_dollars.codes), 'labor codes unchanged');
  assert.deepStrictEqual(L.billing, { lines: [] }, 'other labor keys kept');
});
t('"Now" adds receipts since the job cost tab; "Job cost" shows the official % for material and labor', () => {
  const L = [{ n: 'Framing Material' }];
  const x = J(T.billCostPct(L[0], M, L, { by: { '111': 3000, '121': 999 } }));
  assert.strictEqual(x.pct, 40); assert.strictEqual(x.offPct, 34); assert.strictEqual(x.rc, 3000);
  assert.ok(/\(\$17,000(\.00)? job cost \+ \$3,000(\.00)? receipts\)/.test(T.billCostNote(x)), T.billCostNote(x));
  assert.ok(T.billCostCell({ cost: x }).includes('Job cost: <b>34%</b>'));
  assert.ok(!T.billCostCell({ cost: J(T.billCostPct(L[0], M, L, null)) }).includes('Job cost:'), 'no receipts: one number');
  assert.ok(T.billHrsOff({ pct: 54, used: 54, bh: 100, cost: 40, tc: 14 }).includes('Job cost: <b>40%</b>'), 'labor: job cost + time cards');
  assert.ok(T.billHrsOff({ pct: 54, used: 54, bh: 100, cost: 10, tcAll: true, tc: 54 }).includes('Job cost: <b>10%</b>'), 'time cards ahead of the job cost');
  assert.strictEqual(T.billHrsOff({ pct: 40, used: 40, bh: 100, cost: 40, tc: 0 }), '', 'nothing newer: one number');
  assert.strictEqual(T.billHrsOff({ pct: 40, used: 40, bh: 100 }), '', 'no job cost sheet');
});
t('receipts read: only this job, material codes, dated after the job cost tab', () => {
  const src = html.slice(html.indexOf('async function billRcptRead('), html.indexOf('\n', html.indexOf('async function billRcptRead(') + 400));
  assert.ok(/\.eq\('job_id',id\)\.is\('deleted_at',null\)\.gt\('date',cut\)/.test(html));
  assert.ok(/MAT_CODES\.includes\(String\(r\.cost_code/.test(html) && /String\(r\.date\|\|''\)>cut/.test(html));
  assert.ok(src.length > 0);
});
console.log(n + ' passed');

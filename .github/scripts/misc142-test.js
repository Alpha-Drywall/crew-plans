// Billing "% from hours" for a Misc / Cleanup / Supervision pay app line (cost code 142).
// Time card 142 hours go to 142 Cleanup (or 142 Supervision for the card's foreman); the pay app has one Misc line, so its % = (142c + 142s used) / (142c + 142s budget).
// Before: no trade word matched, so the Misc line showed "–" (Dalling, Dec 8 2026).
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
  'PCT_SKIP', 'pctGroupName', 'pctCode', 'HRS_CODES', 'lineCode', 'hoursByCode', 'BILL_MAT', 'billHoursPct', 'hoursDone', 'billMonth', 'billAdd', 'billSel', 'billMonthText',
  'r2', 'laborCut', 'billCut', 'billHoursByCode', 'billHrsNote', 'billKey', 'billPcts', 'billCtx', 'billDraft', 'BILL_VIEW_K', 'billView', 'billToggleHtml', 'billingCard',
  'tcKey', 'TC_ANCHOR', 'isoAddD', 'tcHrs', 'tcLineNo', 'tcIsJob', 'tcLabCode', 'tcJobNo', 'tcJobShort', 'tcJobKey', 'tcJobSplit'];
const code = names.map(grab).join('\n') + '\n;({' + names.join(',') + '})';
const S = { loaded: {}, role: 'admin' };
const T = vm.runInNewContext(code, { S, Math, Date, String, Number, Set, Object, Array, isFinite, parseFloat, who: id => id ? 'User ' + id : 'Someone', fmtWhen: v => String(v), lsGet: () => null, vl: en => en });
const deq = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b); // values from the vm are another realm
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

const labor = (budget, used, extra) => Object.assign({ hpd: 10, hours: budget, cost: { as_of: '2026-11-20', history: [{ date: '2026-11-20', used }] } }, extra || {});

const C = L => { S.labor = L; S.laborLogs = []; return T.laborCalc(); };

t('misc / cleanup / supervision / layout lines get code 142; trade words still win', () => {
  const c = T.lineCode;
  for (const n of ['Misc Labor', 'Miscellaneous', 'Misc / Cleanup Labor', 'Cleanup', 'Supervision Labor', 'Layout', 'Bldg A Misc Labor']) assert.strictEqual(c(n), '142', n);
  assert.strictEqual(c('Framing Labor'), '112'); assert.strictEqual(c('Insulation Labor'), '161'); assert.strictEqual(c('ACT Labor'), null); assert.strictEqual(c('Mobilization'), null);
  assert.strictEqual(T.billHoursPct({ n: 'Misc Material' }, { '142': { pct: 50 } }, []), null); // material: office types it
});

// Dalling-like: time cards on 328 with 142 lines (crew = cleanup, foreman = supervision)
const TC_OFF = [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 12, 13];
const day = (ps, iso) => TC_OFF.indexOf(Math.round((Date.parse(iso) - Date.parse(ps)) / 864e5));
const card = { owner: 'f', foreman: 'Juan Alvarez', period_start: '2026-11-25', workers: [
  { name: 'Juan Alvarez', days: { [day('2026-11-25', '2026-11-26')]: [{ job: '328 - Dalling Hangar', code: '142 Clean/Sup/Layout', hrs: 4 }] } },
  { name: 'Luis Duarte', days: { [day('2026-11-25', '2026-11-26')]: [{ job: '328 - Dalling Hangar', code: '142', hrs: 6 }, { job: '328 - Dalling Hangar', code: '112 Framing', hrs: 3 }] } }] };
const dal = { id: 'dal', name: '328 - Dalling Hangar' };

t('% from hours on the Misc line counts time card 142 hours (cleanup + supervision)', () => {
  const sp = T.tcJobSplit([card], ...T.tcJobKey(dal), '2026-11-24');
  deq(sp.post, { '142s': 4, '142c': 6, '112': 3 });
  const H = T.billHoursByCode(C(labor({ '112': 262, '142c': 100 }, {})), sp);
  deq(H['142'], { pct: 10, used: 10, bh: 100, cost: 0, tcAll: false, tc: 10 });
  assert.strictEqual(T.billHoursPct({ n: 'Misc Labor' }, H, []), 10);
  assert.strictEqual(T.billHrsNote('142', H['142']), '10 of 100 hrs (0 job cost + 10 time cards)');
  // separate 142c / 142s budgets add up; job cost used counts too
  const H2 = T.billHoursByCode(C(labor({ '142c': 60, '142s': 40 }, { '142c': 20, '142s': 10 })), sp);
  deq(H2['142'], { pct: 40, used: 40, bh: 100, cost: 30, tcAll: false, tc: 10 });
  // no 142 budget: no suggestion (keep last month)
  assert.strictEqual(T.billHoursPct({ n: 'Misc Labor' }, T.billHoursByCode(C(labor({ '112': 262 }, {})), sp), []), null);
  // no job cost sheet: daily report hours by code
  S.labor = { hpd: 10, hours: { '142c': 50 } }; S.laborLogs = [{ date: '2026-11-02', hours: 5, hours_by_code: { '142c': 5 } }];
  deq(T.billHoursByCode(T.laborCalc(), null)['142'], { pct: 10, used: 5, bh: 50 });
});

t('billing card shows the Misc line %, and Done % with no pay app lines still leaves 142 out', () => {
  S.loaded = { billing: true, labor: true }; S.job = { id: 'j', pm: null }; S.role = 'admin'; S.laborLogs = [];
  S.labor = labor({ '112': 1000, '142c': 200 }, { '112': 500, '142c': 50 });
  S.billing = { lines: [{ n: 'Framing Labor', v: 1000 }, { n: 'Misc Labor', v: 500 }], history: [] }; S.billTc = { pre: {}, post: {} };
  const h = T.billingCard();
  assert.ok(/Misc Labor<\/td>.*?<td>25%<div[^>]*>50 of 200 hrs/.test(h), 'Misc line shows 25% and its hours');
  const H = T.billHoursByCode(T.laborCalc(), S.billTc);
  assert.strictEqual(T.hoursDone([], H), 50); // 112 only
  assert.strictEqual(T.hoursDone(S.billing.lines, H), 42); // (1000*50 + 500*25) / 1500
});

console.log(n + ' tests passed');

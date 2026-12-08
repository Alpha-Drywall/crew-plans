// Tests for the Billing "% from takeoff" column (office): pay app line -> stage(s) from its trade word, % per stage weighted by wall SF / area SF (counts only when nothing else),
// taping / finishing lines use Tape + Finish together, material and Mobilization / Submittals lines get none, a trade split across areas says "whole job",
// and the column only shows when the job has takeoff progress; the PM's % is never changed by it.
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
  'TP_LINE_ST', 'tpLineStages', 'tpStagePcts', 'tpLinePct', 'tpBillOk', 'tpBillCell'];
const S = { loaded: {}, role: 'admin' };
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { S, Math, Date, String, Number, Set, Object, Array, RegExp, isFinite, parseFloat, who: id => 'U', fmtWhen: v => String(v), lsGet: () => null, vl: en => en });
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

t('line -> stage from its last trade word; material, Mob and Submittals get none', () => {
  const st = (x, k) => J(T.tpLineStages(x, k));
  assert.deepStrictEqual(st('Framing Labor'), ['framing']);
  assert.deepStrictEqual(st('Level 2 Hanging Labor'), ['board']);
  assert.deepStrictEqual(st('Taping & Finishing Labor'), ['tape', 'finish']);
  assert.deepStrictEqual(st('Taping & Finishing Labor', ['framing', 'board', 'finish']), ['finish'], 'only stages on the job');
  assert.deepStrictEqual(st('Insulation Labor'), ['insulation']);
  assert.deepStrictEqual(st('Exterior Sheathing'), ['sheathing']);
  assert.deepStrictEqual(st('Doors & Frames'), ['frames']);
  assert.strictEqual(T.tpLineStages('Framing Material'), null);
  assert.strictEqual(T.tpLineStages('Mobilization'), null);
  assert.strictEqual(T.tpLineStages('Submittals'), null);
  assert.strictEqual(T.tpLineStages('Cleanup'), null);
});
const R = { stages: [
  { k: 'framing', items: [{ unit: 'LF', done: 40, total: 100, wsf: 1000, wsfDone: 400 }, { unit: 'SF', done: 0, total: 1000 }, { unit: 'EA', done: 5, total: 5 }] },
  { k: 'board', items: [{ unit: 'LF', done: 50, total: 100, wsf: 0, wsfDone: 0 }] },
  { k: 'tape', items: [{ unit: 'SF', done: 300, total: 1000 }] }, { k: 'finish', items: [{ unit: 'SF', done: 100, total: 1000 }] },
  { k: 'frames', items: [{ unit: 'EA', done: 3, total: 12 }] }, { k: 'act', items: [] }] };
t('% per stage weighs walls by wall SF and areas by SF; LF when a wall has no height; counts only when nothing else', () => {
  const P = J(T.tpStagePcts(R));
  assert.strictEqual(P.framing.pct, 20); assert.strictEqual(P.framing.total, 2000);
  assert.strictEqual(P.board.pct, 50); assert.strictEqual(P.frames.pct, 25); assert.strictEqual(P.frames.u, 'EA');
  assert.ok(!P.act, 'nothing on the takeoff: no %');
});
t('line %: Tape + Finish together for a finishing line; a trade in two areas is "whole job"; none for material', () => {
  const P = T.tpStagePcts(R);
  const L = [{ n: 'Bldg A Framing Labor' }, { n: 'Bldg B Framing Labor' }, { n: 'Taping & Finishing Labor' }, { n: 'Framing Material' }];
  const a = J(T.tpLinePct(L[0], P, L)); assert.strictEqual(a.pct, 20); assert.strictEqual(a.multi, true);
  const f = J(T.tpLinePct(L[2], P, L)); assert.strictEqual(f.pct, 20); assert.strictEqual(f.multi, false);
  assert.strictEqual(T.tpLinePct(L[3], P, L), null);
});
t('billing card: "% from takeoff" column only with takeoff progress; the PM\'s % stays as before', () => {
  S.loaded = { billing: true, labor: true }; S.job = { id: 'j', pm: null }; S.role = 'admin'; S.laborLogs = []; S.labor = {};
  S.billing = { lines: [{ n: 'Mobilization', v: 1000 }, { n: 'Framing Labor', v: 10000 }, { n: 'Framing Material', v: 5000 }, { n: 'Taping & Finishing Labor', v: 8000 }], history: [] };
  S.billTk = null; const h0 = T.billingCard(); assert.ok(!h0.includes('% from takeoff'));
  const v0 = [...h0.matchAll(/data-bp="(\d+)"[^>]*value="([\d.]+)"/g)].map(x => +x[2]);
  S.billTk = { job: 'j', P: T.tpStagePcts(R) }; const h = T.billingCard();
  assert.ok(h.includes('<th>% from takeoff</th>'));
  assert.ok(/data-btk="1">20%<div[^>]*>400 of 2,000 SF<\/div>/.test(h), 'framing line');
  assert.ok(/data-btk="2">–/.test(h) && /data-btk="0">–/.test(h), 'material and Mob: –');
  assert.ok(/data-btk="3">20%/.test(h), 'tape + finish');
  assert.strictEqual(h.match(/<tfoot><tr>(.*?)<\/tr>/)[1].split('<th').length, h.match(/<thead><tr>(.*?)<\/tr>/)[1].split('<th').length, 'footer lines up');
  assert.deepStrictEqual([...h.matchAll(/data-bp="(\d+)"[^>]*value="([\d.]+)"/g)].map(x => +x[2]), v0, 'never fills in the PM\'s %');
  S.billTk = { job: 'other', P: {} }; assert.ok(!T.billingCard().includes('% from takeoff'), 'another job\'s numbers never show');
});
console.log(n + ' passed');

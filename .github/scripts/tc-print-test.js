// Tests for "Print with receipts" (office Time cards page): the person's name read off each Ready to Print page, how receipts are matched to
// people (never dropped: anything unsure goes to the end), the print order, the file name tag for a pay period, and the crew-sync actions.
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
const names = ['num', 'isoAddD', 'tcMoney', 'tcpEndTag', 'tcpName', 'tcpKey', 'tcpPlan', 'tcpTxt', 'tcpLines', 'tcpPack', 'r2', 'tcHrs', 'tcpSame', 'tcpAppX', 'tcpAppList'];
const code = names.map(grab).join('\n') + '\n;({' + names.join(',') + '})';
const ctx = { vl: en => en, esc: s => String(s), tcRcptWhere: r => (r.job_name || '') + ' · ' + (r.cost_code || 'No code'), Math, Date, String, Number, Object, Array, JSON, isFinite, parseFloat, RegExp, Map };
const T = vm.runInNewContext(code, ctx);
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

t('file tag is the period end date, like the Ready to Print file names (12.8.26)', () => {
  assert.strictEqual(T.tcpEndTag('2026-11-25'), '12.8.26');
  assert.strictEqual(T.tcpEndTag('2026-11-11'), '11.24.26');
});
t('reads the person off a Ready to Print page', () => {
  assert.strictEqual(T.tcpName('EMPLOYEE:   JUAN ADAME (A.C)   TIME CARD   Alvarez Construction  DATE   JOB #'), 'JUAN ADAME (A.C)');
  assert.strictEqual(T.tcpName('EMPLOYEE: Humberto Ramirez TIME CARD DATE'), 'Humberto Ramirez');
  assert.strictEqual(T.tcpName('Receipts page with no card'), '');
  assert.strictEqual(T.tcpKey('JUAN ADAME (A.C)'), 'juan adame');
  assert.strictEqual(T.tcpKey('  José  Adame '), 'jose adame');
});
const R = (id, who, date, extra) => Object.assign({ id, payee_name: who, user_name: who, date, vendor: 'V' + id, amount: 10, paid_with: 'own' }, extra || {});
t('receipts go right after their person; full name, then first name only when one person has it', () => {
  const pages = ['JUAN ADAME (A.C)', 'YOBANI SANCHEZ (A.C)', 'HUMBERTO RAMIREZ'];
  const p = T.tcpPlan(pages, [R(1, 'Yobani Sanchez', '2026-12-02'), R(2, 'humberto', '2026-12-01'), R(3, 'Juan Adame', '2026-12-07'), R(4, 'Yobani Sanchez', '2026-11-26')]);
  assert.deepStrictEqual(J(p.groups.map(g => [g.pages, g.rc.map(r => r.id)])), [[[0], [3]], [[1], [4, 1]], [[2], [2]]], 'oldest first, each after own card');
  assert.strictEqual(p.left.length, 0);
});
t('unsure or unknown names are kept for the end, never dropped or guessed', () => {
  const pages = ['JUAN ADAME (A.C)', 'JUAN BARBOZA', 'TONY LEE'];
  const p = T.tcpPlan(pages, [R(1, 'Juan', '2026-12-07'), R(2, 'Ken VanSickle', '2026-12-01'), R(3, '', '2026-12-02', { user_name: '' }), R(4, 'Tony', '2026-12-03')]);
  assert.deepStrictEqual(J(p.left.map(r => r.id)), [2, 3, 1], 'oldest first');
  assert.deepStrictEqual(J(p.groups[2].rc.map(r => r.id)), [4]);
});
t('a longer receipt name finds the card when the card name is all in it; payee wins over who turned it in', () => {
  const p = T.tcpPlan(['PEPE ADAME'], [R(1, 'Jose Pepe Adame', '2026-12-01'), Object.assign(R(2, 'Pepe Adame', '2026-12-02'), { user_name: 'Humberto' })]);
  assert.deepStrictEqual(J(p.groups[0].rc.map(r => r.id)), [1, 2]);
});
t('a card over 2 pages stays together and its receipts follow the last page; a page with no name stays with the one before', () => {
  const p = T.tcpPlan(['ALDO', 'ALDO', '', 'RIGO'], [R(1, 'Aldo', '2026-12-01')]);
  assert.deepStrictEqual(J(p.groups.map(g => g.pages)), [[0, 1, 2], [3]]);
  assert.deepStrictEqual(J(p.groups[0].rc.map(r => r.id)), [1]);
  const q = T.tcpPlan(['', 'ALDO'], []);
  assert.deepStrictEqual(J(q.groups.map(g => g.pages)), [[0], [1]], 'a first page with no name is still printed');
});
t('every page printed once, every receipt printed once', () => {
  const pages = ['A ONE', 'B TWO', 'A ONE', 'C THREE'], rc = [R(1, 'a one', '2026-12-01'), R(2, 'x', '2026-12-01'), R(3, 'b', '2026-12-02')];
  const p = T.tcpPlan(pages, rc);
  assert.deepStrictEqual(J(p.groups.flatMap(g => g.pages).sort()), [0, 1, 2, 3]);
  assert.strictEqual(p.groups.reduce((a, g) => a + g.rc.length, 0) + p.left.length, rc.length);
  assert.deepStrictEqual(J(p.groups.filter(g => g.key === 'a one').pop().rc.map(r => r.id)), [1], 'same person later in the file: receipts after their last card');
});
t('the print strip: who, date, store, amount, pay back or card, job and code; text safe for the PDF font', () => {
  const ls = T.tcpLines(R(1, 'Juan Adame', '2026-12-07', { vendor: 'Home Depot', amount: 61.99, job_name: '321 Trona', cost_code: '112' }), 'JUAN ADAME', false);
  assert.strictEqual(ls[0], 'RECEIPT: JUAN ADAME');
  assert.ok(/12\/7\/26 {3}Home Depot {3}\$61\.99 {3}Own money - pay back/.test(ls[1]), ls[1]);
  assert.ok(ls[2].includes('321 Trona - 112'), ls[2]);
  assert.ok(T.tcpLines(R(2, 'Juan', '2026-12-07', { paid_with: 'card' }), '', true)[0].startsWith('NOT MATCHED TO A TIME CARD: JUAN'));
  assert.strictEqual(T.tcpTxt('Pepe’s 🧾 – ok'), "Pepe's  - ok");
});
t('2 receipts to a page when both print big enough: tall side by side, wide stacked, mixed alone', () => {
  const tall = { w: 600, h: 1400 }, wide = { w: 1600, h: 1200 };
  assert.deepStrictEqual(J(T.tcpPack([tall, tall, tall])), [{ i: [0, 1], side: true }, { i: [2], side: false }]);
  assert.deepStrictEqual(J(T.tcpPack([wide, null, wide])), [{ i: [0, 1], side: false }, { i: [2], side: false }]);
  assert.deepStrictEqual(J(T.tcpPack([tall, wide, wide])), [{ i: [0], side: false }, { i: [1, 2], side: false }]);
  assert.deepStrictEqual(J(T.tcpPack([])), []);
});
t('app cards: one page per worker with hours, foremen A to Z, nobody in a Ready to Print PDF printed again', () => {
  const d = h => ({ 0: [{ job: '328', name: 'Dalling', code: '111', hrs: String(h) }] });
  const ken = { status: 'submitted', foreman: 'Ken VanSickle', workers: [{ name: 'Ken VanSickle', days: d(8) }, { name: 'Juan Romero', days: d(10) }, { name: 'Nobody', days: {} }, { name: 'Off Guy', days: { 0: [{ kind: 'off', hrs: '8' }] } }] };
  const hugo = { status: 'submitted', foreman: 'Hugo Agua', workers: [{ name: 'Hugo Agua', days: d(9) }, { name: 'juan romero', days: d(1) }] };
  const draft = { status: 'draft', foreman: 'Aaron', workers: [{ name: 'Aaron', days: d(8) }] };
  assert.deepStrictEqual(J(T.tcpAppList([ken, hugo, draft], []).map(a => a.name)), ['Hugo Agua', 'juan romero', 'Ken VanSickle', 'Juan Romero'], 'Hugo\'s card first (A to Z); a man on two cards gets both pages');
  assert.deepStrictEqual(J(T.tcpAppList([ken], []).map(a => a.name)), ['Ken VanSickle', 'Juan Romero'], 'no hours / off only = no page; drafts never print');
  assert.deepStrictEqual(J(T.tcpAppList([ken, hugo], ['JUAN P ROMERO (A.C)', 'KEN VANSICKLE']).map(a => a.name)), ['Hugo Agua'], 'already in a Ready to Print PDF: printed from the PDF only');
  assert.ok(T.tcpSame('Juan Romero', 'JUAN P ROMERO (A.C)') && !T.tcpSame('Juan Romero', 'JUAN ADAME') && !T.tcpSame('', 'JUAN'));
});
t('app card hours are what went to Excel: banked-hours paid days when saved, never the bank line', () => {
  const w = { name: 'Ken', days: { 0: [{ job: '1', code: '001', hrs: '10' }], 1: [{ job: '1', code: '001', hrs: '9' }] }, bank: { on: true, start: '12' },
    bankRes: { on: true, paid: 16 }, paid: { 0: [{ kind: 'job', job: '1', code: '001', hrs: 8 }], 1: [{ kind: 'job', job: '1', code: '001', hrs: 8 }] } };
  const x = T.tcpAppX(w);
  assert.strictEqual(x.paid, 16); assert.strictEqual(x.on, false, 'no "Banked hours" line on the printed card');
  assert.deepStrictEqual(J(x.days[0]), [{ kind: 'job', job: '1', code: '001', hrs: 8 }]);
  assert.strictEqual(T.tcpAppX({ days: { 3: [{ job: '2', code: '112', hrs: '7.5' }, { kind: 'off', hrs: '8' }] } }).paid, 7.5);
  const pdf = grab('tcPdf');
  assert.ok(/async function tcPdf\(c,w,x,into\)/.test(pdf) && /if\(into\)return doc;[^\n]*\n  if\(typeof tcRcptPdfPage/.test(pdf), 'drawn into the print PDF without the Receipts list page');
  assert.ok(!/bank/i.test(grab('tcpAppList')), 'no bank fields read for the list');
});
t('office only: the button is behind tcSeeMoney and the crew-sync actions sit in the office-login branch', () => {
  assert.ok(/if\(tcSeeMoney\(\)\)h\+=' <button type="button" class="btn sm" id="tcPrintR"/.test(html));
  assert.ok(/async function tcpOpen\(start\)\{if\(!tcSeeMoney\(\)\)return;/.test(html));
  const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
  assert.ok(ts.includes("export const TC_PRINT_FOLDER = 'Timecards/Ready to Print Time Cards';"));
  assert.ok(/if \(action === 'tc_print_files' \|\| action === 'tc_print_url'\)/.test(ts));
  const open = ts.indexOf("if (action === 'reports' || action === 'timecards' || action === 'receipts') {");
  assert.ok(!ts.slice(open, open + 200).includes('tc_print'), 'not in the any-signed-in-user list');
  assert.ok(ts.indexOf("planFileUrl(g, folder, String(body.item_id))", ts.indexOf("action === 'tc_print_files'")) > 0, 'download link only for a file inside the folder');
});
console.log('\n' + n + ' tests passed');

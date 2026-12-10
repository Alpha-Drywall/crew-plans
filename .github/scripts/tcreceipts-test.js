// Receipts note on submitted time cards: every worker on a card with receipts (Expenses) dated in that pay period gets
// "Receipts this period: 2 ($84.12)" under their totals in the Excel card, and the office's Teams message lists them all.
// Also: submitting again after the office already got the PDF asks before sending it in Teams again.
// crew-sync is TypeScript and CI runs Node 20, so the time card part of it is run here with its type marks taken out.
const fs = require('fs');
const assert = require('assert');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

function strip(code) {
  return code
    .replace(/^export type [^\n]*\n/gm, '')
    .replace(/^export /gm, '')
    .replace(/new Map<[^(]*>\(/g, 'new Map(')
    .replace(/: Record<string, \{[^}]*\}>/g, '')
    .replace(/: Record<string, string> = \{\}/g, ' = {}').replace(/: Record<string, string>/g, '').replace(/: Record<string, TcRcpt>/g, '').replace(/: TcRcpt\['items'\]\[number\]/g, '').replace(/: TcRcpt\b/g, '')
    .replace(/\(\s*\{\s*address: string; formulas: unknown\[\]\[\] \}\s*\)/g, '()')
    .replace(/: \{ address: string; formulas: unknown\[\]\[\] \}\[\]/g, '')
    .replace(/: \{ n: number; cents: number \}/g, '')
    .replace(/\b(\w+)\?: [A-Za-z<>\[\], ]+(?=[,)])/g, '$1')
    .replace(/: (unknown|string|number|boolean|any|TcWorker|TcLine)(\[\])*(\[\])?(?=[,)=;\s])/g, '')
    .replace(/ as (string|any|TcWorker)\b/g, '')
    .replace(/\(w0 as any\)/g, 'w0').replace(/\(w as any\)/g, 'w').replace(/\(l as any\)/g, 'l')
    .replace(/\(w\.days as any\)/g, 'w.days')
    .replace(/w0!\./g, 'w0.').replace(/w!\./g, 'w.').replace(/\.match\(([^)]*)\)!/g, '.match($1)');
}
const a = ts.indexOf('export const TC_DAY_OFFSETS'), b = ts.indexOf('/** Post the office card');
const numLine = (ts.match(/const num = [^\n]*\n/) || [])[0];
const code = strip(numLine + ts.slice(a, b));
const T = new Function(code + ';return { tcReceipts, tcReceiptTeamsHtml, tcReceiptNote, tcReceiptCell, tcReceiptLines, tcRcptLineRe, tcPatches };')();

const START = '2026-11-25'; // period 11/25 - 12/8
const workers = [{ name: 'Ken VanSickle', days: {} }, { name: 'Juan romero', days: { 0: [{ kind: 'job', job: '328', name: 'Dalling Hangar', code: '112', hrs: 8 }] } }, { name: 'Luis Duarte', days: {} }];
const exps = [
  { user_name: 'Juan Romero', amount: 40.12, date: '2026-11-26', vendor: 'Maverik', paid_with: 'own' },
  { user_name: 'juan  romero ', amount: '44', date: '2026-12-08', vendor: 'Home Depot', paid_with: 'card' },
  { user_name: 'Juan Romero', amount: 99, date: '2026-12-09' },               // next period
  { user_name: 'Juan Romero', amount: 99, date: '2026-11-24' },               // last period
  { user_name: 'Juan Romero', amount: 99, date: '2026-11-30', deleted_at: '2026-12-01' },
  { user_name: 'Ken VanSickle', payee_name: 'Luis Duarte', amount: 20, date: '2026-12-01', vendor: 'AutoZone', paid_with: 'card' }, // entered for Luis
  { user_name: 'Someone Else', amount: 5, date: '2026-12-01' },
];
const rc = T.tcReceipts(workers, exps, START);
const J = x => JSON.parse(JSON.stringify(x));
assert.deepStrictEqual(J(rc['juan romero']), { name: 'Juan Romero', n: 2, cents: 8412, own: 4012, items: [{ d: '2026-11-26', vendor: 'Maverik', cents: 4012, own: true }, { d: '2026-12-08', vendor: 'Home Depot', cents: 4400, own: false }] });
assert.deepStrictEqual(J(rc['luis duarte']), { name: 'Luis Duarte', n: 1, cents: 2000, own: 0, items: [{ d: '2026-12-01', vendor: 'AutoZone', cents: 2000, own: false }] });
assert.deepStrictEqual(Object.keys(rc).sort(), ['juan romero', 'luis duarte']);
ok('receipts in the pay period, by worker name (any capitals/spaces), turn-in-for counts for the worker, deleted and other periods left out');

assert.strictEqual(T.tcReceiptNote(rc), 'Receipts: Juan Romero – reimburse $40.12 (paid with own money), 2 receipts $84.12; Luis Duarte – Alpha card, nothing to reimburse, 1 receipt $20.00. See Expenses.');
assert.strictEqual(T.tcReceiptNote({}), '', 'nobody has receipts: no line');
assert.strictEqual(T.tcReceiptCell(rc['juan romero']), 'Receipts: reimburse $40.12, see below');
assert.strictEqual(T.tcReceiptCell(rc['luis duarte']), 'Receipts: Alpha card, nothing owed');
assert.ok(T.tcReceiptCell(rc['juan romero']).length <= 40, 'short enough to stop before the date in column E');
assert.deepStrictEqual(T.tcReceiptLines(rc['juan romero']), ['11/26 Maverik $40.12 – own money, pay back', '12/8 Home Depot $44.00 – Alpha card']);
const many = { n: 5, cents: 500, own: 0, items: [5, 4, 3, 2, 1].map(d => ({ d: '2026-12-0' + d, vendor: 'V' + d, cents: 100, own: false })) };
assert.deepStrictEqual(T.tcReceiptLines(many), ['12/1 V1 $1.00 – Alpha card', '12/2 V2 $1.00 – Alpha card', 'and 3 more in Expenses']);
T.tcReceiptLines(rc['juan romero']).concat(T.tcReceiptLines(many)).forEach(l => assert.ok(T.tcRcptLineRe.test(l) && !/^[=+\-@]/.test(l), l));
ok('note says what to do (reimburse own money or nothing owed); each receipt on its own line below (3 lines max), never read as a formula');

// Excel: the note goes under TOTAL HOURS FOR WEEKENDING in each worker's block (rows like the real cards)
const F = r => `=IF(B${r}="","",(VLOOKUP(B${r},Codes!A$2:B$29,2,FALSE)))`;
const grid = []; for (let r = 0; r < 3 * 54 + 4; r++) grid.push(['', '', '', '', '', '']);
for (let k = 0; k < 3; k++) { const e = 3 + 54 * k; grid[e][0] = 'EMPLOYEE:'; for (let i = 2; i < 38; i++) grid[e + i][2] = F(e + i + 1); grid[e + 48][0] = 'TOTAL HOURS FOR WEEKENDING'; grid[e + 49][4] = '=A39'; }
grid[3 + 54 * 2 + 49][0] = 'Receipts this period: 9 ($1.00)'; // old note on Luis's block from an earlier submit
const ALL = T.tcPatches(grid, workers, START, rc); const P = ALL.filter(p => /^A\d+:F\d+$/.test(p.address));
assert.strictEqual(P[0].formulas[49][0], '', 'Ken: none');
assert.strictEqual(P[1].formulas[49][0], T.tcReceiptCell(rc['juan romero']), 'Juan');
assert.strictEqual(P[2].formulas[49][0], 'Receipts: Alpha card, nothing owed', 'Luis: old note replaced');
const L = ALL.filter(p => /^A\d+:A\d+$/.test(p.address));
assert.deepStrictEqual(J(L), [{ address: 'A108:A110', formulas: [['11/26 Maverik $40.12 – own money, pay back'], ['12/8 Home Depot $44.00 – Alpha card'], ['']] }, { address: 'A162:A164', formulas: [['12/1 AutoZone $20.00 – Alpha card'], [''], ['']] }], 'receipt lines in the blank rows under the note (Juan rows 108-110)');
assert.strictEqual(P[1].formulas[49][4], '=A39', 'the date formula next to it is kept');
const P2 = T.tcPatches(grid, workers, START, {}).filter(p => p.address.startsWith('A'));
assert.strictEqual(P2[2].formulas[49][0], '', 'receipts gone: old note cleared');
const g4 = grid.map(r => r.slice()); g4[107][0] = '11/26 Maverik $40.12 – own money, pay back'; g4[108][0] = '12/8 Home Depot $44.00 – Alpha card';
assert.deepStrictEqual(J(T.tcPatches(g4, workers, START, {}).filter(p => /^A\d+:A\d+$/.test(p.address))), [{ address: 'A108:A110', formulas: [[''], [''], ['']] }], 'receipts gone: old lines cleared');
assert.deepStrictEqual(J(T.tcPatches(g4, workers, START, rc).filter(p => p.address === 'A108:A110')[0].formulas), J(L[0].formulas), 'run twice: same lines');
const g5 = grid.map(r => r.slice()); g5[108][0] = 'Josh: paid 12/9';
assert.strictEqual(T.tcPatches(g5, workers, START, rc).filter(p => p.address === 'A108:A110').length, 0, 'office text under the note: lines left alone');
const g2 = grid.map(r => r.slice()); g2[3 + 54 + 49][0] = 'Office note: call Juan';
assert.strictEqual(T.tcPatches(g2, workers, START, rc).filter(p => p.address.startsWith('A'))[1].formulas[49][0], 'Office note: call Juan', 'someone else\'s text there is never overwritten');
const g3 = grid.map(r => r.slice()); g3[3 + 54 + 48][0] = 'SOMETHING ELSE';
assert.strictEqual(T.tcPatches(g3, workers, START, rc).filter(p => p.address.startsWith('A'))[1].formulas[49][0], '', 'a card laid out differently gets no note');
ok('Excel: note under each worker\'s totals, old note cleared, other text and other layouts left alone, same result when run twice');

assert.ok(/const rc = db\.receipts \? tcReceipts\(workers, await db\.receipts\(card\.period_start, tcEnd\(card\.period_start\)\), card\.period_start\) : \{\};\n\s*const patches = tcPatches\(grid, workers, card\.period_start, rc\);/.test(ts), 'filing passes receipts');
assert.ok(/const rn = tcReceiptTeamsHtml\(rc, links\);/.test(ts) && /\$\{text\.replace\(\/\[<>&\]\/g, ''\)\}<\/p>\$\{rn\}<attachment/.test(ts), 'Teams message carries the receipts');
assert.ok(/rcptLinks: async \(ids: string\[\]\) => ids\.length \? must\(sb\.from\('expense_filing'\)\.select\('expense_id,file_url'\)/.test(ts), 'links come from the filed copies');
assert.strictEqual((ts.match(/receipts: async \(a: string, b: string\) => must\(sb\.from\('expenses'\)\.select\('id,user_name,payee_name,amount,date,deleted_at,vendor,paid_with,job_name,cost_code'\)\.gte\('date', a\)\.lte\('date', b\)\.is\('deleted_at', null\)/g) || []).length, 4, 'filing, Teams, the Time Cards mailbox email and the Send all to Shayla post all read the period\'s receipts');
assert.ok(/numberFormat: \[\['General'\]\]/.test(ts) && /\/format\/font`, \{ color: '#C00000', bold: true \}/.test(ts), 'the note cell gets its own visible look');
assert.ok(/const blocks = patches\.filter\(\(p\) => \/\^A\\d\+:F\\d\+\$\/\.test\(p\.address\)\)/.test(ts), 'worker blocks are the A:F patches only');
assert.ok(/\/\^A\\d\+:A\\d\+\$\/\.test\(p\.address\) && !skip\(p\)/.test(ts), 'receipt lines get the visible look too');
ok('crew-sync wires receipts into filing and the Teams message, note cell made visible');

// Teams: each worker's receipts with a link to the filed copy (only https links; text escaped)
{
  const ex = [{ id: 'a', user_name: 'Juan romero', amount: 10.7, date: '2026-12-07', vendor: 'AutoZone', paid_with: 'own' }, { id: 'b', user_name: 'Juan romero', amount: 61.99, date: '2026-12-07', vendor: 'Home <Depot>', paid_with: 'card' }];
  const r2 = T.tcReceipts(workers, ex, START);
  assert.strictEqual(r2['juan romero'].items[0].id, 'a');
  assert.strictEqual(T.tcReceiptTeamsHtml(r2, { a: 'https://x.sharepoint.com/r/a.pdf', b: 'javascript:alert(1)' }),
    '<p><b>Receipts – Juan Romero: reimburse $10.70 (paid with own money)</b><br>• 12/7 AutoZone $10.70 – own money, pay back <a href="https://x.sharepoint.com/r/a.pdf">receipt</a><br>• 12/7 Home &lt;Depot&gt; $61.99 – Alpha card</p>');
  assert.strictEqual(T.tcReceiptTeamsHtml({}, {}), '');
  const r3 = T.tcReceipts(workers, [{ id: 'c', user_name: 'Juan romero', amount: 61.99, date: '2026-12-07', vendor: 'Home Depot', paid_with: 'own', job_name: '328 Dalling Hangar', cost_code: '121' }], START);
  assert.deepStrictEqual(T.tcReceiptLines(r3['juan romero']), ['12/7 Home Depot $61.99 · 328 Dalling Hangar · code 121 – own money, pay back'], 'job and cost code on each line');
  assert.ok(T.tcRcptLineRe.test(T.tcReceiptLines(r3['juan romero'])[0]));
  ok('Teams message: who, what to pay back, each receipt with a link to its filed copy');
}
// app: office sees each worker's receipts on the time card; the PDF gets a Receipts page; field users see nothing
{
  const grabF = n => { const m = html.match(new RegExp('\\n(async )?function ' + n + '\\([^]*?\\n(?=(async )?function |const |/\\*)')); assert.ok(m, n); return m[0]; };
  const kf = html.match(/const tcRcptKey=[^\n]*\n/)[0], hd = html.match(/const tcRcptHead=[^\n]*\n/)[0];
  const A = new Function('vl', 'tcMoney', 'num', kf + hd + grabF('tcRcptOf') + ';return {tcRcptOf,tcRcptHead};')((e) => e, (n) => '$' + n.toFixed(2), Number);
  const L = [{ id: 'a', payee_name: 'Juan  Romero', user_name: 'Ken', amount: 61.99, date: '2026-12-07', paid_with: 'card' }, { id: 'b', user_name: 'juan romero', amount: 10.7, date: '2026-12-06', paid_with: 'own' }, { id: 'c', user_name: 'Luis', amount: 5, date: '2026-12-01' }];
  const o = A.tcRcptOf({ name: 'Juan romero' }, L);
  assert.deepStrictEqual(o.it.map(r => r.id), ['b', 'a'], 'by worker name, oldest first');
  assert.strictEqual(A.tcRcptHead(o), 'pay back $10.70');
  assert.strictEqual(A.tcRcptHead(A.tcRcptOf({ name: 'Luis' }, L)), 'Alpha card, nothing owed');
  assert.ok(/function tcRcptDecorate\(c\)\{if\(!c\|\|!tcSeeMoney\(\)/.test(html) && /async function tcRcptPdfPage\(doc,c\)\{if\(!c\|\|!tcSeeMoney\(\)\)return;/.test(html), 'office only');
  assert.ok(html.includes("tcPaySet(c);tcRcptDecorate(c);"), 'drawn after each time card render');
  assert.ok(html.includes("  if(typeof tcRcptPdfPage==='function')await tcRcptPdfPage(doc,c);\n  return doc.output('blob');"), 'PDF gets the Receipts page last');
  assert.ok(/const tcRcptWhere=r=>/.test(html) && /tcMoney\(num\(r\.amount\)\)\+' · '\+tcRcptWhere\(r\)/.test(html) && /doc\.text\(tcRcptWhere\(r\),84,y\+11\)/.test(html), 'box and PDF show job + code');
  assert.ok(html.includes("deleted_at,job_id,job_name,cost_code')"), 'app reads job + code');
  ok('app: receipts box per worker (office only), Receipts page on the PDF');
}
// app: submitting again after Teams already got it asks first; Cancel = Excel only
assert.ok(html.includes("const skipTeams=!!(up.pdf_path&&c.teams_sent_at&&c.status==='submitted')&&!await confirmBox(vl('Send the PDF to the office in Teams again?"), 'asks only when it was already sent');
assert.ok(html.includes('up.submitted_at=now;if(skipTeams)up.teams_sent_at=now;'), 'No: marked as sent at the same time, so crew-sync files the Excel but sends nothing');
assert.ok(/teams_sent_at < c\.submitted_at/.test(ts), 'crew-sync only sends when teams_sent_at is older than submitted_at');
ok('submitting again asks before sending to Teams again');
{ // a sub's worker (Works for): own-money receipts go on the sub's work order, not "reimburse" (Ken, Dec 10); Alpha employees unchanged
  const ws = [{ name: 'Juan romero', sub: 'Alvarez Construction', days: {} }, { name: 'Ken VanSickle', days: {} }];
  const ex = [{ id: 's1', user_name: 'Juan romero', amount: 10.7, date: '2026-12-07', vendor: 'AutoZone', paid_with: 'own' }, { id: 'e1', user_name: 'Ken VanSickle', amount: 20, date: '2026-12-07', vendor: 'Maverik', paid_with: 'own' }];
  const r = T.tcReceipts(ws, ex, START);
  assert.strictEqual(T.tcReceiptCell(r['juan romero']), 'Receipts: $10.70 on Alvarez Construction WO, see below');
  assert.strictEqual(T.tcReceiptCell(r['ken vansickle']), 'Receipts: reimburse $20.00, see below', 'employee note unchanged');
  const L = T.tcReceiptLines(r['juan romero']);
  assert.ok(/own money, on sub WO$/.test(L[0]) && T.tcRcptLineRe.test(L[0]), L[0]);
  assert.ok(/Alvarez Construction work order/.test(T.tcReceiptTeamsHtml(r)) && /reimburse \$20\.00/.test(T.tcReceiptTeamsHtml(r)));
  ok('sub worker receipts say "on the sub\'s work order"; employee receipts still say reimburse');
}
console.log(n + ' receipts note tests passed');

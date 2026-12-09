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
    .replace(/: Record<string, TcRcpt>/g, '').replace(/: TcRcpt\b/g, '')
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
const T = new Function(code + ';return { tcReceipts, tcReceiptNote, tcReceiptCell, tcPatches };')();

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
assert.deepStrictEqual(J(rc['juan romero']), { name: 'Juan romero', n: 2, cents: 8412, own: 4012, items: [{ d: '2026-11-26', vendor: 'Maverik', cents: 4012, own: true }, { d: '2026-12-08', vendor: 'Home Depot', cents: 4400, own: false }] });
assert.deepStrictEqual(J(rc['luis duarte']), { name: 'Luis Duarte', n: 1, cents: 2000, own: 0, items: [{ d: '2026-12-01', vendor: 'AutoZone', cents: 2000, own: false }] });
assert.deepStrictEqual(Object.keys(rc).sort(), ['juan romero', 'luis duarte']);
ok('receipts in the pay period, by worker name (any capitals/spaces), turn-in-for counts for the worker, deleted and other periods left out');

assert.strictEqual(T.tcReceiptNote(rc), 'Receipts: Juan romero – reimburse $40.12 (paid with own money), 2 receipts $84.12; Luis Duarte – Alpha card, nothing to reimburse, 1 receipt $20.00. See Expenses.');
assert.strictEqual(T.tcReceiptNote({}), '', 'nobody has receipts: no line');
assert.strictEqual(T.tcReceiptCell(rc['juan romero']), 'Receipts: reimburse $40.12 (paid with own money). 11/26 Maverik $40.12 own; 12/8 Home Depot $44.00 Alpha card. See Expenses.');
ok('note says what to do (reimburse own money or nothing), lists each receipt, points to Expenses');

// Excel: the note goes under TOTAL HOURS FOR WEEKENDING in each worker's block (rows like the real cards)
const F = r => `=IF(B${r}="","",(VLOOKUP(B${r},Codes!A$2:B$29,2,FALSE)))`;
const grid = []; for (let r = 0; r < 3 * 54 + 4; r++) grid.push(['', '', '', '', '', '']);
for (let k = 0; k < 3; k++) { const e = 3 + 54 * k; grid[e][0] = 'EMPLOYEE:'; for (let i = 2; i < 38; i++) grid[e + i][2] = F(e + i + 1); grid[e + 48][0] = 'TOTAL HOURS FOR WEEKENDING'; grid[e + 49][4] = '=A39'; }
grid[3 + 54 * 2 + 49][0] = 'Receipts this period: 9 ($1.00)'; // old note on Luis's block from an earlier submit
const P = T.tcPatches(grid, workers, START, rc).filter(p => p.address.startsWith('A'));
assert.strictEqual(P[0].formulas[49][0], '', 'Ken: none');
assert.strictEqual(P[1].formulas[49][0], T.tcReceiptCell(rc['juan romero']), 'Juan');
assert.strictEqual(P[2].formulas[49][0], 'Receipts: Alpha card, nothing to reimburse. 12/1 AutoZone $20.00 Alpha card. See Expenses.', 'Luis: old note replaced');
assert.strictEqual(P[1].formulas[49][4], '=A39', 'the date formula next to it is kept');
const P2 = T.tcPatches(grid, workers, START, {}).filter(p => p.address.startsWith('A'));
assert.strictEqual(P2[2].formulas[49][0], '', 'receipts gone: old note cleared');
const g2 = grid.map(r => r.slice()); g2[3 + 54 + 49][0] = 'Office note: call Juan';
assert.strictEqual(T.tcPatches(g2, workers, START, rc).filter(p => p.address.startsWith('A'))[1].formulas[49][0], 'Office note: call Juan', 'someone else\'s text there is never overwritten');
const g3 = grid.map(r => r.slice()); g3[3 + 54 + 48][0] = 'SOMETHING ELSE';
assert.strictEqual(T.tcPatches(g3, workers, START, rc).filter(p => p.address.startsWith('A'))[1].formulas[49][0], '', 'a card laid out differently gets no note');
ok('Excel: note under each worker\'s totals, old note cleared, other text and other layouts left alone, same result when run twice');

assert.ok(/const rc = db\.receipts \? tcReceipts\(workers, await db\.receipts\(card\.period_start, tcEnd\(card\.period_start\)\), card\.period_start\) : \{\};\n\s*const patches = tcPatches\(grid, workers, card\.period_start, rc\);/.test(ts), 'filing passes receipts');
assert.ok(/const rn = db\.receipts \? tcReceiptNote\(/.test(ts) && /\$\{rn \? `<p>\$\{rn\.replace/.test(ts), 'Teams message carries the line');
assert.strictEqual((ts.match(/receipts: async \(a: string, b: string\) => must\(sb\.from\('expenses'\)\.select\('user_name,payee_name,amount,date,deleted_at,vendor,paid_with'\)\.gte\('date', a\)\.lte\('date', b\)\.is\('deleted_at', null\)/g) || []).length, 2, 'both filing and Teams read the period\'s receipts');
assert.ok(/numberFormat: \[\['General'\]\]/.test(ts) && /\/format\/font`, \{ color: '#C00000', bold: true \}/.test(ts), 'the note cell gets its own visible look');
ok('crew-sync wires receipts into filing and the Teams message, note cell made visible');

// app: submitting again after Teams already got it asks first; Cancel = Excel only
assert.ok(html.includes("const skipTeams=!!(up.pdf_path&&c.teams_sent_at&&c.status==='submitted')&&!await confirmBox(vl('Send the PDF to the office in Teams again?"), 'asks only when it was already sent');
assert.ok(html.includes('up.submitted_at=now;if(skipTeams)up.teams_sent_at=now;'), 'No: marked as sent at the same time, so crew-sync files the Excel but sends nothing');
assert.ok(/teams_sent_at < c\.submitted_at/.test(ts), 'crew-sync only sends when teams_sent_at is older than submitted_at');
ok('submitting again asks before sending to Teams again');
console.log(n + ' receipts note tests passed');

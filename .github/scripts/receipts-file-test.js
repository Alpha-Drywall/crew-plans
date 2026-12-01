// Receipt filing (crew-sync action 'receipts'): the file name and folder in SharePoint OFFICE FOLDERS/Receipts/<year>, the Teams note,
// what still needs doing for each receipt (file, new / updated / deleted note, nothing), the cost code names matching the app's picker,
// and the app side: saving nudges the server, a delete waits out the Undo, the receipt shows where it was filed, the office sets the Teams address.
const fs = require('fs');
const assert = require('assert');
const R = require('../../supabase/functions/crew-sync/receipts.js');
const html = fs.readFileSync('index.html', 'utf8');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
let n = 0; const ok = s => { n++; console.log('ok - ' + s); };

const r0 = { id: 'r1', user_name: 'Juan Romero', payee_name: 'Juan Romero', entered_by_name: 'Ken', date: '2026-11-30', amount: 64.1, vendor: 'Maverik', category: 'Gas',
  paid_with: 'card', job_name: '328 - DALLING HANGAR', cost_code: '111', note: '', receipt_path: 'expenses/u/r1.jpg', created_at: '2026-12-01T16:00:00Z', updated_at: '2026-12-01T16:00:00Z' };

// names and folders (Ken's example: 11-30-26 Maverik $64.10 Juan.jpg)
assert.strictEqual(R.rcptFileName(r0), '11-30-26 Maverik $64.10 Juan.jpg');
assert.strictEqual(R.rcptFolder(r0), 'OFFICE FOLDERS/Receipts/2026');
assert.strictEqual(R.rcptPath(Object.assign({}, r0, { date: '2027-01-02' })), 'OFFICE FOLDERS/Receipts/2027/1-2-27 Maverik $64.10 Juan.jpg');
assert.strictEqual(R.rcptFileName(Object.assign({}, r0, { vendor: 'Home Depot #4402 / Elko', amount: 1234.5 })), '11-30-26 Home Depot 4402 Elko $1,234.50 Juan.jpg');
assert.strictEqual(R.rcptFileName(Object.assign({}, r0, { vendor: '', amount: null, payee_name: null, user_name: 'Ken' })), '11-30-26 Ken.jpg');
assert.ok(!/["*:<>?\\|#%]/.test(R.rcptFileName(Object.assign({}, r0, { vendor: 'A:B*C?"D<E>|#%' })).replace(/\$/g, '')), 'no characters SharePoint refuses');
ok('file name M-D-YY Store $amount First name, in Receipts/<year of the receipt>, SharePoint-safe');

// the Teams note
const h = R.rcptTeamsHtml(r0, { fileUrl: 'https://sp/x.jpg', fileName: '11-30-26 Maverik $64.10 Juan.jpg', imgRef: '1' });
['Juan Romero (entered by Ken)', '11/30/26 · Maverik · $64.10', '328 - DALLING HANGAR', '111 Framing', 'Alpha card', 'href="https://sp/x.jpg"', '../hostedContents/1/$value'].forEach(t => assert.ok(h.includes(t), 'note has ' + t));
assert.ok(R.rcptTeamsHtml(Object.assign({}, r0, { paid_with: 'own', job_name: '', cost_code: '' }), {}).includes('Own money – reimburse'));
assert.ok(R.rcptTeamsHtml(Object.assign({}, r0, { job_name: '' }), {}).includes('No job (office)'));
assert.ok(/DELETED/.test(R.rcptTeamsHtml(r0, { kind: 'deleted', imgRef: '1' })) && !/hostedContents/.test(R.rcptTeamsHtml(r0, { kind: 'deleted', imgRef: '1' })), 'deleted note, no photo');
assert.ok(/UPDATED/.test(R.rcptTeamsHtml(r0, { kind: 'updated' })));
assert.ok(R.rcptTeamsHtml(Object.assign({}, r0, { vendor: '<b>x</b>' }), {}).includes('&lt;b&gt;x&lt;/b&gt;'), 'typed text is escaped');
ok('Teams note: who (and who entered it), date · store · amount, job, cost code, card or reimburse, link to the filed copy, the photo inline');

// cost code names = the app's Expenses picker
const EXP_CC = eval((html.match(/^const EXP_CC=(\[.*?\]);$/m) || [])[1]);
assert.ok(EXP_CC && EXP_CC.length >= 8, 'EXP_CC found');
EXP_CC.forEach(([c, l]) => assert.strictEqual(R.CODES[c], l, 'code ' + c));
ok('cost code names match the app picker (' + EXP_CC.length + ')');

// what to do
const o = { to: 'office@alpha-drywall.com', since: '2026-12-01T00:00:00Z' };
const T = (r, f, oo) => R.rcptTodo(r, f, oo || o);
assert.deepStrictEqual(T(r0, null), { file: true, teams: null }, 'new receipt: file first, note after');
const filed = { filed_ver: r0.updated_at, filed_at: 'x', file_tries: 1 };
assert.deepStrictEqual(T(r0, filed), { file: false, teams: 'new' }, 'filed: note goes');
const sent = Object.assign({}, filed, { teams_sent_at: 'x', teams_ver: r0.updated_at });
assert.deepStrictEqual(T(r0, sent), { file: false, teams: null }, 'done: nothing');
const ed = Object.assign({}, r0, { updated_at: '2026-12-01T17:00:00Z', amount: 65 });
assert.deepStrictEqual(T(ed, sent), { file: true, teams: null }, 'edited: refile first');
assert.deepStrictEqual(T(ed, Object.assign({}, sent, { filed_ver: ed.updated_at })), { file: false, teams: 'updated' }, 'then one Updated note');
const del = Object.assign({}, r0, { deleted_at: 'y', updated_at: '2026-12-01T18:00:00Z' });
assert.deepStrictEqual(T(del, sent), { file: false, teams: 'deleted' }, 'deleted after sent: one Deleted note, file left');
assert.deepStrictEqual(T(del, Object.assign({}, sent, { teams_deleted_at: 'z' })), { file: false, teams: null });
assert.deepStrictEqual(T(del, null), { file: false, teams: null }, 'deleted before anything: nothing');
const nophoto = Object.assign({}, r0, { receipt_path: null });
assert.deepStrictEqual(T(nophoto, null), { file: false, teams: 'new' }, 'no photo: note right away');
const old = Object.assign({}, r0, { created_at: '2026-11-30T10:00:00Z' });
assert.deepStrictEqual(T(old, filed), { file: false, teams: null }, 'turned in before Teams was turned on: filed only');
assert.deepStrictEqual(T(r0, filed, { to: '', since: o.since }), { file: false, teams: null }, 'no Teams address: filed only');
assert.deepStrictEqual(T(r0, { file_tries: 6 }), { file: false, teams: 'new' }, 'filing gave up after 6 tries: the note still goes (with the photo, no link)');
assert.deepStrictEqual(T(r0, Object.assign({}, filed, { teams_tries: 4 })), { file: false, teams: null }, 'Teams gave up after 4 tries');
ok('what to do: file, then New / Updated / Deleted note once each; older receipts filed only; retries capped');

// server wiring
assert.ok(/import '\.\/receipts\.js';/.test(ts) && /export async function fileReceipts\(/.test(ts), 'crew-sync imports receipts.js and has fileReceipts');
assert.ok(/action === 'reports' \|\| action === 'timecards' \|\| action === 'receipts'/.test(ts), 'any signed-in login may nudge receipts');
assert.ok(/if \(action === 'receipts' \|\| action === 'all'\) out\.receipts = await fileReceipts/.test(ts), 'receipts run on the nudge and the nightly all');
assert.ok(/from\('expense_filing'\)/.test(ts) && !/from\('expenses'\)\.(update|upsert|insert)/.test(ts), 'status goes to expense_filing; the server never writes the expenses row');
assert.ok(/conflictBehavior=rename/.test(ts) && /hostedContents/.test(ts) && /teamsChat\(g, to\)/.test(ts), 'never overwrites another file; photo inline; same 1:1 chat');
assert.ok(fs.existsSync('docs/expenses-filing.sql') && /create table if not exists public\.expense_filing/.test(fs.readFileSync('docs/expenses-filing.sql', 'utf8')), 'setup SQL');
ok('server: receipts action, status table, no overwrites, setup SQL');

// app side
assert.ok(/if\(!off\)expNudge\(\);\n    if\(done\)done\(saved,off\);/.test(html), 'saving a receipt nudges the server');
assert.ok(/expNudge\(15000\)/.test(html), 'a delete waits out the Undo before telling the office');
assert.ok(/function expNudge\(ms\)\{if\(S\.asUser\|\|navigator\.onLine===false\)return;/.test(html), 'never from view-as / practice or offline');
assert.ok(/expFilingFill\(m,r\)/.test(html) && /data-fil/.test(html), 'the receipt shows where it was filed');
assert.ok(/data-rto/.test(html) && /key:'receipts'/.test(html), 'office sets the Teams address on the Microsoft connection page');
ok('app: save nudges, delete waits for Undo, filing status on the receipt, Teams address setting');

console.log(n + ' tests passed');

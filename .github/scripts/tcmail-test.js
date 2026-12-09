// Alpha Time Cards mailbox (timecards@alpha-drywall.com).
//  - tcmail.js (crew-sync): which cards / receipts still need their email, subjects, the card email body (hours only, receipts, Excel link).
//  - index.ts wiring: the mailbox only when office_settings 'tc_mail' exists, after filing.
//  - index.html: the app never writes the mail_* columns (works before the SQL is run). Printing is PR 353, not here.
const fs = require('fs');
const assert = require('assert');
const M = require('../../supabase/functions/crew-sync/tcmail.js');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
const sql = fs.readFileSync('docs/timecards-mail.sql', 'utf8');
let n = 0; const ok = s => { n++; console.log('ok - ' + s); };

// ---- settings ----
assert.strictEqual(M.mailSet(null), null, 'no settings row = nothing emailed');
assert.deepStrictEqual(M.mailSet({ since: '2026-12-09T00:00:00Z' }), { to: 'timecards@alpha-drywall.com', from: 'timecards@alpha-drywall.com', since: '2026-12-09T00:00:00Z' });
assert.strictEqual(M.mailSet({ to: '' }), null, 'blank address turns it off');
assert.strictEqual(M.mailSet({ to: 'nope' }), null);
assert.strictEqual(M.mailSet({ to: 'a@b.com', from: 'c@d.com' }).from, 'c@d.com');
ok('mailbox settings: default timecards@, blank or bad address = off');

// ---- which cards need an email ----
const set = M.mailSet({ to: 'timecards@alpha-drywall.com', since: '2026-12-09T00:00:00Z' });
const c0 = { id: 'c1', status: 'submitted', submitted_at: '2026-12-09T18:00:00Z', filed_at: '2026-12-09T18:01:00Z', foreman: 'Hugo Aguas', period_start: '2026-11-25' };
assert.strictEqual(M.cardTodo(c0, set), 'new');
assert.strictEqual(M.cardTodo(c0, null), null, 'off');
assert.strictEqual(M.cardTodo(Object.assign({}, c0, { status: 'draft' }), set), null, 'drafts never');
assert.strictEqual(M.cardTodo(Object.assign({}, c0, { submitted_at: '2026-12-08T18:00:00Z', filed_at: '2026-12-08T18:01:00Z' }), set), null, 'before "since": not emailed');
assert.strictEqual(M.cardTodo(Object.assign({}, c0, { filed_at: null }), set), null, 'waits for the Excel filing');
assert.strictEqual(M.cardTodo(Object.assign({}, c0, { filed_at: null, file_tries: 6 }), set), 'new', 'filing gave up: email anyway');
assert.strictEqual(M.cardTodo(Object.assign({}, c0, { mail_sent_at: '2026-12-09T18:02:00Z' }), set), null, 'sent');
assert.strictEqual(M.cardTodo(Object.assign({}, c0, { mail_sent_at: '2026-12-09T17:00:00Z' }), set), 'updated', 'submitted again after it was sent');
assert.strictEqual(M.cardTodo(Object.assign({}, c0, { mail_tries: 4, mail_tried_at: '2026-12-09T18:05:00Z' }), set), null, '4 failed tries: stop');
assert.strictEqual(M.cardTodo(Object.assign({}, c0, { mail_tries: 4, mail_tried_at: '2026-12-09T17:05:00Z' }), set), 'new', 'a new submit starts over');
ok('card email: submitted after "since", after filing, once per submit, 4 tries');

// ---- the card email ----
const card = Object.assign({}, c0, { workers: [
  { name: 'Hugo Aguas', rate: '47', days: { 0: [{ job: '315', name: 'D.I. Perry', code: '142', hrs: '10' }], 1: [{ kind: 'off' }], 3: [{ kind: 'vac', code: '', hrs: 8 }] } },
  { name: 'Juan Romero', sub: 'Alvarez Construction', days: { 2: [{ job: '328', name: 'Dalling <Hangar>', code: '112', hrs: 6.5 }] } }] });
assert.strictEqual(M.cardSubject(card, 'new'), 'Time card – Hugo Aguas – 11/25–12/8/26');
assert.strictEqual(M.cardSubject(card, 'updated'), 'Time card – Hugo Aguas – 11/25–12/8/26 (updated)');
const rc = { 'juan romero': { name: 'Juan Romero', n: 2, cents: 7269, own: 1070, items: [{ id: 'e2', d: '2026-12-01', vendor: 'Home Depot', cents: 6199, own: false }, { id: 'e1', d: '2026-11-30', vendor: 'Maverik', cents: 1070, own: true }] } };
const h = M.cardHtml(card, { kind: 'new', receipts: rc, links: { e1: 'https://sp/r1.pdf', e2: 'javascript:alert(1)' }, fileName: 'Timecards/Hugo/Hugo 2026 Timecards 12.8.26.xlsx', fileUrl: 'https://sp/x.xlsx', submittedText: '12/9, 11:00 AM' });
['2 workers · 24.5 hrs', 'Hugo Aguas</b> – 18 hrs', '11/25/26', 'D.I. Perry', '10.00', 'Vacation', 'Juan Romero</b> (Alvarez Construction) – 6.5 hrs', 'Dalling &lt;Hangar&gt;', '11/27/26',
  'Receipts: reimburse $10.70', '11/30 Maverik $10.70 – own money, pay back', 'href="https://sp/r1.pdf"', '12/1 Home Depot $61.99 – Alpha card', 'href="https://sp/x.xlsx"', 'Hugo 2026 Timecards 12.8.26.xlsx']
  .forEach(t => assert.ok(h.includes(t), 'email has ' + t));
assert.ok(!h.includes('javascript:'), 'only https links');
assert.ok(!/\$47|47\.00|rate/i.test(h.replace('rates and totals are on the printed time cards', '')), 'no wages in the email');
assert.ok(h.indexOf('11/30 Maverik') < h.indexOf('12/1 Home Depot'), 'receipts oldest first');
ok('card email: day by day hours per worker, job / code totals, receipts with links, Excel link, no wages, typed text escaped');

// ---- receipts ----
const r0 = { id: 'e1', user_name: 'Juan Romero', date: '2026-11-30', amount: 10.7, vendor: 'Maverik', paid_with: 'own', receipt_path: 'x.jpg', created_at: '2026-12-09T15:00:00Z', updated_at: '2026-12-09T15:00:00Z' };
const f0 = { filed_ver: '2026-12-09T15:00:00Z' };
assert.strictEqual(M.rcptTodo(r0, f0, set), 'new');
assert.strictEqual(M.rcptTodo(r0, {}, set), null, 'waits for the filed copy');
assert.strictEqual(M.rcptTodo(Object.assign({}, r0, { receipt_path: null }), {}, set), 'new', 'no photo: nothing to wait for');
assert.strictEqual(M.rcptTodo(r0, Object.assign({}, f0, { mail_ver: '2026-12-09T15:00:00Z' }), set), null, 'sent');
assert.strictEqual(M.rcptTodo(Object.assign({}, r0, { updated_at: '2026-12-09T16:00:00Z' }), { filed_ver: '2026-12-09T16:00:00Z', mail_ver: '2026-12-09T15:00:00Z' }, set), 'updated');
assert.strictEqual(M.rcptTodo(Object.assign({}, r0, { deleted_at: '2026-12-09T16:00:00Z' }), f0, set), null, 'deleted: no email');
assert.strictEqual(M.rcptTodo(Object.assign({}, r0, { created_at: '2026-12-01T00:00:00Z' }), f0, set), null, 'before "since"');
assert.strictEqual(M.rcptTodo(r0, Object.assign({}, f0, { mail_tries: 4, mail_tried_ver: r0.updated_at }), set), null, '4 tries');
assert.strictEqual(M.rcptSubject(r0, 'new'), 'Receipt – Juan Romero – 11/30/26 Maverik $10.70 – REIMBURSE');
assert.strictEqual(M.rcptSubject(Object.assign({}, r0, { paid_with: 'card', payee_name: 'Hugo' }), 'updated'), 'Receipt – Hugo – 11/30/26 Maverik $10.70 – Alpha card (updated)');
ok('receipt email: after filing, once per edit, never for deleted or old ones; subject says reimburse or Alpha card');

// ---- index.ts wiring ----
assert.ok(/import '\.\/tcmail\.js';/.test(ts) && /const TcMail = \(globalThis as any\)\.TcMail;/.test(ts), 'tcmail.js loaded');
assert.ok(/eq\('key', 'tc_mail'\)/.test(ts), "reads office_settings 'tc_mail'");
const iFile = ts.indexOf("if (action === 'timecards' || action === 'all') out.timecards = await fileTimecards"), iMail = ts.indexOf('out.mail = await mailTimecards');
assert.ok(iFile > 0 && iMail > iFile, 'cards are emailed after filing in the same run');
assert.ok(/\}, undefined, await tcMail\(\)\);/.test(ts), 'receipts get the mailbox settings');
assert.ok(!/tc_packet/.test(ts), 'no print packet here (PR 353 prints)');
assert.ok(/contentType: 'HTML'/.test(ts) && /Array\.isArray\(att\)/.test(ts), 'sendMail: HTML body and several attachments');
// the server never writes mail columns unless the settings row (added by the SQL) exists
assert.ok(/if \(mail && mk\)/.test(ts) && /if \(!mail\) return out;/.test(ts), 'mail columns only touched when tc_mail is set up');
['mail_sent_at', 'mail_error', 'mail_tries', 'mail_tried_at', 'mail_ver', 'mail_tried_ver', "'tc_mail'", 'timecards@alpha-drywall.com', 'add column if not exists'].forEach(t => assert.ok(sql.includes(t), 'SQL has ' + t));
ok('server: mailbox only when set up, after filing; SQL adds the columns and settings');

// ---- index.html ----
assert.ok(!/mail_(sent_at|tries|error|ver|tried)/.test(html), 'the app never writes mail_* (works before the SQL is run)');
assert.ok(!/tcPkt|tcPacketBuild|tc_packet/.test(html), 'no print packet in the app (PR 353 prints)');
ok('app: untouched by the mailbox, nothing to run first');
console.log('\n' + n + ' checks passed');

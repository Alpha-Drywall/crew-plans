// Alpha Time Cards mailbox and print packet.
//  - tcmail.js (crew-sync): which cards / receipts still need their email, subjects, the card email body (hours only, receipts, Excel link),
//    packet file names (Ready to Print Time Cards, by period end like the Excel tabs), packet signature and the kept status.
//  - index.ts wiring: the mailbox only when office_settings 'tc_mail' exists, after filing, the tc_packet action (office only, file + email).
//  - index.html: the print packet. Each worker's printed card, then right after it that worker's reimbursement receipts (own money only),
//    cards ordered by foreman, Alpha employees and subcontractors in two PDFs, built on its own only when nothing is missing and the period is over.
const fs = require('fs');
const vm = require('vm');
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

// ---- packet ----
assert.deepStrictEqual(M.packetNames('2026-11-25'), { folder: 'Timecards/Ready to Print Time Cards', alpha: 'Alpha Employees Time Cards 12.8.26.pdf', sub: 'Subcontractor Time Cards 12.8.26.pdf', tag: '12.8.26' });
assert.strictEqual(M.packetSig([{ id: 'b', status: 'submitted', submitted_at: 't2' }, { id: 'a', status: 'submitted', submitted_at: 't1' }, { id: 'c', status: 'draft' }]), 'a@t1,b@t2');
const pm = M.packetMail('2026-11-25', [{ kind: 'alpha', name: 'Alpha Employees Time Cards 12.8.26.pdf', url: 'https://sp/a.pdf', pages: 9, people: 7 }, { kind: 'sub', name: 'Subcontractor Time Cards 12.8.26.pdf', url: '', pages: 1, people: 1 }], false);
assert.strictEqual(pm.subject, 'Time cards ready to print – 11/25–12/8/26');
['href="https://sp/a.pdf"', '7 people, 9 pages', '1 person, 1 page', 'too big to attach', 'followed by their reimbursement receipts'].forEach(t => assert.ok(pm.html.includes(t), 'packet email has ' + t));
const many = {}; for (let i = 1; i <= 10; i++) Object.assign(many, M.packetKeep(many, '2026-' + String(i).padStart(2, '0') + '-01', { at: i }));
assert.strictEqual(Object.keys(M.packetKeep(many, '2026-11-01', { at: 11 })).length, 8, 'keeps the last 8 periods');
assert.ok(M.packetKeep(many, '2026-11-01', { at: 11 })['2026-11-01'], 'newest kept');
ok('packet: names by period end in Ready to Print Time Cards, signature of the submitted cards, email with links / attachments, last 8 kept');

// ---- index.ts wiring ----
assert.ok(/import '\.\/tcmail\.js';/.test(ts) && /const TcMail = \(globalThis as any\)\.TcMail;/.test(ts), 'tcmail.js loaded');
assert.ok(/eq\('key', 'tc_mail'\)/.test(ts), "reads office_settings 'tc_mail'");
const iFile = ts.indexOf("if (action === 'timecards' || action === 'all') out.timecards = await fileTimecards"), iMail = ts.indexOf('out.mail = await mailTimecards');
assert.ok(iFile > 0 && iMail > iFile, 'cards are emailed after filing in the same run');
assert.ok(/\}, undefined, await tcMail\(\)\);/.test(ts), 'receipts get the mailbox settings');
assert.ok(/action === 'tc_packet'/.test(ts), 'tc_packet action');
const auth = ts.slice(ts.indexOf("if (action === 'reports' || action === 'timecards' || action === 'receipts')"), ts.indexOf("if (!ok) return json({ error: 'Office login required' }, 403);"));
assert.ok(!/tc_packet/.test(auth), 'tc_packet is not in the any-signed-in list (office only)');
assert.ok(ts.includes("[0-9a-f-]{36}\\/packets\\/[\\w.-]+\\.pdf$/i.test(path)"), 'only files from <user>/packets/ are read');
assert.ok(/size < 2_800_000/.test(ts), 'big packets go as links');
assert.ok(/contentType: 'HTML'/.test(ts) && /Array\.isArray\(att\)/.test(ts), 'sendMail: HTML body and several attachments');
// the server never writes mail columns unless the settings row (added by the SQL) exists
assert.ok(/if \(mail && mk\)/.test(ts) && /if \(!mail\) return out;/.test(ts), 'mail columns only touched when tc_mail is set up');
['mail_sent_at', 'mail_error', 'mail_tries', 'mail_tried_at', 'mail_ver', 'mail_tried_ver', "'tc_mail'", 'timecards@alpha-drywall.com', 'add column if not exists'].forEach(t => assert.ok(sql.includes(t), 'SQL has ' + t));
ok('server: mailbox only when set up, after filing; tc_packet office only, files and emails; SQL adds the columns and settings');

// ---- index.html: the packet ----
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
assert.ok(!/(^|\n)  .*\btcPacketBuild\b.*mail_tries/.test(src) && !/up=\{status:'submitted'[^}]*mail_/.test(src), 'the app never writes mail_* (works before the SQL is run)');

(async () => {
  const docs = [];
  const jsPDF = function () { const d = { pages: [[]], addPage() { this.pages.push([]); return this; }, output: () => ({ blob: d }) }; docs.push(d); return d; };
  const cards = [
    { id: 'k2', foreman: 'Tony', status: 'submitted', submitted_at: 't2', period_start: '2026-11-25', workers: [{ name: 'Tony', days: { 0: [{ job: '1', code: '142', hrs: 8 }] } }] },
    { id: 'k1', foreman: 'Hugo Aguas', status: 'submitted', submitted_at: 't1', period_start: '2026-11-25', workers: [
      { name: 'Hugo Aguas', days: { 0: [{ job: '315', code: '142', hrs: 10 }] } },
      { name: 'Juan Romero', days: { 1: [{ job: '315', code: '112', hrs: 9 }] } },
      { name: 'Nobody', days: {} },
      { name: 'Pedro', sub: 'Alvarez Construction', days: { 2: [{ job: '328', code: '112', hrs: 8 }] } }] }];
  const rcpts = [
    { id: 'e3', user_name: 'Juan Romero', date: '2026-12-02', amount: 20, vendor: 'Lowes', paid_with: 'own', receipt_path: 'p3' },
    { id: 'e1', user_name: 'Juan Romero', date: '2026-11-30', amount: 10.7, vendor: 'Maverik', paid_with: 'own', receipt_path: 'p1' },
    { id: 'e2', user_name: 'Hugo', payee_name: 'Juan Romero', date: '2026-12-01', amount: 61.99, vendor: 'Home Depot', paid_with: 'card' },
    { id: 'e4', user_name: 'Pedro', date: '2026-12-01', amount: 5, vendor: 'Chevron', paid_with: 'own' }];
  const calls = { put: [], pf: null };
  const names = ['num', 'r2', 'tcHrs', 'tcDayHrs', 'tcWHrs', 'tcKey', 'tcRcptKey', 'tcRcptOf', 'tcPktX', 'tcPktSig', 'tcPktOrder', 'tcPacketBuild', 'tcPktAuto', 'tcMissN', 'isoAddD'];
  const ctx = {
    S: { isAdmin: true, me: { id: 'u1' } }, TCP: { set: {}, busy: null, tried: {} }, window: { jspdf: { jsPDF } }, Math, Number, String, Object, Array, JSON, parseFloat, isFinite, Promise, Date,
    sb: new Proxy({}, { get: () => () => new Proxy({}, { get: (t, k) => () => t }) }),
    qAll: async () => cards, q: async () => [], tcRcptGet: async () => rcpts, loadPdfLib: async () => {},
    tcPdfPage: (doc, c, w, x) => doc.pages[doc.pages.length - 1].push('card ' + w.name + ' ' + x.paid + (w.sub ? ' sub' : '')),
    tcPktRcptPage: async (doc, r, who) => { doc.addPage(); doc.pages[doc.pages.length - 1].push('receipt ' + who + ' ' + r.vendor); },
    putFile: async (p) => { calls.put.push(p); return p; }, pfCall: async (b) => { calls.pf = b; return { at: 'now', sig: b.sig, files: b.files }; },
    tcToday: () => '2026-12-10', homeTabs: () => true, tcPktRun: (per) => { ctx.ran = (ctx.ran || []).concat(per); }, tcPktLoad: async () => ({}),
  };
  const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
  const r = await T.tcPacketBuild('2026-11-25');
  const flat = d => JSON.parse(JSON.stringify(d.pages.map(p => p.join(" | "))));
  assert.deepStrictEqual(flat(docs[0]), ['card Hugo Aguas 10', 'card Juan Romero 9', 'receipt Juan Romero Maverik', 'receipt Juan Romero Lowes', 'card Tony 8'],
    'Alpha: foremen A-Z, foreman first, each worker\'s reimbursement receipts right after his card (oldest first), Alpha-card receipts left out, no-hours workers left out');
  assert.deepStrictEqual(flat(docs[1]), ['card Pedro 8 sub', 'receipt Pedro Chevron'], 'subcontractors in their own PDF');
  assert.strictEqual(calls.put.length, 2); assert.ok(calls.put.every(p => /^u1\/packets\/2026-11-25_(alpha|sub)_\d+\.pdf$/.test(p)), 'saved under <user>/packets/');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(calls.pf.files.map(f => [f.kind, f.pages, f.people]))), [['alpha', 5, 3], ['sub', 2, 1]]);
  assert.strictEqual(calls.pf.action, 'tc_packet'); assert.strictEqual(calls.pf.sig, 'k1@t1,k2@t2');
  assert.ok(ctx.TCP.set['2026-11-25'], 'status kept');
  ok('packet: card then that worker\'s reimbursement receipts, in order; Alpha and subs split; filed through crew-sync');

  const x = T.tcPktX({ name: 'A', days: { 0: [{ job: '1', code: '142', hrs: '8' }, { kind: 'off' }], 4: [{ kind: 'vac', hrs: 8 }] } });
  assert.strictEqual(x.paid, 16); assert.strictEqual(x.on, false); assert.strictEqual(x.days[0].length, 1); assert.strictEqual(x.days[0][0].hrs, 8);
  const xb = T.tcPktX({ name: 'K', days: { 0: [{ hrs: 12 }] }, paid: { 0: [{ hrs: 8 }] }, bankRes: { on: true, paid: 80, start: 4 } });
  assert.strictEqual(xb.paid, 80); assert.strictEqual(xb.days[0][0].hrs, 8); assert.strictEqual(xb.on, true);
  ok('paper card days: as entered (no hours moved between days); banked-hours card prints its paid days');

  // on its own: only when the period is over, nothing missing, something in, and not already built for these cards
  const rowsIn = [{ st: 'in' }, { st: 'skip' }], rowsMiss = [{ st: 'in' }, { st: 'none' }];
  ctx.ran = []; ctx.TCP.set = {};
  T.tcPktAuto('2026-11-25', rowsMiss, cards); assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.ran)), [], 'someone missing: wait');
  T.tcPktAuto('2026-12-09', rowsIn, cards); assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.ran)), [], 'period not over: wait');
  T.tcPktAuto('2026-11-25', [{ st: 'skip' }], cards); assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.ran)), [], 'nothing in: wait');
  T.tcPktAuto('2026-11-25', rowsIn, cards); assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.ran)), ['2026-11-25'], 'all in: build');
  T.tcPktAuto('2026-11-25', rowsIn, cards); assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.ran)), ['2026-11-25'], 'once per session per set of cards');
  ctx.ran = []; ctx.TCP.tried = {}; ctx.TCP.set = { '2026-11-25': { sig: 'k1@t1,k2@t2' } };
  T.tcPktAuto('2026-11-25', rowsIn, cards); assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.ran)), [], 'already built for these cards');
  ctx.TCP.set = { '2026-11-25': { sig: 'k1@t0,k2@t2' } };
  T.tcPktAuto('2026-11-25', rowsIn, cards); assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.ran)), ['2026-11-25'], 'a card was submitted again: rebuild');
  ok('built on its own once every card is in for a finished pay period, again when a card changes');

  assert.ok(/return h\+tcPktHtml\(B\.per,B\.cards,n\)\+'<\/div>'\}/.test(src), 'packet line on the Missing time cards box');
  assert.ok(/tcPktAuto\(h\.per,tcMissRows\(h\.per,h\.fms,h\.cards,TCM\.set\),h\.cards\)/.test(src), 'Home check builds it too');
  assert.ok(/select\('id,owner,foreman,period_start,status,submitted_at,workers'\)/.test(src), 'missing box loads submitted_at for the signature');
  assert.ok(/function tcPdfPage\(doc,c,w,x\)\{/.test(src) && /tcPdfPage\(doc,c,w,x\);\n  if\(typeof tcRcptPdfPage==='function'\)await tcRcptPdfPage\(doc,c\);/.test(src), "Ken's PDF still drawn the same way");
  ok('app wiring: packet line and Build / Rebuild, Home check, Ken\'s PDF unchanged');
  console.log('\n' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

// Submitted time cards also go to the Alpha Office account in Teams (Ken, Dec 10: "when time is submitted can we send to folder as normal and
// also send to shayla in teams"; Shayla uses Alpha Office = office@alpha-drywall.com).
//  - tcmail.js: who gets it (office_settings 'tc_mail'.teams, default office@), the short Teams post (hours only, receipts, Excel link).
//  - index.ts: posted right after the card's email (after filing), a Teams failure never re-sends the email, Ken's PDF chat is not doubled.
//    The run-through part needs Node 22+ (type stripping); on older Node only the source checks run.
const fs = require('fs');
const assert = require('assert');
const M = require('../../supabase/functions/crew-sync/tcmail.js');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
let n = 0; const ok = s => { n++; console.log('ok - ' + s); };

assert.deepStrictEqual(M.teamsTo(null), ['office@alpha-drywall.com'], 'no setting: Alpha Office');
assert.deepStrictEqual(M.teamsTo({ to: 'timecards@alpha-drywall.com', since: 'x' }), ['office@alpha-drywall.com'], 'the live tc_mail row (no teams key): Alpha Office');
assert.deepStrictEqual(M.teamsTo({ teams: '' }), [], 'blank turns it off');
assert.deepStrictEqual(M.teamsTo({ teams: [] }), []);
assert.deepStrictEqual(M.teamsTo({ teams: 'Office@Alpha-Drywall.com, josh@alpha-drywall.com; nope, office@alpha-drywall.com' }), ['office@alpha-drywall.com', 'josh@alpha-drywall.com']);
assert.deepStrictEqual(M.mailSet({ since: '2026-12-09T00:00:00Z', teams: ['a@b.com'] }), { to: 'timecards@alpha-drywall.com', from: 'timecards@alpha-drywall.com', since: '2026-12-09T00:00:00Z' }, 'the mailbox settings are unchanged');
assert.deepStrictEqual(M.teamsFor({ pdf_path: 'x.pdf', teams_to: 'Office@alpha-drywall.com' }, ['office@alpha-drywall.com', 'josh@alpha-drywall.com']), ['josh@alpha-drywall.com'], 'a card whose PDF already goes to that chat is not posted twice');
assert.deepStrictEqual(M.teamsFor({ teams_to: 'office@alpha-drywall.com' }, ['office@alpha-drywall.com']), ['office@alpha-drywall.com'], 'no PDF: posted');
ok('who gets it: Alpha Office by default, a list or blank (off) in tc_mail.teams; no double post to the PDF chat');

const card = { id: 'c1', status: 'submitted', foreman: 'Jose Adame', period_start: '2026-11-25', folder: 'Jose Adame', file_name: 'Timecards/Jose Adame/12.8.26.xlsx',
  workers: [{ name: 'Jose Adame', rate: '45', days: { 0: [{ job: '331', name: 'Nordic', code: '101', hrs: 8 }], 1: [{ job: '331', name: 'Nordic', code: '101', hrs: 8 }, { job: '320', name: 'IFA', code: '103', hrs: 2 }] } },
    { name: 'Luis <b>', sub: 'Alvarez Construction', days: { 2: [{ kind: 'vac', hrs: 8 }] } }, { name: 'Off guy', days: {} }] };
const h = M.cardTeamsHtml(card, { kind: 'updated', receipts: { 'jose adame': { name: 'Jose Adame', n: 1, own: 7269, items: [{ id: 'e1', d: '2026-11-30', vendor: 'Home Depot' }] } }, links: { e1: 'https://x.sharepoint.com/r1' }, fileName: card.file_name, fileUrl: 'https://x.sharepoint.com/t1', submittedText: '12/9, 9:14 AM' });
assert.ok(h.includes('Time card – Jose Adame – 11/25–12/8/26 (updated)') && h.includes('3 workers · 26 hrs · submitted 12/9, 9:14 AM'), h);
assert.ok(h.includes('<b>Jose Adame</b>: 18 hrs (331 / 101 16, 320 / 103 2)'), 'per worker hours by job / code');
assert.ok(h.includes('<b>Luis &lt;b&gt;</b> (Alvarez Construction): 8 hrs (Vacation 8)') && h.includes('<b>Off guy</b>: 0 hrs'), 'names escaped, vacation, no hours');
assert.ok(h.includes('reimburse $72.69') && h.includes('<a href="https://x.sharepoint.com/r1">11/30 Home Depot</a>'), 'receipts with links');
assert.ok(h.includes('Excel: <a href="https://x.sharepoint.com/t1">Timecards/Jose Adame/12.8.26.xlsx</a>'), 'Excel link');
assert.ok(!/rate|wage|\$45/i.test(h.replace('reimburse $72.69', '')), 'hours only, no wages');
ok('the Teams post: card, workers with hours by job / code, receipts to pay back, Excel link; hours only');

// index.ts wiring (source)
const iMail = ts.indexOf('await g.sendMail(mail.from, [mail.to], TcMail.cardSubject(c, kind)'), iTeams = ts.indexOf('TcMail.teamsFor(c, teams)'), iSet = ts.indexOf("mail_sent_at: now, mail_error: tErr.length");
assert.ok(iMail > 0 && iTeams > iMail && iSet > iTeams, 'email, then Teams, then the card is marked sent (a Teams failure does not re-send the email)');
assert.ok(/\}, set, undefined, TcMail\.teamsTo\(setRaw\)\);/.test(ts) && /select\('id,foreman,folder,period_start,workers,status,pdf_path,teams_to,submitted_at,/.test(ts), 'reads tc_mail.teams and the card\'s own Teams address');
ok('index.ts: Teams post right after the card email, its list from tc_mail');

(async () => {
  const strip = require('module').stripTypeScriptTypes;
  if (!strip) { console.log('skip - run-through needs Node 22+'); console.log(n + ' tests passed'); return; }
  const grab = (start) => { const i = ts.indexOf(start); assert.ok(i >= 0, start); const j = ts.indexOf('\n}\n', i); return ts.slice(i, j + 2); };
  const line = (start) => { const i = ts.indexOf(start); assert.ok(i >= 0, start); return ts.slice(i, ts.indexOf('\n', i) + 1); };
  const src = (line('const isoAdd = ') + line('export function tcEnd') + ['async function teamsChat', 'export async function mailTimecards'].map(grab).join('\n')).replace(/^export /gm, '');
  const fn = new Function('TcMail', 'tcReceipts', strip(src, { mode: 'strip' }) + '\nreturn mailTimecards;')(M, () => ({}));
  const run = async (fail, c) => {
    const log = [], patches = [];
    const g = { sendMail: async (from, to, subj) => log.push('mail ' + to[0] + ' ' + subj),
      req: async (m, u, b) => { if (u.startsWith('/me')) return { id: 'me' }; if (u === '/chats') { const to = /users\('([^']+)'\)/.exec(b.members[1]['user@odata.bind'])[1]; if (fail && to === fail) throw new Error('POST /chats -> 403 Forbidden'); return { id: 'chat-' + to }; }
        log.push(m + ' ' + u + ' ' + (b.body.content.includes('Time card – Jose Adame') ? 'card' : '?')); return {}; } };
    const db = { mailPending: async () => [c], setTimecard: async (id, p) => patches.push(p), pdf: async () => new Uint8Array(1) };
    const out = await fn(g, db, M.mailSet({ since: '2026-12-01T00:00:00Z' }), '2026-12-10T16:00:00Z', M.teamsTo(null));
    return { log, patches, out };
  };
  const c1 = Object.assign({}, card, { submitted_at: '2026-12-10T15:00:00Z', filed_at: '2026-12-10T15:01:00Z' });
  const a = await run(null, c1);
  assert.deepStrictEqual(a.log, ['mail timecards@alpha-drywall.com Time card – Jose Adame – 11/25–12/8/26', 'POST /chats/chat-office@alpha-drywall.com/messages card']);
  assert.strictEqual(a.patches[0].mail_error, null); assert.ok(a.patches[0].mail_sent_at);
  const b = await run('office@alpha-drywall.com', c1);
  assert.strictEqual(b.log.length, 1, 'email still sent'); assert.ok(b.patches[0].mail_sent_at && /^Teams: office@alpha-drywall\.com: Teams needs one more Microsoft permission/.test(b.patches[0].mail_error), JSON.stringify(b.patches));
  const k = await run(null, Object.assign({}, c1, { pdf_path: 'p.pdf', teams_to: 'office@alpha-drywall.com' }));
  assert.ok(k.log.length === 1 && /^mail /.test(k.log[0]), 'card with its own PDF in that chat: email only');
  ok('run-through: email then Alpha Office Teams post; Teams failure noted on the card and the email is not re-sent; no double post');
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

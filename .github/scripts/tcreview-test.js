// Final review of a pay period's time cards, then one Teams post to Shayla (Ken, Dec 10, Josh's flow): once every card is in, Rob and Josh are
// told in Teams (once); if the period ended with cards missing they are told who is missing (once); the office can Ask for final review any time;
// Send all to Shayla = one Teams post to Alpha Office (office@) with every submitted card, hours only.
//  part 1: tcreview.js rules (and the same people / statuses as the app's Missing time cards box)
//  part 2: index.ts run-through with a fake Microsoft (Node 22+ only: type stripping)
//  part 3: the app: the box's footer, office only
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert');
const R = require('../../supabase/functions/crew-sync/tcreview.js');
const M = require('../../supabase/functions/crew-sync/tcmail.js');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8'), ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
let n = 0; const ok = s => { n++; console.log('ok - ' + s); };

/* ---- part 1 ---- */
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1], lines = src.split('\n');
function grab(name) { const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)'); const i = lines.findIndex(l => re.test(l)); if (i < 0) throw new Error('not found: ' + name); let j = i + 1; if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++; return lines.slice(i, j).join('\n'); }
const names = ['tcKey', 'isoAddD', 'TC_ANCHOR', 'tcPeriodOf', 'tcHrs', 'tcDayHrs', 'tcWHrs', 'tcNameMatch', 'tcMissRows', 'tcMissN'];
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { Math, Date, String, Number, Set, Object, Array, JSON });
const P = '2026-11-25', wk = h => [{ name: 'W', days: { 0: [{ job: '331', code: '101', hrs: h }] } }];
const fms = [{ user_id: 'u1', name: 'Hugo', email: 'h@alpha-drywall.com' }, { user_id: 'u2', name: 'Pepe Adame', email: 'pepe@gmail.com' }, { user_id: 'u5', name: 'Nobody Yet', email: '' }];
const cards = [
  { id: 'c1', owner: 'u1', foreman: 'Hugo aguas', period_start: P, status: 'submitted', workers: wk(8) },
  { id: 'c2', owner: 'u2', foreman: 'Jose Adame', period_start: P, status: 'draft', workers: wk(16) },
  { id: 'c3', owner: 'u3', foreman: 'Ken VanSickle', period_start: '2026-11-11', status: 'submitted', workers: wk(8) },
  { id: 'c4', owner: 'u4', foreman: 'Old Timer', period_start: '2026-09-30', status: 'submitted', workers: wk(8) },
  { id: 'c5', owner: 'u6', foreman: 'Next Period', period_start: '2026-12-09', status: 'draft', workers: wk(8) }];
const mset = { expect: [{ name: 'Humberto Garcia', email: 'humberto@alpha-drywall.com' }, { name: 'hugo', email: '' }], skip: { [P]: ['nobody yet'] } };
{
  const sig = rows => rows.map(r => r.name + ':' + r.st).sort();
  assert.deepStrictEqual(sig(R.rows(P, fms, cards, mset)), sig(JSON.parse(JSON.stringify(T.tcMissRows(P, fms, cards, mset)))), 'server and app agree on who is in / missing');
  assert.deepStrictEqual(sig(R.rows(P, [], cards, {})), sig(JSON.parse(JSON.stringify(T.tcMissRows(P, [], cards, {})))));
  ['2026-09-30', '2026-11-24', '2026-11-25', '2026-12-08', '2026-12-09', '2027-01-01', '2027-03-15'].forEach(d => assert.strictEqual(R.periodOf(d), T.tcPeriodOf(d), d));
  assert.deepStrictEqual(R.periodsToCheck('2026-12-10'), ['2026-11-25', '2026-12-09']);
  assert.strictEqual(R.missing(R.rows(P, fms, cards, mset)).length, T.tcMissN(T.tcMissRows(P, fms, cards, mset)));
  ok('same people, statuses and pay periods as the app\'s Missing time cards box');

  const s0 = R.settings(null);
  assert.deepStrictEqual([s0.reviewers, s0.to], [['rob@alpha-drywall.com', 'josh@alpha-drywall.com'], 'office@alpha-drywall.com'], 'defaults: Rob + Josh review, Alpha Office gets them');
  assert.deepStrictEqual(R.settings({ reviewers: '' }).reviewers, [], 'blank turns the notices off');
  assert.deepStrictEqual(R.settings({ reviewers: 'Josh@Alpha-Drywall.com; nope' }).reviewers, ['josh@alpha-drywall.com']);
  assert.deepStrictEqual(R.sendList(s0.reviewers, 'Josh@alpha-drywall.com'), ['rob@alpha-drywall.com'], 'the connected login itself is skipped');
  ok('settings: Rob + Josh, Alpha Office; the connected login never messages itself');

  const allIn = [{ name: 'A', st: 'in' }, { name: 'B', st: 'skip' }], someMiss = [{ name: 'A', st: 'in' }, { name: 'C', st: 'draft' }];
  assert.strictEqual(R.todo(P, allIn, {}, '2026-12-05'), 'allin', 'every card in: tell them (even before the period ends)');
  assert.strictEqual(R.todo(P, allIn, { allin_at: 'x' }, '2026-12-05'), null, 'once');
  assert.strictEqual(R.todo(P, someMiss, {}, '2026-12-08'), null, 'last day of the period: not yet');
  assert.strictEqual(R.todo(P, someMiss, {}, '2026-12-09'), 'missing', 'the day after it ends: who is missing');
  assert.strictEqual(R.todo(P, someMiss, { missing_at: 'x' }, '2026-12-10'), null, 'once');
  assert.strictEqual(R.todo(P, allIn, { missing_at: 'x' }, '2026-12-10'), 'allin', 'the last one came in after the missing note: all in');
  assert.strictEqual(R.todo(P, someMiss, { allin_at: 'x' }, '2026-12-10'), null);
  assert.strictEqual(R.todo(P, [{ name: 'C', st: 'none' }], {}, '2026-12-10'), null, 'nobody in yet: nothing');
  assert.strictEqual(R.todo(P, allIn, {}, '2026-12-19'), null, 'old period: no old news');
  ok('when: all in once, or who is missing once the period is over; never old periods');

  const rv = R.reviewHtml('missing', P, [{ name: 'Hugo <x>', st: 'in' }, { name: 'Humberto Garcia', st: 'nologin' }, { name: 'Pepe', st: 'draft' }]);
  assert.ok(rv.includes('Time cards 11/25 – 12/8: 1 of 3 in. The pay period is over.') && rv.includes('Hugo &lt;x&gt;') && rv.includes('Humberto Garcia (no app login (Excel?))') && rv.includes('Pepe (started, not submitted)') && rv.includes('Send all to Shayla'), rv);
  assert.ok(R.reviewHtml('allin', P, allIn).startsWith('<p><b>All 1 time card is in for 11/25 – 12/8. Ready for final review.'));
  assert.ok(/Final review, please\..*Sent by Josh/.test(R.reviewHtml('ask', P, someMiss, 'Josh')));
  const card = { id: 'c1', status: 'submitted', period_start: P, foreman: 'Jose Adame', file_name: 'Timecards/Jose Adame/x.xlsx', workers: [{ name: 'Jose Adame', rate: '45', days: { 0: [{ job: '331', code: '101', hrs: 8 }], 1: [{ job: '320', code: '103', hrs: 2 }] } }, { name: 'Luis', sub: 'Alvarez Construction', days: { 2: [{ kind: 'vac', hrs: 8 }] } }] };
  const ch = M.cardTeamsHtml(card, { receipts: { 'jose adame': { n: 1, own: 7269, items: [{ id: 'e1', d: '2026-11-30', vendor: 'Home Depot' }] } }, links: { e1: 'https://x.sharepoint.com/r' }, fileName: card.file_name, fileUrl: 'https://x.sharepoint.com/t' });
  assert.ok(ch.includes('<b>Jose Adame\'s card</b> – 2 workers · 18 hrs') && ch.includes('• Jose Adame: 10 hrs (331 / 101 8, 320 / 103 2) – receipts: <b>reimburse $72.69</b> <a href="https://x.sharepoint.com/r">11/30 Home Depot</a>') && ch.includes('• Luis (Alvarez Construction): 8 hrs (Vacation 8)') && ch.includes('Excel: <a href="https://x.sharepoint.com/t">'), ch);
  assert.ok(!/\$45|rate|wage/i.test(ch), 'hours only, no wages');
  assert.strictEqual(M.cardTeamsHtml({ foreman: 'Ken', pdf_path: 'p.pdf', workers: card.workers }), '<p><b>Ken</b>: PDF sent in Teams with the card.</p>', 'a card with its own PDF just points to it');
  const oh = R.officeHtml(P, [card, { id: 'd', status: 'draft', period_start: P }, Object.assign({}, card, { id: 'c0', foreman: 'Abe' })], c => '[' + c.id + ']', 'Josh');
  assert.strictEqual(oh, '<p><b>Time cards 11/25 – 12/8: 2 cards, reviewed by Josh.</b></p>[c0][c1]', 'submitted cards only, A to Z');
  ok('wording: reviewers see who is in / missing; Shayla gets every submitted card (hours by job / code, receipts, Excel), no wages');
  assert.ok(/import '\.\/tcmail\.js';\nimport '\.\/tcreview\.js';/.test(ts), 'tcreview.js loads after tcmail.js');
  const iMail = ts.indexOf('out.mail = await mailTimecards'), iRev = ts.indexOf('out.review = await reviewTimecards(g, revDb, denverToday(), new Date().toISOString()); }');
  assert.ok(iMail > 0 && iRev > iMail, 'the automatic check runs after filing and the timecards@ email');
  assert.ok(!/tc_review_ask|tc_send_office/.test(ts.slice(ts.indexOf("if (action === 'reports' || action === 'timecards' || action === 'receipts')"), ts.indexOf("if (action === 'reports' || action === 'timecards' || action === 'receipts')") + 200)), 'Ask / Send are office-only actions');
  ok('index.ts: wired after the email; Ask and Send need an office login');
}

/* ---- part 2 ---- */
async function part2() {
  const strip = require('module').stripTypeScriptTypes;
  if (!strip) { console.log('ok - (Node 20: run-through skipped)'); return; }
  const line = s => { const i = ts.indexOf(s); assert.ok(i >= 0, s); return ts.slice(i, ts.indexOf('\n', i) + 1); };
  const block = s => { const i = ts.indexOf(s); assert.ok(i >= 0, s); return ts.slice(i, ts.indexOf('\n}\n', i) + 2); };
  const code = (line('const isoAdd = ') + line('export function tcEnd') + ['async function teamsChat', 'export async function reviewTimecards'].map(block).join('\n')).replace(/^export /gm, '');
  const fn = new Function('TcMail', 'TcReview', 'tcReceipts', strip(code, { mode: 'strip' }) + '\nreturn reviewTimecards;')(M, R, () => ({}));
  const mk = (me, fail) => { const log = []; return { log, g: { req: async (m, u, b) => { if (u.startsWith('/me')) return { mail: me };
    if (u === '/chats') { const to = /users\('([^']+)'\)/.exec(b.members[1]['user@odata.bind'])[1]; if (fail === to) throw new Error('POST /chats -> 403 Forbidden'); return { id: to }; }
    log.push(u.split('/')[2] + ' ' + (/<b>([^<]*)<\/b>/.exec(b.body.content) || [])[1]); return {}; } } }; };
  const db = (st) => ({ settings: async () => st.v, saveP: async f => { st.v = st.v || {}; st.v.p = st.v.p || {}; f(st.v.p); st.saves++; }, fms: async () => [], missSet: async () => ({}),
    cards: async () => [{ id: 'a', owner: 'u1', foreman: 'Hugo', period_start: P, status: 'submitted', workers: wk(8), submitted_at: '2026-12-08T10:00:00Z' }, { id: 'b', owner: 'u2', foreman: 'Pepe', period_start: P, status: 'submitted', workers: wk(9) }] });
  const st = { v: null, saves: 0 };
  let x = mk('ken@alpha-drywall.com'); let out = await fn(x.g, db(st), '2026-12-08', 'T1');
  assert.deepStrictEqual(x.log, ['rob@alpha-drywall.com All 2 time cards are in for 11/25 – 12/8. Ready for final review.', 'josh@alpha-drywall.com All 2 time cards are in for 11/25 – 12/8. Ready for final review.']);
  assert.strictEqual(st.v.p[P].allin_at, 'T1');
  x = mk('ken@alpha-drywall.com'); out = await fn(x.g, db(st), '2026-12-09', 'T2');
  assert.deepStrictEqual(x.log, [], 'told once');
  const st2 = { v: null, saves: 0 }; x = mk('ken@alpha-drywall.com', 'rob@alpha-drywall.com'); const m2 = mk('ken@alpha-drywall.com', 'josh@alpha-drywall.com');
  x.g.req = (o => async (m, u, b) => { if (u === '/chats' && /josh/.test(b.members[1]['user@odata.bind'])) throw new Error('500'); return o(m, u, b); })(x.g.req);
  out = await fn(x.g, db(st2), '2026-12-08', 'T3');
  assert.ok(!st2.v.p[P].allin_at && out[0].err.length === 2, 'nobody got it: tried again next run');
  const st3 = { v: null, saves: 0 }; x = mk('Josh@alpha-drywall.com'); await fn(x.g, db(st3), '2026-12-08', 'T4');
  assert.deepStrictEqual(x.log.map(l => l.split(' ')[0]), ['rob@alpha-drywall.com'], 'the connected login (Josh) is skipped');
  ok('run-through: all in -> Rob and Josh once; a failed send is tried again; the connected login is skipped');
  x = mk('ken@alpha-drywall.com'); out = await fn(x.g, db(st), '2026-12-10', 'T5', { kind: 'send', per: P, by: 'Josh' });
  assert.deepStrictEqual(x.log, ['office@alpha-drywall.com Time cards 11/25 – 12/8: 2 cards, reviewed by Josh.']);
  assert.deepStrictEqual([st.v.p[P].sent_at, st.v.p[P].sent_by, st.v.p[P].sent_n], ['T5', 'Josh', 2]);
  x = mk('ken@alpha-drywall.com'); out = await fn(x.g, db(st), '2026-12-10', 'T6', { kind: 'ask', per: P, by: 'Rob' });
  assert.ok(/^rob@alpha-drywall\.com Time cards 11\/25 – 12\/8: 2 of 2 in\. Final review, please\./.test(x.log[0]) && st.v.p[P].review_by === 'Rob');
  ok('run-through: Send all to Shayla = one post to Alpha Office, saved who and when; Ask = to the reviewers now');
}

/* ---- part 3 ---- */
const FIX = path.join(__dirname, 'fixtures');
const MOCK = fs.readFileSync(path.join(FIX, 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(FIX, 'seed-office.js'), 'utf8');
(async () => {
  await part2();
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found'); console.log('skip - no Chrome here'); console.log(n + ' tests passed'); return; }
  try {
    const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED + ";window.__seedCards[1].status='submitted';" });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval("document.querySelectorAll('.mwrap,.splash,#splash').forEach(e=>e.remove());openTimecards()");
      await pg.wait("!!TC.card&&!TC.loading&&!!document.querySelector('#tcMiss #tcRevSend')", 8000);
      const f = await pg.eval("(()=>{const b=document.querySelector('#tcRevSend');return {t:b.textContent,dis:b.disabled,line:document.querySelector('#tcMiss .tcrev').textContent}})()");
      assert.ok(/^Send all to Shayla \(1\)$/.test(f.t) && !f.dis && /once every card is in/.test(f.line), JSON.stringify(f));
      await pg.eval("window.__pf=[];pfCall=async b=>{window.__pf.push(b);return {review:[{ok:['office@alpha-drywall.com'],err:[]}]}};confirmBox=async()=>true;document.querySelector('#tcRevSend').click()");
      await pg.wait("window.__pf.length===1");
      const call = await pg.eval("window.__pf[0]");
      assert.strictEqual(call.action, 'tc_send_office'); assert.strictEqual(call.per, await pg.eval('TC.start'));
      await pg.eval("document.querySelector('#tcRevAsk').click()");
      await pg.wait("window.__pf.length===2");
      assert.strictEqual(await pg.eval("window.__pf[1].action"), 'tc_review_ask');
      await pg.eval("TCM.box.rv={p:{[TC.start]:{sent_at:'2000-01-01T00:00:00Z',sent_by:'Josh',sent_n:1}}};tcMissPaint()");
      const g = await pg.eval("(()=>({t:document.querySelector('#tcRevSend').textContent,line:document.querySelector('#tcMiss .tcrev').textContent}))()");
      assert.ok(/Send to Shayla again/.test(g.t) && /Sent to Shayla .* by Josh \(1 card\)/.test(g.line), JSON.stringify(g));
      ok('app: the Missing time cards box has Ask for final review and Send all to Shayla (period, then shows who sent it)');
      assert.deepStrictEqual(pg.errors, [], 'no page errors');
    } finally { await pg.close(); }
    assert.ok(/function tcMissHtml\(\)/.test(html) && /if\(S\.isAdmin&&mine&&!wide\)h\+=tcMissHtml\(\)/.test(html), 'the box (and its review buttons) is office only');
    ok('office only: the box with the buttons shows only for the office');
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

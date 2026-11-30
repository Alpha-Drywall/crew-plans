// Tests for Email follow-up on a bid: one GC = To: with "Hi <first name>", several = all blind copied with "Hello,", Alpha's follow-up wording, the log line;
// nothing logged on click (a Log it toast logs it, with Undo), All GCs the default; the 30-day Follow up reminder rule (bidFuDue) and where it shows.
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
const ctx = {}; vm.runInNewContext(grab('bidFuMail') + ';globalThis.f=bidFuMail', Object.assign(ctx, { globalThis: ctx }));
const f = ctx.f; let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const J = { name: 'TOWNEPLACE SUITES - IDAHO FALLS', bid_date: '2026-12-01' };
const dec = h => decodeURIComponent(h);
let ok2 = 0;
t('one GC: To that estimator, Hi <first name>, bid date as M/D, signed with the estimator', () => {
  const m = f(J, [{ name: 'Bonneville Builders LC', contact: 'Carter Benson', email: 'carter@bonneville.com' }], 'Ken VanSickle');
  assert(m.href.startsWith('mailto:carter@bonneville.com?subject='), m.href);
  assert(!/bcc=/.test(m.href));
  assert.strictEqual(m.subj, 'Follow Up - Alpha Drywall TOWNEPLACE SUITES - IDAHO FALLS Proposal');
  assert(m.body.startsWith('Hi Carter,') && m.body.includes('that we submitted on 12/1.') && m.body.includes('Ken VanSickle\nAlpha Drywall, LLC\nwww.alpha-drywall.com'));
  assert(dec(m.href).includes(m.body));
  assert.strictEqual(m.log, 'Emailed Bonneville Builders LC (Carter Benson) for results');
});
t('several GCs: nobody on To, all blind copied, Hello, and duplicates / extra addresses handled', () => {
  const m = f(J, [{ name: 'A', email: 'a@x.com; a2@x.com' }, { name: 'B', email: 'b@y.com' }, { name: 'C', email: 'a@x.com' }], 'Josh');
  assert(m.href.startsWith('mailto:?bcc='), m.href);
  assert.strictEqual(m.to.join(','), 'a@x.com,a2@x.com,b@y.com');
  assert(m.body.startsWith('Hello,'));
  assert.strictEqual(m.log, 'Emailed 3 GCs (blind copied) for results');
});
t('no bid date or contact name: still a clean email', () => {
  const m = f({ name: 'Big-O Tires' }, [{ name: 'Valley Design', email: 'bids@valley.com' }], 'Rob');
  assert(m.body.startsWith('Hello,') && m.body.includes('proposal for Big-O Tires. Do you'));
  assert.strictEqual(m.log, 'Emailed Valley Design for results');
});
t('the bid panel has the button next to Log follow-up, and clicking it does not log anything', () => {
  assert(/data-fumail[^>]*>✉ '\+vl\('Email follow-up','Enviar seguimiento'\)\+'<\/button><button class="btn sm primary" data-fu>Log follow-up/.test(html));
  assert(html.includes("$('[data-fumail]',b).onclick=()=>bidFuEmail(j);"));
  const fe = grab('bidFuEmail');
  assert(fe.includes('location.href=mm.href') && fe.includes('bidFuLogToast(j,mm)'), 'opens the email, then the Log it toast');
  assert(!/bidSave|bidNote|bid_notes/.test(fe), 'the email button itself never saves a log line');
});
t('several GCs: All (blind copied) is the default choice, one GC can still be picked; the reminder goes straight to all', () => {
  const fe = grab('bidFuEmail');
  assert(/type:'select',value:'',options:\[\['',vl\('All '\+g\.length\+' GCs \(blind copied\)'/.test(fe), 'All is the first option and the selected value');
  assert(fe.includes("if(v.who!=='')pick=[g[+v.who]]") && fe.includes('g.length>1&&!opt.all'));
});
t('Log it toast: one tap logs "Emailed <GC> for results" with Undo; ignoring it logs nothing; Ctrl+Z skips it', () => {
  const calls = [], saved = [];
  const c2 = { vl: (e) => e, today: () => '2026-11-30', meOffice: () => 'Ken', bidRefresh: () => calls.push('refresh'),
    toast: (msg, act) => { calls.push({ msg, act }); return act; },
    bidSave: async (j, o) => { saved.push(o); Object.assign(j, o); return true; },
    notesUndoToast: (j, prev, msg) => calls.push({ undo: msg, prev }) };
  vm.runInNewContext(grab('bidFuLogToast') + ';globalThis.lt=bidFuLogToast', Object.assign(c2, { globalThis: c2 }));
  const j = { bid_notes: [{ at: '2026-11-01', text: 'old' }] }, mm = { log: 'Emailed Okland for results' };
  const act = c2.lt(j, mm, () => calls.push('after'));
  assert.strictEqual(act.label, 'Log it'); assert.strictEqual(act.noUndo, true); assert(act.ms >= 15000);
  assert(/Sent it\?/.test(calls[0].msg) && calls[0].msg.endsWith(mm.log));
  assert.strictEqual(saved.length, 0, 'nothing logged until Log it is tapped');
  return act.fn().then(() => {
    assert.strictEqual(saved.length, 1); const last = saved[0].bid_notes.slice(-1)[0];
    assert.strictEqual(JSON.stringify(last), JSON.stringify({ at: '2026-11-30', by: 'Ken', text: 'Emailed Okland for results' }));
    const u = calls.find(x => x && x.undo); assert(u && u.undo === 'Logged: Emailed Okland for results' && u.prev.length === 1, 'Undo puts the old notes back');
    ok2++;
  });
});
t('Ctrl+Z and the menu Undo skip action toasts (noUndo)', () => {
  assert(/function undoNewest\(\)\{const r=UT\.list\.filter\(x=>!x\.act\.noUndo\)\.pop\(\);/.test(html) && html.includes("const r=UT.list.filter(x=>!x.act.noUndo).pop();if(r)return {label:"));
});

/* ---- the 30-day Follow up reminder ---- */
const rc = {};
vm.runInNewContext(['BID_ST', 'BID_NOWORD_DAYS', 'dayDiff', 'bidNoWord', 'bidStat', 'BID_FU_DAYS', 'bidFuNote', 'bidFuDue'].map(grab).join('\n') + ';globalThis.due=bidFuDue;globalThis.D=BID_FU_DAYS', Object.assign(rc, { globalThis: rc }));
const due = rc.due, TD = '2026-11-30';
const B = o => Object.assign({ stage: 'bid', bid_date: '2026-10-30' }, o);
t('reminder: 30 days, submitted (set or by date), no result, counted from bid_date', () => {
  assert.strictEqual(rc.D, 30);
  const r = due(B({}), TD); assert(r && r.since === 31 && r.bid === 31 && r.fu === false, JSON.stringify(r));
  assert(due(B({ bid_status: 'submitted', bid_date: '2026-10-31' }), TD), 'exactly 30 days');
  assert.strictEqual(due(B({ bid_date: '2026-11-01' }), TD), null, '29 days: not yet');
  assert.strictEqual(due(B({ bid_date: null, created_at: '2026-01-01' }), TD), null, 'no bid date: none (created_at is not used)');
  assert.strictEqual(due(B({ bid_date: '2026-11-20', created_at: '2026-09-01' }), TD), null, 'uses bid_date, not created_at');
});
t('reminder: won / lost / no bid / re-bid / awarded job / Lost (no word, 90+ days) / still open are excluded', () => {
  ['won', 'lost', 'nobid', 'rebid', 'open'].forEach(st => assert.strictEqual(due(B({ bid_status: st }), TD), null, st));
  assert.strictEqual(due(B({ stage: 'job' }), TD), null, 'awarded job');
  assert.strictEqual(due(B({ bid_date: '2026-08-01' }), TD), null, 'no word 90+ days counts as lost');
  assert.strictEqual(due(B({ bid_date: '2026-12-05' }), TD), null, 'not due yet');
});
t('reminder: a follow-up logged since the bid date clears it; it comes back 30 days after that follow-up', () => {
  const fu = (at, text) => B({ bid_date: '2026-09-15', bid_notes: [{ at, by: 'Ken', text }] });
  assert.strictEqual(due(fu('2026-11-10', 'Emailed Okland for results'), TD), null, 'Email follow-up Log it');
  assert.strictEqual(due(fu('2026-11-10', 'Asked all GCs for results'), TD), null, 'Log follow-up');
  assert.strictEqual(due(fu('2026-11-10', 'Asked Okland for results: still reviewing'), TD), null, 'Log follow-up with what they said');
  const back = due(fu('2026-10-20', 'Asked for results'), TD); assert(back && back.since === 41 && back.fu === true, 'back 30+ days after the last follow-up');
  assert(due(fu('2026-09-01', 'Asked for results'), TD), 'a follow-up before the bid date does not count');
  assert(due(fu('2026-11-10', 'Bid date moved to 9/15'), TD), 'a plain note is not a follow-up');
  assert(due(B({ bid_date: '2026-09-15', bid_notes: [{ kind: 'review', state: 'done', at: '2026-11-10', text: 'Reviewed' }] }), TD), 'review / claude entries are not follow-ups');
});
t('reminder shows on the Bid list (My / All like the list), as a Follow up badge on rows and in the bid panel, with one-tap email; no push', () => {
  assert(html.includes('bidScopeBar()+bidNextHtml()+bidFuHtml()+renderBidList()'));
  assert(html.includes("const bidFuList=(bv,td)=>(S.bids||[]).filter(j=>(bv==='all'||(j.pm&&j.pm===S.myOfficeId))&&bidFuDue(j,td))"));
  assert(grab('bidFuHtml').includes("lsGet('crewplans.bidView')==='all'?'all':'mine'"));
  assert(grab('bindBidFu').includes('bidFuEmail(j,{all:true})'));
  assert(grab('bidCard').includes('fu=bidFuDue(j,td)') && grab('bidCard').includes('bidFuBadge(fu)'));
  assert(html.includes("const bidFuBadge=fu=>'<span class=\"bfu\"") && html.includes("vl('Follow up','Dar seguimiento')"));
  assert(grab('bidPanelHtml').includes('bidFuDue(j,td)'));
  assert(!/bidFu[^\n]*(Notification|pushManager|push_)/.test(html), 'no push notifications');
});
setTimeout(() => { assert.strictEqual(ok2, 1, 'Log it saved'); console.log(n + ' bid follow-up email tests passed'); }, 50);

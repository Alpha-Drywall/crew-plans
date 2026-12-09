// Tests for Email follow-up on a bid: one GC = To: with "Hi <first name>", several = all blind copied with "Hello,", Alpha's follow-up wording, the log line;
// the follow-up is logged as the email opens (Undo on the toast; once a day per GC line), All GCs the default; the 30-day Follow up reminder rule (bidFuDue) and where it shows.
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
t('the bid panel has the button next to Log follow-up; it opens the email, then logs the follow-up (no Log it tap needed)', () => {
  assert(/data-fumail[^>]*>✉ '\+vl\('Email follow-up','Enviar seguimiento'\)\+'<\/button><button class="btn sm primary" data-fu>Log follow-up/.test(html));
  assert(html.includes("$('[data-fumail]',b).onclick=()=>bidFuEmail(j);"));
  const fe = grab('bidFuEmail');
  assert(fe.includes('location.href=mm.href;\n  await bidFuLogNow(j,mm)'), 'opens the email, then logs it');
  assert(!/bidFuLogToast/.test(html), 'the 20-second Log it toast is gone (it timed out while the estimator was in Outlook)');
});
t('several GCs: All (blind copied) is the default choice, one GC can still be picked; the reminder goes straight to all', () => {
  const fe = grab('bidFuEmail');
  assert(/type:'select',value:'',options:\[\['',vl\('All '\+g\.length\+' GCs \(blind copied\)'/.test(fe), 'All is the first option and the selected value');
  assert(fe.includes("if(v.who!=='')pick=[g[+v.who]]") && fe.includes('g.length>1&&!opt.all'));
});
t('log on open: saves "Emailed <GC> for results" (today, by me), clears the reminder, Undo puts the old notes back; same line twice in a day logs once', () => {
  const calls = [], saved = [];
  const c2 = { vl: (e) => e, today: () => '2026-11-30', meOffice: () => 'Ken', bidRefresh: () => calls.push('refresh'),
    toast: (msg, act) => { calls.push({ msg, act }); return act; },
    bidSave: async (j, o) => { saved.push(o); Object.assign(j, o); return true; } };
  vm.runInNewContext(grab('bidFuLogNow') + ';globalThis.ln=bidFuLogNow', Object.assign(c2, { globalThis: c2 }));
  const old = [{ at: '2026-11-01', text: 'old' }], j = { bid_notes: old }, mm = { log: 'Emailed Okland for results' };
  return c2.ln(j, mm, () => calls.push('after')).then(r => {
    assert.strictEqual(r, true); assert.strictEqual(saved.length, 1);
    assert.strictEqual(JSON.stringify(saved[0].bid_notes.slice(-1)[0]), JSON.stringify({ at: '2026-11-30', by: 'Ken', text: 'Emailed Okland for results' }));
    const tt = calls.find(x => x && x.act); assert(/^Logged: Emailed Okland for results\. Didn’t send it\? Undo$/.test(tt.msg), tt.msg);
    assert(!tt.act.noUndo && tt.act.ms >= 15000, 'a real Undo (Ctrl+Z works), shown 20 s');
    return c2.ln(j, mm).then(r2 => {
      assert.strictEqual(r2, false); assert.strictEqual(saved.length, 1, 'no second line the same day');
      return tt.act.fn().then(() => { assert.strictEqual(saved.length, 2); assert.strictEqual(saved[1].bid_notes, old, 'Undo puts the old notes back'); ok2++; });
    });
  });
});
t('Ctrl+Z and the menu Undo skip action toasts (noUndo)', () => {
  assert(/function undoNewest\(\)\{const r=UT\.list\.filter\(x=>!x\.act\.noUndo\)\.pop\(\);/.test(html) && html.includes("const r=UT.list.filter(x=>!x.act.noUndo).pop();if(r)return {label:"));
});

/* ---- the 30-day Follow up reminder ---- */
const rc = {};
vm.runInNewContext(['BID_ST', 'BID_NOWORD_DAYS', 'dayDiff', 'bidNoWord', 'bidStat', 'BID_FU_DAYS', 'bidFuNote', 'BID_NOFU', 'bidNoFu', 'bidFuDue'].map(grab).join('\n') + ';globalThis.due=bidFuDue;globalThis.D=BID_FU_DAYS', Object.assign(rc, { globalThis: rc }));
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
t('No more follow-ups: the note stops the reminder for good (no email); deleting the note brings it back; it is not counted as a follow-up', () => {
  const b = B({ bid_date: '2026-09-15', bid_notes: [{ at: '2026-11-20', by: 'Ken', text: 'No more follow-ups' }] });
  assert.strictEqual(due(b, TD), null);
  assert.strictEqual(due(B({ bid_date: '2026-09-15', bid_notes: [{ at: '2026-11-20', by: 'Ken', text: 'Will need more follow-ups' }] }), TD) !== null, true, 'other notes do not stop it');
  assert(due(B({ bid_date: '2026-09-15', bid_notes: [] }), TD), 'no note: due');
  assert(due(B({ bid_date: '2026-09-15', bid_notes: [{ kind: 'review', at: '2026-11-20', text: 'No more follow-ups' }] }), TD), 'only plain notes count');
  assert(html.includes('data-fux="') && grab('bindBidFu').includes('bidFuStop(j)'), 'No more button on each reminder row');
  assert(grab('bidPanelHtml').includes("bidNoFu(j)?'':'<button class=\"btn sm\" data-fux"), 'bid panel button, hidden once stopped');
  const st = grab('bidFuStop');
  assert(st.includes('if(bidNoFu(j))return false') && st.includes('text:BID_NOFU') && st.includes('notesUndoToast(j,pn,'), 'adds the note once, with Undo');
  assert(!/location\.href|mailto/.test(st), 'no email');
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
setTimeout(() => { assert.strictEqual(ok2, 1, 'logged on open'); console.log(n + ' bid follow-up email tests passed'); }, 50);

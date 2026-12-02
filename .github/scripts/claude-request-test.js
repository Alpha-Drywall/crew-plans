// Tests for "Send to Claude" on bids: request + status kept in jobs.bid_notes (no new column), the status chip, cancel / re-request,
// fallback when bid_notes is missing (kept on this device), alphaBids.claudeStatus rules, and the New bid form button.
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
const names = ['CLAUDE_ST', 'claudeKey', 'claudeLabel', 'claudeNote', 'bidClaude', 'claudeColErr', 'claudeLocalGet', 'claudeLocalAdd', 'claudeOf', 'claudeChip', 'claudeAdd', 'bidPlainNotes', 'claudePanelHtml', 'CLAUDE_PROG', 'claudeDone', 'claudeProgHtml', 'claudeDots'];
const store = {};
const toasts = [];
let dbErr = null, saved = null;
const ctx = {
  Math, Date, String, Number, Set, Object, Array, JSON, RegExp, Error,
  esc: s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  fmtWhen: v => 'WHEN', shortDay: v => 'DAY',
  lsGet: k => (k in store ? store[k] : null), lsSet: (k, v) => { if (v == null) delete store[k]; else store[k] = v; },
  toast: m => toasts.push(m), errMsg: e => String(e.message || e),
  q: async p => { if (dbErr) throw dbErr; saved = p; return null; },
  sb: { from: () => ({ update: v => ({ eq: () => v }) }) },
};
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const t = (name, fn) => Promise.resolve(fn()).then(() => { n++; console.log('ok - ' + name); });
const TS = '2026-11-28T15:00:00Z', TD = '2026-11-28';

(async () => {
  await t('steps: Waiting on Claude, Plans split, Takeoff done, Bid sheet ready, Ready for your review (never "sent"), Cancelled', () => {
    assert.deepStrictEqual(J(T.CLAUDE_ST.map(x => x[1])), ['Waiting on Claude', 'Plans split', 'Takeoff done', 'Bid sheet ready', 'Ready for your review', 'Cancelled']);
    assert(!T.CLAUDE_ST.some(x => /sent/i.test(x[1])), 'no step says sent');
    assert(!/Claude:\s*(Sent|Emailed)/i.test(html), 'no chip copy says sent');
  });
  await t('claudeKey accepts keys, labels, "Needs your review" and canceled/cancelled', () => {
    assert.strictEqual(T.claudeKey('split'), 'split'); assert.strictEqual(T.claudeKey('Takeoff done'), 'takeoff');
    assert.strictEqual(T.claudeKey('Needs your review'), 'review'); assert.strictEqual(T.claudeKey('Ready for your review'), 'review');
    assert.strictEqual(T.claudeKey('canceled'), 'cancelled'); assert.strictEqual(T.claudeKey('Bid sheet ready'), 'sheet');
    assert.strictEqual(T.claudeKey('sent'), ''); assert.strictEqual(T.claudeKey(null), '');
  });
  await t('request entry shape and newest-entry-wins status', () => {
    const rq = T.claudeNote('waiting', 'Ken', TD, TS, 'GC contact is Bob', true);
    assert.deepStrictEqual(J(rq), { kind: 'claude', state: 'waiting', by: 'Ken', at: TD, ts: TS, text: 'GC contact is Bob', req: true });
    assert.strictEqual(T.bidClaude(null), null);
    assert.strictEqual(T.bidClaude([{ text: 'plain' }]), null);
    let c = T.bidClaude([{ text: 'plain' }, rq]);
    assert.strictEqual(c.state, 'waiting'); assert.strictEqual(c.label, 'Waiting on Claude'); assert.strictEqual(c.on, true);
    assert.strictEqual(c.ask, 'GC contact is Bob'); assert.strictEqual(c.askBy, 'Ken'); assert.strictEqual(c.n, 1); assert.strictEqual(c.step, 0); assert.strictEqual(c.note, '');
    c = T.bidClaude([rq, T.claudeNote('split', 'Claude', TD, TS, '12 sheets')]);
    assert.strictEqual(c.state, 'split'); assert.strictEqual(c.note, '12 sheets'); assert.strictEqual(c.ask, 'GC contact is Bob'); assert.strictEqual(c.step, 1);
    c = T.bidClaude([rq, T.claudeNote('review', 'Claude', TD, TS, 'Check the shaft walls')]);
    assert.strictEqual(c.label, 'Ready for your review'); assert.strictEqual(c.step, 4);
    c = T.bidClaude([rq, T.claudeNote('cancelled', 'Ken', TD, TS, '')]);
    assert.strictEqual(c.on, false); assert.strictEqual(c.label, 'Cancelled');
    c = T.bidClaude([rq, T.claudeNote('cancelled', 'Ken', TD, TS, ''), T.claudeNote('waiting', 'Ken', TD, TS, 'again', true)]);
    assert.strictEqual(c.on, true); assert.strictEqual(c.n, 2); assert.strictEqual(c.ask, 'again');
    assert.strictEqual(T.bidClaude([{ kind: 'claude', state: 'bogus' }]), null);
  });
  await t('claude entries stay out of the plain notes / tracker', () => {
    const a = T.claudeNote('waiting', 'Ken', TD, TS, 'x', true);
    assert.deepStrictEqual(J(T.bidPlainNotes([{ text: 'a' }, a, { kind: 'review', state: 'in' }, { text: 'b' }])).map(x => x.text), ['a', 'b']);
  });
  await t('chip: "Claude: <step>" with a class per state, text escaped, tooltip says nothing goes to a GC', () => {
    const c = T.bidClaude([T.claudeNote('review', 'Claude', TD, TS, 'a <b> note')]);
    const h = T.claudeChip(c);
    assert(h.includes('class="bclaude s-review"') && h.includes('>Claude: Ready for your review</span>'), h);
    assert(h.includes('a &lt;b&gt; note') && !h.includes('<b>'), 'escaped');
    assert(/Nothing is sent to a GC/.test(h));
    assert.strictEqual(T.claudeChip(null), '');
  });
  await t('panel: no request -> Send to Claude; active -> steps, Cancel request, Ask Claude again; cancelled -> Send to Claude again; review says Ready for your review', () => {
    const w = x => 'WHEN';
    const none = T.claudePanelHtml(null, w);
    assert(none.includes('data-clsend') && !none.includes('data-clcancel') && /Nothing is emailed or sent to a GC/.test(none));
    const act = T.claudePanelHtml(T.bidClaude([T.claudeNote('split', 'Claude', TD, TS, '', false)]), w);
    assert(act.includes('data-clcancel') && act.includes('Ask Claude again') && act.includes('Plans split') && act.includes('aria-current="step"'));
    const rv = T.claudePanelHtml(T.bidClaude([T.claudeNote('review', 'Claude', TD, TS, '')]), w);
    assert(/Ready for your review\. Claude did not send anything to a GC/.test(rv));
    const can = T.claudePanelHtml(T.bidClaude([T.claudeNote('cancelled', 'Ken', TD, TS, '')]), w);
    assert(!can.includes('data-clcancel') && can.includes('Send to Claude again') && !can.includes('bclsteps'));
  });
  await t('fallback: database without bid_notes -> entry kept on this device, chip still reads it', async () => {
    const j = { id: 'j1', bid_notes: [] };
    const en = T.claudeNote('waiting', 'Ken', TD, TS, 'hi', true);
    dbErr = { message: 'column "bid_notes" of relation "jobs" does not exist', code: '42703' };
    assert.strictEqual(await T.claudeAdd(j, en), true);
    assert.deepStrictEqual(J(j.bid_notes), []);
    assert.strictEqual(T.claudeLocalGet('j1').length, 1);
    assert.strictEqual(T.claudeOf(j).state, 'waiting');
    assert(toasts.some(m => /this device only/.test(m)));
    assert.strictEqual(T.claudeColErr({ code: 'PGRST204', message: "Could not find the 'bid_notes' column" }), true);
    assert.strictEqual(T.claudeColErr({ message: 'No connection' }), false);
  });
  await t('other save errors do not fall back (nothing hidden on the device)', async () => {
    const j = { id: 'j2', bid_notes: [] };
    dbErr = { message: 'row-level security' };
    assert.strictEqual(await T.claudeAdd(j, T.claudeNote('waiting', 'Ken', TD, TS, '', true)), false);
    assert.strictEqual(T.claudeLocalGet('j2').length, 0);
  });
  await t('normal save appends to bid_notes', async () => {
    dbErr = null; const j = { id: 'j3', bid_notes: [{ text: 'old' }] };
    assert.strictEqual(await T.claudeAdd(j, T.claudeNote('cancelled', 'Ken', TD, TS, '')), true);
    assert.strictEqual(j.bid_notes.length, 2); assert.strictEqual(J(saved).bid_notes[1].state, 'cancelled');
  });
  await t('source: the Claude box is turned off on bids (no Send / Ask again / Cancel, no chip, no New bid option); data and alphaBids kept', () => {
    assert(html.includes('const CLAUDE_UI=false;'), 'switch is off');
    assert(html.includes('if(revOk&&CLAUDE_UI)h+=claudePanelHtml('), 'bid panel box hidden');
    const nb = html.slice(html.indexOf("formBox('New bid'"), html.indexOf('if(!v)return;const row={name:v.name', html.indexOf("formBox('New bid'")));
    assert(!nb.includes('Create & send to Claude') && !nb.includes('claude_notes'), 'New bid has no Claude option');
    assert(!html.includes("'#bidList .bclaude'"), 'no Claude chip tip');
    assert(/window\.alphaBids=\{/.test(html) && html.includes('claudeStatus:async(jid,status,note)'), 'alphaBids kept');
  });
  await t('Claude: Takeoff done tag stays: bid list card and bid panel (with Clear), not the job header; Claude can set it without a request', () => {
    assert(html.includes("const CLAUDE_PROG=['split','takeoff','sheet'];") && html.includes('const claudeDone=c=>!!(c&&CLAUDE_PROG.includes(c.state));'));
    assert(html.includes('(CLAUDE_UI?cl&&cl.on:claudeDone(cl))?claudeChip(cl)'), 'list card');
    assert(html.includes('else if(S.isAdmin&&claudeDone(cl))') && html.includes('data-cldone') && html.includes("$('[data-cldone]',b)"), 'panel + Clear');
    assert(html.includes("if(!cur&&!prog)throw"), 'no request needed for split / takeoff / sheet');
  });
  await t('Claude progress line: Plans split, Takeoff done, Bid sheet ready (read-only, in the bid panel); never Ready for your review', () => {
    for (const k of ['split', 'takeoff', 'sheet']) assert.strictEqual(T.claudeDone(T.bidClaude([T.claudeNote(k, 'Claude', TD, TS, '')])), true, k);
    for (const k of ['review', 'waiting', 'cancelled']) assert.strictEqual(T.claudeDone(T.bidClaude([T.claudeNote(k, 'Claude', TD, TS, '')])), false, k);
    const h = T.claudeProgHtml(T.bidClaude([T.claudeNote('takeoff', 'Claude', TD, TS, '')]));
    assert(h.includes('<li class="done">Plans split</li>') && h.includes('<li class="on" aria-current="step">Takeoff done</li>') && h.includes('<li class="">Bid sheet ready</li>'), h);
    assert(!h.includes('review'), 'no review step');
    assert(html.includes('claudeChip(cl)+claudeProgHtml(cl)'), 'panel shows the line');
    assert(html.includes("if(k==='review')throw new Error('Ready for your review is set by the office"), 'Claude cannot set review');
  });
  console.log(n + ' Send to Claude tests passed');
})().catch(e => { console.error(e); process.exit(1); });

// Tests for Email follow-up on a bid: one GC = To: with "Hi <first name>", several = all blind copied with "Hello,", Alpha's follow-up wording, the log line.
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
t('the bid panel has the button next to Log follow-up, wired up, and logs with Undo', () => {
  assert(/data-fumail[^>]*>✉ Email follow-up<\/button><button class="btn sm primary" data-fu>Log follow-up/.test(html));
  assert(html.includes("$('[data-fumail]',b).onclick") && html.includes("notesUndoToast(j,pn,'Logged: '+mm.log"));
});
console.log(n + ' bid follow-up email tests passed');

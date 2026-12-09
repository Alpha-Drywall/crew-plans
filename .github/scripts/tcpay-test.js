// Time card crew list and period totals use PAID hours: with banked hours on (Ken's own card), 100 worked pays 80, so the totals say 80, not 100.
// bank-test.js is protected, so these checks live here.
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
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const names = ['num', 'r2', 'TC_SAT', 'tcHrs', 'tcDayHrs', 'tcWHrs', 'tcRate', 'tcMoney', 'BANK_USERS', 'tcBankUser', 'tcBankCalc', 'tcPayHrs', 'tcPaySet'];
const ctx = { S: { me: null, isAdmin: false }, document: null, Math, Number, String, Object, Array, parseFloat, isFinite };
const T = vm.runInNewContext('const $=(s,r=document)=>r.querySelector(s);\n' + names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
const as = (email, office) => { ctx.S.me = { id: 'u1', email }; ctx.S.isAdmin = !!office; };
function kenCard(bank) {
  const days = {}; for (let d = 0; d < 12; d++) if (d !== 3 && d !== 9) days[d] = [{ job: '331', code: '112', hrs: '10' }];
  const w = { name: 'Ken VanSickle', rate: '40', days }; if (bank !== undefined) w.bank = bank;
  return { workers: [w, { name: 'Luis Mena', rate: '22', days: { 0: [{ job: '331', code: '112', hrs: '8' }] } }] };
}

as('Ken@Alpha-Drywall.com', true);
const c = kenCard({ on: true, start: '12.5' }), w = c.workers[0];
assert.strictEqual(T.tcWHrs(w), 100);
assert.strictEqual(T.tcPayHrs(w), 80, 'Ken, bank on: paid hours');
assert.strictEqual(T.tcPayHrs(kenCard({ on: false, start: '12.5' }).workers[0]), 100, 'bank off: worked hours');
assert.strictEqual(T.tcPayHrs(c.workers[1]), 8, 'crew worker: own hours');
ok('paid hours: 80 with the bank on, worked hours otherwise');

const el = {}; ctx.document = { querySelector: sel => (el[sel] = el[sel] || {}) };
T.tcPaySet(c);
assert.strictEqual(String(el['#tcTot'].textContent), '88', 'period total = 80 + 8');
assert.strictEqual(String(el['[data-wh="0"]'].textContent), '80', 'Ken\'s crew list row');
assert.strictEqual(el['[data-wd="0"]'].textContent, T.tcMoney(80 * 40));
assert.strictEqual(el['#tcDol'].textContent, T.tcMoney(80 * 40 + 8 * 22), 'period dollars');
ok('crew list row and period totals (hours and $) show paid hours');

as('tony@alpha-drywall.com', true);
assert.strictEqual(T.tcPayHrs(w), 100, 'someone else: a saved bank switch alone counts nothing');
w.bankRes = { on: true, paid: 80 };
assert.strictEqual(T.tcPayHrs(w), 80, 'office viewing Ken\'s submitted card: the paid hours it was sent with');
ok('office sees the submitted paid hours; nobody else gets bank math');

assert.ok(/const hrs=x\?\(x\.workers\|\|\[\]\)\.reduce\(\(a,w\)=>a\+tcPayHrs\(w\),0\)/.test(src), 'Crew time cards list uses paid hours');
assert.ok(/tcSubDecorate\(c\);\n  tcPaySet\(c\);/.test(src), 'totals set after each render');
ok('Crew time cards list and render use paid hours');
console.log(n + ' paid hours tests passed');

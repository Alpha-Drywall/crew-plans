// Billing App view footer: "Billed before <month>" must be only what was confirmed before this month,
// never this month's typed (unsaved) %s; "this month" = the new bill; "total after this month" = both.
// (Dec 9: the footer said "Billed to date" for the total that already included this month's typed %s.)
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const m = html.match(/\n\s*const upd=\(\)=>\{const v=vals\(\);[^\n]*/);
assert.ok(m, 'Billing footer upd() found');
assert.ok(!/'Billed to date '\+money\(td\)/.test(m[0]), 'footer no longer calls the total with this month "Billed to date"');
const out = {};
const ctx = {
  num: v => Number(v) || 0,
  money: v => '$' + Math.round(v).toLocaleString('en-US'),
  billMonthText: () => 'Dec 2026',
  cur: '2026-12',
  B: { lines: [{ n: 'Line A', v: 1000 }, { n: 'Line B material', v: 2000 }, { n: 'Line C', v: 500 }] },
  pv: [50, 50, 0],            // last confirmed month: 500 + 1000 + 0 = 1500 billed before
  vals: () => [60, 100, 10],  // typed, not saved: 600 + 2000 + 50 = 2650 total
  $: s => { const k = s.replace(/[\[\]"]/g, ''); return out[k] || (out[k] = { textContent: '' }); },
};
vm.createContext(ctx);
vm.runInContext(m[0].trim() + ';upd();', ctx);
const t = out['data-bthis'].textContent;
assert.strictEqual(t, 'Billed before Dec 2026: $1,500 · this month $1,150 · total after this month $2,650', t);
assert.strictEqual(out['data-btot'].textContent, '$2,650');
// no earlier month: billed before = $0, this month = whole total
ctx.pv = null;
vm.runInContext('upd();', ctx);
assert.strictEqual(out['data-bthis'].textContent, 'Billed before Dec 2026: $0 · this month $2,650 · total after this month $2,650');
console.log('billtot-test: ok');

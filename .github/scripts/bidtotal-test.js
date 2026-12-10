// Bid amount = the whole bid (base + every add alternate, the Proposal's TOTAL line). Ken, Dec 9 2026.
// Mark awarded asks for the contract amount (prefilled with the bid total) so a contract that left adds out
// doesn't count them on the Awarded card / scoreboard.
const fs = require('fs');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const src = html.match(/const awardContractAmt=[^\n]*/)[0];
const awardContractAmt = new Function(src + ';return awardContractAmt')();
t('bid panel label says the amount is the total with adds', () => {
  assert.ok(html.includes('>Bid amount (total with adds)</span>'));
});
t('awardContractAmt: blank or same as the bid = no change', () => {
  assert.strictEqual(awardContractAmt('', 150404), undefined);
  assert.strictEqual(awardContractAmt('  ', null), undefined);
  assert.strictEqual(awardContractAmt('150404', 150404), undefined);
  assert.strictEqual(awardContractAmt('$150,404', '150404.00'), undefined);
});
t('awardContractAmt: a lower contract (adds left out) is kept', () => {
  assert.strictEqual(awardContractAmt('143,552', 150404), 143552);
  assert.strictEqual(awardContractAmt('99000', null), 99000);
});
t('awardContractAmt: not a number = false', () => {
  assert.strictEqual(awardContractAmt('abc', 1), false);
  assert.strictEqual(awardContractAmt('-5', 1), false);
});
t('awardBid: asks for the contract amount, saves it on the job and undo puts the bid total back', () => {
  const f = html.match(/async function awardBid[^\n]*\n[^\n]*\n[^\n]*/)[0];
  assert.ok(/\{k:'amt',label:'Contract amount \$/.test(f), 'contract amount field');
  assert.ok(f.includes('const ca=awardContractAmt(v.amt,j.bid_amount)'));
  assert.ok(f.includes('if(ca!==undefined)o.bid_amount=ca'));
  assert.ok(f.includes('if(ca!==undefined)was.bid_amount='));
  assert.ok(/update\(o\)/.test(f) && /update\(was\)/.test(f));
});
console.log(n + ' tests passed');

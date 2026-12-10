// A job that gets its number later (Dec 10, Hugo's Chase Bank test card): time card lines picked before the number take the new number
// and short name, so hours count on the job and the Excel card gets a Job #. Undo puts them back. Made-up jobs only.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const src = (fs.readFileSync('index.html', 'utf8').match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l)); if (i < 0) throw new Error('not found: ' + name);
  let j = i + 1; if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
let n = 0; const ok = s => { n++; console.log('ok - ' + s); };
const names = ['tcKey', 'tcJobNo', 'tcJobShort', 'tcLineNo', 'tcHrs', 'tcRenumber', 'tcFixJobNo'];
const T = vm.runInNewContext(names.map(grab).join('\n') + ';({' + names.join(',') + '})', { TC: {} });
const card = () => [{ name: 'Hugo', days: { 0: [{ kind: 'job', job: '', name: 'Test Bank - Lehi UT Project', code: '122', hrs: '8' }, { kind: 'job', job: '330', name: 'U OF U', code: '112', hrs: '2' }], 1: [{ kind: 'off' }], 2: [{ kind: 'job', job: '', name: 'Other job', hrs: '8' }] } }];

let r = T.tcRenumber(card(), 'Test Bank - Lehi UT Project', '999-Test Bank - Lehi UT');
assert.strictEqual(r.n, 1);
assert.deepStrictEqual(JSON.parse(JSON.stringify(r.workers[0].days[0][0])), { kind: 'job', job: '999', name: 'Test Bank - Lehi UT', code: '122', hrs: '8' });
assert.strictEqual(r.workers[0].days[0][1].job, '330'); assert.strictEqual(r.workers[0].days[2][0].job, ''); assert.strictEqual(r.workers[0].days[1][0].kind, 'off');
ok('number added: only that job\'s no-number lines get 999 and the short name; other jobs, off days and hours untouched');

assert.strictEqual(T.tcRenumber(r.workers, 'Test Bank - Lehi UT Project', '999-Test Bank - Lehi UT').n, 0);
ok('twice: nothing left to change');

const back = T.tcRenumber(r.workers, '999-Test Bank - Lehi UT', 'Test Bank - Lehi UT Project');
assert.strictEqual(back.n, 1); assert.deepStrictEqual([back.workers[0].days[0][0].job, back.workers[0].days[0][0].name], ['', 'Test Bank - Lehi UT Project']);
ok('undo of the rename puts the lines back');

const fix = T.tcRenumber(card().map(w => ({ ...w, days: { 0: [{ kind: 'job', job: '0998', name: 'X', hrs: '4' }] } })), '998 - Shop', '999 - Shop');
assert.strictEqual(fix.workers[0].days[0][0].job, '999');
ok('number typo fixed (998 -> 999): lines follow the number');

(async () => {
  let calls = 0; const ctx = { TC: {}, sb: {}, toast: () => { }, q: async () => { calls++; }, qAll: async () => { calls++; return []; } };
  const F = vm.runInNewContext(names.map(grab).join('\n') + ';tcFixJobNo', ctx);
  assert.strictEqual(await F('330 - U OF U', '330 - U OF U LAB'), 0); assert.strictEqual(calls, 0, 'same number: no reads');
  assert.strictEqual(await F('Shop', 'shop'), 0); assert.strictEqual(calls, 0, 'same name, no number: no reads');
  await F('Shop', '999 - Shop'); assert.strictEqual(calls, 1, 'number added: reads the cards');
  const html = fs.readFileSync('index.html', 'utf8'); const b = html.slice(html.indexOf('async function bidSave('), html.indexOf('/** Dec 10 (Hugo'));
  assert.ok(/tcFixJobNo\(prev\.name,o\.name\)/.test(b) && /tcFixJobNo\(o\.name,prev\.name\)/.test(b), 'Edit job save and its Undo both fix the lines');
  ok('only runs when the number (or a no-number name) changes; wired into Edit job save and Undo');
  console.log(n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

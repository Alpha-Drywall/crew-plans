// A foreman's yearly time card book (.xlsm, or an .xlsx with no period date in its name) is filled in place.
const fs = require('fs');
const assert = require('assert');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
const m = ts.match(/export function tcIsBook\(f: any\) \{[\s\S]*?\n\}/);
assert(m, 'tcIsBook not found');
const tcIsBook = new Function(m[0].replace(/^export /, '').replace('(f: any)', '(f)') + '\nreturn tcIsBook;')();
const F = (name) => ({ name, file: {} });
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
t('macro books still count', () => {
  assert.strictEqual(tcIsBook(F('Hugo 2026 Timecards.xlsm')), true);
  assert.strictEqual(tcIsBook(F('Ken Timecard 2026.xlsm')), true);
});
t('the same books saved as .xlsx count', () => {
  assert.strictEqual(tcIsBook(F('Hugo 2026 Timecards.xlsx')), true);
  assert.strictEqual(tcIsBook(F('Ken Timecard 2026.xlsx')), true);
});
t('per-period files, templates, copies and folders do not', () => {
  assert.strictEqual(tcIsBook(F('Tony 2026 Timecards 12.8.26.xlsx')), false);
  assert.strictEqual(tcIsBook(F('Pepe Timecard 7.21.26.2.xlsx')), false);
  assert.strictEqual(tcIsBook(F('Timesheet Template 2026.xlsx')), false);
  assert.strictEqual(tcIsBook(F('Copy of Hugo 2026 Timecards.xlsx')), false);
  assert.strictEqual(tcIsBook(F('~$Hugo 2026 Timecards.xlsx')), false);
  assert.strictEqual(tcIsBook(F('Hugo Timecards.xlsx')), false);
  assert.strictEqual(tcIsBook({ name: '2026' }), false);
});
t('fileTimecards uses it for the book and keeps books out of the template pick', () => {
  assert(/const xm = all\.filter\(tcIsBook\)/.test(ts));
  assert(/newestX = files\.filter\(\(f\) => !\/\^copy of \/i\.test\(f\.name\) && !tcIsBook\(f\)\)/.test(ts));
  assert(/let tmpl = files\.filter\(\(f\) => !\/\^copy of \/i\.test\(f\.name\) && !tcIsBook\(f\)\)/.test(ts));
});
console.log(n + ' tests passed');

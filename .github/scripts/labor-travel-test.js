// 124 Travel gets its own Labor line (Ken, Dec 9): time card hours on 124 no longer count under 172 Extra.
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
const names = ['num', 'r2', 'tcKey', 'TC_ANCHOR', 'isoAddD', 'tcPeriodOf', 'tcJobNo', 'tcJobShort', 'tcHrs', 'LABOR_CODES', 'codeHrs',
  'tcDayIdx', 'tcLineNo', 'tcJobKey', 'tcIsJob', 'tcLabCode', 'tcJobDay', 'tcJobLive', 'labK'];
const code = names.map(grab).join('\n') + '\n;({' + names.filter(n => n !== 'TC_ANCHOR').concat(['TC_OFF']).join(',') + '})';
const T = vm.runInNewContext(code, { S: {}, PHASES: [], Math, Date, String, Number, Set, Object, Array, isFinite, parseFloat });
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const P = '2026-11-25';

t('124 is its own Labor code, next to the trade codes', () => {
  assert.deepStrictEqual(J(T.LABOR_CODES.map(c => c.k)), ['112', '122', '124', '132', '142c', '142s', '161', '172']);
  assert.strictEqual(T.LABOR_CODES.find(c => c.k === '124').n, '124-Travel');
  assert.strictEqual(T.tcLabCode('124'), '124');
  assert.strictEqual(T.tcLabCode('124 Travel (gas/hotel)'), '124');
  assert.strictEqual(T.tcLabCode('Travel'), '124');
  assert.strictEqual(T.tcLabCode('152'), '172', 'other codes still count as 172');
  assert.strictEqual(T.codeHrs({ hours_by_code: { '124': 5, '112': 3 } }), 8, 'travel hours are in the total');
});
t('time card day: 124 hours go to 124, not 172, and do not set the trade', () => {
  const card = { foreman: 'Mike', period_start: P, workers: [
    { name: 'Mike', days: { 0: [{ job: '330', code: '142', hrs: '10' }] } },
    { name: 'Ana', days: { 0: [{ job: '330', code: '124', hrs: '6' }, { job: '330', code: '112', hrs: '4' }] } },
    { name: 'Luis', days: { 0: [{ job: '330', code: '152', hrs: '3' }] } }] };
  const r = T.tcJobDay([card], P, '330', 'U of U');
  assert.deepStrictEqual(J(r.by), { '142s': 10, '124': 6, '112': 4, '172': 3 });
  assert.strictEqual(r.other, 3, 'only the 152 hours are "other codes counted as 172"');
  assert.strictEqual(r.hours, 23);
  assert.deepStrictEqual(J(r.trades), { Foreman: 1, Framer: 1, Carpenter: 1 }, 'Ana is a framer even with more travel hours');
  assert.deepStrictEqual(J(T.tcJobLive([card], '330', 'U of U').by), { '142s': 10, '124': 6, '112': 4, '172': 3 });
});
t('job cost sheet import reads a 124 row; billing % from hours still leaves 124 out', () => {
  assert.ok(html.includes('lab.match(/^(112|122|124|132|142|161|172)\\b/)'));
  const pc = (html.match(/function pctCode\([\s\S]*?\n\}/) || html.match(/const pctCode=[^\n]*/) || [''])[0];
  assert.ok(!/124/.test(pc), 'pctCode does not map any line to 124');
});
console.log(n + ' tests passed');

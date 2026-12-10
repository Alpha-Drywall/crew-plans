// A time card line with a job name but no Job # gets the number from the app's job with that name (Josh, Dec 10: "Chase Bank - Lehi UT Project", job 999).
const fs = require('fs');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const grab = (re) => { const m = html.match(re); assert(m, 'not found: ' + re); return m[0]; };
const src = [
  grab(/const tcJobNo=n=>[^\n]*/), grab(/const tcJobShort=n=>[^\n]*/), grab(/const tcNameKey=v=>[^\n]*/),
  grab(/function tcJobFor\(name\)\{[^\n]*/), grab(/function tcFillJobNos\(c\)\{[^\n]*/),
].join('\n');
const S = { jobs: [{ id: 'a', name: '999-Chase Bank - Lehi UT' }, { id: 'b', name: '331 - NORDIC VALLEY WWTP' }, { id: 'c', name: 'Shop' }] };
const { tcFillJobNos, tcJobFor } = new Function('S', src + '\nreturn {tcFillJobNos, tcJobFor};')(S);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
t('fills the job # from the job name', () => {
  const c = { workers: [{ days: { 0: [{ kind: 'job', job: '', name: 'Chase Bank - Lehi UT Project', code: '112', hrs: '8' }] } }] };
  assert.strictEqual(tcFillJobNos(c), 1);
  assert.strictEqual(c.workers[0].days[0][0].job, '999');
});
t('leaves a typed job #, off days and unknown jobs alone', () => {
  const c = { workers: [{ days: { 0: [{ kind: 'job', job: '330', name: 'Chase Bank - Lehi UT' }], 1: [{ kind: 'off' }], 2: [{ kind: 'job', job: '', name: 'Smith Remodel' }] } }] };
  assert.strictEqual(tcFillJobNos(c), 0);
  assert.strictEqual(c.workers[0].days[0][0].job, '330');
  assert.strictEqual(c.workers[0].days[2][0].job, '');
});
t('matches case and dashes loosely, but not a different job', () => {
  assert.strictEqual(tcJobFor('nordic valley wwtp').id, 'b');
  assert.strictEqual(tcJobFor('Chase Bank'), null);
  assert.strictEqual(tcJobFor('Shop'), null);
});
t('the save and the job picker both use it', () => {
  assert(/c\.dirty=false;tcFillJobNos\(c\);/.test(html));
  assert(/function tcJobOptions\(l\)\{\n  if\(l&&[^\n]*tcJobFor\(l\.name\)/.test(html));
});
console.log(n + ' tests passed');

// Find links merges into a sheet's saved links; it never drops a saved link. Checks the merge rule itself
// (lnkMergeRefs) with the same loader as the other link tests.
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
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(['lnkMergeRefs'].map(grab).join('\n') + '\n;globalThis.f={lnkMergeRefs}', ctx);
const { lnkMergeRefs } = ctx.f;
let n = 0; const ok = name => { n++; console.log('ok - ' + name) };
const ref = (d, s, x, y, extra = {}) => ({ d, s, x, y, r: 0.01, ...extra });

/* a saved wall tag the new run did not find is kept */
{
  const old = [ref('A1', 'A7.1', 0.5, 0.5, { sh: 'd', a: 1 })];
  const out = lnkMergeRefs(old, []);
  assert.strictEqual(out.length, 1, 'saved tag kept when the run found nothing');
  ok('a saved wall tag the new run did not find is kept');
}
/* a hand-placed link (m:1) is kept */
{
  const old = [ref('3', 'A5.1', 0.2, 0.2, { m: 1 })];
  assert.strictEqual(lnkMergeRefs(old, []).length, 1, 'manual link kept');
  ok('a hand-placed link is kept');
}
/* the same link found again is not doubled; the new copy wins */
{
  const old = [ref('A1', 'A7.1', 0.5, 0.5, { sh: 'd', a: 1, old: true })];
  const fresh = [ref('A1', 'A7.1', 0.5001, 0.5, { sh: 'd', a: 1 })];
  const out = lnkMergeRefs(old, fresh);
  assert.strictEqual(out.length, 1, 'no duplicate');
  assert.strictEqual(out[0].old, undefined, 'new copy kept');
  ok('the same link found again is not duplicated, and the new copy is kept');
}
/* a new link is added alongside the saved ones */
{
  const old = [ref('1', 'A7.1', 0.1, 0.1, { m: 1 })];
  const fresh = [ref('A2', 'A7.1', 0.7, 0.7, { sh: 'd', a: 1 })];
  assert.strictEqual(lnkMergeRefs(old, fresh).length, 2, 'new and saved both kept');
  ok('a new link is added next to the saved ones');
}
/* the same code at a different spot is a second tag, not a duplicate */
{
  const old = [ref('C1', 'A2.3', 0.2, 0.2, { sh: 'd', a: 1 })];
  const fresh = [ref('C1', 'A2.3', 0.8, 0.8, { sh: 'd', a: 1 })];
  assert.strictEqual(lnkMergeRefs(old, fresh).length, 2, 'two tags of one code at two spots kept');
  ok('the same code at two spots stays as two links');
}
console.log(n + ' passed');

// Find links redoes the automatic links on each sheet it reads and keeps hand links (m:1). Checks the merge rule itself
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

/* a saved automatic link the new run did not find is removed (the run redoes automatic links) */
{
  const old = [ref('1', '1', 0.5, 0.5, { sh: 'd', a: 1 })];
  assert.strictEqual(lnkMergeRefs(old, []).length, 0, 'automatic link not found again is removed');
  ok('a saved automatic link the new run does not find is removed');
}
/* an old wall-tag link and the keynote found at the same diamond: only the keynote is left */
{
  const old = [ref('1', '1', 0.5, 0.5, { sh: 'd', a: 1 })];
  const fresh = [ref('092900.A', 'A7.0', 0.5002, 0.5, { sh: 'd', a: 1, kn: 'Eye wash' })];
  const out = lnkMergeRefs(old, fresh);
  assert.strictEqual(out.length, 1, 'one link at the diamond');
  assert.strictEqual(out[0].kn, 'Eye wash');
  ok('a keynote found at a diamond replaces the old automatic wall-tag link there');
}
/* a hand-placed link (m:1) is kept, even when the new run finds nothing */
{
  const old = [ref('3', 'A5.1', 0.2, 0.2, { m: 1 })];
  assert.strictEqual(lnkMergeRefs(old, []).length, 1, 'hand link kept');
  ok('a hand-placed link is kept when the run finds nothing');
}
/* an automatic find on the same spot as a hand link is dropped: the hand link wins */
{
  const old = [ref('3', 'A5.1', 0.5, 0.5, { m: 1 })];
  const fresh = [ref('092900.A', 'A7.0', 0.5, 0.5, { sh: 'd', a: 1, kn: 'x' })];
  const out = lnkMergeRefs(old, fresh);
  assert.strictEqual(out.length, 1, 'only the hand link');
  assert.strictEqual(out[0].m, 1);
  ok('an automatic find on a spot with a hand link is dropped; the hand link stays');
}
/* an automatic link found again is kept once (no pile-up), and a hand link elsewhere is kept beside it */
{
  const old = [ref('A1', 'A7.1', 0.5, 0.5, { sh: 'd', a: 1 }), ref('3', 'A5.1', 0.2, 0.2, { m: 1 })];
  const fresh = [ref('A1', 'A7.1', 0.5001, 0.5, { sh: 'd', a: 1 })];
  const out = lnkMergeRefs(old, fresh);
  assert.strictEqual(out.length, 2, 'one automatic plus the hand link');
  assert.strictEqual(out.filter(r => r.a).length, 1, 'automatic link not doubled');
  ok('an automatic link found again is kept once; hand links elsewhere stay');
}
console.log(n + ' passed');

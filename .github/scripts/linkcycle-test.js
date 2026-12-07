// Outlines drawn as separate strokes: lnkJoinCycles finds the closed loops of a given number of sides.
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
vm.runInNewContext(['lnkJoinCycles'].map(grab).join('\n') + '\n;globalThis.f={lnkJoinCycles}', ctx);
const { lnkJoinCycles } = ctx.f;
let n = 0; const ok = name => { n++; console.log('ok - ' + name) };
/* a regular polygon with k sides and radius r, drawn as k separate strokes (one per side) */
const strokes = (k, cx, cy, r) => {
  const pts = []; for (let i = 0; i < k; i++) { const a = Math.PI / 2 + i * 2 * Math.PI / k; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]) }
  return pts.map((p, i) => ({ pts: [p, pts[(i + 1) % k]] }));
};
{
  const subs = strokes(6, 100, 100, 12);
  const h = lnkJoinCycles(subs, 6);
  assert.strictEqual(h.length, 1, 'one hexagon found: ' + h.length);
  assert.strictEqual(h[0].length, 6);
  ok('a hexagon drawn as six strokes is found once');
}
{
  const subs = strokes(4, 200, 200, 10);
  assert.strictEqual(lnkJoinCycles(subs, 4).length, 1, 'a diamond drawn as four strokes is found once');
  assert.strictEqual(lnkJoinCycles(subs, 6).length, 0, 'a diamond is not a hexagon');
  ok('a diamond is found as 4 sides and not as 6');
}
{
  const subs = strokes(3, 300, 300, 9);
  assert.strictEqual(lnkJoinCycles(subs, 3).length, 1, 'a triangle found');
  ok('a triangle drawn as three strokes is found');
}
{
  /* a hexagon and a diamond on the same sheet: each is found with its own side count */
  const subs = [...strokes(6, 100, 100, 12), ...strokes(4, 300, 300, 10)];
  assert.strictEqual(lnkJoinCycles(subs, 6).length, 1);
  assert.strictEqual(lnkJoinCycles(subs, 4).length, 1);
  ok('a hexagon and a diamond on the same sheet are each found with their own side count');
}
console.log(n + ' passed');

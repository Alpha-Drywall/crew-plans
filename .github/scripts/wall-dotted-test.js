// Wall types titled type.subtype (A.2 = type A, framing subtype 2; C.4): read as labels, and a plan tag with that exact code links to its own title.
// Other subtypes still fall back to the type (C.9 -> C). The legend's sample tag beside a placeholder (A.6 next to X'-Y") is not a type.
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
const names = ['clamp', 'lnkR4', 'lnkKey', 'LNK_WT_PAGE', 'lnkMedSize', 'lnkWallBig', 'lnkWallCode', 'lnkWallBoxMatch'];
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={' + names.join(',') + '}', ctx);
const f = ctx.f;
let n = 0; const ok = name => { n++; console.log('ok - ' + name) };
const W = 2592, H = 1728;
const T = (s, x, y, size = 9.3) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
const notes = Array.from({ length: 30 }, (_, i) => T('NOTE TEXT ' + i, 1900, 300 + i * 12));

// one wall section titled A.2 under a WALL TYPE LEGEND whose sample diamond reads A.6 next to X'-Y"
const sheet = notes.concat([T('WALL TYPE LEGEND', 1884, 1040, 18.6), T('A.6', 2076, 1127, 18.6), T("X'-Y\"", 2022, 1127, 18.6), T('WALL SECTION', 1459, 1310, 22.5), T('A.2', 1389, 1327, 22.5)]);
const big = f.lnkWallBig(sheet, W, H).map(o => o.d);
assert.deepStrictEqual(JSON.parse(JSON.stringify(big)), ['A.2'], big.join(','));
ok('one type.subtype title is a label; the legend sample A.6 is not');

// dotted subtype list (C.0..C.4 titles) with plain letters too
const list = ['A', 'C', 'C.0', 'C.1', 'C.4', 'E', 'A.2'];
assert.strictEqual(f.lnkWallCode('C.4', list, 'r'), 'C.4');
assert.strictEqual(f.lnkWallCode('C.9', list, 'r'), 'C');
assert.strictEqual(f.lnkWallCode('A.2', list, 's'), 'A.2');
assert.strictEqual(f.lnkWallCode('C', list, 'r'), 'C');
ok('C.4 links to its own title, C.9 falls back to type C');
// a numbered family (E1, E2) still blocks a bare-letter fallback
assert.strictEqual(f.lnkWallCode('E2', ['E', 'E1'], 'r'), null);
ok('numbered families unchanged (E2 is not E when E1 is listed)');
const raw = [{ d: 'C.4', boxed: true, k: 'r', sh: 'r', x: .1, y: .1, rr: .002 }, { d: 'C.7', boxed: true, k: 'r', sh: 'r', x: .2, y: .1, rr: .002 }];
assert.deepStrictEqual(f.lnkWallBoxMatch(raw, list, 'A030', 'A400', []).map(r => r.d), ['C.4', 'C']);
ok('box tags on the plan');
console.log('wall-dotted-test: ' + n + ' passed');

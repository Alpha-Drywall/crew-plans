// Which wall-types list a run uses (Ken, Dec 8, MSA Labs Elko A2.1: Find links with the whole set picked linked no wall tags).
// The first page that gave any labels won: G1.0 specs gave "S" and A2.11 windows gave 1..4, so A2.1's diamonds (1, 1A, 5B ...) matched nothing.
// A2.8 "ROOM FINISH SCHEDULE, WALL TYPES" holds no wall types, and on upload its empty list won over A2.7.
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
const names = ['LNK_WT_NAME', 'lnkWtPick'];
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={' + names.join(',') + '}', ctx);
const f = ctx.f; let n = 0; const ok = s => { n++; console.log('ok - ' + s) };
const A27 = { num: 'A2.7', title: 'Wall Types A2.7 - WALL TYPES', labels: ['1', '1A', '2', '3', '4', '5', '5A', '5B', '6', '7', '8', '9', '10', '11', '12', '13'] };
const G10 = { num: 'G1.0', title: 'SHEET SPECIFICATIONS G1.0 - SHEET SPECIFICATIONS', labels: ['S'] };
const A211 = { num: 'A2.11', title: 'WINDOW SCHEDULE WINDOW TYPES', labels: ['3', '1', '2', '4'] };
const A28 = { num: 'A2.8', title: 'A2.8 - ROOM FINISH SCHEDULE, WALL TYPES', labels: [] };

assert.strictEqual(f.lnkWtPick([G10, A211, A28, A27]).num, 'A2.7');
assert.strictEqual(f.lnkWtPick([A28, A27]).num, 'A2.7');
ok('with the whole MSA set picked, the wall types come from A2.7, not the spec sheet, the window sheet or an empty page');

assert.strictEqual(f.lnkWtPick([G10, A211]).num, 'A2.11');
assert.ok(!f.LNK_WT_NAME.test(f.lnkWtPick([G10, A211]).title), 'no page titled wall types: the run also reads the job folder');
ok('without a wall types page the longest list is used, and it is not taken as a wall types sheet');

assert.strictEqual(f.lnkWtPick([A28]), null);
assert.strictEqual(f.lnkWtPick([]), null);
ok('a wall types page with no labels gives no list');

const B = { num: 'A011', title: 'ASSEMBLIES', labels: ['9A', '9B'] };
assert.strictEqual(f.lnkWtPick([A211, B]).num, 'A011');
ok('a page titled ASSEMBLIES beats a longer stray list');
console.log('1..' + n);

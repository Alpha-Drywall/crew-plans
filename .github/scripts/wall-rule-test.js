// Wall codes made by a rule (GSBS "EXAMPLE: WALL TYPE 9A3", Hoefer Welker "P3-1w" under PARTITION TYPE LEGEND) and finish families titled "FAx - METAL STUD".
// The rule is read from the types sheet's own example; plan tags that fit it (3+ different codes on the page) link to the legend.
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
const names = ['clamp', 'num', 'lnkR4', 'lnkKey', 'sheetNo', 'lnkOwn', 'LNK_WT_RE', 'LNK_WT_PAGE', 'lnkWtBoard', 'lnkMedSize', 'lnkWallCol', 'lnkWallBig', 'lnkWallCap', 'lnkWallRule', 'lnkWallRuleHit', 'lnkWallAnchors', 'lnkWallCode', 'lnkWallBoxMatch', 'lnkAnchor'];
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={' + names.join(',') + '}', ctx);
const f = ctx.f;
let n = 0; const ok = name => { n++; console.log('ok - ' + name) };
const W = 2592, H = 1728;
const T = (s, x, y, size = 9.5) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
const box = (d, i) => ({ d, boxed: true, k: 'r', sh: 'r', x: 0.1 + i * 0.01, y: 0.5, rr: 0.002 });

// GSBS Kearns A501: the legend explains the code and gives an example; no list of codes
const kearns = [T('WALL TYPE LEGEND', 1667, 558, 19), T('DENOTES TYPE OF', 1685, 586), T('9X # SERIES', 1775, 638), T('METAL STUDS', 1838, 638),
  T('EXAMPLE: WALL TYPE 9A3 IS A 3 5/8" METAL', 1667, 667), T('RATED WALL LEGEND', 1667, 752, 19), T('EXAMPLE: WALL TYPE 9A3-1 IS A ONE HOUR', 1866, 776),
  T('FAx - METAL STUD - SPRAY INSUL', 140, 349, 19), T('FHx - HAT CHANNEL - NO INSUL', 915, 681, 19), T('FE - EIFS', 523, 681, 19), T('WALL TYPES + GENERAL', 2452, 1647, 12.5),
  T('SEE NOTES', 1000, 1000), T('NOTE', 1000, 1010), T('A - B', 1000, 1020)];
const rule = f.lnkWallRule(kearns, W, H);
assert.strictEqual(rule.length, 1, 'one rule from the two examples (9A3 and 9A3-1 share a pattern)');
assert.ok(/^~/.test(rule[0].d));
assert.ok(Math.abs(rule[0].y - 558 / H) < 0.001, 'anchored at the WALL TYPE LEGEND title');
ok('GSBS example "WALL TYPE 9A3" becomes one rule anchored at the legend');
const anc = f.lnkWallAnchors(kearns, W, H);
for (const c of ['FA', 'FH', 'FE']) assert.ok(anc.some(a => a.d === c), 'finish family ' + c + ' anchored');
assert.ok(anc.some(a => a.d === rule[0].d), 'rule anchored too');
ok('finish families FAx / FHx / FE are wall labels with anchors');

const list = ['FA', 'FH', 'FE', rule[0].d];
for (const c of ['9D3', '4A8', '3A8', '9C6', '9A3-1', '10D6']) assert.ok(f.lnkWallRuleHit(c, list), c + ' fits');
for (const c of ['A501', '1023A', 'FA2', 'W01', '9D', 'D3', '123']) assert.strictEqual(f.lnkWallRuleHit(c, list), null, c + ' does not fit');
ok('codes that fit the example pattern (digit, letter, digit) and ones that do not');

const plan = ['9D3', '9D3', '4A8', '3A8', '9C6', 'FA2', 'FA1', 'FA2-P', 'FH', '1023A'].map(box);
const m = f.lnkWallBoxMatch(plan, list, 'A501', 'A110.2', []);
const got = m.map(r => r.d).sort().join(',');
assert.strictEqual(got, ['3A8', '4A8', '9C6', '9D3', '9D3', 'FA', 'FA', 'FA', 'FH'].sort().join(','), got);
assert.ok(m.every(r => r.s === 'A501' && r.wb === 1));
ok('plan tags link: rule codes keep their own code, FA1 / FA2 / FA2-P link to FA');

// series check: one or two codes that happen to fit are not enough
const lone = ['9D3', '9D3', '2B4'].map(box);
assert.strictEqual(f.lnkWallBoxMatch(lone, list, 'A501', 'A101', []).length, 0);
ok('fewer than 3 different codes fitting the rule links nothing');
// grid circles never take a rule code
assert.strictEqual(f.lnkWallBoxMatch(['9D3', '4A8', '3A8'].map((d, i) => ({ ...box(d, i), sh: 'c', k: 'c' })), list, 'A501', 'A101', []).length, 0);
ok('circles never link by the rule');

// tapping 9D3 goes to the legend that explains it
const a = f.lnkAnchor({ name: 'A501 - WALL TYPES' }, '9D3', { anc, refs: [] });
assert.ok(a && a.d === rule[0].d);
assert.strictEqual(f.lnkAnchor({ name: 'A501 - WALL TYPES' }, 'FA', { anc, refs: [] }).d, 'FA');
ok('rule codes jump to the legend; listed codes still jump to their own title');

// Hoefer Welker G-101: big sample "P3-1w" under PARTITION TYPE LEGEND; letters defined as "P = GYP BD PARTITION", "F = FURRING PARTITION TYPE"
const hw = [T('PARTITION TYPE LEGEND:', 1231, 76, 19), T('P3-1w', 1234, 105, 25), T('EXAMPLE:', 1312, 143), T('w = 2 LAYERS GYPSUM BOARD', 1312, 152),
  T('1 = 1-HR RATING', 1312, 245), T('P = GYP BD PARTITION', 1312, 403), T('F = FURRING PARTITION TYPE', 710, 486, 19)];
const hr = f.lnkWallRule(hw, W, H);
assert.strictEqual(hr.length, 1);
const hl = [hr[0].d];
for (const c of ['P3', 'P6-1', 'P3-1W', 'F2', 'P35']) assert.ok(f.lnkWallRuleHit(c, hl), c + ' fits');
for (const c of ['E1', 'A6', 'P', 'PA3']) assert.strictEqual(f.lnkWallRuleHit(c, hl), null, c + ' does not fit');
ok('Hoefer Welker P3-1w: only the letters the legend defines (P, F) fit');

// a sheet with no example and no legend sample makes no rule
assert.strictEqual(f.lnkWallRule([T('WALL TYPES', 100, 100, 19), T('TYPE 1', 100, 200, 19), T('EXAMPLE: SEE DETAIL 4', 100, 300)], W, H).length, 0);
ok('no example, no rule');
console.log('wall-rule-test: ' + n + ' passed');

// Keynotes: a sheet's own KEY NOTE legend makes its diamonds keynotes (with the legend's text), never wall tags.
// The legend's APPLY TO line names the other sheets it covers. Checks use the functions in index.html with synthetic text.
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
vm.runInNewContext(['lnkKey', 'lnkKeynoteRead', 'lnkKeynoteFor', 'lnkKeynoteRefs', 'lnkMergeLegends'].map(grab).join('\n') +
  '\n;globalThis.f={lnkKey,lnkKeynoteRead,lnkKeynoteFor,lnkKeynoteRefs,lnkMergeLegends}', ctx);
const { lnkKeynoteRead, lnkKeynoteFor, lnkKeynoteRefs, lnkMergeLegends } = ctx.f;
let n = 0; const ok = name => { n++; console.log('ok - ' + name) };

/* the legend text as the sheet's text layer has it, with a legend diamond "1" and its description to the right */
const words = (s, x, y) => s.split(' ').map((w, i) => ({ s: w, x: x + i * 30, y }));
const legendItems = [
  ...words('INTERIOR ELEVATION KEY NOTES', 100, 20),
  ...words('KEY NOTE TAGS APPLY TO INTERIOR ELEVATIONS SHEETS 7.0, A7.1, A7.2 AND CABINET SCHEDULE, SHEET A8.0', 100, 40),
  ...words('UPPER CABINET C-1: 2-DR.', 230, 100),
];
const legendDia = [{ d: '1', cx: 200, cy: 100, r: 10, x: 0.1, y: 0.2, rr: 0.005 }];

/* a sheet whose own KEY NOTE legend lists its diamond codes is a keynote sheet, with the sheets its APPLY TO line names */
{
  const leg = lnkKeynoteRead(legendItems, legendDia, 'A7.0');
  assert.ok(leg, 'legend read');
  assert.strictEqual(leg.codes['1'], 'UPPER CABINET C-1: 2-DR.', 'the legend text for code 1');
  assert.strictEqual(leg.from, 'A70');
  assert.deepStrictEqual([...leg.sheets].sort(), ['A70', 'A71', 'A72', 'A80'], 'APPLY TO sheets');
  ok('KEY NOTE legend: codes with their text, and the sheets its APPLY TO line names');
}
/* no KEY NOTE text, or no diamonds with text: not a keynote sheet */
{
  assert.strictEqual(lnkKeynoteRead(words('WALL TYPE 1', 100, 20), legendDia, 'A2.3'), null, 'no legend text');
  assert.strictEqual(lnkKeynoteRead(legendItems, [{ d: '9', cx: 500, cy: 500, r: 10, x: 0, y: 0, rr: 0 }], 'A7.0'), null, 'no text beside the diamonds');
  ok('a sheet with no KEY NOTE legend, or no legend text beside its diamonds, is not a keynote sheet');
}
/* the legend applies to its own sheet and to the sheets it names, and no others */
{
  const legends = [lnkKeynoteRead(legendItems, legendDia, 'A7.0')];
  assert.ok(lnkKeynoteFor(legends, 'A7.0'), 'own sheet');
  assert.ok(lnkKeynoteFor(legends, 'A7.1'), 'named sheet A7.1');
  assert.ok(lnkKeynoteFor(legends, 'A8.0'), 'named sheet A8.0');
  assert.strictEqual(lnkKeynoteFor(legends, 'A2.3'), null, 'unrelated sheet');
  ok('the legend applies to its own sheet and the sheets it names, not to others');
}
/* keynote refs carry the code, the position and the legend's text; they are not wall tags (no list needed) */
{
  const legends = [lnkKeynoteRead(legendItems, legendDia, 'A7.0')];
  const refs = lnkKeynoteRefs(lnkKeynoteFor(legends, 'A7.1'), 'A7.1', [{ d: '1', x: 0.3, y: 0.4, rr: 0.01 }, { d: '99', x: 0.5, y: 0.5, rr: 0.01 }]);
  assert.strictEqual(refs.length, 2);
  assert.strictEqual(refs[0].kn, 'UPPER CABINET C-1: 2-DR.', 'text for a known code');
  assert.strictEqual(refs[1].kn, '', 'a code with no text still a keynote, with no text');
  assert.strictEqual(refs[0].s, 'A7.1'); assert.strictEqual(refs[0].sh, 'd'); assert.strictEqual(refs[0].a, 1);
  ok('keynote refs keep the code, position and legend text; a code with no text is still a keynote');
}
/* merging legends keeps every code and sheet, with no duplicate sheet */
{
  const a = [{ from: 'A70', codes: { '1': 'X ONE' }, sheets: ['A71'] }];
  const b = [{ from: 'A70', codes: { '2': 'Y TWO' }, sheets: ['A71', 'A72'] }, { from: 'A80', codes: { '3': 'Z' }, sheets: [] }];
  const m = lnkMergeLegends(a, b);
  assert.strictEqual(m.length, 2);
  assert.deepStrictEqual(Object.keys(m[0].codes).sort(), ['1', '2']);
  assert.deepStrictEqual([...m[0].sheets].sort(), ['A71', 'A72']);
  ok('merging legends keeps every code and sheet once');
}
console.log(n + ' passed');

// Keynote markers (a pop-up on their own sheet) are drawn in every mode, not only while linking. Links to sheets that aren't in the job still hide outside link mode.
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
const names = ['num', 'lnkKey', 'lnkTarget', 'lnkOwn', 'lnkLocalTarget', 'lnkKindOf', 'lnkHidden', 'lnkShown'];
const sheets = [{ id: 's1', name: 'A7.0 - KEYNOTES' }, { id: 's2', name: 'A3.0 - SECTIONS' }];
const ctx = { curSheets: () => sheets, sheetNo: s => (/^\s*([A-Z]{1,3}[-.]?\d{1,3}(?:\.\d{1,3})?)/i.exec(s.name || '') || [])[1] || '' };
ctx.globalThis = ctx;
vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={lnkShown};globalThis.setV=v=>{V=v}', Object.assign(ctx, { V: null }));
let n = 0; const ok = name => { n++; console.log('ok - ' + name) };
const refs = [
  { d: '3', s: 'A7.0', x: .3, y: .3, r: .005, sh: 'd', a: 1, kn: 'PATCH WALL' },  // keynote on its own sheet
  { d: '2', s: 'A3.0', x: .4, y: .4, r: .005, a: 1 },                              // a section on a sheet the job has
  { d: '9', s: 'A9.9', x: .5, y: .5, r: .005, a: 1 }                               // a sheet the job doesn't have
];
for (const mode of ['pan', 'draw', 'link']) {
  vm.runInContext('V=' + JSON.stringify({ layer: 'plans', mode, sh: sheets[0], W: 2592, H: 1728, lnk: { v: 1, refs, anc: [] } }), ctx);
  const got = ctx.f.lnkShown().map(r => r.d + '/' + r.s);
  assert.ok(got.includes('3/A7.0'), mode + ': keynote shown');
  assert.ok(got.includes('2/A3.0'), mode + ': link to a sheet in the job shown');
  assert.strictEqual(got.includes('9/A9.9'), mode === 'link', mode + ': link to a missing sheet only while linking');
}
ok('keynote markers show in every mode; links to missing sheets only while linking');
/* Find links: a run with no door schedule / window sheet / wall types keeps the sheet's saved links of that kind */
{
  const c2 = { globalThis: null }; c2.globalThis = c2;
  vm.runInNewContext(['lnkKeepKinds', 'lnkMergeRefs'].map(grab).join('\n') + '\n;globalThis.g={lnkKeepKinds,lnkMergeRefs}', c2);
  const cur = [{ d: '106A', s: 'A10.1', x: .1, y: .1, r: .005, a: 1, dt: 1 }, { d: 'A', s: 'A10.1', x: .2, y: .2, r: .005, a: 1, wn: 1 },
    { d: '3', s: 'A7.1', x: .3, y: .3, r: .005, a: 1 }, { d: '9', s: 'A8.4', x: .4, y: .4, r: .005, m: 1 }];
  const fresh = [{ d: '3', s: 'A7.1', x: .3, y: .3, r: .005, a: 1 }];
  const none = c2.g.lnkMergeRefs(cur, fresh.concat(c2.g.lnkKeepKinds(cur, { dt: false, wn: false, wb: false }))).map(r => r.d).sort();
  assert.deepStrictEqual(none, ['106A', '3', '9', 'A'], 'no schedule or window sheet this run: door and window links kept');
  const both = c2.g.lnkMergeRefs(cur, fresh.concat(c2.g.lnkKeepKinds(cur, { dt: true, wn: true, wb: true }))).map(r => r.d).sort();
  assert.deepStrictEqual(both, ['3', '9'], 'schedule and window sheet read this run: their links are redone from scratch');
  ok('Find links without the door schedule or window sheet keeps the door and window tags already saved');
}
console.log('1..' + n);

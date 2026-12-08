// Ceiling plans (Ken, Dec 7, Midvale A2.1): light fixture letters on the tile grid were read as windows, doors, wall tags and keynotes.
// On a reflected ceiling plan, door / window / wall tags are not matched, and only keynotes with a number stay. Find links drops the wrong ones saved before.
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
vm.runInNewContext(['lnkIsRcp', 'lnkRcpKeynotes', 'lnkKeepKinds'].map(grab).join('\n') + '\n;globalThis.f={lnkIsRcp,lnkRcpKeynotes,lnkKeepKinds}', ctx);
const f = ctx.f; let n = 0; const ok = s => { n++; console.log('ok - ' + s) };
const J = x => JSON.parse(JSON.stringify(x));

assert.deepStrictEqual(['A2.1 - RCP - PROPOSED', 'A2.0 RCP - DEMO', 'A201 REFLECTED CEILING PLAN', 'A-121 CEILING PLAN - LEVEL 2'].map(f.lnkIsRcp), [true, true, true, true]);
assert.deepStrictEqual(['A1.0 - FLOOR PLAN - PROPOSED', 'A10.1 DOOR AND WINDOW SCHEDULES', 'A9.1 FINISH SCHEDULE', '', null].map(f.lnkIsRcp), [false, false, false, false, false]);
ok('ceiling plans are known by their title (RCP, reflected ceiling, ceiling plan); floor plans and schedules are not');

assert.deepStrictEqual(J(f.lnkRcpKeynotes([{ d: 'A' }, { d: 'A' }, { d: 'N8' }, { d: 'B' }, { d: '3' }]).map(x => x.d)), ['N8', '3']);
ok('on a ceiling plan the fixture letters (A, B) are not keynotes; N8 and 3 still are');

const old = [{ d: 'C', s: 'A10.1', wn: 1 }, { d: '106A', s: 'A10.1', dt: 1 }, { d: 'A1', s: 'G0.2', wb: 1 }, { d: '4', s: 'A7.1', m: 1 }];
assert.strictEqual(f.lnkKeepKinds(old, { dt: true, wn: true, wb: true }).length, 0, 'Find links on a ceiling plan drops the wrong window, door and wall links');
assert.strictEqual(f.lnkKeepKinds(old, { dt: false, wn: false, wb: false }).length, 3, 'on other sheets, kinds with no source this run are still kept (PR 273)');
ok('Find links on a ceiling plan clears door, window and wall links saved there before; hand links are untouched by this');

assert.ok(/for\(const t of drQ\)\{if\(t\.rcp\)continue;const refs=lnkDoorMatch/.test(src) && /for\(const t of drQ\)\{if\(t\.rcp\)continue;const refs=lnkWinMatch/.test(src), 'upload skips door and window tags on ceiling plans');
assert.ok(/for\(const q of drL\)\{if\(q\.rcp\)continue;const refs=lnkDoorMatch/.test(src) && /for\(const q of drL\)\{if\(q\.rcp\)continue;const refs=lnkWinMatch/.test(src), 'Find links does too');
assert.ok(/\|\|t\.rcp\)continue;const refs=lnkWallBoxMatch/.test(src) && /\|\|q\.rcp\)continue;const refs=lnkWallBoxMatch/.test(src), 'and boxed wall tags');
assert.ok(/lnkKeepKinds\(cur&&cur\.refs,lnkIsRcp\(t\.s&&t\.s\.name\)/.test(src));
ok('both paths (upload and Find links) skip door, window and wall tags on ceiling plans');
console.log('1..' + n);

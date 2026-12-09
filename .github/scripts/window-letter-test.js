// Window types named by a lone letter in a box under each elevation (Nelsen: A..M on a letter-spaced W I N D O W  S C H E D U L E sheet; LDA: A..D).
// A box that is one cell of a bigger tag (LDA wall tag M6 | A over a modifier row) is not a window tag.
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
const names = ['clamp', 'lnkR4', 'lnkKey', 'lnkTxtMid', 'lnkWinCode', 'lnkWinKey', 'lnkWinSched', 'lnkTagCell', 'lnkWinMatch'];
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={' + names.join(',') + '}', ctx);
const f = ctx.f;
let n = 0; const ok = name => { n++; console.log('ok - ' + name) };
const W = 3024, H = 2160;
const T = (s, x, y, size = 9.5) => ({ s, x, y, dx: 1, dy: 0, w: s.length * size * 0.55, size });
const eqs = Array.from({ length: 40 }, (_, i) => T('EQ', 1500 + (i % 10) * 60, 200 + Math.floor(i / 10) * 300));
const tees = Array.from({ length: 12 }, (_, i) => T('T', 1600 + i * 37, 520));
const letters = 'ABCDEFGHKLM'.split('').map((L, i) => T(L, 1300 + (i % 4) * 400, 680 + Math.floor(i / 4) * 450));
const sheet = [T('W I N D O W', 1684, 86, 19), T('S C H E D U L E', 1848, 86, 19)].concat(eqs, tees, letters);
const ws = f.lnkWinSched(sheet, W, H);
assert.ok(ws, 'window sheet read');
assert.strictEqual(ws.codes.join(','), 'A,B,C,D,E,F,G,H,K,L,M');
ok('A..M read (I and J skipped), T (tempered marks) left out');

// a letter series that does not start at A, or is shorter than 3, is not types
assert.strictEqual(f.lnkWinSched([T('WINDOW SCHEDULE', 1684, 86, 19), T('C', 1300, 650), T('D', 1700, 650), T('E', 2100, 650)], W, H), null);
assert.strictEqual(f.lnkWinSched([T('WINDOW SCHEDULE', 1684, 86, 19), T('A', 1300, 650), T('B', 1700, 650)], W, H), null);
ok('no run from A of 3+ letters, no types');
// letters not on a window page are ignored
assert.strictEqual(f.lnkWinSched([T('DOOR SCHEDULE', 1684, 86, 19)].concat(letters), W, H), null);
ok('only on a window sheet');
// a page whose text is one glyph per item gives no letter types
const glyphs = 'WINDOWSCHEDULEFORALLTHEROOMS'.split('').map((c, i) => T(c, 200 + i * 9, 1000));
assert.strictEqual(f.lnkWinSched([T('WINDOW SCHEDULE', 1684, 86, 19)].concat(letters, glyphs, glyphs.map(g => ({ ...g, y: 1200 }))), W, H), null);
ok('glyph-per-item text layer is skipped');

// plan: lone letter boxes link; cells of a wall tag (M6 | A, modifier row under it) and grid circles do not
const R = (d, x, y, ww, hh, sh = 'r') => ({ d, x, y, ww, hh, rr: .002, boxed: true, k: sh, sh });
const plan = [R('D', .2084, .2508, .008, .0121), R('W01', .2173, .2471, .0137, .0068), R('E', .247, .2494, .0094, .0126),
  R('A', .3047, .4454, .0038, .0082), R('M6', .2991, .4454, .0075, .0082),
  R('A', .8325, .4931, .0038, .0119), R('B', .8287, .5029, .0113, .0165),
  R('A', .051, .376, .0093, .0093, 'c')];
const m = f.lnkWinMatch(plan, ws, 'A201', 'A802', []);
assert.strictEqual(m.map(r => r.d).join(','), 'D,E');
assert.ok(m.every(r => r.s === 'A802' && r.wn === 1));
ok('window letter boxes link; wall tag cells, legend sample and grid circles do not');
console.log('window-letter-test: ' + n + ' passed');

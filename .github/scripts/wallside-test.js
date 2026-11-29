// Tests for the wall side look: with Left / Right the colored band is drawn beside the clicked line, while the points, end markers (ball / box), corner dots, cursor, snap and readout stay on the clicked edge. Corners are mitred so outside corners join. Stored points and LF never change.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const src = (fs.readFileSync('index.html', 'utf8').match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
const names = ['tkOffsetLine', 'tkSideOff', 'tkArcPx', 'tkArcGeo', 'tkLenPx'];
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { Math });
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, (m || '') + ' expected ' + b + ', got ' + a);
const W = 1000, H = 1000;
t('Left offsets half the line width to one side, Right to the other, Center none', () => {
  near(T.tkSideOff('L', 10), 5); near(T.tkSideOff('R', 10), -5); near(T.tkSideOff(null, 10), 0);
});
t('outside corner of an L wall: the offset corner is the meeting point of both offset lines (joined, nothing left open)', () => {
  const p = [0.1, 0.5, 0.5, 0.5, 0.5, 0.9]; // right, then down
  const o = T.tkOffsetLine(p, W, H, 5);
  near(o[0] * W, 100); near(o[1] * H, 505, 'start moved sideways only');
  near(o[2] * W, 495, 'corner x on the offset of the vertical leg'); near(o[3] * H, 505, 'corner y on the offset of the horizontal leg');
  near(o[4] * W, 495); near(o[5] * H, 900);
});
t('the offset is visual only: LF along the clicked points is the same whatever the side', () => {
  const p = [0.1, 0.5, 0.5, 0.5, 0.5, 0.9], before = p.slice();
  T.tkOffsetLine(p, W, H, 5); assert.deepStrictEqual(p, before);
  near(T.tkLenPx(p, W, H), 800);
});
t('end markers, corner dots and handles are drawn on the clicked points; the band alone is offset', () => {
  assert(/tkvEndsSvg\(s\.al&&!ar\?p:pa,lw,c,ends\)/.test(src), 'placed marks: ball / box / tick / corner dots on the stored points');
  assert(/const p=p0,b=i===0&&TKV\.mode==='draw'/.test(src), 'live draft point boxes on the clicked points');
  assert(/<polyline points="'\+ps\+'"/.test(src) && /dp=sd\?tkSideShape\(pts/.test(src), 'live band still previews the mitred offset line');
  assert(/const sd=0,sp=sd\?tkSideShape/.test(src), 'cursor, snap marker, readout and magnifier stay on the clicked point');
  assert(/const sd=0;\/\* wall side is a look only/.test(src), 'snapping works on the clicked points / corners');
  assert(/tkvMarkHi\(tkvMarkPts\(sh\)/.test(src), 'selection handles use the stored points');
});
console.log(n + ' tests passed');

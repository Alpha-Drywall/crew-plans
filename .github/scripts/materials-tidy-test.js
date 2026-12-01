// Tests for the calmer Materials tab (Ken, Nov 30: "I didn't like all that red list thing. It was huge too. It's alarming."):
// one amber summary line per PO ("PO 328-001 · LKL: 9 short · 6 late") that opens the PO, the same short line on other tabs,
// PO cards for the office too (no long line list under each PO), and office line editing moved into the PO checklist (✎ Edit line).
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
  if (!lines[i].startsWith('const ') || /=>\{$|\{$/.test(lines[i]) && !/;$/.test(lines[i])) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
const names = ['esc', 'matSumCounts', 'matSumText', 'matSumHtml'];
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { String, Object, Array, JSON, vl: e => e });
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

const C = {
  lines: [{ id: 'a', po: '328-001', sup: 'LKL' }, { id: 'b', po: '328-001', sup: 'LKL' }, { id: 'c', po: '328-001', sup: 'LKL' }, { id: 'd', po: '328-002', sup: 'LKL' }, { id: 'e', po: '', sup: '' }],
  flags: [{ lvl: 'short', id: 'a', t: 'x' }, { lvl: 'short', id: 'b', t: 'x' }, { lvl: 'late', id: 'b', t: 'x' }, { lvl: 'late', id: 'c', t: 'x' }, { lvl: 'early', id: 'c', t: 'x' },
    { lvl: 'over', id: 'd', t: 'x' }, { lvl: 'unit', id: 'd', t: 'x' }, { lvl: 'short', id: 'e', t: 'x' }]
};
t('one line per PO with counts; early / over are not warnings', () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(T.matSumCounts(C))), [
    { key: '328-001|LKL', short: 2, late: 2, check: 0 }, { key: '328-002|LKL', short: 0, late: 0, check: 1 }, { key: '|', short: 1, late: 0, check: 0 }]);
  assert.strictEqual(T.matSumText({ short: 9, late: 6, check: 0 }), '9 short · 6 late');
  assert.strictEqual(T.matSumHtml({ lines: [], flags: [{ lvl: 'early', id: 'z' }] }), '', 'nothing to warn about: no card');
});
t('the summary card is amber, short, and each line opens its PO', () => {
  const h = T.matSumHtml(C);
  assert.ok(/background:#fff8e6/.test(h) && !/#fdecea|#b42318/.test(h), 'amber, not red');
  assert.ok(/data-pocopy="328-001\|LKL"[^>]*>⚠ <b>PO 328-001 · LKL<\/b>: 2 short · 2 late/.test(h), h);
  assert.ok(/PO 328-002 · LKL<\/b>: 1 to check/.test(h) && /No PO #<\/b>: 1 short/.test(h));
  assert.strictEqual((h.match(/class="kv"/g) || []).length, 3, 'three lines, not one per item');
});
t('office sees PO cards (no line list under each PO), with Open PDF / All delivered on the card; Edit line is in the PO checklist', () => {
  const r = src.slice(src.indexOf('function renderMat()'), src.indexOf('function bindMat()'));
  assert.ok(!/if\(!ad\)h\+=keys\.map/.test(r) && !/details class="card mpo"/.test(r) && !/matLineHtml\(/.test(r), 'one card layout for everyone');
  assert.ok(/data-popdf=/.test(r) && /data-popre=/.test(r) && /h\+=matSumHtml\(C\)/.test(r) && !/data-mpoall/.test(r));
  assert.ok(/o\.office\?/.test(src) && /✎ '\+esc\(vl\('Edit line','Editar línea'\)\)/.test(src) && /data-pedit/.test(src) && /matLineBox\(l\)\}\};/.test(src));
  const b = src.slice(src.indexOf('function matBanner()'), src.indexOf('function matPaint()'));
  assert.ok(/#fff8e6/.test(b) && /matSumText\(n\)/.test(b) && !/f\[0\]\.t/.test(b), 'other tabs: one short amber line');
});
console.log(n + ' tests passed');

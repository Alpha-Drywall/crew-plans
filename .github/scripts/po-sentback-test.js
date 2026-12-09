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
// Sent back (not needed) on a PO line, and PO from job folder: the sent back math, the rows it writes, the daily report text, the PO date with a note after it,
// and which job-folder files are offered as POs.
const names = ['esc', 'num', 'MAT_UNITS', 'MAT_SYN', 'MAT_STOP', 'matUnit', 'matQ', 'matPO', 'matPOEq', 'MAT_MON', 'matDay', 'matDays', 'matTok', 'matCat', 'matScore',
  'matParseText', 'matCalc', 'matRowText', 'PO_ST', 'poKey', 'poLeft', 'poLineDone', 'poGroups', 'poLen', 'poDelRows', 'poHist', 'poStChip', 'poRecvTxt', 'poCopyHtml', 'poDate', 'poFileNo', 'poFileList'];
const ctx = { Math, Date, String, Number, Set, Map, Object, Array, JSON, vl: (e) => e };
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const plain = x => JSON.parse(JSON.stringify(x));
const M = { lines: [
  { id: 'd1', po: '328-004', sup: 'LKL', item: '5/8" TYPE X GYP 4x12 12\'', unit: 'SHT', qty: 76 },
  { id: 'd2', po: '328-004', sup: 'LKL', item: 'SETTING COMPOUND 45 MIN', unit: 'BAG', qty: 6 }] };
const rep = (date, materials) => ({ date, name: 'Juan', user_id: 'u1', materials });
const L = (C, id) => C.lines.find(l => l.id === id);

t('a full delivery, then 10 sheets sent back: still Complete, 66 received of 66 needed, ordered stays 76', () => {
  const picks = { d1: { qty: 0, ret: 10, note: 'not needed' } };
  const rows = T.poDelRows(M.lines, picks, { at: '2026-12-09T18:00:00Z' });
  assert.deepStrictEqual(plain(rows), [{ text: '5/8" TYPE X GYP 4x12 12\'', qty: 10, unit: 'SHT', po: '328-004', line: 'd1', ret: true, note: 'not needed', at: '2026-12-09T18:00:00Z' }]);
  const logs = [rep('2026-12-08', [{ text: M.lines[0].item, qty: 76, unit: 'SHT', po: '328-004', line: 'd1' }]), rep('2026-12-09', rows)];
  const C = T.matCalc(M, logs, '2026-12-09'), l = L(C, 'd1');
  assert.deepStrictEqual([l.ordered, l.ret, l.qty, l.got, l.st, T.poLeft(l)], [76, 10, 66, 66, 'complete', 0]);
  assert.ok(!C.flags.length, 'no short / over flags: ' + JSON.stringify(C.flags));
  assert.ok(T.poHist(T.poGroups(C.lines)[0], logs).some(h => h.rows.some(r => r.ret)), 'the PO history has the sent back row');
});

t('delivered before the app (All delivered), then 2 bags sent back: 4 of 4', () => {
  const M2 = { lines: [Object.assign({}, M.lines[1], { pre: { date: '2026-12-08' } })] };
  const rows = T.poDelRows(M2.lines, { d2: { qty: 0, ret: 2 } }, {});
  const l = L(T.matCalc(M2, [rep('2026-12-09', rows)], '2026-12-09'), 'd2');
  assert.deepStrictEqual([l.ordered, l.qty, l.got, l.st], [6, 4, 4, 'complete']);
});

t('delivered before the app, then ALL of it sent back: Complete at 100%, and the crew copy says so', () => {
  const M3 = { lines: [Object.assign({}, M.lines[1], { pre: { date: '2026-11-20' } })] };
  const C = T.matCalc(M3, [rep('2026-12-09', T.poDelRows(M3.lines, { d2: { qty: 0, ret: 6 } }, {}))], '2026-12-09'), l = L(C, 'd2');
  assert.deepStrictEqual([l.ordered, l.qty, l.got, l.ret, l.st, l.pct], [6, 0, 0, 6, 'complete', 100]);
  assert.ok(/Delivered before the app · 6 BAG sent back/.test(T.poCopyHtml(T.poGroups(C.lines)[0], {}, {}, '', {})), 'sent back shows on a before-the-app line');
});

t('received now and sent back in one save: two rows, the note stays on the delivery', () => {
  const rows = T.poDelRows(M.lines, { d2: { qty: 6, ret: 1, note: 'one torn' } }, {});
  assert.deepStrictEqual(plain(rows.map(r => [r.qty, !!r.ret, r.note || ''])), [[6, false, 'one torn'], [1, true, '']]);
  const l = L(T.matCalc(M, [rep('2026-12-09', rows)], '2026-12-09'), 'd2');
  assert.deepStrictEqual([l.qty, l.got, l.st], [5, 5, 'complete']);
});

t('old data (no sent back rows) is unchanged; a line with nothing picked writes nothing', () => {
  const l = L(T.matCalc(M, [rep('2026-12-08', [{ text: 'x', qty: 70, line: 'd1' }])], '2026-12-09'), 'd1');
  assert.deepStrictEqual([l.ordered, l.ret, l.qty, l.got, l.st], [76, 0, 76, 70, 'partial']);
  assert.deepStrictEqual(plain(T.poDelRows(M.lines, { d1: { qty: 0, ret: 0 } }, {})), []);
});

t('daily report text says SENT BACK', () => {
  assert.strictEqual(T.matRowText({ text: 'SETTING COMPOUND', qty: 2, unit: 'BAG', po: '328-004', ret: true, note: 'extra' }), 'SENT BACK: 2 BAG SETTING COMPOUND (PO 328-004) – extra');
});

t('PO date with a note after it ("12/8/26 - w/ PO 002") still reads', () => {
  assert.strictEqual(T.poDate('12/8/26 - w/ PO 002'), '2026-12-08');
  assert.strictEqual(T.poDate('12/7/26'), '2026-12-07');
  assert.strictEqual(T.poDate('12/07/2026'), '2026-12-07');
  assert.strictEqual(T.poDate('TBD'), '');
});

t('job folder list: PO files only (receipts left out), already added marked by name or PO number', () => {
  const files = [
    { id: '1', name: 'Alpha Drywall DALLING HANGAR PO #004.pdf', folder: '' },
    { id: '2', name: 'Alpha Drywall DALLING HANGAR PO #001.pdf', folder: '' },
    { id: '3', name: 'Order_Details_December-07-2026.pdf', folder: 'RECEIPTS' },
    { id: '4', name: 'The Home Depot.pdf', folder: '' },
    { id: '5', name: 'PO 005 extra.pdf', folder: '' }];
  const out = T.poFileList(files, { lines: [{ po: '328-001' }], pos: { '328002': { name: 'x.pdf' } } });
  assert.deepStrictEqual(plain(out.map(f => [f.id, f.added])), [['1', false], ['2', true], ['5', false]]);
  assert.deepStrictEqual(plain(T.poFileList([files[3]], {}).map(f => f.id)), ['4'], 'no PO-named file: show every PDF');
});

console.log('\n' + n + ' po-sentback tests passed');

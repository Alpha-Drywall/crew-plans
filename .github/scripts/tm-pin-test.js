// T&M tickets tied to pins and change orders, signed paper copies, company-wide numbers from 5000, book-layout PDF (Dec 10).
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
const names = ['num', 'r2', 'TM_ST', 'TM_OFFICE', 'tmIs', 'tmNo', 'tmSigned', 'tmSt', 'TM_START', 'tmHrs', 'tmBody', 'tmNext', 'tmSign', 'tmUnsign',
  'tmSetStatus', 'tmMerge', 'tmText', 'tmCells', 'tmCoOf', 'tmWoNo'];
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { Math, Date, String, Number, Set, Object, Array, JSON, isFinite, parseFloat, Error });
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const tk = (no, o) => Object.assign({ tm: 1, id: 't' + no, no, work: 'Extra wall ' + no, crew: [], mats: [], photos: [] }, o || {});

t('a photo of the signed paper copy (or GC form) counts as signed', () => {
  assert.strictEqual(T.tmSt(tk(5000)), 'unsigned');
  assert.strictEqual(T.tmSt(tk(5000, { paper: ['j/photos/a.jpg'] })), 'signed');
  assert.strictEqual(T.tmSt(tk(5000, { paper: [] })), 'unsigned');
  assert.strictEqual(T.tmSt(tk(5000, { paper: ['a'], status: 'approved' })), 'approved');
  assert.strictEqual(T.tmUnsign(tk(5000, { sig: 'x', paper: ['a'] })).status, 'signed'); // clearing the phone signature keeps the paper copy
  assert.strictEqual(T.tmUnsign(tk(5000, { sig: 'x' })).status, 'unsigned');
  assert.strictEqual(T.tmText(tk(5001, { paper: ['a'] })), 'T&M-5001 Extra wall 5001 – signed paper copy');
  assert.strictEqual(T.tmCells(tk(5001, { paper: ['a'], by: 'Mark' }))[1], 'Mark (signed)');
  assert.strictEqual(T.tmSetStatus(tk(5001, { paper: ['a'], status: 'sent' }), 'open').status, 'signed');
});

t('ticket numbers: 5000 and up, plain number on the book page', () => {
  assert.strictEqual(T.TM_START, 5000);
  assert.strictEqual(T.tmNext([], [], null), 5000);
  assert.strictEqual(T.tmNext([], [], 5123), 5124);
  assert.strictEqual(T.tmWoNo(tk(5007)), '5007');
  assert.strictEqual(T.tmWoNo(tk(3)), 'T&M-003'); // tickets made before keep their numbers
});

t('which change order a ticket counts toward', () => {
  const cos = [{ no: '3', d: 'Soffit', st: 'approved', pin: { id: 'p9' } }, { no: '4', d: 'Lobby walls', st: 'pending' }];
  assert.strictEqual(T.tmCoOf(tk(5000), cos), null);
  assert.strictEqual(T.tmCoOf(tk(5000, { pin: 'p9' }), cos).no, '3'); // CO made from the ticket's pin
  assert.strictEqual(T.tmCoOf(tk(5000, { pin: 'p1' }), cos), null);
  assert.strictEqual(T.tmCoOf(tk(5000, { pin: 'p9', cono: '4' }), cos).no, '4'); // the office's pick wins
  assert.strictEqual(T.tmCoOf(tk(5000, { cono: '04' }), cos).d, 'Lobby walls');
  assert.deepStrictEqual(J(T.tmCoOf(tk(5000, { cono: '7' }), cos)), { no: '7', d: '' }); // CO not in the list yet
  assert.strictEqual(T.tmCoOf(tk(5000, { cono: '' , pin: 'p9'}), cos).no, '3');
  assert.strictEqual(T.tmCoOf(null, cos), null);
});

t('office CO pick and paper copy survive the foreman saving again', () => {
  const saved = [tk(5000, { pin: 'p9', cono: '4', paper: ['office.jpg'], status: 'sent' })];
  const mine = [tk(5000, { pin: 'p9', work: 'Extra wall, more', paper: ['mine.jpg'] })];
  const m = T.tmMerge(mine, saved)[0];
  assert.strictEqual(m.cono, '4');
  assert.deepStrictEqual(J(m.paper), ['mine.jpg', 'office.jpg']);
  assert.strictEqual(m.status, 'sent');
  assert.strictEqual(m.pin, 'p9');
  const s2 = T.tmSetStatus(tk(5000), 'open', { cono: ' 4 ', paper: ['a', 'b'] });
  assert.strictEqual(s2.cono, '4');
  assert.deepStrictEqual(J(s2.paper), ['a', 'b']);
});

t('wiring: pin button on Extra work pins, PDF is the book page, no prices for the field', () => {
  assert.ok(/pin\.kind==='extra'&&\(canWrite\(\)\|\|isAdminRole\(\)\)\?'<button type="button" class="btn" data-tmpin>/.test(html), 'T&M ticket button only on Extra work pins');
  assert.ok(html.includes("tpb.onclick=()=>{const tx=$('[data-text]',m);m.close();tmFromPin(pin,tx?tx.value.trim():'')}"));
  const pdf = grab('tmPdf');
  ['ADDITIONAL WORK AUTHORIZATION', 'WORK ORDER', 'Premium Only', '1.5 Overtime', 'Double Time', 'Unit Price', 'Equipment', 'Alpha Drywall’s Authorized Representative', 'Resident Project Representative']
    .forEach(w => assert.ok(pdf.includes(w), 'PDF has ' + w));
  assert.ok(!/t\.amt|tmMoney/.test(pdf), 'the ticket PDF never prints dollars');
  assert.ok(/sb\.rpc\('tm_top_no'\)/.test(grab('tmTopLoad')));
  const sql = fs.readFileSync('docs/tm-numbers.sql', 'utf8');
  assert.ok(/function public\.tm_top_no\(\)/.test(sql) && /security definer/i.test(sql) && /grant execute on function public\.tm_top_no\(\) to authenticated/i.test(sql));
});

console.log(n + ' T&M pin tests passed.');

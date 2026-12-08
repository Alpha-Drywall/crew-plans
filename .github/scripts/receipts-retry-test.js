// Receipt filing tries again after an edit (Dec 8): a receipt whose filing gave up (6 failed tries, e.g. its photo never uploaded before Dec 7)
// is filed again once someone edits it, and successful filings no longer count toward the cap (6 edits used to stop filing for good).
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const R = require('../../supabase/functions/crew-sync/receipts.js');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const o = { to: 'office@x.com', since: '2026-11-01T00:00:00Z' };
const r = { id: 'a', receipt_path: 'u/expenses/a-1.jpg', created_at: '2026-11-29T22:49:00Z', updated_at: '2026-12-08T00:20:00Z' };

t('gave up on an old version, then edited: files again; not edited: still given up', () => {
  const gaveUp = { file_tries: 6, file_error: 'Photo download: Object not found', updated_at: '2026-12-01T10:00:00Z' };
  assert.strictEqual(R.rcptTries(r, gaveUp, 'file'), 0, 'edit after the last try starts over');
  assert.strictEqual(R.rcptTodo(r, gaveUp, o).file, true);
  const same = Object.assign({}, gaveUp, { updated_at: '2026-12-08T00:21:00Z' });
  assert.strictEqual(R.rcptTries(r, same, 'file'), 6);
  assert.strictEqual(R.rcptTodo(r, same, o).file, false, 'no edit since: stays capped');
});
t('Teams tries start over after an edit too', () => {
  const f = { filed_ver: r.updated_at, file_tries: 0, teams_tries: 4, teams_error: 'x', updated_at: '2026-12-01T10:00:00Z' };
  assert.strictEqual(R.rcptTodo(r, f, o).teams, 'new');
  assert.strictEqual(R.rcptTodo(r, Object.assign({}, f, { updated_at: '2026-12-08T01:00:00Z' }), o).teams, null);
});
t('server: tries counted with rcptTries, a successful filing resets them to 0', () => {
  assert.ok(ts.includes("const tries = Rcpt.rcptTries(r, f, 'file') + 1;"));
  assert.ok(ts.includes("const tries = Rcpt.rcptTries(r, f, 'teams') + 1;"));
  assert.ok(ts.includes('file_url: item.webUrl, file_error: null, file_tries: 0 });'));
});
t('app: a receipt changed after the last try shows "Filing to the office…", not the old error; an edit keeps its new time on screen', () => {
  const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
  const line = src.split('\n').findIndex(l => l.startsWith('function expFilingText('));
  const code = src.split('\n').slice(line, line + 4).join('\n') + '\n;expFilingText';
  const F = vm.runInNewContext(code, { vl: (e) => e });
  const f = { file_error: 'Photo download: Object not found', updated_at: '2026-12-01T10:00:00Z' };
  assert.strictEqual(F(f, r), 'Filing to the office…');
  assert.ok(/Not filed yet/.test(F(Object.assign({}, f, { updated_at: '2026-12-08T01:00:00Z' }), r)), 'error after the edit still shows');
  assert.ok(/Filed in/.test(F({ filed_at: 'x', file_folder: 'OFFICE FOLDERS/Receipts/2026', updated_at: '2026-12-01T10:00:00Z' }, r)), 'filed: unchanged');
  assert.ok(html.includes('old||{},row,old?{updated_at:new Date().toISOString()}:{});'));
});
t('filed copy: a PDF with the info strip (job, cost code, card / reimburse) over the photo; the JPEG goes in untouched', () => {
  // a tiny real JPEG header: SOI, APP0, SOF0 64x32 3 channels, EOI
  const jpg = Uint8Array.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xFF, 0xC0, 0, 17, 8, 0, 32, 0, 64, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xFF, 0xD9]);
  assert.deepStrictEqual(R.jpegInfo(jpg), { w: 64, h: 32, c: 3 });
  assert.strictEqual(R.jpegInfo(Uint8Array.from([0x89, 0x50, 0x4E, 0x47])), null);
  const rr = Object.assign({}, r, { date: '2026-12-07', vendor: 'Home Depot', amount: 84.12, user_name: 'Juan Romero', entered_by_name: 'Ken', job_name: '328 - DALLING HANGAR', cost_code: '121', paid_with: 'own', category: 'Materials', note: 'screws' });
  const L = R.rcptStrip(rr);
  assert.strictEqual(L[0], '12/7/26  |  Home Depot  |  $84.12  |  Juan Romero (entered by Ken)');
  assert.strictEqual(L[1], 'Job: 328 - DALLING HANGAR  |  Cost code: 121 Hanging / Board  |  Own money - REIMBURSE  |  Materials');
  assert.strictEqual(L[2], 'Note: screws');
  assert.ok(!/wage|rate|\/hr/i.test(L.join(' ')), 'nothing but the receipt itself');
  const pdf = R.rcptPdf(rr, jpg), txt = Buffer.from(pdf).toString('latin1');
  assert.ok(txt.startsWith('%PDF-1.4') && txt.trimEnd().endsWith('%%EOF') && /\/Filter \/DCTDecode/.test(txt) && /\/Width 64 \/Height 32/.test(txt));
  assert.ok(Buffer.from(pdf).indexOf(Buffer.from(jpg)) > 0, 'photo embedded byte for byte');
  const xref = +txt.match(/startxref\n(\d+)/)[1]; assert.strictEqual(txt.slice(xref, xref + 4), 'xref');
  const offs = [...txt.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map(m => +m[1]);
  offs.forEach((o, k) => assert.ok(txt.startsWith((k + 1) + ' 0 obj', o), 'xref entry ' + (k + 1)));
  assert.strictEqual(R.rcptPdf(rr, Uint8Array.from([1, 2, 3])), null, 'not a JPEG: no PDF');
  assert.strictEqual(R.rcptFileName(rr, 'pdf'), '12-7-26 Home Depot $84.12 Juan.pdf');
  assert.strictEqual(R.rcptFileName(rr), '12-7-26 Home Depot $84.12 Juan.jpg', 'default still .jpg');
  assert.ok(ts.includes("Rcpt.rcptPdf(r, bytes), up = pdf || bytes, ctype = pdf ? 'application/pdf' : 'image/jpeg';"), 'server files the PDF, the photo if not');
  assert.ok(ts.includes("Rcpt.rcptFileName(r, pdf ? 'pdf' : 'jpg')"));
  assert.ok(/hostedContents = \[\{ '@microsoft\.graph\.temporaryId': img, contentBytes: b64\(bytes!\)/.test(ts), 'Teams still shows the photo itself');
});
console.log(n + ' receipt retry tests passed');

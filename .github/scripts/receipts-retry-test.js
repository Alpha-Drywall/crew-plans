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
console.log(n + ' receipt retry tests passed');

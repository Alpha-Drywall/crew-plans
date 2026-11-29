// Tests for the offline outbox save-problem report: the label of a dropped change (from its url / method / table / storage path),
// the server's reason (message + code, trimmed, no URLs or tokens), the 403 vs 400 wording, Spanish, and the acv.failLog (last 20).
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
const names = ['FAIL_LOG_KEY', 'FAIL_LBL_ES', 'failLabel', 'failLabelTr', 'failReason', 'failIsPerm', 'failItem', 'failToastMsg', 'failLogGet', 'failLogAdd'];
const code = names.map(grab).join('\n') + '\n;({' + names.join(',') + '})';
let LANG = 'en';
const store = {};
const ctx = { vl: (en, es) => LANG === 'es' ? es : en, lsGet: k => (k in store ? store[k] : null), lsSet: (k, v) => { if (v == null) delete store[k]; else store[k] = String(v); },
  URL, Math, Date, String, Number, Object, Array, JSON, RegExp, decodeURIComponent };
const T = vm.runInNewContext(code, ctx);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const B = 'https://abc.supabase.co';

t('label from the queued op: tables, rpc, storage paths, layer, delete', () => {
  assert.strictEqual(T.failLabel({ url: B + '/rest/v1/expenses', method: 'POST', table: 'expenses', kind: 'insert' }), 'Receipt');
  assert.strictEqual(T.failLabel({ url: B + '/rest/v1/expenses?id=eq.1', method: 'PATCH' }), 'Receipt', 'table from the url when op.table is missing');
  assert.strictEqual(T.failLabel({ url: B + '/storage/v1/object/plans/expenses/u1/a.jpg', method: 'POST', kind: 'file', path: 'expenses/u1/a.jpg' }), 'Receipt photo');
  assert.strictEqual(T.failLabel({ url: B + '/storage/v1/object/plans/expenses/u1/a.jpg', method: 'POST' }), 'Receipt photo', 'storage path from the url');
  assert.strictEqual(T.failLabel({ url: B + '/rest/v1/timecards', method: 'POST', table: 'timecards' }), 'Time card');
  assert.strictEqual(T.failLabel({ url: B + '/rest/v1/logs', method: 'POST', table: 'logs' }), 'Daily report');
  assert.strictEqual(T.failLabel({ kind: 'file', path: 'j1/reports/2026-11-28_x.pdf', url: B + '/storage/v1/object/plans/j1/reports/2026-11-28_x.pdf', method: 'POST' }), 'Daily report PDF');
  assert.strictEqual(T.failLabel({ kind: 'file', path: 'j1/photos/p.jpg', url: B + '/storage/v1/object/plans/j1/photos/p.jpg', method: 'POST' }), 'Photo');
  assert.strictEqual(T.failLabel({ url: B + '/rest/v1/marks', method: 'POST', table: 'marks', rows: [{ layer: 'plans' }] }), 'Plans/markups');
  assert.strictEqual(T.failLabel({ url: B + '/rest/v1/pins', method: 'POST', table: 'pins', rows: [{}] }), 'Plans/markups');
  assert.strictEqual(T.failLabel({ url: B + '/rest/v1/marks', method: 'POST', table: 'marks', rows: [{ layer: 'progress' }] }), 'Progress');
  assert.strictEqual(T.failLabel({ url: B + '/rest/v1/areas', method: 'PATCH', table: 'areas' }), 'Progress');
  assert.strictEqual(T.failLabel({ url: B + '/rest/v1/rpc/set_area_pct', method: 'POST', kind: 'rpc', rpc: 'set_area_pct', table: '' }), 'Progress');
  assert.strictEqual(T.failLabel({ url: B + '/rest/v1/marks?id=eq.5', method: 'DELETE', table: 'marks' }), 'Plans/markups (delete)');
  assert.strictEqual(T.failLabel({ url: B + '/rest/v1/whatever', method: 'POST' }), 'Other');
  assert.strictEqual(T.failLabel(null), 'Other');
});
t('reason: PostgREST / storage JSON message and code, plain text, trimmed', () => {
  assert.strictEqual(T.failReason('{"code":"42501","details":null,"hint":null,"message":"new row violates row-level security policy for table \\"expenses\\""}'),
    '42501: new row violates row-level security policy for table "expenses"');
  assert.strictEqual(T.failReason('{"statusCode":"403","error":"Unauthorized","message":"new row violates row-level security policy"}'), 'new row violates row-level security policy', 'HTTP-like code not repeated');
  assert.strictEqual(T.failReason('{"code":"22P02","message":"invalid input syntax for type numeric: \\"abc\\""}'), '22P02: invalid input syntax for type numeric: "abc"');
  assert.strictEqual(T.failReason('{"code":"PGRST204","message":"Could not find the \'cost_code\' column of \'expenses\' in the schema cache"}'), "PGRST204: Could not find the 'cost_code' column of 'expenses' in the schema cache");
  assert.strictEqual(T.failReason('  Not   found \n'), 'Not found');
  assert.strictEqual(T.failReason(''), ''); assert.strictEqual(T.failReason(null), '');
  const long = T.failReason('x '.repeat(200));
  assert.ok(long.length <= 120 && long.endsWith('…'), 'trimmed to 120 chars');
});
t('reason: no URLs, JWTs, bearer tokens or key=value secrets', () => {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSJ9.abcDEF123_-xyz';
  const r = T.failReason('{"message":"denied for https://abc.supabase.co/storage/v1/object/sign/x?token=' + jwt + ' Bearer ' + jwt + ' apikey=sb_secret_123 www.example.com/a"}');
  assert.ok(!/https?:|supabase\.co|eyJ|sb_secret|example\.com/.test(r), 'leaked: ' + r);
  assert.ok(/\[link\]/.test(r) && /\[hidden\]/.test(r));
  assert.ok(!/eyJ/.test(T.failReason('token ' + jwt)));
  assert.ok(!/A{40}/.test(T.failReason('sig ' + 'A'.repeat(40))), 'long opaque strings hidden');
});
t('403 says permission; 400 / 404 / 422 say the server refused it, with the reason', () => {
  const m403 = T.failToastMsg([{ label: 'Receipt photo', status: 403, reason: 'new row violates row-level security policy' }]);
  assert.strictEqual(m403, "1 change couldn't be saved: Receipt photo (HTTP 403: new row violates row-level security policy). You may not have permission anymore.");
  const m401 = T.failToastMsg([{ label: 'Time card', status: 401, reason: 'JWT expired', gaveUp: true }]);
  assert.ok(/Time card \(HTTP 401: JWT expired, after several tries\)/.test(m401) && /permission anymore/.test(m401));
  for (const st of [400, 404, 422]) {
    const m = T.failToastMsg([{ label: 'Receipt', status: st, reason: '22P02: invalid input syntax' }]);
    assert.strictEqual(m, "1 change couldn't be saved: Receipt (HTTP " + st + ': 22P02: invalid input syntax). The server refused it.');
    assert.ok(!/permission/.test(m));
  }
  const pol = T.failToastMsg([{ label: 'Receipt', status: 400, reason: 'violates policy "own rows"' }]);
  assert.ok(/permission anymore/.test(pol) && !/refused/.test(pol), 'policy text counts as permission even on 400');
  const noReason = T.failToastMsg([{ label: 'Progress', status: 404, reason: '' }]);
  assert.strictEqual(noReason, "1 change couldn't be saved: Progress (HTTP 404). The server refused it.");
  const gave = T.failToastMsg([{ label: 'Daily report', status: 503, reason: 'Service Unavailable', gaveUp: true }]);
  assert.ok(/after several tries/.test(gave) && !/permission|refused/.test(gave));
  assert.strictEqual(T.failToastMsg([]), '');
});
t('several: both sentences, first 3 listed, the rest counted', () => {
  const f = [{ label: 'Receipt', status: 400, reason: 'a' }, { label: 'Receipt photo', status: 403, reason: 'b' }, { label: 'Time card', status: 422, reason: 'c' },
    { label: 'Progress', status: 404, reason: 'd' }, { label: 'Other', status: 400, reason: 'e' }];
  const m = T.failToastMsg(f);
  assert.ok(m.startsWith("5 changes couldn't be saved: Receipt (HTTP 400: a); Receipt photo (HTTP 403: b); Time card (HTTP 422: c) and 2 more."), m);
  assert.ok(/permission anymore/.test(m) && /refused them/.test(m) && /Recent save problems/.test(m));
});
t('Spanish', () => {
  LANG = 'es';
  try {
    const m = T.failToastMsg([{ label: 'Receipt photo', status: 403, reason: 'x' }]);
    assert.strictEqual(m, '1 cambio no se pudo guardar: Foto del recibo (HTTP 403: x). Es posible que ya no tengas permiso.');
    assert.ok(/El servidor lo rechazó/.test(T.failToastMsg([{ label: 'Receipt', status: 400, reason: 'y' }])));
    assert.strictEqual(T.failLabelTr('Plans/markups (delete)'), 'Planos/marcas (borrar)');
    for (const k of Object.keys(T.FAIL_LBL_ES)) assert.ok(T.FAIL_LBL_ES[k]);
  } finally { LANG = 'en'; }
});
t('acv.failLog keeps the last 20, label / status / reason / time only, no secrets', () => {
  assert.strictEqual(T.FAIL_LOG_KEY, 'acv.failLog');
  assert.strictEqual(T.failLogGet().length, 0);
  for (let i = 0; i < 25; i++) T.failLogAdd([{ label: 'Receipt', status: 400 + (i % 3), reason: 'r' + i + ' https://x.co/a?token=eyJa.eyJb.c', at: 1000 + i, gaveUp: true, extra: 'drop me' }]);
  const a = T.failLogGet();
  assert.strictEqual(a.length, 20);
  assert.strictEqual(a[0].at, 1005); assert.strictEqual(a[19].at, 1024);
  assert.strictEqual(JSON.stringify(Object.keys(a[0]).sort()), JSON.stringify(['at', 'label', 'reason', 'status']));
  assert.ok(!/https?:|eyJ|token=e/.test(store['acv.failLog']), store['acv.failLog']);
  store['acv.failLog'] = 'not json'; assert.strictEqual(T.failLogGet().length, 0);
  store['acv.failLog'] = '{"a":1}'; assert.strictEqual(T.failLogGet().length, 0);
});
t('flush loop records the label, status and reason and only reporting changed', () => {
  const fl = grab('flushOutbox');
  assert.ok(/fails\.push\(\{label:failLabel\(op\),status:res\.status,reason:failReason\(t\)/.test(fl));
  assert.ok(/failLogAdd\(fails\);toast\(failToastMsg\(fails\)\)/.test(fl));
  assert.ok(/if\(op\.tries<8\)/.test(fl) && /res\.status!==409/.test(fl) && /Duplicate\|already exists\|23505/.test(fl), 'retry / drop rules unchanged');
  assert.ok(!/You may not have permission anymore'\)/.test(fl), 'old generic toast gone');
  assert.ok(/window\.acvFailLog=failLogGet/.test(src));
  assert.ok(/failLogHtml\(\)\+'<button class="btn" data-x>Close/.test(src), 'Recent save problems in the ☰ Help section');
});
console.log(n + ' tests passed');

// Tests for four small fixes:
//  1 takeoff opening heights (soffits, pony walls, bulkheads, door / window rows) round up to the next WHOLE foot; wall heights keep the even foot
//  2 a sheet with no paper size: alphaTakeoff.fpp throws a clear error instead of returning 0, and apply() refuses a scale of 0
//  3 view-only crew get no Expenses (button, ☰ entry, home section, openExp); foremen, edit crew links and the office keep it as before
//  4 ☰ View as… → View-only screens runs as an anonymous viewer with no name or email, read-only, and "Back to office" still works
// Pure parts run in a vm; the screens run in headless Chrome on the fake back end (skipped when there is no Chrome, required in CI).
// SMALLFIX_SHOTS=<dir> saves screenshots of the View-only preview home and ☰ menu; SMALLFIX_APP=<path to another index.html> runs the browser part on it.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');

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
const load = (names, ctx) => vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', Object.assign({ Math, Date, String, Number, Set, Object, Array, JSON, isFinite, parseFloat, NaN, Infinity, Error }, ctx || {}));
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const plain = x => JSON.parse(JSON.stringify(x));
let gateP = null;
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, (msg || '') + ' expected ' + b + ', got ' + a);

/* ---- 1 opening heights ---- */
const T = load(['TK_SECS', 'tkLenPx', 'tkAreaPx', 'tkShapeQty', 'tkPresetFpp', 'tkEvenUp', 'tkApply', 'tkTotals', 'tkHeightSplits', 'tkRows',
  'tkArcGeo', 'tkArcPx', 'tkArcFlat', 'tkFlat', 'tkSegPoly', 'tkArcD', 'tkArcClean', 'tkFrameOf', 'tkFrItem', 'tkFrRows', 'tkSheetFpp', 'tkScaleOpsErr']);
{
  // walls: unchanged even-foot rule
  assert.strictEqual(T.tkEvenUp(13.5), 14); assert.strictEqual(T.tkEvenUp(15), 16); assert.strictEqual(T.tkEvenUp(4.2), 6, 'no item = wall');
  assert.strictEqual(T.tkEvenUp(10.5, { code: 'P1 362S162-43 HT11 GYP21 R13 FR8' }), 12, 'wall code');
  assert.strictEqual(T.tkEvenUp(13, '362S125-33 FH14 GYP42 FR5'), 14, 'FH wall');
  assert.strictEqual(T.tkEvenUp(11, { code: '9A4a 362VS125-30 BR12 GYP24 SB12 FR6' }), 12, 'braced wall');
  assert.strictEqual(T.tkEvenUp(7.5, { code: 'PH8 362S162-25 GYP16', desc: 'Low wall next to the soffit' }), 8, 'a wall that only mentions a soffit later stays even');
  assert.strictEqual(T.tkEvenUp(9, { code: 'H GYP10', desc: 'Partition' }), 10);
  // openings: next whole foot (real codes from Ken's bid sheets and takeoffs)
  assert.strictEqual(T.tkEvenUp(4.2, { code: 'SOFFIT 9A4 362VS125-30 BH4 GYP8 FR6.5' }), 5, 'soffit 4.2\' -> 5\', not 6\'');
  assert.strictEqual(T.tkEvenUp(4.2, '362S125-33 SF6 GYP18 FR6.5'), 5, 'SF height tag = soffit');
  assert.strictEqual(T.tkEvenUp(2.5, { code: 'PONY WALL GYP ONLY 3\' 5/8 2S (WOOD BY OTHERS) FR5.5' }), 3, 'pony wall 2.5\' -> 3\'');
  assert.strictEqual(T.tkEvenUp(3.1, { code: 'PW4 362S162-33 GYP8' }), 4, 'PW tag');
  assert.strictEqual(T.tkEvenUp(6.2, { code: 'DW1 362S162-43 HT10 BOXED' }), 7, 'door / window row');
  assert.strictEqual(T.tkEvenUp(10.4, { code: 'OPNG 362S162-43(36) HT11' }), 11, 'OPNG row');
  assert.strictEqual(T.tkEvenUp(2, { code: 'COVE 362VS125-30 BH2 GYP2 FR6.5' }), 2, 'whole feet stay');
  assert.strictEqual(T.tkEvenUp(1.2, { code: 'STEP 362VS125-30 BH2 GYP1 FR6.5' }), 2);
  assert.strictEqual(T.tkEvenUp(5.01, { code: 'S8 GYP ONLY', desc: 'SOFFIT over 5\'-1" opening' }), 6, 'description starts with SOFFIT');
  assert.strictEqual(T.tkEvenUp(5, { code: 'SOFFITS 600S162-43' }), 5);
  assert.strictEqual(T.tkEvenUp(0, { code: 'SOFFIT' }), 0); assert.strictEqual(T.tkEvenUp(-2, { code: 'SOFFIT' }), 0); assert.strictEqual(T.tkEvenUp('3.3', 'BULKHEAD GYP8'), 4);
  ok('1 tkEvenUp: walls still even up (13.5 -> 14, 10.5 -> 12); soffit 4.2 -> 5, pony 2.5 -> 3, DW 6.2 -> 7, OPNG 10.4 -> 11');

  const sh = [{ id: 's1', w: 1000, h: 1000 }];
  const D = T.tkApply({}, [
    { t: 'item', v: { id: 'w', n: 1, code: 'P1 362S162-43 GYP21', desc: 'Partition', sec: 'INTERIOR', unit: 'LF', h: 13.5 } },
    { t: 'item', v: { id: 's', n: 2, code: 'SOFFIT 9A4 362VS125-30 GYP8 FR6.5', desc: 'Soffit at corridor', sec: 'INTERIOR', unit: 'LF', h: 4.2 } },
    { t: 'item', v: { id: 'p', n: 3, code: 'PONY WALL GYP ONLY 5/8 2S', desc: '', sec: 'INTERIOR', unit: 'LF', h: 2.5 } },
    { t: 'scale', sheet: 's1', v: { fpp: 0.1 } },
    { t: 'shape', v: { id: 'a', item: 'w', sheet: 's1', k: 'line', p: [0, 0, 1, 0] } },
    { t: 'shape', v: { id: 'b', item: 's', sheet: 's1', k: 'line', p: [0, 0.1, 0.5, 0.1] } },
    { t: 'shape', v: { id: 'c', item: 's', sheet: 's1', k: 'line', p: [0, 0.2, 0.2, 0.2], h: 5.5 } },
    { t: 'shape', v: { id: 'd', item: 's', sheet: 's1', k: 'line', p: [0, 0.3, 0.1, 0.3], h: 4.6 } },
    { t: 'shape', v: { id: 'e', item: 'p', sheet: 's1', k: 'line', p: [0, 0.4, 0.3, 0.4] } },
  ]);
  const tot = T.tkTotals(D, sh);
  near(tot.w.wallSf, 100 * 14, 'wall SF at the even-up 14');
  near(tot.s.wallSf, 50 * 5 + 20 * 6 + 10 * 5, 'soffit SF: 4.2 -> 5, a 5.5 mark -> 6, a 4.6 mark -> 5');
  near(tot.p.wallSf, 30 * 3, 'pony SF at 3');
  const R = plain(T.tkRows(D, sh));
  assert.deepStrictEqual(R.map(r => [r.id, r.qty, r.h]), [['w', 100, 14], ['s', 60, 5], ['s@6', 20, 6], ['p', 30, 3]],
    'rows: wall 14 (even), soffit 5 (the 4.6 mark shares the 5 row), soffit mark at 5.5 gets its own 6 row, pony 3');
  assert.strictEqual(R[2].note, '1 mark at 6\' (item 5\')');
  ok('1 tkTotals / tkRows: opening rows and their marks use whole feet, the wall row keeps 14');

  // the Claude connector copies the same math out of index.html
  const { extract, OUT } = require('./build-mcp-lib.js');
  assert.strictEqual(fs.readFileSync(OUT, 'utf8'), extract(html), 'supabase/functions/mcp/app_lib.js is rebuilt from index.html');
  assert.ok(fs.readFileSync(OUT, 'utf8').includes('function tkEvenUp(h,it)'), 'connector has the opening rule');
  ok('1 the connector (app_lib.js) has the same height rule');
}

/* ---- 2 sheets with no paper size ---- */
{
  const good = { id: 's1', name: 'A1.01 - FLOOR PLAN', w: 3600, h: 2400, pw: 36, ph: 24 };
  near(T.tkSheetFpp(8, good), 8 * 36 / 3600, '1/8" scale on a 36" sheet 3600 px wide');
  near(T.tkSheetFpp(8, { w: 2400, h: 3600, pw: 36, ph: 24 }), 8 * 24 / 2400, 'portrait image of a landscape sheet uses the matching side');
  near(T.tkSheetFpp(8, 36, 3600), T.tkPresetFpp(8, 36, 3600), 'the old (ftPerIn, paperWidthIn, imageW) call gives the same number');
  const err = (fn, re, msg) => { let e = null; try { const v = fn(); assert.fail(msg + ': returned ' + v + ' instead of an error'); } catch (x) { e = x; } assert.ok(re.test(e.message), msg + ': ' + e.message); };
  err(() => T.tkSheetFpp(8, { name: 'A1.02 - SECOND FLOOR PLAN', w: 3600, h: 2400, pw: null, ph: null }), /"A1\.02 - SECOND FLOOR PLAN" has no paper size/, 'sheet with pw null');
  err(() => T.tkSheetFpp(8, null, 3600), /no paper width/, 'old call with pw null');
  err(() => T.tkSheetFpp(8, 0, 3600), /no paper width/, 'pw 0');
  err(() => T.tkSheetFpp(8, 36, 0), /no image width/, 'no image width');
  err(() => T.tkSheetFpp(0, good), /printed scale/, 'no scale');
  err(() => T.tkSheetFpp(8, { w: 0, h: 0, pw: 36, ph: 24 }), /no image size/, 'no image size');
  assert.strictEqual(T.tkScaleOpsErr([{ t: 'scale', sheet: 's1', v: { fpp: 0.08, label: '1/8' } }, { t: 'scale', sheet: 's2', v: null }, { t: 'item', v: { id: 'x' } }]), '', 'a real scale and removing one are fine');
  assert.ok(/sheet s2: fpp must be/.test(T.tkScaleOpsErr([{ t: 'scale', sheet: 's2', v: { fpp: 0 } }])), 'fpp 0 refused');
  assert.ok(T.tkScaleOpsErr([{ t: 'scale', sheet: 's2', v: {} }]) && T.tkScaleOpsErr([{ t: 'scale', sheet: 's2', v: { fpp: -1 } }]) && T.tkScaleOpsErr([{ t: 'scale', sheet: 's2', v: { fpp: Infinity } }]), 'blank, negative, infinite refused');
  assert.ok(html.includes('fpp:tkSheetFpp,uuid:') && html.includes("apply:async(jid,ops)=>{{const e=tkScaleOpsErr(ops);if(e)throw new Error(e)}"), 'alphaTakeoff.fpp and apply use them');
  assert.ok(html.includes("sheets:async jid=>(await q(sb.from('sheets').select('id,name,w,h,pw,ph,is_current,sort')"), 'sheets() still hands back pw / ph for fpp');
  ok('2 fpp: right number from the sheet\'s paper size; a sheet with no paper size (pw null) or a missing number throws a clear error, never 0; apply refuses a 0 scale');
  // unchanged for scaled sheets: the shape math never sees these
  assert.strictEqual(T.tkPresetFpp(8, 36, 0), 0, 'the viewer\'s own preset math is unchanged');
}

/* ---- 3 + 4 pure: who gets Expenses; the preview is read-only ---- */
{
  const E = load(['expAccess']);
  const A = s => plain(E.expAccess(s));
  const none = { submit: false, mine: false, all: false, ro: true };
  assert.deepStrictEqual(A({ me: { id: 'v', is_anonymous: true }, isAdmin: false, myRoles: [{ job_id: 'j', role: 'viewer' }] }), none, 'invite-link viewer');
  assert.deepStrictEqual(A({ me: { id: 'v', is_anonymous: true }, isAdmin: false, role: 'viewer' }), none, 'anonymous viewer on the open job (roles not loaded)');
  assert.deepStrictEqual(A({ me: { id: 'v', is_anonymous: true }, isAdmin: false, myRoles: [] }), none, 'anonymous with no jobs');
  assert.deepStrictEqual(A({ me: { id: 'pv', is_anonymous: true }, isAdmin: false, realAdmin: true, viewAs: 'viewer' }), none, 'View-only preview');
  assert.deepStrictEqual(A({ me: { id: 'o' }, isAdmin: false, realAdmin: true, viewAs: 'viewer' }), none, 'View-only preview even with a named identity');
  assert.deepStrictEqual(A({ me: { id: 'p', is_anonymous: true }, isAdmin: false, asUser: { practice: true, role: 'viewer' } }), none, 'practice Test Viewer');
  assert.deepStrictEqual(A({ me: { id: 'p', is_anonymous: true }, isAdmin: false, asUser: { practice: false, role: 'viewer' } }), none, 'viewing as a viewer');
  // unchanged
  assert.deepStrictEqual(A({ me: { id: 'c', is_anonymous: true }, isAdmin: false, myRoles: [{ role: 'viewer' }, { role: 'editor' }] }), { submit: true, mine: true, all: false, ro: false }, 'edit crew link');
  assert.deepStrictEqual(A({ me: { id: 'c', is_anonymous: true }, isAdmin: false }), { submit: true, mine: true, all: false, ro: false }, 'crew link before roles load (as before)');
  assert.deepStrictEqual(A({ me: { id: 'f' }, isAdmin: false, role: 'viewer', myRoles: [{ role: 'viewer' }] }), { submit: true, mine: true, all: false, ro: false }, 'foreman login (own login keeps Expenses)');
  assert.deepStrictEqual(A({ me: { id: 'o' }, isAdmin: true }), { submit: true, mine: true, all: true, ro: false }, 'office');
  assert.deepStrictEqual(A({ me: { id: 'o' }, isAdmin: false, realAdmin: true, viewAs: 'field' }), { submit: false, mine: true, all: false, ro: true }, 'Foreman screens preview unchanged');
  assert.deepStrictEqual(A({ me: { id: 'p' }, isAdmin: false, asUser: { practice: true, role: 'foreman' } }), { submit: false, mine: true, all: false, ro: true }, 'practice Test Foreman unchanged');
  assert.deepStrictEqual(A({ me: null }), { submit: false, mine: false, all: false, ro: false }, 'signed out');
  assert.ok(html.includes("function openExp(pane){if(!expAccess(S).mine)return;"), 'openExp refuses without access');
  assert.ok(html.includes("if(S.view==='exp'&&!expAccess(S).mine)S.view='jobs';"), 'render leaves Expenses when access is gone');
  ok('3 expAccess: invite-link viewers, the View-only preview, Test Viewer and viewing as a viewer get nothing; foremen, edit crew links, office, Foreman screens and Test Foreman as before');

  // the request gate with the preview on: every write refused, reads go through (same gate as Viewing as a person)
  const calls = { net: [], fetch: [], toasts: [] };
  const S = { me: { id: '00000000-0000-4000-8000-00000000fe12', is_anonymous: true }, realAdmin: true, viewAs: 'viewer', asUser: null, urls: {} };
  const ctx = {
    S, URL, Headers, Response, FormData, Blob, Promise, decodeURIComponent, navigator: { onLine: true, language: 'en-US' }, setTimeout: () => 0, console,
    toast: m => calls.toasts.push(m), debounce: () => {}, roResync: () => {}, netPill: () => {}, noteOnline: () => {}, flushOutbox: () => {}, tipLang: () => 'en',
    lsGet: () => null, lsSet: () => {}, idbPut: async () => 1, idbGet: async () => undefined, idbDel: async () => true, idbAll: async () => [],
    uuid: () => 'aaaaaaaa-0000-4000-8000-000000000001', jwtSub: () => 'u-office',
    netFetch: async (url, init) => { calls.net.push([init.method || 'GET', url]); return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }); },
    fetch: async (input, init) => { calls.fetch.push([(init && init.method) || 'GET', typeof input === 'string' ? input : input.url]); return new Response('{}', { status: 200 }); },
  };
  const G = load(['OFF', 'OFF_TABLES', 'OFF_DEFAULTS', 'PRACTICE_ID', 'VIEW_PREVIEW_ID', 'vwPreview', 'PR', 'PR_TABLES', 'RO_RPC', 'isPractice', 'roView', 'roMsg', 'roKind', 'roDeny',
    'prLoad', 'prSave', 'prPush', 'prFile', 'myOps', 'PG_KEYS', 'urlFilters', 'rowHit', 'jsonRes', 'applyOps', 'sortRows', 'overlay', 'offlineFetch', 'vl'], ctx);
  gateP = (async () => {
    assert.strictEqual(S.me.id, G.VIEW_PREVIEW_ID, 'the preview id'); assert.ok(G.vwPreview());
    const B = 'https://x.supabase.co', req = (p, m, b) => G.offlineFetch(B + p, { method: m || 'GET', body: b, headers: {} });
    const blocked = [['/rest/v1/pins', 'POST', '{"job_id":"j"}'], ['/rest/v1/marks', 'POST', '{"job_id":"j"}'], ['/rest/v1/expenses', 'POST', '{"amount":1}'], ['/rest/v1/logs?id=eq.1', 'PATCH', '{}'],
      ['/rest/v1/timecards?id=eq.1', 'DELETE'], ['/rest/v1/rpc/set_area_pct', 'POST', '{}'], ['/storage/v1/object/files/j/photos/a.jpg', 'POST', 'x'], ['/functions/v1/crew-sync', 'POST', '{"action":"reports"}'], ['/auth/v1/user', 'PUT', '{}']];
    for (const [p, m, b] of blocked) { const r = await req(p, m, b); assert.strictEqual(r.status, 400, m + ' ' + p); assert.strictEqual((await r.json()).code, 'read_only'); }
    assert.strictEqual(calls.fetch.length + calls.net.length, 0, 'nothing reached the server');
    assert.strictEqual(G.OFF.ops.length, 0, 'nothing queued for later');
    assert.ok(calls.toasts.length === blocked.length && calls.toasts.every(m => m === 'View-only preview: read-only, nothing is saved.'), calls.toasts[0]);
    const g = await req('/rest/v1/sheets?select=*&job_id=eq.j', 'GET'); assert.ok(g.ok); assert.strictEqual(calls.net.length, 1, 'reads still work');
    // Foreman screens preview and a normal office login still write
    S.viewAs = 'field'; calls.toasts = [];
    const w = await req('/rest/v1/marks', 'POST', '{"job_id":"j","sheet_id":"s"}'); assert.ok(w.ok); assert.strictEqual(G.OFF.ops.length, 1, 'Foreman screens preview: unchanged (queued as before)');
    S.viewAs = null; G.OFF.ops.length = 0; await req('/functions/v1/crew-sync', 'POST', '{}'); assert.strictEqual(calls.fetch.length, 1, 'office: function call sent');
    assert.strictEqual(calls.toasts.length, 0);
    ok('4 the View-only preview is read-only: pins, marks, receipts, reports, photos, functions and account changes refused before the network; reads work; Foreman screens and office unchanged');
  })();
}

/* ---- 3 Help: view-only crew don't get the Turn in a receipt topic ---- */
{
  const { loadHelp, buildDoc, DOC } = require('./build-help-doc.js');
  const H = loadHelp(html), ids = aud => Array.from(H.helpTopicsFor(aud), x => x.id);
  const who = { viewer: { me: { id: 'a', is_anonymous: true }, myRoles: [{ role: 'viewer' }] }, preview: { me: { id: 'p', is_anonymous: true }, realAdmin: true, viewAs: 'viewer' },
    crewEdit: { me: { id: 'b', is_anonymous: true }, myRoles: [{ role: 'editor' }] }, foreman: { me: { id: 'c', is_anonymous: false }, isAdmin: false }, office: { me: { id: 'd' }, isAdmin: true, realAdmin: true } };
  for (const k of ['viewer', 'preview']) { const l = ids(H.helpAudience(who[k])); assert.ok(!l.includes('receipt') && l.includes('plans') && l.includes('photos'), k + ': Field topics without Turn in a receipt'); }
  assert.ok(!Array.from(H.helpFilter(H.helpTopicsFor('field'), 'recibo'), x => x.id).includes('receipt'), 'view-only search never finds it (Spanish)');
  for (const k of ['crewEdit', 'foreman', 'office']) assert.ok(ids(H.helpAudience(who[k])).includes('receipt'), k + ' still gets Turn in a receipt');
  const r = H.HELP_TOPICS.find(x => x.id === 'receipt'); assert.ok(r.t[1] && r.s.every(x => x[1]), 'Spanish kept');
  assert.strictEqual(fs.readFileSync(DOC, 'utf8'), buildDoc(H), 'docs/HELP-GUIDE.md rebuilt');
  assert.ok(fs.readFileSync(DOC, 'utf8').includes('Foremen and office only: view-only crew don\'t see this topic.'), 'the doc says who sees it');
  ok('3 Help: view-only crew and the View-only preview don\'t get Turn in a receipt; edit crew links, foremen and office still do');
}

/* ---- 3 + 4 screens ---- */
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
function mockFor(kind) {
  if (kind === 'office') return MOCK0;
  let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
  m = m.replace('is_anonymous:false}', kind === 'foreman' ? 'is_anonymous:false,user_metadata:{pw_set:true}}' : 'is_anonymous:true,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
const memSeed = role => "window.__seedMembers=['" + J0 + "','j331'].map(j=>({job_id:j,user_id:'u-office',role:'" + role + "',name:'Crew'}));\n";
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const STATE = `(()=>{const m=document.querySelector('.mwrap');return {exp:!!document.querySelector('#expOpen'),tc:!!document.querySelector('#tcOpen'),secExp:!!document.querySelector('[data-sec=exp]'),
  view:S.view,anon:!!S.me.is_anonymous,id:S.me.id,email:S.me.email||'',name:(S.me.user_metadata||{}).full_name||'',role:S.viewAs||null,jobs:document.querySelectorAll('.job').length,
  pill:(document.querySelector('#fvPill')||{}).textContent||''}})()`;
async function withApp(B, app, w, kind, fn, ls) {
  const init = (kind === 'viewer' ? memSeed('viewer') : kind === 'crewedit' ? memSeed('editor') : kind === 'foreman' ? memSeed('editor') : '') + BASE_INIT +
    "if(!sessionStorage.getItem('__sf')){sessionStorage.setItem('__sf','1');['crewplans.lastJob','acv.viewAs','acv.viewAsUser','acv.practice','crewplans.homeSec'].forEach(k=>localStorage.removeItem(k));" + (ls || '') + "}" + SEED;
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app, mock: mockFor(kind === 'crewedit' ? 'viewer' : kind), init });
  const boot = async () => { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); await pg.sleep(300); };
  pg.boot = boot;
  try { await boot(); return await fn(pg); } finally { await pg.close(); }
}
const menu = async pg => { await pg.eval("$('#acct').click()"); await pg.wait("!!document.querySelector('.mwrap')"); await pg.sleep(250);
  const r = await pg.eval("(()=>{const m=[...document.querySelectorAll('.mwrap')].pop();return {exp:!!m.querySelector('[data-exp]'),expHead:[...m.querySelectorAll('.msec')].some(x=>/Expenses|Gastos/.test(x.textContent)),back:!!m.querySelector('[data-vas=office]'),text:m.innerText}})()");
  return r; };
const closeMenu = pg => pg.eval("document.querySelectorAll('.mwrap').forEach(m=>m.close?m.close():m.remove())");

async function screens(B, app, shots) {
  for (const w of [390, 1440]) {
    // a real invite-link viewer
    await withApp(B, app, w, 'viewer', async pg => {
      const s = await pg.eval(STATE); const m = await menu(pg); await closeMenu(pg);
      assert.ok(s.anon && s.jobs > 0 && !s.exp && !s.tc, w + ' invite viewer: jobs, no Expenses or Time cards button ' + JSON.stringify(s));
      assert.ok(!m.exp && !m.expHead, w + ' invite viewer: no Expenses in ☰');
      await pg.eval("openExp();openExp('new');openExp('all')"); await pg.sleep(300);
      assert.strictEqual(await pg.eval("(S.view==='exp')+'|'+!!document.querySelector('#expForm,#expView')"), 'false|false', 'openExp is a no-op for a viewer');
      await pg.eval("S.view='exp';render()"); await pg.sleep(200);
      assert.strictEqual(await pg.eval("S.view+'|'+!!document.querySelector('#expForm,#expView')"), 'jobs|false', 'render leaves Expenses for a viewer');
      await pg.eval("openJob('" + J0 + "')"); await pg.wait("S.view==='job'"); await pg.eval('openExp()'); await pg.sleep(200);
      assert.strictEqual(await pg.eval('S.view'), 'job', 'not from a job either');
    });
    // edit crew link (anonymous editor) and a foreman login: unchanged
    for (const kind of ['crewedit', 'foreman']) await withApp(B, app, w, kind, async pg => {
      const s = await pg.eval(STATE); const m = await menu(pg); await closeMenu(pg);
      assert.ok(s.exp && m.exp && m.expHead, w + ' ' + kind + ': Expenses button and ☰ entry ' + JSON.stringify(s));
      await pg.eval('openExp()'); await pg.wait("!!document.querySelector('#expForm')");
      const f = await pg.eval("({form:!!document.querySelector('#expForm'),cc:!!document.querySelector('#expForm [name=cost_code]'),mine:!!document.querySelector('[data-expp=mine]'),all:!!document.querySelector('[data-expp=all]')})");
      assert.ok(f.form && f.cc && f.mine && !f.all, w + ' ' + kind + ': Turn in with cost code, My receipts, no All receipts ' + JSON.stringify(f));
      if (kind === 'foreman') assert.ok(await pg.eval("!!document.querySelector('#expForm [name=for_name],#expForm [data-expfor],#expForm select[name=for]')||typeof expForOther==='function'"), 'Turn in for is still there');
    });
    // office: all three tabs
    await withApp(B, app, w, 'office', async pg => {
      await pg.eval("openExp('all')"); await pg.wait("S.view==='exp'"); await pg.sleep(300);
      const f = await pg.eval("['new','mine','all'].map(k=>!!document.querySelector('[data-expp='+k+']')).join()");
      assert.strictEqual(f, 'true,true,true', w + ' office: Turn in, My receipts, All receipts');
      const m = await menu(pg); assert.ok(m.exp, 'office ☰ has Expenses');
    });
    // the View-only preview on the office login, then Back to office
    await withApp(B, app, w, 'office', async pg => {
      const s = await pg.eval(STATE);
      assert.deepStrictEqual([s.anon, s.id, s.email, s.name, s.role], [true, '00000000-0000-4000-8000-00000000fe12', '', '', 'viewer'], w + ' preview: anonymous, no name or email, role viewer ' + JSON.stringify(s));
      assert.ok(s.jobs > 0 && !s.exp && !s.tc && !s.secExp, w + ' preview: jobs, no Expenses / Time cards ' + JSON.stringify(s));
      assert.strictEqual(s.pill, 'View-only view · Back to office');
      assert.ok(await pg.eval("!document.querySelector('.hhead,.pgrow,#newJob')&&!(S.bids||[]).length"), 'no office header, page row, + New job or bids');
      if (shots) await pg.shotV(path.join(shots, 'after-viewonly-home-' + w + '.png'));
      const m = await menu(pg);
      assert.ok(!m.exp && !m.expHead && m.back, w + ' preview ☰: no Expenses, Switch back to office is there');
      if (shots) await pg.shotV(path.join(shots, 'after-viewonly-menu-' + w + '.png'));
      await closeMenu(pg);
      await pg.eval("openExp()"); await pg.sleep(200); assert.strictEqual(await pg.eval("S.view==='exp'||!!document.querySelector('#expForm,#expView')"), false, 'openExp no-op in the preview');
      await pg.eval("openJob('" + J0 + "')"); await pg.wait("S.view==='job'"); await pg.sleep(300);
      assert.strictEqual(await pg.eval("S.role+'|'+[...document.querySelectorAll('.tabs [data-tab]')].map(b=>b.dataset.tab).join()"), 'viewer|plans,progress', 'viewer tabs on a job');
      await pg.eval("closeJob()"); await pg.sleep(200);
      // Back to office: the pill reloads into the office
      await pg.eval("document.querySelector('#fvPill').click()"); await pg.sleep(600); await pg.boot();
      const back = await pg.eval("({admin:S.isAdmin,viewAs:S.viewAs,id:S.me.id,anon:!!S.me.is_anonymous,pill:!!document.querySelector('#fvPill'),ls:localStorage.getItem('acv.viewAs')})");
      assert.deepStrictEqual(back, { admin: true, viewAs: null, id: 'u-office', anon: false, pill: false, ls: null }, w + ' Back to office ' + JSON.stringify(back));
      assert.ok(await pg.eval("expAccess(S).all"), 'office Expenses back');
    }, "localStorage.setItem('acv.viewAs','viewer');");
    // Foreman screens preview: unchanged (own login, Expenses read-only as before)
    await withApp(B, app, w, 'office', async pg => {
      const s = await pg.eval(STATE);
      assert.deepStrictEqual([s.anon, s.id, s.role, s.exp, s.tc], [false, 'u-office', 'field', true, true], w + ' Foreman screens preview unchanged ' + JSON.stringify(s));
      assert.strictEqual(s.pill, 'Field view · Back to office');
    }, "localStorage.setItem('acv.viewAs','field');");
    // Practice mode Test Viewer: no Expenses either; Test Foreman unchanged
    await withApp(B, app, w, 'office', async pg => {
      const s = await pg.eval(STATE); assert.ok(s.anon && !s.exp && s.jobs > 0, w + ' Test Viewer ' + JSON.stringify(s));
      const m = await menu(pg); assert.ok(/Practice mode/.test(m.text), 'practice menu as before');
    }, "localStorage.setItem('acv.viewAs','person');localStorage.setItem('acv.viewAsUser',JSON.stringify({practice:true,role:'viewer'}));");
    await withApp(B, app, w, 'office', async pg => {
      const s = await pg.eval(STATE); assert.ok(!s.anon && s.exp && s.tc, w + ' Test Foreman unchanged ' + JSON.stringify(s));
    }, "localStorage.setItem('acv.viewAs','person');localStorage.setItem('acv.viewAsUser',JSON.stringify({practice:true,role:'foreman'}));");
  }
  ok('3 + 4 screens (390 / 1440): invite viewer, View-only preview and Test Viewer get no Expenses button, ☰ entry or screen; edit crew link, foreman and office keep Turn in, My receipts (and All receipts for office); preview is anonymous with no name or email and Back to office works');
}

(async () => {
  await gateP;
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  try {
    const app = process.env.SMALLFIX_APP ? fs.readFileSync(process.env.SMALLFIX_APP, 'utf8') : html;
    await screens(B, app, process.env.SMALLFIX_SHOTS || null);
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

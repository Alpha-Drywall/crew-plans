// Tests for the Claude connector (Supabase edge function "mcp"): OAuth discovery, 401 / 403 refusals (no token, bad token,
// crew link, foreman), office user succeeding, tools/list, every read tool against a mocked Supabase (with RLS-like rules), the Phase 2
// write tools (nothing written without confirm=true, the write matches the preview, never a delete), the app math copied out of
// index.html (app_lib.js) and the sign-in / consent page.
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');
const { extract, OUT, moModule, MO_SRC, MO_OUT } = require('./build-mcp-lib.js');

const root = path.join(__dirname, '..', '..');
const fnDir = path.join(root, 'supabase', 'functions', 'mcp');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const fresh = extract(html);
if (fs.readFileSync(OUT, 'utf8') !== fresh) console.log('WARNING: supabase/functions/mcp/app_lib.js is out of date with index.html. Run node .github/scripts/build-mcp-lib.js before the next deploy of the mcp function. (Testing with a fresh copy.)');

// the function's files as ES modules in a temp folder (Node 20 needs "type":"module" to import .js as ESM); app_lib.js freshly built
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-'));
for (const f of ['handler.js', 'tools.js', 'writes.js', 'matorder_lib.js']) fs.copyFileSync(path.join(fnDir, f), path.join(tmp, f));  // matorder_lib.js: the committed copy, as deployed
fs.writeFileSync(path.join(tmp, 'app_lib.js'), fresh);
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');

/* ---------- mocked Supabase ---------- */
const OFFICE = { id: 'u-ken', email: 'ken@example.com' }, FOREMAN = { id: 'u-fm', email: 'fm@example.com' }, CREW = { id: 'u-crew', is_anonymous: true };
const TOKENS = { 'tok-office': OFFICE, 'tok-foreman': FOREMAN, 'tok-crew': CREW };
const J330 = '11111111-1111-4111-8111-111111111111', J331 = '22222222-2222-4222-8222-222222222222', B1 = '33333333-3333-4333-8333-333333333333', B2 = '44444444-4444-4444-8444-444444444444';
const DB = {
  admins: [{ id: 'o1', name: 'Ken', user_id: 'u-ken', email: 'ken@example.com' }, { id: 'o2', name: 'Josh', user_id: 'u-josh' }],
  jobs: [
    { id: J330, name: '330 - U OF U OR5 HYBRID ROOM UPGRADE', stage: 'job', pm: 'o1', gc_name: 'Big D', bid_amount: 120000, addr: 'SLC', created_at: '2026-11-20T10:00:00Z', result_date: '2026-11-18', scope: [{ k: 'framing', n: 'Framing' }, { k: 'board', n: 'Board' }], bid_notes: [{ text: 'Night work only', by: 'Ken', at: '2026-11-21' }] },
    { id: J331, name: '331 - NORDIC VALLEY WWTP', stage: 'job', pm: 'o2', gc_name: 'Hogan', bid_amount: 80000, created_at: '2026-11-22T10:00:00Z', result_date: '2026-11-21' },
    { id: B1, name: 'TownePlace Suites Idaho Falls', stage: 'bid', pm: 'o1', gc_name: 'Okland, Layton', bid_date: '2026-12-05', bid_amount: 450000, bid_folder: 'BID TRANSFER/TPS', created_at: '2026-11-25T10:00:00Z',
      bid_notes: [{ kind: 'claude', state: 'waiting', by: 'Ken', at: '2026-11-28', ts: '2026-11-28T15:00:00Z', text: 'Split the plans', req: true }] },
    { id: B2, name: 'Old Deleted Bid', stage: 'bid', bid_date: '2026-10-01', created_at: '2026-09-25T10:00:00Z', bid_notes: [{ kind: 'deleted', by: 'Ken', at: '2026-10-02' }] }],
  members: [{ job_id: J330, user_id: 'u-fm', name: 'Fred Foreman', role: 'editor' }, { job_id: J330, user_id: 'u-crew', name: 'Carl', role: 'viewer' }],
  sheets: [{ id: 's9', job_id: J330, name: 'A201 CORRIDOR', w: 1000, h: 800, is_current: true, sort: 1 }, { id: 's1', job_id: B1, name: 'A101 FLOOR PLAN', w: 1000, h: 1000, pw: 36, ph: 24, is_current: true, sort: 1, scale_text: '1/8" = 1\'-0"' },
    { id: 's0', job_id: B1, name: 'A101 FLOOR PLAN (old)', w: 1000, h: 1000, is_current: false, sort: 0 }],
  takeoffs: [{ job_id: B1, updated_at: '2026-11-28T12:00:00Z', data: { v: 1, items: [{ id: 'i1', code: '362S162-20 G2 FF10', desc: 'Partition', sec: 'INTERIOR', unit: 'LF', h: 10 }, { id: 'i2', code: 'HM frame', desc: '3070 frames', sec: 'HMDFS', unit: 'EA' }],
    shapes: [{ id: 'a', item: 'i1', sheet: 's1', k: 'line', p: [0, 0, 0.5, 0] }, { id: 'b', item: 'i1', sheet: 's1', k: 'line', p: [0, 0.5, 0, 0.75] }, { id: 'c', item: 'i2', sheet: 's1', k: 'count', p: [0.1, 0.1] }, { id: 'd', item: 'i2', sheet: 's1', k: 'count', p: [0.2, 0.1] }],
    scales: { s1: { fpp: 0.1, label: '1/8" = 1\'-0"' } } } }],
  pins: [{ id: 'p1', job_id: J330, sheet_id: 's9', layer: 'plans', x: 0.8, y: 0.2, kind: 'question', text: 'Head of wall detail at corridor? Deflection track not shown.', photos: ['a.jpg'], status: 'open', user_id: 'u-fm', created_at: '2026-11-26T15:00:00Z' }],
  logs: [{ id: 'l1', job_id: J330, date: '2026-11-25', name: 'Fred Foreman', work: 'Framed level 2 corridor', weather: 'Clear', hours: 16, hours_by_code: { 112: 16 }, signature: 'data:image/png;base64,AAAA' },
    { id: 'l2', job_id: J330, date: '2026-10-01', name: 'Fred Foreman', work: 'Old report' }],
  material_orders: [{ id: 'mo1', job_id: J331, po_no: '331-001', status: 'sent', vendor: 'LKL', vendor_contact: 'Sales desk', date_ordered: '2026-11-20', date_wanted: '2026-12-01', ship_via: 'Jobsite', note: 'Top off truck with metal',
    lines: [{ id: 'STUD|362S162-43|12|1||', qty: 68, unit: 'PCS', desc: '362S162-43 STUD', len: 12, cut: 1, cost_code: 111, price: 1.675, price_per: 'LF', loc: 'P1', flags: [] },
      { id: 'SCREWS|x', qty: 1, unit: 'BX', desc: '#7x7/16" PAN FRAMING DRILL PT (10M)', len: null, cut: 1, cost_code: 111, price: null, price_per: null, loc: '', flags: ['CHECK: framing screws: 4 per stud'] }],
    source: { by: 'Josh (Claude)', takeoff_job: B1, takeoff_name: 'TownePlace Suites Idaho Falls', mo_version: 1 }, sent_at: '2026-11-20T18:00:00Z', updated_at: '2026-11-20T18:00:00Z' }],
  office_settings: [{ key: 'vendors', value: [{ name: 'LKL', addr1: '1 Sample Rd', city: 'Sample City, UT 00000', phone: '801-555-0100', contact: 'Sales desk', email: 'orders@lkl.example' }] }],
  job_budget: [{ job_id: J331, labor: { materials: { lines: [{ id: 'm1', po: '331-002', sup: 'FBM', item: 'R-13', qty: 10 }] } } },
    { job_id: J330, updated_at: '2026-11-20T10:00:00Z', labor: { budget: { hours: 500 }, lookahead: { '2026-12-01': ['Sam Hanger'] }, rfis: [{ n: 1, id: 'rfi-1', title: 'Shaft board', question: 'Which board in the elevator shaft?', status: 'sent', sheet_id: 's9', by: 'Fred Foreman', at: '2026-11-25T15:00:00Z', sent_at: '2026-11-25T16:00:00Z', sent_by: 'Fred Foreman', emailed_to: ['pm@bigd.com'], pin_id: 'p1', snapshot_path: J330 + '/rfi/rfi-1_sheet.jpg' }] } }],
  timecards: [{ id: 'tc1', owner: 'u-fm', foreman: 'Fred Foreman', period_start: '2026-11-25', status: 'submitted', workers: [
    { name: 'Fred Foreman', rate: 40, days: { 0: [{ job: '330 - U OF U OR5', code: '112', hrs: 8 }], 1: [{ job: '331 - NORDIC VALLEY', code: '122', hrs: 6 }, { job: '330', code: '112', hrs: 2 }] } },
    { name: 'Sam Hanger', rate: 30, days: { 0: [{ job: '330', code: '122', hrs: 10 }], 4: [{ kind: 'vac', hrs: 8 }] } }] }],
};
const writes = [];
function rls(table, user) { // what each login may read (a stand-in for the real RLS: office sees everything, others only their jobs; admins only office)
  const isOffice = DB.admins.some(a => a.user_id === user.id);
  if (isOffice) return DB[table] || [];
  if (table === 'admins') return [];
  const mine = new Set(DB.members.filter(m => m.user_id === user.id).map(m => m.job_id));
  if (table === 'jobs') return DB.jobs.filter(j => mine.has(j.id));
  if (table === 'takeoffs' || table === 'timecards') return [];
  return (DB[table] || []).filter(r => mine.has(r.job_id));
}
function builder(table, user) {
  const f = [], ord = []; let lo = 0, hi = Infinity, lim = Infinity, single = false, op = 'select', pay = null;
  const isOffice = DB.admins.some(a => a.user_id === user.id);
  const b = {
    select: () => b, eq: (c, v) => (f.push(r => r[c] === v), b), is: (c, v) => (f.push(r => (r[c] == null ? null : r[c]) === v), b), gte: (c, v) => (f.push(r => r[c] != null && r[c] >= v), b), lte: (c, v) => (f.push(r => r[c] != null && r[c] <= v), b),
    order: (c, o) => (ord.push([c, o && o.ascending === false ? -1 : 1]), b), /* like PostgREST: each order() adds a sort key */ limit: n => (lim = n, b), range: (a, z) => (lo = a, hi = z, b), maybeSingle: () => (single = true, b), single: () => (single = true, b),
    insert: p => (op = 'insert', pay = p, b), update: p => (op = 'update', pay = p, b),
    then(res, rej) {
      const out = r => Promise.resolve(r).then(res, rej);
      if (!DB[table]) return out({ data: null, error: { message: 'relation "public.' + table + '" does not exist' } });
      if (op === 'insert') {
        if (!isOffice) return out({ data: null, error: { message: 'new row violates row-level security policy' } });
        const L = (Array.isArray(pay) ? pay : [pay]).map(r => Object.assign({ id: 'new-' + (++seq) }, JSON.parse(JSON.stringify(r))));
        writes.push({ table, op, rows: JSON.parse(JSON.stringify(L)) }); DB[table].push(...L);
        return out({ data: single ? L[0] : L, error: null });
      }
      if (op === 'update') {
        if (!isOffice) return out({ data: [], error: null });
        if (beforeUpdate) { const h = beforeUpdate; beforeUpdate = null; h(table); }
        const L = DB[table].filter(r => f.every(x => x(r)) && (table !== 'expenses' || r.user_id === user.id)); /* expenses: own receipts only, like the app's RLS */ L.forEach(r => Object.assign(r, JSON.parse(JSON.stringify(pay))));
        writes.push({ table, op, set: JSON.parse(JSON.stringify(pay)), n: L.length });
        return out({ data: L.map(r => JSON.parse(JSON.stringify(r))), error: null });
      }
      let d = rls(table, user).filter(r => f.every(x => x(r))).map(r => JSON.parse(JSON.stringify(r)));
      if (ord.length) d.sort((x, y) => { for (const [c, dir] of ord) { const v = (String(x[c]) < String(y[c]) ? -1 : String(x[c]) > String(y[c]) ? 1 : 0) * dir; if (v) return v; } return 0; });
      d = d.slice(lo, hi + 1).slice(0, lim);
      return out({ data: single ? d[0] || null : d, error: null });
    } };
  for (const m of ['upsert', 'delete']) b[m] = () => { writes.push({ table, op: m, forbidden: true }); throw new Error(m + ' attempted'); };
  return b;
}
let seq = 0, beforeUpdate = null; // beforeUpdate(table): runs once just before the next update lands (someone else saving in between)
const STORE = new Set(); // storage object names under files/
const storage = { from: bucket => { assert.strictEqual(bucket, 'files'); return {
  createSignedUrls: async (ps, secs) => ({ data: ps.map(p => ({ path: p, signedUrl: 'https://proj.supabase.co/storage/v1/object/sign/files/' + p + '?token=r&e=' + secs })), error: null }),
  createSignedUploadUrl: async p => { writes.push({ table: 'storage', op: 'sign', path: p }); return { data: { signedUrl: 'https://proj.supabase.co/storage/v1/object/upload/sign/files/' + p + '?token=t', path: p, token: 't' }, error: null }; },
  list: async (dir) => ({ data: [...STORE].filter(x => x.startsWith(dir + '/')).map(x => ({ name: x.slice(dir.length + 1), metadata: { mimetype: 'image/jpeg', size: 1000 } })), error: null }),
  remove: () => { writes.push({ table: 'storage', op: 'remove', forbidden: true }); throw new Error('remove attempted'); } }; } };
let clients = 0, authDown = false;
function createClient(url, key, opts) {
  clients++;
  assert.strictEqual(url, 'https://proj.supabase.co'); assert.strictEqual(key, 'anon-key');
  const token = String(opts.global.headers.Authorization).replace(/^Bearer /, '');
  assert.strictEqual(opts.auth.persistSession, false);
  const user = TOKENS[token];
  return {
    auth: { getUser: async t => { if (authDown) throw new Error('network'); assert.strictEqual(t, token); return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'invalid JWT' } }; } },
    from: table => builder(table, user), storage,
    rpc: name => { if (name !== 'office_names') { writes.push('rpc.' + name); throw new Error('rpc not allowed: ' + name); } return Promise.resolve({ data: DB.admins.map(a => ({ id: a.id, name: a.name, user_id: a.user_id })), error: null }); } };
}

const BASE = 'https://proj.supabase.co/functions/v1/mcp';
let n = 0; const t = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('ok - ' + name); });

(async () => {
  const { createHandler, todayIn } = await import(path.join(tmp, 'handler.js'));
  const logs = [];
  const handle = createHandler({ supabaseUrl: 'https://proj.supabase.co', anonKey: 'anon-key', publicUrl: BASE, createClient, now: () => new Date('2026-11-29T18:00:00Z'), log: o => logs.push(o) });
  const req = (body, token, opt = {}) => handle(new Request(opt.url || BASE, { method: opt.method || 'POST', headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}), body: body === undefined ? undefined : JSON.stringify(body) }));
  const rpc = async (method, params, token = 'tok-office', id = 1) => { const r = await req({ jsonrpc: '2.0', id, method, params }, token); return { status: r.status, body: r.status === 202 ? null : await r.json(), headers: r.headers }; };
  const call = async (name, args, token) => { const r = await rpc('tools/call', { name, arguments: args }, token); assert.strictEqual(r.status, 200, JSON.stringify(r.body)); const res = r.body.result; return { res, out: res.isError ? res.content[0].text : JSON.parse(res.content[0].text) }; };

  await t('protected resource metadata points Claude at Supabase Auth (path under the function, and the edge runtime path)', async () => {
    for (const u of [BASE + '/.well-known/oauth-protected-resource', 'http://localhost/mcp/.well-known/oauth-protected-resource', 'http://localhost/mcp/.well-known/oauth-protected-resource/functions/v1/mcp']) {
      const r = await handle(new Request(u)); assert.strictEqual(r.status, 200);
      const j = await r.json();
      assert.strictEqual(j.resource, BASE); assert.deepStrictEqual(j.authorization_servers, ['https://proj.supabase.co/auth/v1']); assert.deepStrictEqual(j.bearer_methods_supported, ['header']);
    }
    assert.strictEqual(clients, 0, 'metadata needs no database');
  });
  await t('no token: 401 with WWW-Authenticate resource_metadata (starts Claude\'s sign-in), nothing read', async () => {
    for (const body of [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, { jsonrpc: '2.0', id: 2, method: 'tools/list' }]) {
      const r = await req(body);
      assert.strictEqual(r.status, 401);
      assert.strictEqual(r.headers.get('www-authenticate'), 'Bearer resource_metadata="' + BASE + '/.well-known/oauth-protected-resource"');
    }
    const g = await handle(new Request(BASE)); assert.strictEqual(g.status, 401);
    const bad = await handle(new Request(BASE, { method: 'POST', headers: { authorization: 'Basic abc' }, body: '{}' })); assert.strictEqual(bad.status, 401);
    assert.strictEqual(clients, 0);
  });
  await t('invalid or expired token: 401 invalid_token', async () => {
    const r = await req({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'tok-forged');
    assert.strictEqual(r.status, 401);
    assert.match(r.headers.get('www-authenticate'), /^Bearer resource_metadata="[^"]+", error="invalid_token"/);
    assert.strictEqual((await r.json()).error, 'invalid_token');
  });
  await t('sign-in service down: 503, not a refusal and not a pass', async () => {
    authDown = true; const r = await req({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'tok-office'); authDown = false;
    assert.strictEqual(r.status, 503);
  });
  await t('crew (anonymous invite link) refused with 403 on every method', async () => {
    for (const [m, p] of [['initialize', {}], ['tools/list', {}], ['tools/call', { name: 'list_jobs', arguments: {} }]]) {
      const r = await rpc(m, p, 'tok-crew', 7);
      assert.strictEqual(r.status, 403); assert.strictEqual(r.body.id, 7); assert.match(r.body.error.message, /office users only/);
    }
  });
  await t('foreman (real login, not on the office list) refused with 403, even for a job he is on', async () => {
    for (const [m, p] of [['initialize', {}], ['tools/list', {}], ['tools/call', { name: 'get_job', arguments: { job: '330' } }], ['tools/call', { name: 'get_daily_reports', arguments: { job: J330 } }]]) {
      const r = await rpc(m, p, 'tok-foreman');
      assert.strictEqual(r.status, 403, m); assert.match(r.body.error.message, /office users only/);
      assert(!r.headers.get('www-authenticate'), 'no re-auth loop for a refused user');
    }
    assert(logs.some(l => l.ev === 'refused' && l.why === 'not_office' && l.user === 'u-fm'));
  });
  await t('office user: initialize (protocol version, tools capability, server info)', async () => {
    const r = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-ai', version: '1' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.result.protocolVersion, '2025-06-18');
    assert.deepStrictEqual(r.body.result.capabilities, { tools: { listChanged: false } });
    assert.strictEqual(r.body.result.serverInfo.name, 'alpha-operations');
    assert.match(r.body.result.instructions, /only show a preview unless called with confirm=true/);
    const r2 = await rpc('initialize', { protocolVersion: '1999-01-01' }); assert.strictEqual(r2.body.result.protocolVersion, '2025-11-25');
    const nt = await req({ jsonrpc: '2.0', method: 'notifications/initialized' }, 'tok-office'); assert.strictEqual(nt.status, 202);
    const pg = await rpc('ping', {}); assert.deepStrictEqual(pg.body.result, {});
  });
  await t('tools/list: eleven read tools, nine Phase 2 tools and the ticket / receipt tools, write tools marked as writes, schemas complete', async () => {
    const r = await rpc('tools/list', {});
    const tools = r.body.result.tools;
    assert.deepStrictEqual(tools.map(x => x.name), ['list_jobs', 'get_job', 'list_bids', 'get_bid', 'get_takeoff_rows', 'list_sheets', 'get_daily_reports', 'time_card_summary', 'awarded_jobs_scoreboard', 'get_material_orders', 'list_rfis',
      'create_bid', 'add_sheets', 'set_takeoff', 'draft_rfi_from_pin', 'draft_rfi', 'add_daily_report', 'add_change_order_note', 'add_expense', 'draft_material_order',
      'get_po_tickets', 'check_in_po_ticket', 'get_receipts_to_fill', 'fill_receipt']);
    const writers = ['create_bid', 'add_sheets', 'set_takeoff', 'draft_rfi', 'add_daily_report', 'add_change_order_note', 'add_expense', 'draft_material_order', 'check_in_po_ticket', 'fill_receipt'];
    for (const x of tools) {
      assert(x.description.length > 60, x.name + ' description'); assert.strictEqual(x.inputSchema.type, 'object'); assert.strictEqual(x.inputSchema.additionalProperties, false);
      const w = writers.includes(x.name);
      assert.strictEqual(x.annotations.readOnlyHint, !w, x.name); assert.strictEqual(x.annotations.destructiveHint, x.name === 'set_takeoff', x.name); assert.strictEqual(x.annotations.openWorldHint, false);
      if (w) { assert.strictEqual(x.inputSchema.properties.confirm.type, 'boolean', x.name + ' has confirm'); assert(!x.inputSchema.required.includes('confirm'), 'confirm defaults to false'); }
      for (const k of x.inputSchema.required) assert(x.inputSchema.properties[k], x.name + ' requires ' + k);
    }
    assert(!tools.some(x => /send_to_bid_sheet|delete|remove/.test(x.name)), 'no send-to-bid-sheet or delete tools');
  });
  await t('list_jobs: numbered jobs only, number / PM / GC / amount, search', async () => {
    const { out } = await call('list_jobs', {});
    assert.strictEqual(out.count, 2);
    assert.deepStrictEqual(out.jobs.map(j => j.number), ['331', '330']);
    assert.deepStrictEqual(out.jobs[1], { id: J330, number: '330', name: '330 - U OF U OR5 HYBRID ROOM UPGRADE', address: 'SLC', pm: 'Ken', gc: 'Big D', amount: 120000, created: '2026-11-20' });
    assert.strictEqual((await call('list_jobs', { search: 'nordic' })).out.jobs[0].number, '331');
  });
  await t('get_job by number: scope, notes, crew roles, sheets, takeoff, latest report', async () => {
    const { out } = await call('get_job', { job: '330' });
    assert.strictEqual(out.id, J330); assert.strictEqual(out.pm, 'Ken'); assert.deepStrictEqual(out.scope, ['Framing', 'Board']);
    assert.deepStrictEqual(out.notes, [{ text: 'Night work only', by: 'Ken', at: '2026-11-21' }]);
    assert.deepStrictEqual(out.crew, [{ name: 'Fred Foreman', role: 'foreman' }, { name: 'Carl', role: 'crew (view only)' }]);
    assert.strictEqual(out.latest_daily_report, '2026-11-25'); assert.deepStrictEqual(out.takeoff, { saved: false }); assert.strictEqual(out.status, 'Won');
  });
  await t('get_job: unknown / ambiguous names explain what to do', async () => {
    const a = await call('get_job', { job: 'nothing like this' }); assert(a.res.isError); assert.match(a.out, /Nothing matches/);
    const b = await call('get_job', { job: '3' }); assert(b.res.isError);
  });
  await t('list_bids: status from the app, deleted bids left out, Claude request shown, filters', async () => {
    const { out } = await call('list_bids', {});
    assert.strictEqual(out.count, 1);
    assert.deepStrictEqual(out.bids[0], { id: B1, name: 'TownePlace Suites Idaho Falls', gc: 'Okland, Layton', bid_date: '2026-12-05', status: 'Open', amount: 450000, estimator: 'Ken', folder: 'BID TRANSFER/TPS', claude: { status: 'Waiting on Claude', request: 'Split the plans' } });
    assert.strictEqual((await call('list_bids', { status: 'submitted' })).out.count, 0);
    assert.strictEqual((await call('list_bids', { estimator: 'ken' })).out.count, 1);
    assert.strictEqual((await call('list_bids', { estimator: 'josh' })).out.count, 0);
    assert.strictEqual((await call('list_bids', { from: '2026-12-06' })).out.count, 0);
    const bad = await call('list_bids', { status: 'maybe' }); assert(bad.res.isError);
    const bd = await call('list_bids', { from: '12/1/2026' }); assert(bd.res.isError); assert.match(bd.out, /date like/);
  });
  await t('get_bid: GCs split, estimator, Claude status', async () => {
    const { out } = await call('get_bid', { bid: 'towneplace' });
    assert.deepStrictEqual(out.gcs, [{ name: 'Okland' }, { name: 'Layton' }]);
    assert.strictEqual(out.estimator, 'Ken'); assert.strictEqual(out.claude.status, 'Waiting on Claude'); assert.strictEqual(out.status, 'Open');
    assert(!out.notes, 'Claude entries are not plain notes');
  });
  await t('get_takeoff_rows: the app\'s bid sheet rows (LF rounded up, height, EA counts), section filter', async () => {
    const { out } = await call('get_takeoff_rows', { job_or_bid: 'TownePlace' });
    assert.deepStrictEqual(out.rows, [{ section: 'INTERIOR', code: '362S162-20 G2 FF10', desc: 'Partition', unit: 'LF', qty: 75, height_ft: 10 }, { section: 'HMDFS', code: 'HM frame', desc: '3070 frames', unit: 'EA', qty: 2 }]);
    assert.strictEqual(out.items, 2); assert(!out.warning);
    assert.strictEqual((await call('get_takeoff_rows', { job_or_bid: B1, section: 'HMDFS' })).out.rows.length, 1);
    const none = await call('get_takeoff_rows', { job_or_bid: '331' }); assert.match(none.out.empty, /No takeoff/);
  });
  await t('get_takeoff_rows: marks on a sheet with no scale are flagged, not counted', async () => {
    const tk = DB.takeoffs[0].data, keep = tk.scales; tk.scales = {};
    try { const { out } = await call('get_takeoff_rows', { job_or_bid: B1 }); assert.deepStrictEqual(out.rows.map(r => r.code), ['HM frame']); assert.match(out.warning, /^2 mark\(s\) are on sheets with no scale/); } finally { tk.scales = keep; }
  });
  await t('list_sheets: current revisions by default, scale tag, paper size; include_old', async () => {
    const { out } = await call('list_sheets', { job_or_bid: B1 });
    assert.deepStrictEqual(out.sheets, [{ id: 's1', name: 'A101 FLOOR PLAN', current: true, paper_in: '36 x 24', scale: '1/8" = 1\'-0"' }]);
    assert.strictEqual((await call('list_sheets', { job_or_bid: B1, include_old: true })).out.count, 2);
  });
  await t('get_daily_reports: date range (default last 14 days), no signature image', async () => {
    const { out } = await call('get_daily_reports', { job: '330' });
    assert.strictEqual(out.from, '2026-11-16'); assert.strictEqual(out.to, '2026-11-29'); assert.strictEqual(out.count, 1);
    assert.deepStrictEqual(out.reports[0], { date: '2026-11-25', by: 'Fred Foreman', weather: 'Clear', work: 'Framed level 2 corridor', hours: 16, hours_by_code: { 112: 16 } });
    assert.strictEqual((await call('get_daily_reports', { job: '330', from: '2026-09-01', to: '2026-11-29' })).out.count, 2);
  });
  await t('time_card_summary: current pay period, by job / person / code / day, vacation apart, no pay rates', async () => {
    const { out } = await call('time_card_summary', {});
    assert.strictEqual(out.from, '2026-11-25'); assert.strictEqual(out.to, '2026-12-08');
    assert.strictEqual(out.total_hours, 26); assert.strictEqual(out.vacation_hours, 8);
    assert.deepStrictEqual(out.by_job, [{ job: '330 - U OF U OR5 HYBRID ROOM UPGRADE', hours: 20 }, { job: '331 - NORDIC VALLEY WWTP', hours: 6 }]);
    assert(!JSON.stringify(out).includes('rate'), 'no pay rates');
    const j = (await call('time_card_summary', { job: '330' })).out;
    assert.strictEqual(j.total_hours, 20); assert.strictEqual(j.job.number, '330');
    assert.deepStrictEqual(j.by_person.map(p => [p.name, p.hours]), [['Fred Foreman', 10], ['Sam Hanger', 10]]);
    assert.deepStrictEqual(j.by_day, [{ date: '2026-11-25', hours: 18 }, { date: '2026-11-26', hours: 2 }]);
    const p = (await call('time_card_summary', { person: 'sam' })).out;
    assert.strictEqual(p.total_hours, 10); assert.strictEqual(p.by_person[0].vacation, 8);
    const d = (await call('time_card_summary', { from: '2026-11-26', to: '2026-11-26' })).out; assert.strictEqual(d.total_hours, 8);
    const big = await call('time_card_summary', { from: '2025-01-01', to: '2026-11-29' }); assert(big.res.isError);
  });
  await t('awarded_jobs_scoreboard: this year, estimators credited, all time', async () => {
    const { out } = await call('awarded_jobs_scoreboard', {});
    assert.strictEqual(out.period, '2026'); assert.strictEqual(out.awarded_jobs, 2); assert.strictEqual(out.total_value, 200000);
    assert.deepStrictEqual(out.scoreboard, [{ estimator: 'Ken', jobs: 1, credited: 120000 }, { estimator: 'Josh', jobs: 1, credited: 80000 }]);
    assert.strictEqual((await call('awarded_jobs_scoreboard', { year: 'all' })).out.period, 'all time');
    assert.strictEqual((await call('awarded_jobs_scoreboard', { year: 2025 })).out.awarded_jobs, 0);
    assert.deepStrictEqual((await call('awarded_jobs_scoreboard', { estimator: 'Josh' })).out.jobs.map(j => j.name), ['331 - NORDIC VALLEY WWTP']);
  });
  await t('arguments are checked: unknown argument, missing required, wrong type; unknown tool / method are JSON-RPC errors', async () => {
    let r = await call('list_jobs', { serch: 'x' }); assert(r.res.isError); assert.match(r.out, /Unknown argument "serch"/);
    r = await call('get_job', {}); assert(r.res.isError); assert.match(r.out, /Missing job/);
    r = await call('list_sheets', { job_or_bid: B1, include_old: 'yes' }); assert(r.res.isError);
    const u = await rpc('tools/call', { name: 'delete_job', arguments: {} }); assert.strictEqual(u.body.error.code, -32602);
    const m = await rpc('resources/write', {}); assert.strictEqual(m.body.error.code, -32601);
    const pe = await handle(new Request(BASE, { method: 'POST', headers: { authorization: 'Bearer tok-office' }, body: '{not json' })); assert.strictEqual(pe.status, 400);
    const g = await handle(new Request(BASE, { headers: { authorization: 'Bearer tok-office' } })); assert.strictEqual(g.status, 405);
    const nf = await handle(new Request(BASE + '/other', { method: 'POST', body: '{}' })); assert.strictEqual(nf.status, 404);
  });
  await t('the bundled matorder_lib.js is lib/matorder.js exactly (rebuild with node .github/scripts/build-mcp-lib.js), as an ES module that sets no global', async () => {
    assert.strictEqual(fs.readFileSync(MO_OUT, 'utf8'), moModule(fs.readFileSync(MO_SRC, 'utf8')), 'supabase/functions/mcp/matorder_lib.js is out of date with lib/matorder.js: run node .github/scripts/build-mcp-lib.js');
    const before = 'MatOrder' in globalThis;
    const { MatOrder } = await import(path.join(tmp, 'matorder_lib.js'));
    assert.strictEqual(MatOrder.MO_VERSION, require(MO_SRC).MO_VERSION); assert.strictEqual(typeof MatOrder.moBuild, 'function');
    assert.strictEqual('MatOrder' in globalThis, before, 'no global set');
    const rowsMo = [{ id: 'P1', sec: 'INTERIOR', code: 'P1 362S162-43 HT11 GYP21', qty: 80, unit: 'LF' }];
    assert.strictEqual(JSON.stringify(MatOrder.moBuild(rowsMo)), JSON.stringify(require(MO_SRC).moBuild(rowsMo)), 'same order as the app module');
    const tl = fs.readFileSync(path.join(fnDir, 'tools.js'), 'utf8'); assert(/from '\.\/matorder_lib\.js'/.test(tl), 'tools.js imports the bundled copy (inside the function folder, so a deploy includes it)');
  });
  await t('get_material_orders: office read of the orders (PO #, status, vendor, dates, who started it), lines with prices on request, filters; not set up yet = a plain note', async () => {
    const { out } = await call('get_material_orders', { job: '331' });
    assert.strictEqual(out.count, 1); assert.strictEqual(out.job.number, '331');
    assert.deepStrictEqual(out.orders[0], { id: 'mo1', po: '331-001', job: '331 - NORDIC VALLEY WWTP', status: 'sent', vendor: 'LKL', vendor_contact: 'Sales desk', date_ordered: '2026-11-20', date_wanted: '2026-12-01', ship_via: 'Jobsite',
      note: 'Top off truck with metal', started_by: 'Josh (Claude)', built_from: { takeoff_of: 'TownePlace Suites Idaho Falls', rules_version: 1 }, line_count: 2, check_lines: 1, sent_at: '2026-11-20T18:00:00Z', updated: '2026-11-20' });
    const p = (await call('get_material_orders', { po: '331-001' })).out;
    assert.deepStrictEqual(p.orders[0].lines[0], { qty: 68, unit: 'PCS', desc: '362S162-43 STUD', len: 12, cost_code: 111, price: 1.675, price_per: 'LF', location: 'P1' });
    assert.deepStrictEqual(p.orders[0].lines[1].flags, ['CHECK: framing screws: 4 per stud']);
    assert.strictEqual((await call('get_material_orders', {})).out.count, 1, 'all jobs');
    assert.strictEqual((await call('get_material_orders', { job: '330' })).out.count, 0);
    assert.strictEqual((await call('get_material_orders', { status: 'draft' })).out.count, 0);
    assert.strictEqual((await call('get_material_orders', { job: '331', lines: true })).out.orders[0].lines.length, 2);
    assert((await call('get_material_orders', { status: 'shipped' })).res.isError);
    const keep = DB.material_orders; delete DB.material_orders;
    try { const r = (await call('get_material_orders', { job: '331' })).out; assert.strictEqual(r.set_up, false); assert.match(r.note, /not set up in the database yet/); } finally { DB.material_orders = keep; }
    for (const tok of ['tok-foreman', 'tok-crew']) assert.strictEqual((await rpc('tools/call', { name: 'get_material_orders', arguments: { job: '331' } }, tok)).status, 403, 'office only');
  });
  await t('read tools never wrote; no code deletes, upserts or calls a writing RPC; no service role key', async () => {
    assert.deepStrictEqual(writes, [], 'the read tool tests wrote nothing');
    for (const f of ['handler.js', 'tools.js', 'writes.js', 'index.ts']) {
      const s = fs.readFileSync(path.join(fnDir, f), 'utf8');
      if (f !== 'writes.js') assert(!/\.(insert|update|upsert|delete)\s*\(/.test(s), f + ' has a write call');
      assert(!/\.(upsert|delete|remove)\s*\(/.test(s), f + ' deletes or upserts');
      assert(!/SERVICE_ROLE|service_role/.test(s), f + ' mentions the service role key');
      assert(!/\.rpc\(\s*'(?!office_names')/.test(s), f + ' calls an RPC other than office_names');
    }
    assert(logs.some(l => l.ev === 'tool' && l.user === 'u-ken' && l.office === 'Ken'), 'each call is logged with who made it');
  });
  /* ---------------- Phase 2: write tools ---------------- */
  const W0 = () => writes.length;
  const pv = async (name, args) => { const n0 = W0(); const r = await call(name, args); assert(!r.res.isError, name + ': ' + r.out); assert.strictEqual(r.out.preview, true); assert.strictEqual(r.out.nothing_changed, true); assert.strictEqual(W0(), n0, name + ' preview wrote'); return r.out; };
  const go = async (name, args) => { const r = await call(name, Object.assign({}, args, { confirm: true })); assert(!r.res.isError, name + ': ' + r.out); assert.strictEqual(r.out.done, true); return r.out; };
  await t('write tools: crew and foremen are refused (403) even with confirm=true; nothing written', async () => {
    const n0 = W0();
    for (const tok of ['tok-crew', 'tok-foreman']) for (const [name, args] of [['create_bid', { name: 'X', confirm: true }], ['add_daily_report', { job: J330, work: 'x', confirm: true }], ['set_takeoff', { job_or_bid: B1, ops: [{ t: 'item', v: { id: 'z' } }], confirm: true }]]) {
      const r = await rpc('tools/call', { name, arguments: args }, tok); assert.strictEqual(r.status, 403, name + ' ' + tok);
    }
    assert.strictEqual(W0(), n0);
  });
  await t('create_bid: preview by default; confirm=true inserts exactly the previewed row; duplicates refused', async () => {
    const args = { name: 'Bridger Elementary', gcs: [{ name: 'Okland', email: 'bids@okland.example' }], bid_date: '2026-12-15', estimator: 'Josh', note: 'From the GC invite email 11/29' };
    const p = await pv('create_bid', args);
    assert.deepStrictEqual(p.row, { name: 'Bridger Elementary', gc_name: 'Okland', bid_date: '2026-12-15', bid_folder: 'Bridger Elementary', stage: 'bid', pm: 'o2', gc_email: 'bids@okland.example', bid_notes: [{ at: '2026-11-29', by: 'Ken (Claude)', text: 'From the GC invite email 11/29' }] });
    const n0 = W0(); const d = await go('create_bid', args);
    assert.strictEqual(W0(), n0 + 1); assert.deepStrictEqual(writes[n0], { table: 'jobs', op: 'insert', rows: [Object.assign({ id: d.bid.id }, p.row)] });
    const again = await pv('create_bid', args); assert(again.warning && again.same_name.length === 1);
    const dup = await call('create_bid', Object.assign({}, args, { confirm: true })); assert(dup.res.isError); assert.match(dup.out, /already exists/);
    const bad = await call('create_bid', { name: 'Y', estimator: 'Nobody' }); assert(bad.res.isError);
    assert.strictEqual((await call('list_bids', { search: 'bridger' })).out.count, 1, 'the new bid shows in list_bids');
  });
  await t('add_sheets: upload step only hands out signed URLs (no sheet rows); register refuses until the images are there, then adds the previewed rows', async () => {
    const sh = [{ name: 'A102 SECOND FLOOR', width_px: 5400, height_px: 3600, paper_w_in: 36, paper_h_in: 24, scale_text: '1/8" = 1\'-0"' }];
    await pv('add_sheets', { job_or_bid: B1, step: 'upload', sheets: sh });
    const n0 = W0(); const up = await go('add_sheets', { job_or_bid: B1, step: 'upload', sheets: sh });
    assert(writes.slice(n0).every(w => w.table === 'storage' && w.op === 'sign'), 'only signed URLs, no rows');
    const id = up.uploads[0].id; assert.match(up.uploads[0].image_upload_url, new RegExp(B1 + '/sheets/' + id + '\\.jpg'));
    const reg = Object.assign({ id }, sh[0]);
    const miss = await call('add_sheets', { job_or_bid: B1, step: 'register', sheets: [reg], confirm: true }); assert(miss.res.isError); assert.match(miss.out, /not uploaded yet/);
    STORE.add(B1 + '/sheets/' + id + '.jpg'); STORE.add(B1 + '/sheets/' + id + '_t.jpg');
    const p = await pv('add_sheets', { job_or_bid: B1, step: 'register', sheets: [reg] });
    assert.deepStrictEqual(p.rows, [{ id, job_id: B1, name: 'A102 SECOND FLOOR', path: B1 + '/sheets/' + id + '.jpg', thumb_path: B1 + '/sheets/' + id + '_t.jpg', w: 5400, h: 3600, pw: 36, ph: 24, scale_text: '1/8" = 1\'-0"', sort: 2, group_id: id, rev: 1, is_current: true }]);
    const n1 = W0(); await go('add_sheets', { job_or_bid: B1, step: 'register', sheets: [reg] });
    assert.deepStrictEqual(writes.slice(n1), [{ table: 'sheets', op: 'insert', rows: p.rows }]);
    const twice = await call('add_sheets', { job_or_bid: B1, step: 'register', sheets: [reg], confirm: true }); assert(twice.res.isError); assert.match(twice.out, /Already added/);
    assert.strictEqual((await call('list_sheets', { job_or_bid: B1 })).out.count, 2);
  });
  await t('set_takeoff: preview shows the bid sheet rows that change; confirm saves the same result as Claude (rev + 1); removing anything is refused', async () => {
    const ops = [{ t: 'item', v: { id: 'c1', code: '600S162-33 G2 FF12', desc: 'Shaft wall', sec: 'INTERIOR', unit: 'LF', h: 12 } },
      { t: 'shape', v: { id: 'cs1', item: 'c1', sheet: 's1', k: 'line', p: [0.1, 0.9, 0.3, 0.9], by: 'Someone else' } },
      { t: 'shape', v: { id: 'cs2', item: 'i2', sheet: 's1', k: 'count', p: [0.5, 0.5] } }];
    const p = await pv('set_takeoff', { job_or_bid: B1, ops });
    assert.deepStrictEqual(p.changes, { new_items: 1, changed_items: 0, new_marks: 2, changed_marks: 0, scales: 0 });
    assert.deepStrictEqual(p.bid_sheet_rows_that_change, [{ section: 'INTERIOR', code: '600S162-33 G2 FF12', desc: 'Shaft wall', unit: 'LF', height_ft: 12, qty_before: 0, qty_after: 20 }, { section: 'HMDFS', code: 'HM frame', desc: '3070 frames', unit: 'EA', qty_before: 2, qty_after: 3 }]);
    DB.takeoffs[0].rev = 4; const n0 = W0(); const d = await go('set_takeoff', { job_or_bid: B1, ops });
    assert.strictEqual(d.rev, 5); assert.strictEqual(writes[n0].table, 'takeoffs'); assert.strictEqual(writes[n0].op, 'update'); assert.strictEqual(writes[n0].n, 1);
    const saved = DB.takeoffs[0].data; assert(saved.shapes.filter(x => x.id.startsWith('cs')).every(x => x.by === 'Claude'), 'marks saved as drawn by Claude');
    const rows = (await call('get_takeoff_rows', { job_or_bid: B1 })).out.rows;
    assert.deepStrictEqual(rows.map(r => [r.code, r.qty]), [['362S162-20 G2 FF10', 75], ['600S162-33 G2 FF12', 20], ['HM frame', 3]], 'saved result = the preview');
    for (const bad of [{ t: 'del_item', id: 'i1' }, { t: 'del_shape', id: 'a' }, { t: 'scale', sheet: 's1', v: null }, { t: 'sent', v: {} }, { t: 'shape', v: { id: 'q', item: 'i1', sheet: 'nope', k: 'line', p: [0, 0, 1, 1] } }, { t: 'shape', v: { id: 'q', item: 'ghost', sheet: 's1', k: 'line', p: [0, 0, 1, 1] } }, { t: 'shape', v: { id: 'q', item: 'i1', sheet: 's1', k: 'line', p: [0, 0, 2, 1] } }]) {
      const n1 = W0(); const r = await call('set_takeoff', { job_or_bid: B1, ops: [bad], confirm: true }); assert(r.res.isError, JSON.stringify(bad)); assert.strictEqual(W0(), n1);
    }
  });
  await t('draft_rfi_from_pin: RFI text from the pin, sheet and GC; nothing saved', async () => {
    const n0 = W0(); const { out } = await call('draft_rfi_from_pin', { job_or_bid: '330', pin: 'head of wall' });
    assert.strictEqual(W0(), n0);
    assert.match(out.rfi_text, /^RFI DRAFT \(not sent\)\nProject: 330 - U OF U OR5 HYBRID ROOM UPGRADE\nTo: Big D/);
    assert.match(out.rfi_text, /Reference: sheet A201 CORRIDOR, right top of the sheet \(80% across, 20% down\)/);
    assert.match(out.rfi_text, /Deflection track not shown/); assert.strictEqual(out.sheet, 'A201 CORRIDOR');
  });
  await t('list_rfis: the job\'s RFI log (number, status, sheet, sent, answer), next number, open filter; read only', async () => {
    const n0 = W0(); const { out } = await call('list_rfis', { job: '330' });
    assert.strictEqual(W0(), n0);
    assert.deepStrictEqual([out.count, out.open, out.next_number], [1, 1, 'RFI 002']);
    assert.deepStrictEqual(out.rfis[0], { number: 'RFI 001', n: 1, title: 'Shaft board', status: 'sent', open: true, question: 'Which board in the elevator shaft?', sheet: 'A201 CORRIDOR', started_by: 'Fred Foreman', started: '2026-11-25', on_a_pin: true, sheet_picture: true, sent: '2026-11-25', sent_by: 'Fred Foreman', emailed_to: ['pm@bigd.com'] });
    assert.strictEqual(((await call('list_rfis', { job: '330', status: 'answered' })).out.rfis || []).length, 0);
    const none = (await call('list_rfis', { job: '331' })).out; assert.deepStrictEqual([none.count, none.next_number], [0, 'RFI 001']); assert.match(none.empty, /No RFIs/);
    assert((await call('list_rfis', { job: 'TownePlace' })).res.isError, 'bids have no RFI log');
  });
  await t('draft_rfi: preview with the next number, then a draft in job_budget.labor.rfis only (other labor kept, updated_at checked); never emailed; refuses unknown sheets', async () => {
    const args = { job: '330', title: 'Head of wall at corridor', question: 'Detail 5/A501 shows 2" deflection track but the spec says 3". Which one?', answer_suggested: '3" slotted', sheet: 'A201', location: 'Corridor 210', needed_by: '2026-12-07' };
    const p = await pv('draft_rfi', args);
    assert.match(p.would, /^Save RFI 002 "Head of wall at corridor" on 330 - U OF U OR5 HYBRID ROOM UPGRADE as a draft \(sheet A201 CORRIDOR\), answer needed by 2026-12-07\. Not emailed\./);
    assert.deepStrictEqual([p.rfi.number, p.rfi.status, p.rfi.sheet, p.rfi.location, p.rfi.started_by], ['RFI 002', 'draft', 'A201 CORRIDOR', 'Corridor 210', 'Ken (Claude)']);
    const n0 = W0(); const out = await go('draft_rfi', args);
    const w = writes.slice(n0); assert.deepStrictEqual(w.map(x => [x.table, x.op]), [['job_budget', 'update']], 'one update of job_budget, nothing else');
    const b = DB.job_budget.find(x => x.job_id === J330);
    assert.deepStrictEqual(b.labor.budget, { hours: 500 }); assert.deepStrictEqual(b.labor.lookahead, { '2026-12-01': ['Sam Hanger'] }); assert.strictEqual(b.labor.rfis.length, 2);
    const r = b.labor.rfis[1]; assert.deepStrictEqual([r.n, r.status, r.title, r.sheet_id, r.by, r.by_id, r.loc, r.needed_by], [2, 'draft', 'Head of wall at corridor', 's9', 'Ken (Claude)', 'u-ken', 'Corridor 210', '2026-12-07']);
    assert.strictEqual(b.labor.rfis[0].status, 'sent', 'RFI 001 untouched'); assert.ok(b.updated_at > '2026-11-20T10:00:00Z');
    assert.match(out.next, /Plans → RFIs/); assert.strictEqual(out.rfi.number, 'RFI 002');
    assert(!writes.slice(n0).some(x => x.forbidden), 'no upsert or delete');
    // a moved updated_at: the stale write matches nothing, the tool reads again and numbers it after the newer RFI
    // the app saves an RFI (and moves updated_at) between the tool's read and its write: the stale write matches nothing, the tool reads again,
    // keeps the app's RFI and numbers this one after it
    beforeUpdate = () => { const x = DB.job_budget.find(y => y.job_id === J330); x.labor = Object.assign({}, x.labor, { rfis: x.labor.rfis.concat([{ n: 3, id: 'from-app', title: 'From the app', status: 'draft' }]) }); x.updated_at = '2026-11-30T00:00:00Z'; };
    const n3 = W0(); const r3 = await go('draft_rfi', { job: '330', title: 'Fourth', question: 'Q4?' });
    assert.strictEqual(r3.rfi.number, 'RFI 004'); assert.strictEqual(writes.slice(n3).filter(x => x.table === 'job_budget').length, 2, 'wrote twice: the first matched nothing');
    assert.deepStrictEqual(DB.job_budget.find(y => y.job_id === J330).labor.rfis.map(x => x.n), [1, 2, 3, 4], 'the app\'s RFI 003 kept');
    // a job with no budget row yet: one row inserted with just the RFI (331's row put back after)
    const keep331 = DB.job_budget.filter(x => x.job_id === J331); DB.job_budget = DB.job_budget.filter(x => x.job_id !== J331);
    try {
      const n1 = W0(); const o1 = await go('draft_rfi', { job: '331', title: 'Nordic one', question: 'Q?' });
      assert.deepStrictEqual(writes.slice(n1).map(x => [x.table, x.op]), [['job_budget', 'insert']]); assert.strictEqual(o1.rfi.number, 'RFI 001');
      assert.deepStrictEqual(Object.keys(writes[n1].rows[0].labor), ['rfis']);
    } finally { DB.job_budget = DB.job_budget.filter(x => x.job_id !== J331).concat(keep331); }
    const bad = await call('draft_rfi', Object.assign({}, args, { sheet: 'Z999', confirm: true })); assert(bad.res.isError); assert.match(bad.out, /No current sheet/);
    const n2 = W0(); assert((await call('draft_rfi', { job: '330', title: 'x', question: 'y', needed_by: 'soon' })).res.isError); assert.strictEqual(W0(), n2);
    const fm = await rpc('tools/call', { name: 'draft_rfi', arguments: { job: '330', title: 'x', question: 'y', confirm: true } }, 'tok-foreman'); assert.strictEqual(fm.status, 403);
  });
  await t('add_daily_report: preview, then the same row as the signed-in office user, never emailed; a second report that day is refused', async () => {
    const args = { job: '330', date: '2026-11-28', weather: 'Snow', work: 'Hung board level 2', workforce: { Foreman: 1, Drywall: 4 }, materials: [{ text: 'FBM delivery 120 sheets' }] };
    const p = await pv('add_daily_report', args);
    assert.deepStrictEqual(p.row, { job_id: J330, user_id: 'u-ken', date: '2026-11-28', name: 'Ken', crew: 5, weather: 'Snow', work: 'Hung board level 2', workforce: { Foreman: 1, Drywall: 4 }, materials: [{ text: 'FBM delivery 120 sheets' }], send_gc: false });
    const n0 = W0(); await go('add_daily_report', args);
    const w = writes[n0]; assert.strictEqual(w.table, 'logs'); const row = Object.assign({}, w.rows[0]); delete row.id; delete row.updated_at; assert.deepStrictEqual(row, p.row);
    const again = await call('add_daily_report', Object.assign({}, args, { confirm: true })); assert(again.res.isError); assert.match(again.out, /already have a report/);
    const fut = await call('add_daily_report', { job: '330', date: '2026-12-25', work: 'x' }); assert(fut.res.isError);
  });
  await t('add_change_order_note: appends one note, keeps the others', async () => {
    const before = DB.jobs.find(j => j.id === J330).bid_notes.length;
    const p = await pv('add_change_order_note', { job_or_bid: '330', co_number: '3', amount: 1250.5, description: 'Added soffit at corridor 2 per ASI-4', status: 'submitted' });
    assert.deepStrictEqual(p.note, { at: '2026-11-29', by: 'Ken (Claude)', text: 'Change order #3 (submitted) $1,250.50: Added soffit at corridor 2 per ASI-4' });
    await go('add_change_order_note', { job_or_bid: '330', co_number: '3', amount: 1250.5, description: 'Added soffit at corridor 2 per ASI-4', status: 'submitted' });
    const notes = DB.jobs.find(j => j.id === J330).bid_notes; assert.strictEqual(notes.length, before + 1); assert.deepStrictEqual(notes[notes.length - 1], p.note);
    assert.strictEqual(notes[0].text, 'Night work only');
  });
  await t('add_expense: the app\'s expenses columns (user_name, category, paid_with card/own, job_name; user_id left to the database); refuses until the table exists', async () => {
    const args = { date: '2026-11-27', amount: 84.17, vendor: 'Home Depot', category: 'Tools', paid_with: 'own', job: '331', note: 'Blades' };
    const p = await pv('add_expense', args);
    assert.deepStrictEqual(p.row, { user_name: 'Ken', date: '2026-11-27', amount: 84.17, vendor: 'Home Depot', category: 'Tools', paid_with: 'own', job_id: J331, job_name: '331 - NORDIC VALLEY WWTP', note: 'Blades' });
    assert.deepStrictEqual((await pv('add_expense', { amount: 40, vendor: 'Maverik', category: 'Gas' })).row, { user_name: 'Ken', date: '2026-11-29', amount: 40, vendor: 'Maverik', category: 'Gas', paid_with: 'card', job_id: null, job_name: '', note: '' });
    for (const bad of [{ amount: 0, vendor: 'x', category: 'Gas' }, { amount: 60000, vendor: 'x', category: 'Gas' }, { amount: 5, vendor: 'x', category: 'fuel' }, { amount: 5, vendor: 'x', category: 'Gas', paid_with: 'cash' }]) { const r = await call('add_expense', bad); assert(r.res.isError, JSON.stringify(bad)); }
    const n0 = W0(); const r = await call('add_expense', Object.assign({}, args, { confirm: true })); assert(r.res.isError); assert.match(r.out, /not set up in the database yet/); assert.strictEqual(W0(), n0);
    DB.expenses = []; try { const n1 = W0(); await go('add_expense', args); const row = Object.assign({}, writes[n1].rows[0]); delete row.id; assert.deepStrictEqual(row, p.row); assert(!('user_id' in row), 'user_id is set by the database'); } finally { delete DB.expenses; }
  });
  await t('draft_material_order: preview builds Ken\'s PO tabs from the takeoff with the app\'s module; nothing written; next free PO # skips orders and Materials-tab POs', async () => {
    const args = { job: '331', takeoff_from: B1, vendor: 'LKL', date_wanted: '2026-12-10', site_contact: 'Fred', site_phone: '801-555-0199', note: 'Call before delivery' };
    const p = await pv('draft_material_order', args);
    assert.deepStrictEqual(p.tabs.map(x => x.po), ['331-003', '331-004', '331-005'], '331-001 (saved order) and 331-002 (loaded from a PO PDF) are taken');
    assert.match(p.would, /^Save 3 DRAFT material orders on 331 - NORDIC VALLEY WWTP \(331-003, 331-004, 331-005\) for LKL, built from the takeoff of TownePlace Suites Idaho Falls, started by Ken \(Claude\)\. Nothing is sent\./);
    const { MatOrder } = await import(path.join(tmp, 'matorder_lib.js'));
    const tkRowsNow = (await call('get_takeoff_rows', { job_or_bid: B1 })).out.rows;
    const lines = MatOrder.moBuild(tkRowsNow.map((r, i) => ({ id: String(i), sec: r.section, code: r.code, desc: r.desc, qty: r.qty, unit: r.unit, h: r.height_ft })));
    assert.deepStrictEqual(p.tabs.flatMap(x => x.lines.map(l => l.desc + '|' + l.qty)), MatOrder.moSplit(lines).flatMap(x => x.lines.map(l => l.desc + '|' + l.qty)), 'same lines as the module gives');
    assert(p.tabs[0].lines.some(l => /^362S162-20 STUD$/.test(l.desc) && l.len === 10));
    assert.match(p.vendor_email, /^orders@lkl\.example \(text only: the connector never emails/);
    assert.deepStrictEqual(p.po_template_cells.vendor_cells, { B5: 'LKL', B6: '1 Sample Rd', B7: 'Sample City, UT 00000', B8: '801-555-0100', C11: 'Sales desk', A13: '2026-11-29', C13: '2026-12-10', B50: 'Call before delivery' });
    assert.strictEqual(p.po_template_cells.start_here.D5, '331');
    assert(Array.isArray(p.not_in_any_takeoff) && p.not_in_any_takeoff.length > 3, 'what a takeoff never gives is listed');
    for (const bad of [{ settings: { sp: 99 } }, { settings: { colour: 'red' } }, { settings: { scope: { insul: 'yes' } } }, { settings: { boardStock: '5x12' } }, { date_wanted: '12/10/2026' }, { only: ['studs', 'nails'] }, { settings: { hangOverride: { 'HANG:i1': 'sideways' } } }, { settings: { hang: 'no' } }]) {
      const r = await call('draft_material_order', Object.assign({}, args, bad)); assert(r.res.isError, JSON.stringify(bad));
    }
    const none = await call('draft_material_order', { job: '331' }); assert(none.res.isError); assert.match(none.out, /No takeoff rows/);
    const hp = await pv('draft_material_order', Object.assign({}, args, { settings: { hangOverride: { 'HANG:i1': 'laydown' } } }));
    assert(hp.tabs.some(x => x.lines.some(l => /\(LAID DOWN\)/.test(l.desc))), 'the per-wall board direction override is taken (settings.hangOverride)');
  });
  await t('draft_material_order: confirm=true inserts DRAFT rows only (one per PO tab, labelled "<Name> (Claude)"), the previewed lines; a used PO # is refused; no table yet = nothing saved', async () => {
    const args = { job: '331', takeoff_from: B1, vendor: 'LKL', date_wanted: '2026-12-10', settings: { trackLen: 10, scope: { insul: true } }, only: ['studs', 'track'] };
    const p = await pv('draft_material_order', args);
    const n0 = W0(); const d = await go('draft_material_order', args);
    assert.strictEqual(W0(), n0 + 1); const w = writes[n0];
    assert.strictEqual(w.table, 'material_orders'); assert.strictEqual(w.op, 'insert');
    assert.deepStrictEqual(w.rows.map(r => r.po_no), p.tabs.map(x => x.po)); assert.deepStrictEqual(w.rows.map(r => r.po_no), ['331-003', '331-004']);
    for (const [i, r] of w.rows.entries()) {
      assert.strictEqual(r.status, 'draft'); assert.strictEqual(r.job_id, J331); assert.strictEqual(r.vendor, 'LKL'); assert.strictEqual(r.vendor_contact, 'Sales desk');
      assert.strictEqual(r.date_ordered, '2026-11-29'); assert.strictEqual(r.date_wanted, '2026-12-10'); assert.strictEqual(r.ship_via, 'Jobsite'); assert.strictEqual(r.ordered_by, 'Ken');
      assert.strictEqual(r.source.by, 'Ken (Claude)'); assert.strictEqual(r.source.takeoff_job, B1); assert.strictEqual(r.source.mo_version, 1);
      assert.deepStrictEqual(r.settings, { trackLen: 10, scope: { insul: true } });
      assert(r.lines.length >= 1 && r.lines.length <= 35);
      assert.deepStrictEqual(r.lines.map(l => l.desc + '|' + l.qty + '|' + l.len), p.tabs[i].lines.map(l => l.desc + '|' + l.qty + '|' + (l.len == null ? null : l.len)), 'saved = previewed');
      assert(!('sent_at' in r) && !('email_draft_id' in r), 'never marked sent, no email draft');
    }
    assert(w.rows[1].lines.some(l => l.kind === 'TRACK' && l.len === 10), 'settings used (10\' track)');
    assert.deepStrictEqual(d.orders.map(o => [o.po, o.status]), [['331-003', 'draft'], ['331-004', 'draft']]);
    assert.strictEqual((await call('get_material_orders', { job: '331', status: 'draft' })).out.count, 2, 'the drafts read back');
    const n1 = W0(); const clash = await call('draft_material_order', Object.assign({}, args, { start_po: 1, confirm: true }));
    assert(clash.res.isError); assert.match(clash.out, /^PO # 331-001, 331-002 already used on 331/); assert.strictEqual(W0(), n1);
    const keep = DB.material_orders; delete DB.material_orders;
    try {
      const pv2 = await pv('draft_material_order', args); assert.match(pv2.warning, /not set up in the database yet/);
      const n2 = W0(); const r = await call('draft_material_order', Object.assign({}, args, { confirm: true })); assert(r.res.isError); assert.match(r.out, /not set up in the database yet/); assert.strictEqual(W0(), n2);
    } finally { DB.material_orders = keep; }
    for (const tok of ['tok-foreman', 'tok-crew']) assert.strictEqual((await rpc('tools/call', { name: 'draft_material_order', arguments: Object.assign({}, args, { confirm: true }) }, tok)).status, 403);
  });
  await t('draft_material_order: with no takeoff of its own, a job uses the bid linked to it (as the app does)', async () => {
    const b = DB.jobs.find(j => j.id === B1), keep = b.bid_notes; b.bid_notes = (keep || []).concat([{ kind: 'link', job: J330, by: 'Ken', at: '2026-11-29' }]);
    try { const p = await pv('draft_material_order', { job: '330' }); assert.strictEqual(p.takeoff_of.id, B1); assert.deepStrictEqual(p.tabs.map(x => x.po), ['330-001', '330-002', '330-003']); }
    finally { b.bid_notes = keep; }
    const src = fs.readFileSync(path.join(fnDir, 'writes.js'), 'utf8');
    assert(!/fetch\(|sendMail|send_mail|smtp|outlook|graph\.microsoft/i.test(src), 'no email or outside calls in the write tools');
  });

  /* ---------------- PO delivery tickets and receipts ---------------- */
  await t('get_po_tickets / check_in_po_ticket: tickets needing a check with 1-hour image links and open lines; check-in writes delivery rows like Save delivery and marks the ticket checked', async () => {
    const tp = J330 + '/po/tickets/t1.jpg', op = J330 + '/po/tickets/o1.jpg';
    const keep330 = DB.job_budget.filter(b => b.job_id === J330); DB.job_budget = DB.job_budget.filter(b => b.job_id !== J330); // the RFI tests' row for 330 is put back after
    DB.job_budget.push({ job_id: J330, labor: { rate: 40, lookahead: { x: 1 }, materials: { updated_at: '2026-11-20T00:00:00Z', lines: [
      { id: 'a1', po: '330-001', sup: 'FBM', item: '362S162-43 STUD 10\'', unit: 'PCS', qty: 400 }, { id: 'a3', po: '330-001', sup: 'FBM', item: '5/8" DRYWALL 4x12 12\'', unit: 'SHT', qty: 240, price: 14.25 }],
      pos: { '330001': { path: J330 + '/po/x-PO.pdf', name: 'PO.pdf', tickets: [{ path: op, at: '2026-11-27T15:00:00Z', name: 'Ken', status: 'needs check' }] } } } } });
    DB.logs.push({ id: 'l9', job_id: J330, user_id: 'u-fm', date: '2026-11-28', name: 'Fred Foreman', materials: [{ ticket: true, po: '330-001', photo: tp, at: '2026-11-28T16:00:00Z' }] });
    try {
      const g = (await call('get_po_tickets', { job: '330' })).out;
      assert.strictEqual(g.pos.length, 1); const P = g.pos[0];
      assert.deepStrictEqual(P.tickets.map(x => [x.ticket_path, x.status, x.by]), [[op, 'needs check', 'Ken'], [tp, 'needs check', 'Fred Foreman']]);
      assert(P.tickets.every(x => /token=r&e=3600$/.test(x.image_url) && x.link_expires_in === '1 hour'), 'short-lived links');
      assert.deepStrictEqual(P.open_lines.map(l => [l.line_id, l.ordered, l.received, l.still_owed]), [['a1', 400, 0, 400], ['a3', 240, 0, 240]]);
      assert(!/14\.25|price/i.test(JSON.stringify(g)), 'no prices');
      const args = { job: '330', po: '330-001', ticket_path: tp, delivered_on: '2026-11-27', received: [{ line_id: 'a1', qty: 400 }, { line_id: 'a3', qty: 160, short: true, note: '80 coming Tue' }] };
      const p = await pv('check_in_po_ticket', args);
      assert.deepStrictEqual(p.still_owed_after.map(l => [l.line_id, l.still_owed]), [['a3', 80]]); assert.strictEqual(p.po_status_after, 'partial');
      assert.match(p.would, /a new daily report of yours for that day \(not sent to the GC\)/);
      for (const bad of [{ received: [{ line_id: 'zz', qty: 1 }] }, { ticket_path: 'nope.jpg' }, { received: [{ line_id: 'a1', qty: 0 }] }, { delivered_on: '2026-12-25' }, { received: [{ line_id: 'a1', qty: 1 }, { line_id: 'a1', qty: 2 }] }]) {
        const r = await call('check_in_po_ticket', Object.assign({}, args, bad)); assert(r.res.isError, JSON.stringify(bad));
      }
      const n0 = W0(); await go('check_in_po_ticket', args);
      const w = writes.slice(n0);
      assert.deepStrictEqual(w.map(x => x.table + ':' + x.op), ['logs:insert', 'job_budget:update']);
      const rowsIn = w[0].rows[0];
      assert.strictEqual(rowsIn.user_id, 'u-ken'); assert.strictEqual(rowsIn.date, '2026-11-27'); assert.strictEqual(rowsIn.send_gc, false);
      assert.deepStrictEqual(rowsIn.materials.map(r => [r.line, r.qty, r.unit, r.po, !!r.short, r.note || '', r.photo]), [['a1', 400, 'PCS', '330-001', false, '', tp], ['a3', 160, 'SHT', '330-001', true, '80 coming Tue', tp]]);
      const lab = DB.job_budget.find(b => b.job_id === J330).labor;
      assert.strictEqual(lab.rate, 40); assert.deepStrictEqual(lab.lookahead, { x: 1 }, 'other labor keys kept'); assert.strictEqual(lab.materials.lines.length, 2, 'order lines unchanged');
      const ts = lab.materials.pos['330001'].tickets; assert.strictEqual(lab.materials.pos['330001'].path, J330 + '/po/x-PO.pdf', 'the PO PDF entry is kept');
      assert.deepStrictEqual(ts.map(x => [x.path, x.status, x.checked_by]), [[op, 'needs check', undefined], [tp, 'checked', 'Ken (Claude)']]);
      assert.match((await call('get_po_tickets', { job: '330' })).out.none, /No ticket photos waiting to be checked/);
      const g2 = (await call('get_po_tickets', { job: '330', all: true })).out;
      assert.deepStrictEqual(g2.pos[0].tickets.map(x => x.status), ['checked', 'checked'], 'the office ticket counts as checked too: lines were checked in after it was saved');
      assert.deepStrictEqual(g2.pos[0].open_lines.map(l => [l.line_id, l.received, l.still_owed, !!l.short]), [['a3', 160, 80, true]]);
      // a second ticket the same day: appended to that report (append only)
      lab.materials.pos['330001'].tickets.push({ path: J330 + '/po/tickets/t2.jpg', at: '2026-11-29T15:00:00Z', status: 'needs check' });
      const n1 = W0(); await go('check_in_po_ticket', { job: '330', po: '330-001', ticket_path: J330 + '/po/tickets/t2.jpg', delivered_on: '2026-11-27', received: [{ line_id: 'a3', qty: 80 }] });
      assert.deepStrictEqual(writes.slice(n1).map(x => x.table + ':' + x.op), ['logs:update', 'job_budget:update']);
      assert.strictEqual(writes[n1].set.materials.length, 3, 'old rows kept, new one added at the end');
      for (const tok of ['tok-foreman', 'tok-crew']) assert.strictEqual((await rpc('tools/call', { name: 'get_po_tickets', arguments: { job: '330' } }, tok)).status, 403);
    } finally { DB.job_budget = DB.job_budget.filter(b => b.job_id !== J330).concat(keep330); DB.logs = DB.logs.filter(l => l.job_id !== J330 || /^l[12]$/.test(l.id)); }
  });
  await t('get_receipts_to_fill / fill_receipt: photo receipts with no amount, signed photo links; fills only blanks, flags a different typed amount / store / date, never the job or cost code', async () => {
    DB.expenses = [
      { id: 'e1', user_id: 'u-ken', user_name: 'Ken', date: '2026-11-27', amount: null, vendor: '', category: 'Other', paid_with: 'card', job_id: J330, job_name: '330 - U OF U OR5', cost_code: '112', note: 'screws', receipt_path: 'expenses/u-ken/e1.jpg', created_at: '2026-11-27T15:00:00Z' },
      { id: 'e2', user_id: 'u-ken', user_name: 'Ken', date: '2026-11-26', amount: 40, vendor: 'Maverik', category: 'Gas', paid_with: 'card', job_id: null, cost_code: '001', note: '', receipt_path: 'expenses/u-ken/e2.jpg', created_at: '2026-11-26T15:00:00Z' },
      { id: 'e3', user_id: 'u-fm', user_name: 'Fred', date: '2026-11-25', amount: null, vendor: 'Home Depot', category: 'Tools', paid_with: 'own', job_id: J330, cost_code: '142', note: '', receipt_path: 'expenses/u-fm/e3.jpg', created_at: '2026-11-25T15:00:00Z' },
      { id: 'e4', user_id: 'u-ken', user_name: 'Ken', date: '2026-11-24', amount: null, vendor: '', category: 'Other', paid_with: 'card', receipt_path: null, created_at: '2026-11-24T15:00:00Z' },
      { id: 'e5', user_id: 'u-ken', user_name: 'Ken', date: '2026-11-23', amount: null, vendor: '', category: 'Other', paid_with: 'card', receipt_path: 'expenses/u-ken/e5.jpg', deleted_at: '2026-11-24T00:00:00Z', created_at: '2026-11-23T15:00:00Z' }];
    try {
      const g = (await call('get_receipts_to_fill', {})).out;
      assert.deepStrictEqual(g.receipts.map(r => r.id), ['e3', 'e1'], 'photo + no amount, not deleted, oldest first');
      assert(g.receipts.every(r => /^https:\/\/proj\.supabase\.co\/storage\/v1\/object\/sign\/files\/expenses\//.test(r.photo_url)));
      assert.strictEqual(g.receipts[1].yours_to_change, true); assert.strictEqual(g.receipts[0].yours_to_change, undefined);
      const p = await pv('fill_receipt', { id: 'e1', amount: 23.5, vendor: 'Fastenal', category: 'Materials', date: '2026-11-27' });
      assert.deepStrictEqual(p.will_set, { amount: 23.5, vendor: 'Fastenal', category: 'Materials', note: 'Filled by Claude – check: screws' });
      assert.deepStrictEqual(p.matches, ['date']);
      const n0 = W0(); await go('fill_receipt', { id: 'e1', amount: 23.5, vendor: 'Fastenal', category: 'Materials', date: '2026-11-27' });
      assert.deepStrictEqual(writes[n0].set, p.will_set, 'only the blanks and the note'); 
      const e1 = DB.expenses.find(r => r.id === 'e1'); assert.strictEqual(e1.job_id, J330); assert.strictEqual(e1.cost_code, '112');
      const f = await pv('fill_receipt', { id: 'e2', amount: 41.25, vendor: 'Chevron', date: '2026-11-25', category: 'Meals' });
      assert.strictEqual(f.nothing_to_fill, true); assert.strictEqual(f.will_set, undefined);
      assert.strictEqual(f.flags.length, 4, 'typed amount, store, date and category differ: flagged, not changed');
      const n1 = W0(); const r2 = await call('fill_receipt', { id: 'e2', amount: 41.25, confirm: true }); assert.strictEqual(W0(), n1, 'nothing written'); assert.strictEqual(r2.out.nothing_to_fill, true);
      const r3 = await call('fill_receipt', { id: 'e3', amount: 12, confirm: true }); assert(r3.res.isError); assert.match(r3.out, /can't change this receipt[\s\S]*expenses-office-fill\.sql/);
      for (const bad of [{ id: 'e1', amount: 0 }, { id: 'nope', amount: 5 }, { id: 'e5', amount: 5 }, { id: 'e1', job: '330' }, { id: 'e1', cost_code: '112' }]) { const r = await call('fill_receipt', bad); assert(r.res.isError, JSON.stringify(bad)); }
      const sch = (await rpc('tools/list', {})).body.result.tools.find(x => x.name === 'fill_receipt').inputSchema.properties;
      assert(!sch.job && !sch.job_id && !sch.cost_code, 'no way to change the job or cost code');
    } finally { delete DB.expenses; }
    const r = (await call('get_receipts_to_fill', {})).out; assert.strictEqual(r.set_up, false);
  });
  await t('ticket / receipt tool descriptions lead a fresh chat ("check off the <job> ticket", "fill in the receipts"), nothing about banked hours', async () => {
    const tools = (await rpc('tools/list', {})).body.result.tools, d = n => tools.find(x => x.name === n).description;
    assert.match(d('get_po_tickets'), /check off the <job> ticket/); assert.match(d('check_in_po_ticket'), /Step 2 for "check off the <job> ticket"/);
    assert.match(d('get_receipts_to_fill'), /fill in the receipts/); assert.match(d('fill_receipt'), /never overwrites what a person typed/);
    for (const f of ['writes.js', 'tools.js', 'handler.js']) assert(!/bank/i.test(fs.readFileSync(path.join(fnDir, f), 'utf8')), f);
  });
  await t('no delete, upsert or storage remove was ever attempted', () => {
    assert.deepStrictEqual(writes.filter(w => w.forbidden), []);
    assert(logs.some(l => l.ev === 'tool' && l.tool === 'create_bid' && l.confirm === true), 'confirmed writes are logged');
  });
  await t('todayIn uses the company time zone', () => {
    assert.strictEqual(todayIn('America/Denver', new Date('2026-11-30T03:00:00Z')), '2026-11-29');
  });
  await t('consent page: same project and public key as the app, script parses, only Claude may be sent the sign-in', () => {
    const pg = fs.readFileSync(path.join(root, 'oauth-consent.html'), 'utf8');
    const k = s => (s.match(/const SB_URL='[^']+';\s*const SB_KEY='[^']+';/) || [])[0];
    assert(k(pg) && k(pg) === k(html), 'SB_URL / SB_KEY match index.html');
    const scr = (pg.match(/<script>([\s\S]*?)<\/script>/) || [])[1]; const f = path.join(tmp, 'consent.js'); fs.writeFileSync(f, scr);
    execFileSync('node', ['--check', f]);
    const ra = new Function((scr.match(/function redirectAllowed[\s\S]*?\n  return false\}catch\(e\)\{return false\}\}/) || [])[0] + ';return redirectAllowed')();
    assert(ra('https://claude.ai/api/mcp/auth_callback')); assert(ra('http://localhost:3118/callback')); assert(ra('http://127.0.0.1:50211/callback'));
    for (const u of ['https://evil.example/api/mcp/auth_callback', 'https://claude.ai.evil.example/api/mcp/auth_callback', 'http://claude.ai/api/mcp/auth_callback', 'https://claude.ai/other', 'javascript:alert(1)', '']) assert(!ra(u), u);
    assert(/is_anonymous/.test(scr) && /from\('admins'\)/.test(scr), 'consent refuses crew links and non-office logins');
    assert(!/innerHTML/.test(scr), 'untrusted names are shown as text only');
  });
  console.log(`\n${n} connector tests passed.`);
})().catch(e => { console.error(e); process.exit(1); });

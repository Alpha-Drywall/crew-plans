// Alpha Operations connector for Claude: a remote MCP server (streamable HTTP, JSON responses).
// Read tools, plus write tools that only preview unless called with confirm=true (writes.js). Never deletes.
// Plain JavaScript (ES module) so it runs on Supabase Edge Functions (Deno) and in the Node tests unchanged.
//
// Who can use it: office users only (a row in the admins table linked to their login), same as the app.
// How: Claude signs each person in through Supabase Auth's OAuth 2.1 server (the app's own login). Every request carries
// that person's access token; this server checks it with Supabase Auth, checks the person is office, and reads with
// THEIR token, so the database's row level security (RLS) still decides what they can see. No service role key is used.
import { TOOLS, callTool } from './tools.js';

export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
export const SERVER_INFO = { name: 'alpha-operations', title: 'Alpha Operations', version: '1.0.0' };
const INSTRUCTIONS = 'Alpha Operations is Alpha Drywall\'s jobs, bids, takeoff, plans, daily report and time card app. ' +
  'Tools that change the app (create_bid, add_sheets, set_takeoff, draft_rfi, add_daily_report, add_change_order_note, add_expense, draft_material_order, check_in_po_ticket, fill_receipt) only show a preview unless called with confirm=true. ' +
  '"Check off the <job> ticket": get_po_tickets, read each ticket photo, then check_in_po_ticket. "Fill in the receipts": get_receipts_to_fill, read each photo, then fill_receipt (it only fills blanks; report its flags). ' +
  'Always show the user the preview and get their OK before calling again with confirm=true. Nothing is ever deleted, emailed or sent to a GC. Jobs and bids can be named by id, by job number (e.g. "330") or by part of the name. ' +
  'Quantities from get_takeoff_rows are the app\'s own bid sheet rows (LF / SF rounded up, heights rounded up to the next even foot).';
const MAX_BODY = 1024 * 1024;

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS, ...extra } });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id',
  'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-expose-headers': 'www-authenticate' };
const rpcErr = (id, code, message) => ({ jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } });

/** today as YYYY-MM-DD in the company's time zone (the app works in local dates) */
export function todayIn(tz, now = new Date()) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now); }
  catch (e) { return now.toISOString().slice(0, 10); }
}

/**
 * cfg = { supabaseUrl, anonKey, publicUrl (the exact connector URL people paste into Claude), createClient (supabase-js), tz?, now?, log? }
 * returns async (Request) => Response
 */
export function createHandler(cfg) {
  if (!cfg || !cfg.supabaseUrl || !cfg.anonKey || !cfg.createClient) throw new Error('mcp: supabaseUrl, anonKey and createClient are required');
  const sbUrl = String(cfg.supabaseUrl).replace(/\/+$/, '');
  const base = String(cfg.publicUrl || sbUrl + '/functions/v1/mcp').replace(/\/+$/, '');
  const prmUrl = base + '/.well-known/oauth-protected-resource';
  const tz = cfg.tz || 'America/Denver';
  const log = cfg.log || ((o) => console.log(JSON.stringify(o)));
  // RFC 9728 protected resource metadata: tells Claude to sign people in with this project's Supabase Auth (OAuth 2.1 server)
  const PRM = { resource: base, authorization_servers: [sbUrl + '/auth/v1'], bearer_methods_supported: ['header'],
    resource_name: 'Alpha Operations (read-only, office users)' };
  const challenge = (extra) => 'Bearer resource_metadata="' + prmUrl + '"' + (extra || '');
  const unauthorized = (desc, invalid) => json({ error: invalid ? 'invalid_token' : 'unauthorized', error_description: desc }, 401,
    { 'www-authenticate': challenge(invalid ? ', error="invalid_token", error_description="' + desc.replace(/"/g, "'") + '"' : '') });
  const forbidden = (id, msg) => json(rpcErr(id, -32003, msg), 403);

  /** the caller: a valid Supabase login that is an office user. -> {ok, db, user, office} or {res} */
  async function authorize(req, id) {
    const h = String(req.headers.get('authorization') || '').trim();
    const m = /^Bearer\s+(\S+)$/i.exec(h);
    if (!m) return { res: unauthorized('Sign in to Alpha Operations to use this connector.', false) };
    const token = m[1];
    const db = cfg.createClient(sbUrl, cfg.anonKey, {
      global: { headers: { Authorization: 'Bearer ' + token } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    let user = null;
    try { const r = await db.auth.getUser(token); user = r && r.data && r.data.user; if (r && r.error) user = null; }
    catch (e) { log({ ev: 'auth_error', err: String(e && e.message || e) }); return { res: json(rpcErr(id, -32000, 'Could not reach Alpha Operations sign-in. Try again.'), 503) }; }
    if (!user || !user.id) return { res: unauthorized('Your Alpha Operations sign-in expired or is not valid. Connect again.', true) };
    if (user.is_anonymous) { log({ ev: 'refused', why: 'crew', user: user.id }); return { res: forbidden(id, 'Alpha Operations in Claude is for office users only. Crew links cannot use it.') }; }
    let office = null;
    try {
      const r = await db.from('admins').select('id,name').eq('user_id', user.id).limit(1);
      if (r.error) throw r.error;
      office = (r.data || [])[0] || null;
    } catch (e) { log({ ev: 'office_check_error', user: user.id, err: String(e && e.message || e) }); office = null; }
    if (!office) { log({ ev: 'refused', why: 'not_office', user: user.id }); return { res: forbidden(id, 'Alpha Operations in Claude is for office users only. Ask a PM to add you under Office users in the app, sign in to the app once, then connect again.') }; }
    return { ok: true, db, user, office };
  }

  async function dispatch(msg, who) {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return rpcErr(null, -32600, 'Invalid request');
    const id = msg.id;
    const isNote = id === undefined || id === null;
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return isNote ? null : rpcErr(id, -32600, 'Invalid request');
    if (isNote) return null; // notifications (initialized, cancelled ...) need no answer
    const p = msg.params || {};
    switch (msg.method) {
      case 'initialize': {
        const want = p.protocolVersion;
        return { jsonrpc: '2.0', id, result: { protocolVersion: PROTOCOL_VERSIONS.includes(want) ? want : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS } };
      }
      case 'ping': return { jsonrpc: '2.0', id, result: {} };
      case 'tools/list': return { jsonrpc: '2.0', id, result: { tools: TOOLS.map(t => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })) } };
      case 'tools/call': {
        const name = p.name;
        if (!TOOLS.some(t => t.name === name)) return rpcErr(id, -32602, 'Unknown tool: ' + name);
        const ctx = { db: who.db, user: who.user, office: who.office, today: todayIn(tz, cfg.now ? cfg.now() : new Date()) };
        const t0 = Date.now();
        try {
          const out = await callTool(name, p.arguments || {}, ctx);
          log({ ev: 'tool', tool: name, user: who.user.id, office: who.office.name, confirm: !!(p.arguments && p.arguments.confirm === true), ms: Date.now() - t0 });
          return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out) }] } };
        } catch (e) {
          log({ ev: 'tool_error', tool: name, user: who.user.id, err: String(e && e.message || e) });
          return { jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: String(e && e.message || e) }] } };
        }
      }
      default: return rpcErr(id, -32601, 'Method not found: ' + msg.method);
    }
  }

  return async function handle(req) {
    const url = new URL(req.url);
    let sub = url.pathname.replace(/^\/functions\/v1/, '');
    sub = sub.replace(/^\/mcp(?=\/|$)/, '');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (sub.startsWith('/.well-known/oauth-protected-resource')) {
      if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405, { allow: 'GET' });
      return json(PRM, 200, { 'cache-control': 'public, max-age=300' });
    }
    if (sub !== '' && sub !== '/') return json({ error: 'not_found' }, 404);
    if (req.method !== 'POST' && req.method !== 'GET' && req.method !== 'DELETE') return json({ error: 'method_not_allowed' }, 405, { allow: 'POST' });

    let body = null;
    if (req.method === 'POST') {
      const text = await req.text();
      if (text.length > MAX_BODY) return json(rpcErr(null, -32600, 'Request too large'), 413);
      try { body = JSON.parse(text); } catch (e) { return json(rpcErr(null, -32700, 'Parse error'), 400); }
    }
    const firstId = Array.isArray(body) ? (body[0] && body[0].id) : body && body.id;
    const who = await authorize(req, firstId);
    if (!who.ok) return who.res;
    if (req.method !== 'POST') return json({ error: 'method_not_allowed', error_description: 'This server answers POST requests only (no event stream).' }, 405, { allow: 'POST' });

    if (Array.isArray(body)) {
      if (!body.length) return json(rpcErr(null, -32600, 'Invalid request'), 400);
      const out = (await Promise.all(body.map(m => dispatch(m, who)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202, headers: CORS });
    }
    const out = await dispatch(body, who);
    return out ? json(out) : new Response(null, { status: 202, headers: CORS });
  };
}

import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import './receipts.js';
import './tkfiles.js';
import './jobresults.js';
import './subwo.js';
import './bidsheet.js';
import './tkmatch.js';
import './talks.js';
import './tcmail.js';
import './tcreview.js';
import './mailsig.js';
import './pinping.js';
import { unzipSync, zipSync } from 'npm:fflate@0.8.2';
const Rcpt = (globalThis as any).Rcpt;
const TkFiles = (globalThis as any).TkFiles;
const BidSheet = (globalThis as any).BidSheet;
const JobRes = (globalThis as any).JobRes;
const SubWo = (globalThis as any).SubWo;
const TkMatch = (globalThis as any).TkMatch;
const Talks = (globalThis as any).Talks;
const TcMail = (globalThis as any).TcMail;
const TcReview = (globalThis as any).TcReview;
const MailSig = (globalThis as any).MailSig;
const PinPing = (globalThis as any).PinPing;
// Alpha Operations <-> Microsoft 365 (SharePoint + Outlook) sync.
// Pure logic + a small Graph client. index.ts wires it to Supabase.

export const LABOR_MAP: [string, RegExp][] = [
  ['112', /^112\b/], ['122', /^122\b/], ['132', /^132\b/], ['142', /^142\b/], ['161', /^162\b/], ['172', /^172\b/],
];
// job-cost key -> app Labor tab key
export const APP_KEY: Record<string, string> = { '112': '112', '122': '122', '132': '132', '142': '142c', '161': '161', '172': '172' };
// job-cost material codes (Billing "% from cost" on material pay app lines): 111 Framing, 121 Drywall, 131 Finishing, 141 Misc, 151 Acoustical, 161 Insulation material
export const MAT_MAP: [string, RegExp][] = [
  ['111', /^111\b/], ['121', /^121\b/], ['131', /^131\b/], ['141', /^141\b/], ['151', /^151\b/], ['161', /^161\b/],
];

const num = (v: unknown) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[$,\s]/g, '')); return isFinite(n) ? n : 0; };

/** "08.26.26", "10.16.2026", "11-23-2026" -> "2026-11-23" (or null) */
export function tabDate(name: string): string | null {
  const m = String(name).trim().match(/^(\d{1,2})[.\-\/](\d{1,2})[.\-\/](\d{2}|\d{4})$/);
  if (!m) return null;
  let y = +m[3]; if (y < 100) y += 2000;
  const mo = +m[1], d = +m[2];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Read one dated job-cost tab: Est. Cost / Act. Cost per labor code. */
export function parseCostTab(values: unknown[][], map: [string, RegExp][] = LABOR_MAP): Record<string, { est: number; act: number }> | null {
  let estC = -1, actC = -1;
  for (let r = 0; r < Math.min(values.length, 8) && (estC < 0 || actC < 0); r++) {
    (values[r] || []).forEach((v, c) => { const t = String(v ?? '').trim().toLowerCase(); if (t === 'est. cost') estC = c; if (t === 'act. cost') actC = c; });
  }
  if (estC < 0 || actC < 0) return null;
  const out: Record<string, { est: number; act: number }> = {};
  for (const row of values) {
    const lab = (row || []).map((v) => String(v ?? '').trim()).find((t) => /^\d{3}\b/.test(t));
    if (!lab) continue;
    for (const [k, re] of map) if (re.test(lab) && !out[k]) out[k] = { est: num(row[estC]), act: num(row[actC]) };
  }
  return Object.keys(out).length ? out : null;
}

/** Build the Labor tab data from all dated tabs of a job cost workbook. */
export function buildLabor(sheets: { name: string; values: unknown[][] }[], rate: number, file: string, prev: Record<string, unknown> = {}) {
  const dated = sheets.map((s) => ({ ...s, date: tabDate(s.name) })).filter((s) => s.date).sort((a, b) => (a.date! < b.date! ? -1 : 1));
  const parsed = dated.map((s) => ({ name: s.name, date: s.date!, codes: parseCostTab(s.values) })).filter((s) => s.codes);
  if (!parsed.length) return null;
  const last = parsed[parsed.length - 1];
  const r = rate > 0 ? rate : 30;
  const hours: Record<string, number> = {};
  for (const [k, x] of Object.entries(last.codes!)) if (x.est > 0) hours[APP_KEY[k]] = Math.round((x.est / r) * 100) / 100;
  const history = parsed.map((p) => {
    const used: Record<string, number> = {};
    for (const [k, x] of Object.entries(p.codes!)) used[APP_KEY[k]] = Math.round((x.act / r) * 100) / 100;
    return { date: p.date, used };
  });
  return {
    ...prev,
    hours,
    rate: r,
    hpd: num((prev as any).hpd) || 10,
    cost: { as_of: last.date, file, tab: last.name, history },
    // mat: material Est. / Act. Cost from the newest tab (office only, like codes); null when that tab has no material rows
    cost_dollars: { tab: last.name, codes: last.codes, mat: parseCostTab((dated.find((s) => s.name === last.name) || { values: [] }).values, MAT_MAP), date: last.date },
    source: { ...((prev as any).source || {}), cost_file: file, synced_at: new Date().toISOString() },
  };
}

export function jobNumber(name: string): string { return (String(name).match(/^\s*(\d{3,})/) || [])[1] || ''; }

// ---- MASTER QUOTES tab of the job's bid sheet (Billing "% delivered", office only) ----
// Unit prices the bid used: column A item, then AMOUNT, UOM; the CURRENT AVERAGE price when the tab has it, else the vendor unit price right after UOM (column D).
// Rows above a row with a section word (FRAMING, BOARD / SHEATHING / INSULATION, FINISHING...) take that section. Stops at TOTAL MATERIAL.
export type MqItem = { n: string; u: string; p: number; q: number; sec: string };
export function parseMasterQuotes(values: unknown[][]): MqItem[] | null {
  const S = (v: unknown) => String(v ?? '').trim();
  let uc = -1, ac = -1, sec = '';
  const out: MqItem[] = [];
  for (const row of values || []) {
    const r = (row || []) as unknown[];
    const a = S(r[0]);
    if (/^total\s+material/i.test(a)) break;
    if (uc < 0) { const i = r.findIndex((v) => /^uom$/i.test(S(v))); if (i > 0 && /^amount$/i.test(S(r[i - 1]))) { uc = i; sec = a.toUpperCase(); ac = r.findIndex((v, k) => k > i && /average/i.test(S(v))); } continue; }
    if (!a) continue;
    const q = num(r[uc - 1]), u = S(r[uc]).toUpperCase();
    // the CURRENT AVERAGE price when the tab has that column (the job cost budget is built on it, Ken's Dalling check Dec 9): the cell under or left of
    // the header whose next cell is qty x it (the extension); else the vendor price right after UOM
    let p = num(r[uc + 1]);
    if (ac > 0) for (const c of [ac - 1, ac]) { const v = num(r[c]), x = num(r[c + 1]); if (v > 0 && q > 0 && Math.abs(v * q - x) <= Math.max(1, x * 0.01)) { p = v; break; } }
    if (!S(r[uc - 1]) && !u && !(p > 0)) { if (/[A-Z]/i.test(a) && a.length < 60) sec = a.toUpperCase(); continue; }
    if (p > 0 && u) out.push({ n: a.slice(0, 80), u: u.slice(0, 10), p: Math.round(p * 10000) / 10000, q: Math.round(q * 100) / 100, sec });
  }
  return uc < 0 || !out.length ? null : out;
}
/** "Current Avg Prices" tab of the bid sheet (Material | UOM | Avg Unit Price): the fallback price for an item that isn't on MASTER QUOTES. */
export function parseAvgPrices(values: unknown[][]): MqItem[] | null {
  const S = (v: unknown) => String(v ?? '').trim();
  let mc = -1, uc = -1, pc = -1;
  const out: MqItem[] = [];
  for (const row of values || []) {
    const r = (row || []) as unknown[];
    if (mc < 0) { const lc = r.map((v) => S(v).toLowerCase()); mc = lc.indexOf('material'); uc = lc.indexOf('uom'); pc = lc.findIndex((t) => /^avg/.test(t)); if (mc < 0 || uc < 0 || pc < 0) mc = -1; continue; }
    const n = S(r[mc]), u = S(r[uc]).toUpperCase(), p = num(r[pc]);
    if (n && u && p > 0) out.push({ n: n.slice(0, 80), u: u.slice(0, 10), p: Math.round(p * 10000) / 10000, q: 0, sec: 'AVG' });
  }
  return out.length ? out : null;
}
/** The newest bid sheet in a list of files (not a template, not the "ORIGINAL BID" copy). */
export function pickBidSheet(files: any[]) {
  return files.filter((f) => f.file && /\.xls[xm]$/i.test(f.name) && /bid\s*sheet/i.test(f.name) && !/template|original/i.test(f.name))
    .sort((a, b) => (a.lastModifiedDateTime < b.lastModifiedDateTime ? 1 : -1))[0] || null;
}
/** Read MASTER QUOTES from the job folder's bid sheet (the folder itself, then a BID DOCS / BID folder in it). null = none found. */
export async function readMasterQuotes(g: Graph, folder: string, top?: any[]) {
  const files = top || await g.children(folder);
  let f = pickBidSheet(files);
  if (!f) for (const d of files.filter((x: any) => x.folder && /bid/i.test(x.name))) { f = pickBidSheet(await g.children(folder + '/' + d.name)); if (f) break; }
  if (!f) return null;
  const names = await g.sheets(f.id);
  const tab = names.find((n: string) => /^master\s*quotes?$/i.test(n.trim()));
  if (!tab) return null;
  const items = parseMasterQuotes(await g.used(f.id, tab));
  if (!items) return null;
  const at = names.find((n: string) => /^current\s*avg/i.test(n.trim()));
  let avg: MqItem[] | null = null;
  if (at) try { avg = parseAvgPrices(await g.used(f.id, at)); } catch { /* the fallback prices are optional */ }
  const it = names.find((n: string) => /^interior$/i.test(n.trim()));
  let clg: ClgSplit | null = null;
  if (it) try { clg = parseCeilingSplit(await g.used(f.id, it)); } catch { /* the ceiling split is optional */ }
  return { file: f.name, at: new Date().toISOString(), items, ...(avg ? { avg } : {}), ...(clg ? { clg } : {}) };
}

/** INTERIOR tab's GYP CEILINGS box (Ken, Dec 10): the bid splits its ceiling dollars MAT / FRM / HANG / FINISH (0.40 / 0.29 / 0.16 / 0.15 on the template),
 *  and the CEILINGS row prices gyp ceilings per SF (qty, $/SF, qty x $). Progress / Billing weight a gyp ceiling's framing by $/SF x FRM. null = no box. */
export type ClgSplit = { mat: number; frm: number; hang: number; fin: number; psf: number };
export function parseCeilingSplit(values: unknown[][]): ClgSplit | null {
  const S = (v: unknown) => String(v ?? '').trim().toUpperCase();
  const rows = (values || []).map((r) => (r || []) as unknown[]);
  let out: ClgSplit | null = null;
  for (let i = 0; i < rows.length && !out; i++) {
    const c = rows[i].findIndex((v) => S(v) === 'GYP CEILINGS');
    if (c < 0) continue;
    for (let j = i + 1; j < Math.min(rows.length, i + 4) && !out; j++) {
      const h = rows[j].map(S), at = (k: string) => h.findIndex((x, n) => n >= c - 1 && x === k);
      const cm = at('MAT'), cf = at('FRM'), ch = at('HANG'), cn = at('FINISH');
      if (cf < 0 || ch < 0 || cn < 0) continue;
      const v = rows[j + 1] || [], f = num(v[cf]), hg = num(v[ch]), fi = num(v[cn]), m = cm >= 0 ? num(v[cm]) : 0;
      if (f > 0 && f < 1 && hg >= 0 && hg < 1 && fi >= 0 && fi < 1 && m + f + hg + fi <= 1.01) out = { mat: m, frm: f, hang: hg, fin: fi, psf: 0 };
    }
  }
  if (!out) return null;
  // $/SF of gyp ceilings: the first row named CEILINGS with qty, price and qty x price
  for (const r of rows) {
    const k = r.findIndex((v) => S(v) === 'CEILINGS');
    if (k < 0) continue;
    const ns = r.slice(k + 1).map(num).filter((x) => x > 0);
    for (let n = 0; n + 2 < ns.length; n++) if (Math.abs(ns[n] * ns[n + 1] - ns[n + 2]) <= Math.max(1, ns[n + 2] * 0.01) && ns[n + 1] < 100) { out.psf = ns[n + 1]; break; }
    if (out.psf) break;
  }
  return out;
}
/** "Daily Report – 11/18/2026 – 328 DALLING HANGAR – Humberto Garcia" (+ a file-safe version) */
export function reportTitle(log: { date: string; name?: string }, job: { name: string }) {
  const [y, m, d] = log.date.split('-');
  const jobT = String(job.name).replace(/\s*[-–]\s*/, ' ').replace(/\s+/g, ' ').trim();
  const who = (log.name || 'Foreman').trim();
  const subject = `Daily Report – ${+m}/${+d}/${y} – ${jobT} – ${who}`;
  const file = `Daily Report – ${+m}-${+d}-${y} – ${jobT} – ${who}`.replace(/["*:<>?\/\\|#%]/g, '').slice(0, 180) + '.pdf';
  return { subject, file, jobT, who, dateUS: `${+m}/${+d}/${y}` };
}

export const emailsOf = (s: string) => String(s || '').split(/[,;\s]+/).map((x) => x.trim()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));

// ---------------- Microsoft Graph ----------------
export type GraphCfg = { tenant: string; clientId: string; secret: string; siteHost: string; sitePath: string; fetch?: typeof fetch;
  // signed-in (delegated) connection: the app acts as the office user who tapped Connect Microsoft
  refresh?: { get(): Promise<string | null>; set(rt: string): Promise<void> } };
export const MS_SCOPES = 'offline_access openid profile User.Read Files.ReadWrite.All Sites.ReadWrite.All Mail.Send Mail.Send.Shared Chat.ReadWrite';
// refresh asks for whatever was granted at sign-in, so adding a scope above never breaks an older connection
export const MS_REFRESH_SCOPE = 'https://graph.microsoft.com/.default offline_access';
export class Graph {
  cfg: GraphCfg; tok = ''; exp = 0; driveId = ''; f: typeof fetch;
  constructor(cfg: GraphCfg) { this.cfg = cfg; this.f = cfg.fetch || fetch; }
  async token() {
    if (this.tok && Date.now() < this.exp - 60000) return this.tok;
    if (this.cfg.refresh) {
      const rt = await this.cfg.refresh.get();
      if (!rt) throw new Error('Microsoft is not connected. Office: ☰ → Microsoft connection → Connect.');
      const body = new URLSearchParams({ client_id: this.cfg.clientId, client_secret: this.cfg.secret, grant_type: 'refresh_token', refresh_token: rt, scope: MS_REFRESH_SCOPE });
      const r = await this.f(`https://login.microsoftonline.com/${this.cfg.tenant}/oauth2/v2.0/token`, { method: 'POST', body });
      const j = await r.json();
      if (!r.ok) throw new Error('Microsoft sign-in expired. Office: ☰ → Microsoft connection → Connect again. (' + (j.error_description || j.error || r.status) + ')');
      if (j.refresh_token && j.refresh_token !== rt) await this.cfg.refresh.set(j.refresh_token);
      this.tok = j.access_token; this.exp = Date.now() + (j.expires_in || 3600) * 1000; return this.tok;
    }
    const body = new URLSearchParams({ client_id: this.cfg.clientId, client_secret: this.cfg.secret, grant_type: 'client_credentials', scope: 'https://graph.microsoft.com/.default' });
    const r = await this.f(`https://login.microsoftonline.com/${this.cfg.tenant}/oauth2/v2.0/token`, { method: 'POST', body });
    const j = await r.json(); if (!r.ok) throw new Error('Microsoft sign-in failed: ' + (j.error_description || j.error || r.status));
    this.tok = j.access_token; this.exp = Date.now() + (j.expires_in || 3600) * 1000; return this.tok;
  }
  async req(method: string, path: string, body?: BodyInit | object, headers: Record<string, string> = {}) {
    const url = path.startsWith('http') ? path : 'https://graph.microsoft.com/v1.0' + path;
    const isRaw = body instanceof Uint8Array || body instanceof ArrayBuffer || body instanceof Blob;
    const h: Record<string, string> = { Authorization: 'Bearer ' + (await this.token()), ...headers };
    if (body && !isRaw && typeof body === 'object') h['Content-Type'] = 'application/json';
    const r = await this.f(url, { method, headers: h, body: body == null ? undefined : isRaw ? (body as BodyInit) : JSON.stringify(body) });
    if (r.status === 202 || r.status === 204) return null;
    const t = await r.text(); let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
    if (!r.ok) throw new Error(`Graph ${method} ${path.split('?')[0]} -> ${r.status} ${(j && j.error && j.error.message) || ''}`.trim());
    return j;
  }
  async drive() {
    if (this.driveId) return this.driveId;
    const site = await this.req('GET', `/sites/${this.cfg.siteHost}:/${this.cfg.sitePath}`);
    const d = await this.req('GET', `/sites/${site.id}/drive?$select=id`);
    return (this.driveId = d.id);
  }
  async children(itemPath: string) {
    const dr = await this.drive();
    const base = itemPath ? `/drives/${dr}/root:/${encPath(itemPath)}:/children` : `/drives/${dr}/root/children`;
    let url: string | null = base + '?$select=id,name,folder,file,lastModifiedDateTime&$top=999';
    const out: any[] = [];
    while (url) { const j: any = await this.req('GET', url); out.push(...(j.value || [])); url = j['@odata.nextLink'] || null; }
    return out;
  }
  async put(itemPath: string, bytes: Uint8Array, type = 'application/pdf') {
    const dr = await this.drive();
    return this.req('PUT', `/drives/${dr}/root:/${encPath(itemPath)}:/content`, bytes, { 'Content-Type': type });
  }
  async sheets(itemId: string) {
    const dr = await this.drive();
    const ws: any = await this.req('GET', `/drives/${dr}/items/${itemId}/workbook/worksheets?$select=name`);
    return (ws.value || []).map((w: any) => w.name as string);
  }
  async used(itemId: string, sheet: string) {
    const dr = await this.drive();
    const j: any = await this.req('GET', `/drives/${dr}/items/${itemId}/workbook/worksheets('${encodeURIComponent(sheet.replace(/'/g, "''"))}')/usedRange(valuesOnly=true)?$select=values`);
    return (j.values || []) as unknown[][];
  }
  async download(itemId: string) {
    const dr = await this.drive();
    const r = await this.f(`https://graph.microsoft.com/v1.0/drives/${dr}/items/${itemId}/content`, { headers: { Authorization: 'Bearer ' + (await this.token()) } });
    if (!r.ok) throw new Error('Graph download -> ' + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }
  ws(itemId: string, sheet: string) { return `/drives/${this.driveId}/items/${itemId}/workbook/worksheets('${encodeURIComponent(sheet.replace(/'/g, "''"))}')`; }
  async retry<T>(fn: () => Promise<T>, n = 5): Promise<T> {
    for (let i = 0; ; i++) { try { return await fn(); } catch (e) { const m = String((e as Error).message || e); if (i >= n - 1 || !/-> (409|423|429|500|502|503|504)/.test(m)) throw e; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); } }
  }
  async formulas(itemId: string, sheet: string, address: string) {
    await this.drive();
    const j: any = await this.retry(() => this.req('GET', `${this.ws(itemId, sheet)}/range(address='${address}')?$select=formulas`));
    return (j.formulas || []) as unknown[][];
  }
  async setFormulas(itemId: string, sheet: string, address: string, formulas: unknown[][]) {
    await this.drive();
    return this.retry(() => this.req('PATCH', `${this.ws(itemId, sheet)}/range(address='${address}')`, { formulas }));
  }
  async renameSheet(itemId: string, from: string, to: string) { await this.drive(); return this.req('PATCH', this.ws(itemId, from), { name: to }); }
  async rowsHidden(itemId: string, sheet: string, rows: string, hidden: boolean) { await this.drive(); return this.req('PATCH', `${this.ws(itemId, sheet)}/range(address='${rows}')/format`, { rowHidden: hidden }); }
  /** text: plain text, or { html } for an HTML body. att: one attachment or a list (PDF unless the name says .jpg / .xlsx). */
  async sendMail(from: string, to: string[], subject: string, text: string | { html: string }, att?: { name: string; bytes: Uint8Array } | { name: string; bytes: Uint8Array }[]) {
    const body = typeof text === 'string' ? { contentType: 'Text', content: text } : { contentType: 'HTML', content: text.html };
    const message: any = { subject, body, toRecipients: to.map((a) => ({ emailAddress: { address: a } })) };
    const ctype = (n: string) => /\.jpe?g$/i.test(n) ? 'image/jpeg' : /\.xlsx$/i.test(n) ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf';
    const atts = att ? (Array.isArray(att) ? att : [att]) : [];
    if (atts.length) message.attachments = atts.map((a) => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: a.name, contentType: ctype(a.name), contentBytes: b64(a.bytes) }));
    try { return await this.req('POST', `/users/${encodeURIComponent(from)}/sendMail`, { message, saveToSentItems: true }); }
    catch (e) {
      // signed-in connection without "send as" rights on the shared mailbox: send from the connected user, replies to the shared box
      if (!this.cfg.refresh || !/-> (403|404)/.test(String((e as Error).message))) throw e;
      message.replyTo = [{ emailAddress: { address: from } }];
      return this.req('POST', '/me/sendMail', { message, saveToSentItems: true });
    }
  }
}
export const encPath = (p: string) => p.split('/').filter(Boolean).map(encodeURIComponent).join('/');
export function b64(bytes: Uint8Array) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }

/** Find "328-DALLING HANGAR ELKO" for job "328 - DALLING HANGAR". */
export async function jobFolder(g: Graph, job: { name: string; sp_folder?: string | null }, rootCache: { list?: any[] }) {
  if (job.sp_folder) return job.sp_folder;
  const no = jobNumber(job.name); if (!no) throw new Error('Job name has no job number at the start');
  rootCache.list = rootCache.list || (await g.children(''));
  const hits = rootCache.list.filter((x) => x.folder && new RegExp('^0*' + no + '\\s*-').test(x.name));
  if (!hits.length) throw new Error(`No folder starting with "${no}-" in Shared Documents`);
  return hits[0].name as string;
}

export function pickJobCost(files: any[]) {
  return files.filter((f) => f.file && /\.xlsx$/i.test(f.name) && /job\s*cost/i.test(f.name) && !/break\s*down|itemized|template/i.test(f.name))
    .sort((a, b) => (a.lastModifiedDateTime < b.lastModifiedDateTime ? 1 : -1))[0] ||
    files.filter((f) => f.file && /\.xlsx$/i.test(f.name) && /job\s*cost/i.test(f.name) && !/break\s*down|itemized/i.test(f.name))
      .sort((a, b) => (a.lastModifiedDateTime < b.lastModifiedDateTime ? 1 : -1))[0] || null;
}

export type Db = {
  jobs(ids?: string[]): Promise<any[]>;
  setJob(id: string, patch: Record<string, unknown>): Promise<void>;
  budget(jobId: string): Promise<any>;
  setBudget(jobId: string, labor: Record<string, unknown>): Promise<void>;
  pendingReports(): Promise<any[]>;
  setLog(id: string, patch: Record<string, unknown>): Promise<void>;
  pdf(path: string): Promise<Uint8Array>;
  result?(jobNo: string): Promise<any>;
  setResult?(row: Record<string, unknown>, insert: boolean): Promise<void>;
  pendingTalks?(): Promise<any[]>;
  setTalk?(id: string, patch: Record<string, unknown>): Promise<void>;
};

export async function syncLabor(g: Graph, db: Db, jobIds?: string[]) {
  const jobs = await db.jobs(jobIds); const cache: { list?: any[] } = {}; const results: any[] = [];
  for (const job of jobs) {
    try {
      const folder = await jobFolder(g, job, cache);
      if (folder !== job.sp_folder) await db.setJob(job.id, { sp_folder: folder });
      const kids = await g.children(folder);
      const f = pickJobCost(kids);
      if (!f) { results.push({ job_id: job.id, error: 'No job cost sheet in ' + folder }); continue; }
      const names = (await g.sheets(f.id)).filter((n: string) => tabDate(n));
      if (!names.length) { results.push({ job_id: job.id, error: f.name + ' has no dated tabs yet' }); continue; }
      const sheets = [];
      for (const n of names) sheets.push({ name: n, values: await g.used(f.id, n) });
      const prev = (await db.budget(job.id)) || {};
      const rate = prev.rate_manual ? num(prev.rate) : num(prev.rate) || 30;
      const labor = buildLabor(sheets, rate, f.name, prev);
      if (!labor) { results.push({ job_id: job.id, error: 'Could not read Est./Act. Cost in ' + f.name }); continue; }
      // bid sheet MASTER QUOTES unit prices for Billing "% delivered" (office only, under cost_dollars); a failed read keeps the last good one
      let mq: any = null, mqErr = '';
      try { mq = await readMasterQuotes(g, folder, kids); } catch (e) { mqErr = String((e as Error).message || e); }
      const old = (prev as any).cost_dollars && (prev as any).cost_dollars.mq;
      if (mq || old) (labor.cost_dollars as any).mq = mq || old;
      await db.setBudget(job.id, labor);
      // Jobs > Results (office only): same tabs -> the job's job_results row; a failure here never stops the labor sync
      let resNote = '';
      if (db.result && db.setResult) {
        try {
          const no = JobRes.jobNo(job.name); const ex = no ? await db.result(no) : null;
          const r = JobRes.build(sheets.map((s) => ({ ...s, date: tabDate(s.name) })), job, labor, ex);
          if (r) { await db.setResult(r.row, r.insert); resNote = r.insert ? 'added' : 'updated'; } else resNote = no ? 'kept' : 'no job number';
        } catch (e) { const m = String((e as Error).message || e); resNote = /job_results/.test(m) && /does not exist|schema cache|Could not find/i.test(m) ? 'no table' : 'error: ' + m.slice(0, 200); }
      }
      results.push({ job_id: job.id, ok: true, file: f.name, tab: labor.cost.tab, quotes: mq ? mq.items.length : 0, ...(mqErr ? { quotes_error: mqErr } : {}), ...(resNote ? { results: resNote } : {}) });
    } catch (e) { results.push({ job_id: job.id, error: String((e as Error).message || e) }); }
  }
  return results;
}

export async function fileReports(g: Graph, db: Db, from: string) {
  const logs = await db.pendingReports(); const cache: { list?: any[] } = {}; const jobs = new Map<string, any>(); const results: any[] = [];
  for (const job of await db.jobs([...new Set(logs.map((l) => l.job_id))])) jobs.set(job.id, job);
  for (const log of logs) {
    const job = jobs.get(log.job_id); const tries = num(log.file_tries) + 1;
    try {
      if (!job) throw new Error('Job not found');
      const t = reportTitle(log, job); const bytes = await db.pdf(log.pdf_path); const patch: Record<string, unknown> = { file_error: null, file_tries: tries };
      // filing and the GC email are separate: a job with no SharePoint folder (Dec 8: "Chase Bank - Lehi UT Project", no job number) still emails the GC
      const errs = [];
      if (!log.filed_at) {
        try {
          const folder = await jobFolder(g, job, cache);
          if (folder !== job.sp_folder) { await db.setJob(job.id, { sp_folder: folder }); job.sp_folder = folder; }
          await g.put(`${folder}/Daily Reports/${t.file}`, bytes); patch.filed_at = new Date().toISOString(); await db.setLog(log.id, { filed_at: patch.filed_at });
        } catch (e) { errs.push('Not filed: ' + String((e as Error).message || e)); }
      }
      if (log.send_gc && !log.sent_at) {
        try {
          const to = emailsOf(job.gc_email); if (!to.length) throw new Error('No GC email on the job');
          await g.sendMail(from, to, t.subject, MailSig.withSig(`Attached is the daily report for ${t.jobT}, ${t.dateUS}, submitted by ${t.who} (foreman), Alpha Drywall.`, { name: t.who, role: 'Foreman' }), { name: t.file, bytes });
          patch.sent_at = new Date().toISOString(); await db.setLog(log.id, { sent_at: patch.sent_at });
        } catch (e) { errs.push('Not emailed: ' + String((e as Error).message || e)); }
      }
      if (errs.length) patch.file_error = errs.join(' · ').slice(0, 300);
      await db.setLog(log.id, patch); results.push(errs.length ? { id: log.id, error: patch.file_error, ...patch } : { id: log.id, ok: true, ...patch });
    } catch (e) { const msg = String((e as Error).message || e).slice(0, 300); await db.setLog(log.id, { file_error: msg, file_tries: tries }); results.push({ id: log.id, error: msg }); }
  }
  return results;
}

/** Toolbox talks: file each saved talk's PDF to <job folder>/Safety/Toolbox Talks and email the GC when asked. Names: talks.js. */
export async function fileTalks(g: Graph, db: Db, from: string) {
  if (!db.pendingTalks || !db.setTalk) return [];
  let talks: any[];
  try { talks = await db.pendingTalks(); } catch (e) { const m = String((e as Error).message || e); if (/safety_talks|does not exist|schema cache/i.test(m)) return []; throw e; }
  const cache: { list?: any[] } = {}; const jobs = new Map<string, any>(); const results: any[] = [];
  if (!talks.length) return results;
  for (const job of await db.jobs([...new Set(talks.map((t) => t.job_id))])) jobs.set(job.id, job);
  for (const t of talks) {
    const job = jobs.get(t.job_id); const tries = num(t.file_tries) + 1;
    try {
      if (!job) throw new Error('Job not found');
      const n = Talks.talkNames(t, job); const bytes = await db.pdf(t.pdf_path); const patch: Record<string, unknown> = { file_error: null, file_tries: tries };
      // filing and the GC email are separate (same as daily reports): no job folder still emails the GC
      const errs = [];
      if (!t.filed_at) {
        try {
          const folder = await jobFolder(g, job, cache);
          if (folder !== job.sp_folder) { await db.setJob(job.id, { sp_folder: folder }); job.sp_folder = folder; }
          await g.put(`${folder}/${n.folder}/${n.file}`, bytes); patch.filed_at = new Date().toISOString(); await db.setTalk(t.id, { filed_at: patch.filed_at });
        } catch (e) { errs.push('Not filed: ' + String((e as Error).message || e)); }
      }
      if (t.send_gc && !t.sent_at) {
        try {
          const to = emailsOf(job.gc_email); if (!to.length) throw new Error('No GC email on the job');
          await g.sendMail(from, to, n.subject, MailSig.withSig(n.body, { name: n.who, role: 'Toolbox talk leader' }), { name: n.file, bytes });
          patch.sent_at = new Date().toISOString(); await db.setTalk(t.id, { sent_at: patch.sent_at });
        } catch (e) { errs.push('Not emailed: ' + String((e as Error).message || e)); }
      }
      if (errs.length) patch.file_error = errs.join(' · ').slice(0, 300);
      patch.updated_at = new Date().toISOString();
      await db.setTalk(t.id, patch); results.push(errs.length ? { id: t.id, error: patch.file_error, ...patch } : { id: t.id, ok: true, ...patch });
    } catch (e) { const msg = String((e as Error).message || e).slice(0, 300); await db.setTalk(t.id, { file_error: msg, file_tries: tries }); results.push({ id: t.id, error: msg }); }
  }
  return results;
}

// ---------------- Time cards ----------------
// Two-week pay period, Wednesday to Tuesday, Sundays skipped (12 work days), matching the Excel time cards.
export const TC_DAY_OFFSETS = [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 12, 13];
export const TC_BLOCK = 54; // rows between worker blocks
export type TcLine = { kind?: 'job' | 'vac' | 'off'; job?: string; name?: string; code?: string; hrs?: number | string };
export type TcWorker = { name: string; rate?: number | string; sub?: string; days?: Record<string, TcLine[]> };
const isoAdd = (iso: string, d: number) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
export const excelSerial = (iso: string) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 864e5);
export function tcEnd(start: string) { return isoAdd(start, 13); }
/** Today's date in Utah (the office's day), YYYY-MM-DD. */
export function denverToday(d = new Date()) { return d.toLocaleDateString('en-CA', { timeZone: 'America/Denver' }); }
/** Tab names a period's sheet may have: end date as M.D.YY (also MM.DD.YY and M.D.YYYY). */
export const TC_MASTER_FOLDER = 'Timecards/Humberto';
/** Josh's print-ready time card PDFs (one page per person), read by the office "Print with receipts" button. */
export const TC_PRINT_FOLDER = 'Timecards/Ready to Print Time Cards';
export function tcHours(w: TcWorker) { let t = 0; for (const k of Object.keys(w.days || {})) for (const l of (w.days as any)[k] || []) if (l && l.kind !== 'off') t += num(l.hrs); return t; }
/** The foreman's own time card goes first; added with no hours if he isn't on the crew list. */
export function tcForemanFirst(workers: TcWorker[], foreman: string) {
  const key = (n: unknown) => String(n || '').trim().toLowerCase();
  const fm = key(foreman); if (!fm) return workers;
  const i = workers.findIndex((w) => key(w.name) === fm);
  if (i === 0) return workers;
  if (i > 0) return [workers[i], ...workers.slice(0, i), ...workers.slice(i + 1)];
  return [{ name: String(foreman).trim(), rate: '', days: {} } as TcWorker, ...workers];
}
export function tcSheetNames(start: string) {
  const [y, m, d] = tcEnd(start).split('-');
  return [`${+m}.${+d}.${y.slice(2)}`, `${m}.${d}.${y.slice(2)}`, `${+m}.${+d}.${y}`];
}
/** A foreman's yearly time card book, filled in place: any .xlsm, or an .xlsx with a year but no period date in its name (e.g. "Hugo 2026 Timecards.xlsx"). */
export function tcIsBook(f: any) {
  const n = String((f && f.name) || '');
  if (!f || !f.file || /^~\$|^copy of /i.test(n)) return false;
  if (/\.xlsm$/i.test(n)) return true;
  return /\.xlsx$/i.test(n) && /\b20\d\d\b/.test(n) && !/\d{1,2}\.\d{1,2}\.\d{2,4}(\.\d+)?\.xlsx$/i.test(n) && !/template|blank/i.test(n);
}
export function tcFileName(foreman: string, folder: string, start: string) {
  const e = tcEnd(start); const [y, m, d] = e.split('-');
  const who = (String(foreman || '').trim().split(/\s+/)[0] || folder || 'Foreman').replace(/["*:<>?\/\\|#%]/g, '');
  return `${who} ${y} Timecards ${+m}.${+d}.${y.slice(2)}.xlsx`;
}
const isF = (v: unknown) => typeof v === 'string' && v.startsWith('=');
const hrsOf = (l: TcLine) => num(l.hrs);
/** Hours per (job, code) for the summary rows, in first-seen order. */
export function tcSummary(w: TcWorker) {
  const m = new Map<string, { job: string; code: string; hrs: number }>();
  for (let i = 0; i < 12; i++) for (const l of (w.days && w.days[i]) || []) {
    if (l.kind === 'off' || !(hrsOf(l) > 0)) continue;
    const job = l.kind === 'vac' ? 'Vacation time' : String(l.job || '').trim();
    const code = String(l.code || '').trim();
    const k = job + '|' + code; const e = m.get(k) || { job, code, hrs: 0 }; e.hrs += hrsOf(l); m.set(k, e);
  }
  return [...m.values()];
}
const cellVal = (v: string) => (/^\d+(\.\d+)?$/.test(v) ? Number(v) : v);
/** JOB NAME cell for a filled line: the app's name (plain text, over any formula); no name = keep a formula, else blank. */
export function tcJobNameCell(cur: unknown, name: unknown) { const n = String(name ?? '').trim(); return n ? n : (isF(cur) ? cur : ''); }
/** Receipts (Expenses) turned in this pay period by the card's workers, matched by name: { name key: { name, n, cents } }. */
export type TcRcpt = { name: string; sub?: string; n: number; cents: number; own: number; items: { id?: string; d: string; vendor: string; cents: number; own: boolean; job?: string; code?: string }[] };
/** "juan romero" -> "Juan Romero" for receipt notes (Ken, Dec 10); a word already capitalized (VanSickle) is kept. */
export const tcProperName = (v: string) => String(v || '').trim().replace(/\s+/g, ' ').split(' ').map((w) => w && w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w).join(' ');
export function tcReceipts(workers: any[], exps: any[], start: string) {
  const end = tcEnd(start); const key = (v: unknown) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const out: Record<string, TcRcpt> = {};
  const on = new Map((workers || []).map((w: any) => [key(w && w.name), String((w && w.name) || '').trim()]));
  /* a sub's worker (Works for): his own-money receipts are paid on the sub's work order, not by Alpha payroll (Ken, Dec 10) */
  const subOf = new Map((workers || []).map((w: any) => [key(w && w.name), String((w && w.sub) || '').trim()]));
  for (const e of exps || []) {
    if (!e || e.deleted_at) continue; const d = String(e.date || '').slice(0, 10); if (!d || d < start || d > end) continue;
    const k = key(e.payee_name || e.user_name); if (!k || !on.has(k)) continue;
    const o = out[k] = out[k] || { name: tcProperName(on.get(k) as string), ...(subOf.get(k) ? { sub: subOf.get(k) } : {}), n: 0, cents: 0, own: 0, items: [] }; const c = Math.round(num(e.amount) * 100);
    o.n++; o.cents += c; if (e.paid_with === 'own') o.own += c;
    o.items.push({ ...(e.id ? { id: String(e.id) } : {}), d, vendor: String(e.vendor || '').trim().slice(0, 30), cents: c, own: e.paid_with === 'own', ...(e.job_name || e.cost_code ? { job: String(e.job_name || '').trim().slice(0, 30), code: String(e.cost_code || '').trim().slice(0, 8) } : {}) });
  }
  return out;
}
const tcRcptMoney = (c: number) => '$' + (c / 100).toFixed(2);
const tcRcptWhat = (r: TcRcpt) => r.own > 0 && r.sub ? `${tcRcptMoney(r.own)} own money goes on the ${r.sub} work order` : r.own > 0 ? `reimburse ${tcRcptMoney(r.own)} (paid with own money)` : 'Alpha card, nothing to reimburse';
/** One worker's note for the Excel card, e.g. "Receipts: reimburse $10.70 (paid with own money). 12/7 Maverik $10.70 own; 12/7 Home Depot $61.99 Alpha card. See Expenses." */
/** Short line in col A under TOTAL HOURS (stops before the date in col E); the receipts go one per line in the blank rows below it. */
export const tcReceiptCell = (r: TcRcpt) => r.own > 0 && r.sub ? `Receipts: ${tcRcptMoney(r.own)} on ${r.sub} WO, see below` : r.own > 0 ? `Receipts: reimburse ${tcRcptMoney(r.own)}, see below` : 'Receipts: Alpha card, nothing owed';
export const TC_RCPT_LINES = 3;
export const tcRcptLineRe = /^(\d{1,2}\/\d{1,2} .* – (own money, pay back|own money, on sub WO|Alpha card)|and \d+ more in Expenses)$/;
export function tcReceiptLines(r: TcRcpt, max = TC_RCPT_LINES) {
  const it = (r.items || []).slice().sort((a, b) => a.d.localeCompare(b.d));
  const line = (i: TcRcpt['items'][number]) => `${+i.d.slice(5, 7)}/${+i.d.slice(8, 10)} ${i.vendor || 'receipt'} ${tcRcptMoney(i.cents)}${i.job || i.code ? ` · ${i.job || 'No job'} · ${i.code ? 'code ' + i.code : 'no code'}` : ''} – ${i.own ? (r.sub ? 'own money, on sub WO' : 'own money, pay back') : 'Alpha card'}`;
  if (it.length <= max) return it.map(line);
  return [...it.slice(0, max - 1).map(line), `and ${it.length - max + 1} more in Expenses`];
}
/** Teams: per worker "Receipts – Juan romero: reimburse $72.69", then each receipt with a link to its filed copy. '' when nobody has any. */
export function tcReceiptTeamsHtml(rc: Record<string, TcRcpt>, links: Record<string, string> = {}) {
  const h = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return Object.values(rc || {}).filter((r) => r.n > 0).map((r) => `<p><b>Receipts – ${h(r.name)}: ${h(tcRcptWhat(r))}</b>` +
    tcReceiptLines({ ...r, items: r.items }, 99).map((l, k) => { const it = r.items.slice().sort((a, b) => a.d.localeCompare(b.d))[k]; const u = it && it.id && links[it.id];
      return `<br>• ${h(l)}${u && /^https:\/\//.test(u) ? ` <a href="${h(u)}">receipt</a>` : ''}`; }).join('') + '</p>').join('');
}
export function tcReceiptNote(rc: Record<string, TcRcpt>) {
  const l = Object.values(rc || {}).filter((r) => r.n > 0).map((r) => `${r.name} – ${tcRcptWhat(r)}, ${r.n} receipt${r.n > 1 ? 's' : ''} ${tcRcptMoney(r.cents)}`);
  return l.length ? 'Receipts: ' + l.join('; ') + '. See Expenses.' : '';
}
/**
 * Fill a copy of the foreman's workbook. `grid` is the sheet's formulas from A1 (columns A-F).
 * Returns one patch per worker block: { address, formulas } with existing formulas kept.
 */
/** A card whose hours are typed in column K ("HRS ENTERED") and worked out into E by formulas (Ken's banked-hours card). */
export function tcBankBlock(grid: unknown[][], base: number) {
  const hdr = String(((grid[base] || [])[10]) ?? '').trim().toUpperCase();
  const e = String(((grid[base + 2] || [])[4]) ?? '');
  return hdr === 'HRS ENTERED' || (isF(e) && /\$?K\d/.test(e));
}
/** Initials of a sub's company for the name cell, e.g. 'Alvarez Construction LLC' -> 'A.C' (the office's own (A.C) convention). */
export function tcSubTag(n: unknown) { return String(n || '').replace(/\b(llc|inc|co|corp|company|the)\b\.?/gi, ' ').split(/[^A-Za-z0-9]+/).filter(Boolean).map((x) => x[0].toUpperCase()).join('.'); }
/** EMPLOYEE name cell: the worker's name, plus (initials) when the app says he works for a sub. */
export function tcNameCell(w: TcWorker) { const n = String(w.name || ''); const s = String((w as any).sub || '').trim(); const t = s ? tcSubTag(s) : ''; return t ? `${n} (${t})` : n; }
export function tcPatches(grid: unknown[][], workers: TcWorker[], start: string, rcpt: Record<string, TcRcpt> = {}) {
  const starts: number[] = [];
  for (let r = 0; r < grid.length; r++) if (/^\s*EMPLOYEE/i.test(String((grid[r] || [])[0] ?? ''))) starts.push(r + 1);
  if (!starts.length) throw new Error('No EMPLOYEE blocks found on the time card sheet');
  if (workers.length > starts.length) throw new Error(`The workbook has room for ${starts.length} workers; this card has ${workers.length}`);
  const patches: { address: string; formulas: unknown[][] }[] = [];
  const extra: { address: string; formulas: unknown[][] }[] = [];
  starts.forEach((base, bi) => {
    const w0 = workers[bi]; const rows = 50;
    // the office card with banked hours sends its paid hours (worked out in the app)
    const w = w0 && (w0 as any).paid ? ({ ...w0, days: (w0 as any).paid } as TcWorker) : w0;
    const bank = tcBankBlock(grid, base - 1);
    const g: unknown[][] = [];
    for (let i = 0; i < rows; i++) { const src = grid[base - 1 + i] || []; g.push([0, 1, 2, 3, 4, 5].map((c) => (src[c] ?? ''))); }
    const k: unknown[][] = [];
    if (bank) for (let i = 0; i < 36; i++) { const v = ((grid[base + 1 + i] || [])[10]) ?? ''; k.push([v]); }
    const set = (r: number, c: number, v: unknown) => { g[r - base][c] = v; };
    const setIfPlain = (r: number, c: number, v: unknown) => { if (!isF(g[r - base][c])) g[r - base][c] = v; };
    // JOB NAME (column C): the app's job name, written over a lookup formula. Cards that look the name up in their own Codes tab
    // (=VLOOKUP(B6,Codes!A$2:B$29,...)) showed #N/A for every job missing from that old list (Ken's card, job 328, Dec 8).
    const setName = (r: number, v: unknown) => { const c = tcJobNameCell(g[r - base][2], v); g[r - base][2] = c; };
    const setK = (r: number, v: unknown) => { const i = r - base - 2; if (bank && i >= 0 && i < 36 && !isF(k[i][0])) k[i][0] = v; };
    // banked-hours card: filled like every other card (hours straight into E), its K entry column cleared
    const setE = (r: number, v: unknown) => { if (bank) set(r, 4, v); else setIfPlain(r, 4, v); };
    set(base, 2, w ? tcNameCell(w) : '');
    for (let d = 0; d < 12; d++) {
      const dr = base + 2 + 3 * d;
      if (w || bi === 0) setIfPlain(dr, 0, excelSerial(isoAdd(start, TC_DAY_OFFSETS[d])));
      const lines = (w && w.days && w.days[d]) || [];
      const order = [dr + 1, dr + 2, dr];
      order.forEach((r, k) => {
        const l = lines[k];
        for (const c of [1, 2, 3]) setIfPlain(r, c, '');
        setE(r, '');
        setK(r, '');
        if (!l) return;
        if (l.kind === 'off') { setIfPlain(r, 3, 'Off'); return; }
        if (l.kind === 'vac') { setName(r, 'Vacation day'); if (l.code) setIfPlain(r, 3, cellVal(String(l.code))); }
        else { setIfPlain(r, 1, cellVal(String(l.job || ''))); setName(r, l.name); setIfPlain(r, 3, cellVal(String(l.code || ''))); }
        if (hrsOf(l) > 0) setE(r, hrsOf(l));
      });
    }
    const sum = w ? tcSummary(w) : [];
    if (sum.length > 8) throw new Error(`${w!.name}: more than 8 job/code combinations in one period`);
    for (let kk = 0; kk < 8; kk++) {
      const r = base + 39 + kk; const s = sum[kk];
      // summary cells that are formulas (a card that totals itself) are left alone
      setIfPlain(r, 0, s ? cellVal(s.job) : ''); setIfPlain(r, 1, s ? cellVal(s.code) : ''); setIfPlain(r, 2, s ? Math.round(s.hrs * 100) / 100 : '');
      if (!(bank && !(w && num(w.rate) > 0))) setIfPlain(r, 3, s && w && num(w.rate) > 0 ? num(w.rate) : '');
    }
    // receipts note on the row under TOTAL HOURS FOR WEEKENDING (column A, only when blank or our own old note, which is cleared when none)
    const cur = String(g[49][0] ?? '').trim();
    if (/^\s*TOTAL HOURS/i.test(String(g[48][0] ?? '')) && (!cur || /^Receipts\b/i.test(cur))) {
      const r = w ? rcpt[String(w0!.name || '').trim().toLowerCase().replace(/\s+/g, ' ')] : null;
      g[49][0] = r && r.n > 0 ? tcReceiptCell(r) : '';
      // the receipts themselves, one per blank row under the note (rows 51-53 of the block, before the next EMPLOYEE row)
      const below = [0, 1, 2].map((j) => String((grid[base - 1 + 50 + j] || [])[0] ?? '').trim());
      const want = r && r.n > 0 ? tcReceiptLines(r) : [];
      if (below.every((v) => !v || tcRcptLineRe.test(v)) && (want.length || below.some((v) => v)) && !/^\s*EMPLOYEE/i.test(String((grid[base - 1 + 52] || [])[0] ?? ''))) {
        extra.push({ address: `A${base + 50}:A${base + 52}`, formulas: [0, 1, 2].map((j) => [want[j] ?? '']) });
      }
    }
    patches.push({ address: `A${base}:F${base + rows - 1}`, formulas: g });
    if (bank) extra.push({ address: `K${base + 2}:K${base + 37}`, formulas: k });
    const br = w0 && (w0 as any).bankRes;
    if (bank && br) extra.push({ address: `L${base + 38}:L${base + 41}`, formulas: [[num(br.toBank)], [num(br.start)], [num(br.end)], [num(br.fromBank)]] });
  });
  return [...patches, ...extra];
}
/** Post the office card's PDF in a 1:1 Teams chat (file goes to the signed-in user's OneDrive, shared with the other person). */
export async function sendTimecardPdfs(g: Graph, db: { teamsPending(): Promise<any[]>; setTimecard(id: string, p: Record<string, unknown>): Promise<void>; pdf(path: string): Promise<Uint8Array>; receipts?(start: string, end: string): Promise<any[]>; rcptLinks?(ids: string[]): Promise<any[]> }) {
  const out: any[] = [];
  for (const c of await db.teamsPending()) {
    const tries = num(c.teams_tries) + 1;
    try {
      const to = String(c.teams_to || '').trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) throw new Error('Teams address looks wrong: ' + to);
      const end = tcEnd(c.period_start); const [y, m, d] = end.split('-'); const [ys, ms, ds] = String(c.period_start).split('-');
      const who = String(c.foreman || 'Time card').trim();
      // named by the period's end date, like the PDFs already in the folder (12.8.26.pdf)
      const name = `${+m}.${+d}.${y.slice(2)}.pdf`;
      const bytes = await db.pdf(c.pdf_path);
      if (c.folder) await g.put(`Timecards/${String(c.folder).trim()}/${name}`, bytes);
      const item: any = await g.req('PUT', `/me/drive/root:/Microsoft Teams Chat Files/${encodeURIComponent(name)}:/content`, bytes, { 'Content-Type': 'application/pdf' });
      await g.req('POST', `/me/drive/items/${item.id}/invite`, { recipients: [{ email: to }], roles: ['read'], requireSignIn: true, sendInvitation: false });
      const me: any = await g.req('GET', '/me?$select=id');
      const bind = (u: string) => ({ '@odata.type': '#microsoft.graph.aadUserConversationMember', roles: ['owner'], 'user@odata.bind': `https://graph.microsoft.com/v1.0/users('${u}')` });
      const chat: any = await g.req('POST', '/chats', { chatType: 'oneOnOne', members: [bind(me.id), bind(to)] });
      const att = (String(item.eTag || '').match(/\{([0-9a-f-]{36})\}/i) || [])[1] || crypto.randomUUID();
      const w0 = (c.workers || [])[0] || {}; const br = w0.bankRes || {};
      const text = `${who} time card ${+ms}/${+ds} – ${+m}/${+d}/${y}${br.paid != null ? `: ${br.paid} hrs` : ''}`;
      // each worker's receipts for the period, one line each, with a link to the filed copy in SharePoint
      const rc = db.receipts ? tcReceipts(c.workers || [], await db.receipts(c.period_start, end), c.period_start) : {};
      const ids = Object.values(rc).flatMap((r) => r.items.map((i) => i.id || '')).filter(Boolean);
      const links: Record<string, string> = {}; if (ids.length && db.rcptLinks) for (const f of (await db.rcptLinks(ids)) || []) if (f && f.file_url) links[f.expense_id] = f.file_url;
      const rn = tcReceiptTeamsHtml(rc, links);
      await g.req('POST', `/chats/${chat.id}/messages`, { body: { contentType: 'html', content: `<p>${text.replace(/[<>&]/g, '')}</p>${rn}<attachment id="${att}"></attachment>` }, attachments: [{ id: att, contentType: 'reference', contentUrl: item.webUrl, name }] });
      const p = { teams_sent_at: new Date().toISOString(), teams_error: null, teams_tries: tries }; await db.setTimecard(c.id, p); out.push({ id: c.id, ok: true, to });
    } catch (e) { const msg = String((e as Error).message || e).slice(0, 300); await db.setTimecard(c.id, { teams_tries: tries, teams_error: /403|Forbidden|scope|consent|Authorization/i.test(msg) ? 'Teams needs one more Microsoft permission. Office: ☰ → Microsoft connection → Connect again. (' + msg + ')' : msg }); out.push({ id: c.id, error: msg }); }
  }
  return out;
}
/** The 1:1 Teams chat between the connected Microsoft account and `to` (same chat the time card PDF goes to). */
async function teamsChat(g: Graph, to: string) {
  const me: any = await g.req('GET', '/me?$select=id');
  const bind = (u: string) => ({ '@odata.type': '#microsoft.graph.aadUserConversationMember', roles: ['owner'], 'user@odata.bind': `https://graph.microsoft.com/v1.0/users('${u}')` });
  return (await g.req('POST', '/chats', { chatType: 'oneOnOne', members: [bind(me.id), bind(to)] })) as any;
}
/** Teams note to the office for new Issue / Question / Extra work pins on Plans sheets. Rules and wording: pinping.js. */
export type PinDb = {
  settings(): Promise<any>; pins(since: string): Promise<any[]>; claim(id: string, at: string): Promise<boolean>; setPin(id: string, p: Record<string, unknown>): Promise<void>;
  job(id: string): Promise<{ name?: string; pm?: string } | null>; pmEmail(pm: string): Promise<string>; sheet(id: string): Promise<string>; who(jobId: string, userId: string): Promise<string>;
};
export async function pingPins(g: Graph, db: PinDb, now: string) {
  const set = PinPing.settings(await db.settings()); const out: any[] = [];
  if (set.off) return out;
  const nowMs = Date.parse(now), since = new Date(nowMs - PinPing.DAYS * 864e5).toISOString();
  const L = ((await db.pins(since)) || []).filter((p: any) => PinPing.due(p, nowMs)).slice(0, 20);
  if (!L.length) return out;
  const me: any = await g.req('GET', '/me?$select=mail,userPrincipalName'); const meMail = String((me && (me.mail || me.userPrincipalName)) || '');
  for (const p of L) {
    if (!(await db.claim(p.id, now))) continue; // another run took it
    try {
      const j = (await db.job(p.job_id)) || {}; const pm = j.pm ? await db.pmEmail(j.pm).catch(() => '') : '';
      const rt = PinPing.route(pm, set, meMail), to: string[] = rt.teams;
      const info = { job: j.name || '', sheet: await db.sheet(p.sheet_id).catch(() => ''), from: await db.who(p.job_id, p.created_by).catch(() => '') };
      const msg = PinPing.html(p, info);
      const ok: string[] = [], err: string[] = [];
      // the connected login itself (Teams can't chat with yourself): an email to itself instead
      for (const t of rt.mail) {
        try { await g.sendMail(t, [t], PinPing.subject(p, info), { html: msg }); ok.push('email ' + t); }
        catch (e) { err.push('email ' + t + ': ' + String((e as Error).message || e).slice(0, 160)); }
      }
      for (const t of to) {
        try { const chat = await teamsChat(g, t); await g.req('POST', `/chats/${chat.id}/messages`, { body: { contentType: 'html', content: msg } }); ok.push(t); }
        catch (e) { const m = String((e as Error).message || e); err.push(t + ': ' + (/403|Forbidden|scope|consent|Authorization/i.test(m) ? 'Teams needs one more Microsoft permission. Office: ☰ → Microsoft connection → Connect again.' : m.slice(0, 160))); }
      }
      await db.setPin(p.id, ok.length ? { teams_to: ok.join(', '), teams_err: null } : { teams_to: null, teams_err: (err.join('; ') || (to.length || rt.mail.length ? 'Not sent' : 'Nobody to send it to (no PM and no fallback address)')).slice(0, 300) });
      out.push({ id: p.id, ok, err });
    } catch (e) { await db.setPin(p.id, { teams_err: String((e as Error).message || e).slice(0, 300) }).catch(() => {}); out.push({ id: p.id, error: String((e as Error).message || e) }); }
  }
  return out;
}
export type RcptDb = {
  settings(): Promise<{ teams_to?: string; since?: string } | null>;
  receipts(): Promise<any[]>; filing(ids: string[]): Promise<any[]>; setFiling(id: string, p: Record<string, unknown>): Promise<void>; photo(path: string): Promise<Uint8Array>;
};
/** Receipts: copy each photo to OFFICE FOLDERS/Receipts/<year> and post a note (with the photo) to the office in Teams. Rules: receipts.js. */
/** mail: the Alpha Time Cards mailbox settings (TcMail.mailSet), or null = no receipt emails. */
export async function fileReceipts(g: Graph, db: RcptDb, now = new Date().toISOString(), mail: { to: string; from: string; since: string } | null = null) {
  const set = (await db.settings()) || {};
  const to = String(set.teams_to === undefined ? 'office@alpha-drywall.com' : set.teams_to || '').trim(), since = set.since ? String(set.since) : '';
  const rows = await db.receipts(); if (!rows.length) return [];
  const F: Record<string, any> = {}; (await db.filing(rows.map((r) => r.id))).forEach((f) => { F[f.expense_id] = f; });
  const out: any[] = []; let chat: any = null; const dr = await g.drive();
  for (const r of rows) {
    const f = F[r.id] || { expense_id: r.id }; const res: any = { id: r.id };
    let todo = Rcpt.rcptTodo(r, f, { to, since });
    if (!todo.file && !todo.teams && !(mail && TcMail.rcptTodo(r, f, mail))) continue;
    let bytes: Uint8Array | null = null;
    if (todo.file) {
      const tries = Rcpt.rcptTries(r, f, 'file') + 1;
      try {
        bytes = await db.photo(r.receipt_path);
        // the filed copy is a PDF: the info strip (date, store, amount, person, job, cost code, card / reimburse, note) over the photo; a photo that isn't a readable JPEG is filed as is
        const pdf: Uint8Array | null = Rcpt.rcptPdf(r, bytes), up = pdf || bytes, ctype = pdf ? 'application/pdf' : 'image/jpeg';
        const folder = Rcpt.rcptFolder(r), name = Rcpt.rcptFileName(r, pdf ? 'pdf' : 'jpg');
        let item: any = null;
        if (f.file_item && f.file_folder === folder) {
          try {
            item = await g.req('PUT', `/drives/${dr}/items/${f.file_item}/content`, up, { 'Content-Type': ctype });
            if (item && item.name !== name) item = await g.req('PATCH', `/drives/${dr}/items/${f.file_item}?@microsoft.graph.conflictBehavior=rename`, { name });
          } catch (e) { if (!/-> 404/.test(String((e as Error).message))) throw e; item = null; }
        }
        if (!item) item = await g.req('PUT', `/drives/${dr}/root:/${encPath(folder + '/' + name)}:/content?@microsoft.graph.conflictBehavior=rename`, up, { 'Content-Type': ctype });
        Object.assign(f, { filed_at: now, filed_ver: r.updated_at, file_item: item.id, file_folder: folder, file_name: item.name, file_url: item.webUrl, file_error: null, file_tries: 0 });
        await db.setFiling(r.id, f); res.filed = folder + '/' + item.name;
      } catch (e) { const msg = String((e as Error).message || e).slice(0, 300); f.file_tries = tries; f.file_error = msg; await db.setFiling(r.id, f); res.error = msg; out.push(res); continue; }
      todo = Rcpt.rcptTodo(r, f, { to, since });
    }
    if (todo.teams) {
      const tries = Rcpt.rcptTries(r, f, 'teams') + 1;
      try {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) throw new Error('Teams address looks wrong: ' + to);
        if (!chat) chat = await teamsChat(g, to);
        if (!bytes && r.receipt_path && todo.teams !== 'deleted') { try { bytes = await db.photo(r.receipt_path); } catch { bytes = null; } }
        const img = bytes && bytes.length < 3_500_000 ? '1' : null;
        const content = Rcpt.rcptTeamsHtml(r, { kind: todo.teams, fileUrl: f.file_url, fileName: f.file_name, imgRef: img });
        const msg: any = { body: { contentType: 'html', content } };
        if (img) msg.hostedContents = [{ '@microsoft.graph.temporaryId': img, contentBytes: b64(bytes!), contentType: 'image/jpeg' }];
        await g.req('POST', `/chats/${chat.id}/messages`, msg);
        const p: any = { teams_to: to, teams_error: null, teams_tries: 0 };
        if (todo.teams === 'deleted') p.teams_deleted_at = now; else { p.teams_sent_at = f.teams_sent_at || now; p.teams_ver = r.updated_at; }
        Object.assign(f, p); await db.setFiling(r.id, f); res.teams = todo.teams;
      } catch (e) {
        const msg = String((e as Error).message || e).slice(0, 300);
        Object.assign(f, { teams_tries: tries, teams_error: /403|Forbidden|scope|consent|Authorization/i.test(msg) ? 'Teams needs one more Microsoft permission. Office: ☰ → Microsoft connection → Connect again. (' + msg + ')' : msg });
        await db.setFiling(r.id, f); res.error = msg;
      }
    }
    // the Alpha Time Cards mailbox: one email per receipt (and one "Updated" after an edit), with the filed copy attached
    const mk = mail ? TcMail.rcptTodo(r, f, mail) : null;
    if (mail && mk) {
      const tries = (f.mail_tried_ver && String(r.updated_at) > String(f.mail_tried_ver) ? 0 : Number(f.mail_tries) || 0) + 1;
      try {
        if (!bytes && r.receipt_path) bytes = await db.photo(r.receipt_path);
        const pdf: Uint8Array | null = bytes ? Rcpt.rcptPdf(r, bytes) : null;
        const att = bytes ? [{ name: Rcpt.rcptFileName(r, pdf ? 'pdf' : 'jpg'), bytes: pdf || bytes }] : undefined;
        const html = Rcpt.rcptTeamsHtml(r, { kind: mk, fileUrl: f.file_url, fileName: f.file_name }) + '<p style="color:#777;font-size:12px">Sent by Alpha Operations.</p>';
        await g.sendMail(mail.from, [mail.to], TcMail.rcptSubject(r, mk), { html }, att);
        Object.assign(f, { mail_sent_at: f.mail_sent_at || now, mail_ver: r.updated_at, mail_error: null, mail_tries: 0, mail_tried_ver: r.updated_at });
        await db.setFiling(r.id, f); res.mail = mk;
      } catch (e) {
        const msg = String((e as Error).message || e).slice(0, 300);
        Object.assign(f, { mail_tries: tries, mail_error: msg, mail_tried_ver: r.updated_at }); await db.setFiling(r.id, f); res.error = res.error || msg;
      }
    }
    out.push(res);
  }
  return out;
}

/** Each submitted time card to the Alpha Time Cards mailbox: hours per worker, receipts, a link to the filed Excel (and the card's PDF when it has one). Rules: tcmail.js. */
export async function mailTimecards(g: Graph, db: { mailPending(): Promise<any[]>; setTimecard(id: string, p: Record<string, unknown>): Promise<void>; pdf(path: string): Promise<Uint8Array>; receipts?(start: string, end: string): Promise<any[]>; rcptLinks?(ids: string[]): Promise<any[]>; fileUrl?(name: string): Promise<string> }, mail: { to: string; from: string; since: string } | null, now = new Date().toISOString()) {
  const out: any[] = []; if (!mail) return out;
  for (const c of await db.mailPending()) {
    const kind = TcMail.cardTodo(c, mail); if (!kind) continue;
    const tries = (c.mail_tried_at && String(c.submitted_at) > String(c.mail_tried_at) ? 0 : Number(c.mail_tries) || 0) + 1;
    try {
      const end = tcEnd(c.period_start);
      const rc = db.receipts ? tcReceipts(c.workers || [], await db.receipts(c.period_start, end), c.period_start) : {};
      const ids = Object.values(rc).flatMap((r) => r.items.map((i) => i.id || '')).filter(Boolean);
      const links: Record<string, string> = {}; if (ids.length && db.rcptLinks) for (const f of (await db.rcptLinks(ids)) || []) if (f && f.file_url) links[f.expense_id] = f.file_url;
      let fileUrl = ''; if (c.file_name && db.fileUrl) { try { fileUrl = await db.fileUrl(c.file_name); } catch { fileUrl = ''; } }
      const when = new Date(c.submitted_at); const submittedText = isNaN(+when) ? '' : when.toLocaleString('en-US', { timeZone: 'America/Denver', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      const html = TcMail.cardHtml(c, { kind, receipts: rc, links, fileName: c.file_name || (c.folder ? 'Timecards/' + c.folder : ''), fileUrl, submittedText });
      const att = c.pdf_path ? [{ name: TcMail.cardSubject(c, 'new').replace(/^Time card – /, '').replace(/[\/:*?"<>|#%]/g, '-') + '.pdf', bytes: await db.pdf(c.pdf_path) }] : undefined;
      await g.sendMail(mail.from, [mail.to], TcMail.cardSubject(c, kind), { html }, att);
      await db.setTimecard(c.id, { mail_sent_at: now, mail_error: null, mail_tries: 0, mail_tried_at: now }); out.push({ id: c.id, ok: true, mail: kind });
    } catch (e) { const msg = String((e as Error).message || e).slice(0, 300); await db.setTimecard(c.id, { mail_error: msg, mail_tries: tries, mail_tried_at: now }); out.push({ id: c.id, error: msg }); }
  }
  return out;
}
/** Final review of a pay period's time cards before they go to Shayla (Alpha Office). Rules and wording: tcreview.js.
    kind 'auto' (every server run): one "all in" or one "still missing" post to the reviewers per period.
    kind 'ask' (office pressed Ask for final review): post to the reviewers now. kind 'send' (Send all to Shayla): one post to Alpha Office. */
export type TcRevDb = {
  settings(): Promise<any>; saveP(fn: (p: Record<string, any>) => void): Promise<void>; fms(): Promise<any[]>; missSet(): Promise<any>;
  cards(from: string, to: string): Promise<any[]>; receipts?(start: string, end: string): Promise<any[]>; rcptLinks?(ids: string[]): Promise<any[]>; fileUrl?(name: string): Promise<string>;
};
export async function reviewTimecards(g: Graph, db: TcRevDb, today: string, now: string, opt: { kind?: 'auto' | 'ask' | 'send'; per?: string; by?: string } = {}) {
  const kind = opt.kind || 'auto', set = TcReview.settings(await db.settings());
  const pers: string[] = opt.per ? [opt.per] : TcReview.periodsToCheck(today);
  const out: any[] = [];
  if (kind !== 'send' && !set.reviewers.length) return out;
  if (kind === 'send' && !set.to) throw new Error('No Alpha Office address set for time cards');
  const fms = kind === 'send' ? [] : await db.fms().catch(() => []), ms = kind === 'send' ? {} : await db.missSet().catch(() => ({}));
  const cards = await db.cards(isoAdd(pers[0], -42), pers[pers.length - 1]);
  let meMail = ''; const post = async (to: string[], html: string) => {
    if (!meMail) { const me: any = await g.req('GET', '/me?$select=mail,userPrincipalName'); meMail = String((me && (me.mail || me.userPrincipalName)) || ''); }
    const ok: string[] = [], err: string[] = [];
    for (const t of TcReview.sendList(to, meMail)) {
      try { const chat = await teamsChat(g, t); await g.req('POST', `/chats/${chat.id}/messages`, { body: { contentType: 'html', content: html } }); ok.push(t); }
      catch (e) { const m = String((e as Error).message || e); err.push(t + ': ' + (/403|Forbidden|scope|consent|Authorization/i.test(m) ? 'Teams needs one more Microsoft permission. Office: ☰ → Microsoft connection → Connect again.' : m.slice(0, 200))); }
    }
    return { ok, err };
  };
  for (const per of pers) {
    const st = set.p[per] || {};
    if (kind === 'send') {
      const L = cards.filter((c: any) => c.status === 'submitted' && c.period_start === per);
      if (!L.length) { out.push({ per, error: 'No submitted time cards for this pay period yet.' }); continue; }
      const end = tcEnd(per);
      const exps = db.receipts ? await db.receipts(per, end) : [];
      const blocks = new Map<string, string>();
      for (const c of L) {
        const rc = tcReceipts(c.workers || [], exps, per);
        const ids = Object.values(rc).flatMap((r) => r.items.map((i) => i.id || '')).filter(Boolean);
        const links: Record<string, string> = {}; if (ids.length && db.rcptLinks) for (const f of (await db.rcptLinks(ids)) || []) if (f && f.file_url) links[f.expense_id] = f.file_url;
        let fileUrl = ''; if (c.file_name && db.fileUrl) { try { fileUrl = await db.fileUrl(c.file_name); } catch { fileUrl = ''; } }
        blocks.set(c.id, TcMail.cardTeamsHtml(c, { receipts: rc, links, fileName: c.file_name || (c.folder ? 'Timecards/' + c.folder : ''), fileUrl }));
      }
      const r = await post([set.to], TcReview.officeHtml(per, L, (c: any) => blocks.get(c.id) || '', opt.by));
      if (r.ok.length) await db.saveP((p) => { p[per] = { ...(p[per] || {}), sent_at: now, sent_by: opt.by || '', sent_n: L.length }; });
      out.push({ per, kind, n: L.length, ...r });
      continue;
    }
    const R = TcReview.rows(per, fms, cards, ms);
    const k = kind === 'ask' ? 'ask' : TcReview.todo(per, R, st, today);
    if (!k) continue;
    const field = k === 'allin' ? 'allin_at' : k === 'missing' ? 'missing_at' : 'review_at';
    // claim it first so two runs at once don't both post; given back if nobody got it
    await db.saveP((p) => { p[per] = { ...(p[per] || {}), [field]: now, ...(k === 'ask' ? { review_by: opt.by || '' } : {}) }; });
    const r = await post(set.reviewers, TcReview.reviewHtml(k, per, R, k === 'ask' ? opt.by : ''));
    if (!r.ok.length && k !== 'ask') await db.saveP((p) => { if (p[per]) delete p[per][field]; });
    out.push({ per, kind: k, ...r });
  }
  return out;
}
export type TcDb = { pendingTimecards(): Promise<any[]>; setTimecard(id: string, patch: Record<string, unknown>): Promise<void>; receipts?(start: string, end: string): Promise<any[]> };
export async function fileTimecards(g: Graph, db: TcDb, opt: { folder?: string; dryRun?: boolean } = {}) {
  const cards = await db.pendingTimecards(); const results: any[] = [];
  for (const card of cards) {
    const tries = num(card.file_tries) + 1;
    try {
      const folder = 'Timecards/' + String(opt.folder || card.folder || '').trim().replace(/^\/+|\/+$/g, '');
      if (!String(card.folder || '').trim()) throw new Error('No time card folder set for ' + (card.foreman || 'this foreman'));
      const name = tcFileName(card.foreman, card.folder, card.period_start);
      const workers = tcForemanFirst(card.workers || [], card.foreman);
      const isX = (f: any) => f.file && /\.xlsx$/i.test(f.name) && !/^~\$/.test(f.name);
      const all = await g.children(folder);
      const files = all.filter(isX);
      // this period's file already there: update it in place (Excel just refreshes; nothing else in it is touched)
      let item: any = files.find((f) => f.name === name) || null;
      // a yearly workbook (one tab per period: any .xlsm, or an .xlsx like "Hugo 2026 Timecards.xlsx" with no period date in its name) is filled in place, never copied
      if (!item) {
        const xm = all.filter(tcIsBook).sort((a: any, b: any) => (a.lastModifiedDateTime < b.lastModifiedDateTime ? 1 : -1))[0];
        const newestX = files.filter((f) => !/^copy of /i.test(f.name) && !tcIsBook(f)).sort((a, b) => (a.lastModifiedDateTime < b.lastModifiedDateTime ? 1 : -1))[0];
        if (xm && (!newestX || xm.lastModifiedDateTime > newestX.lastModifiedDateTime)) item = xm;
      }
      const fresh = !item; let tmplName = item ? item.name : name;
      if (!item) {
        let tmpl = files.filter((f) => !/^copy of /i.test(f.name) && !tcIsBook(f)).sort((a, b) => (a.lastModifiedDateTime < b.lastModifiedDateTime ? 1 : -1))[0] || files[0];
        if (!tmpl) tmpl = (await g.children('Timecards')).filter(isX).find((f) => /template|blank/i.test(f.name));
        // new foreman with an empty folder: start from the newest card in the master folder (names and hours are all cleared below)
        if (!tmpl) tmpl = (await g.children(TC_MASTER_FOLDER).catch(() => [])).filter(isX).filter((f: any) => !/^copy of /i.test(f.name)).sort((a: any, b: any) => (a.lastModifiedDateTime < b.lastModifiedDateTime ? 1 : -1))[0];
        if (!tmpl) throw new Error('No Excel time card in ' + folder + ' to copy');
        tmplName = tmpl.name;
        item = await g.put(`${folder}/${name}`, await g.download(tmpl.id), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      }
      const sheets = await g.retry(() => g.sheets(item.id));
      let sheet = '', grid: unknown[][] = [];
      // workbooks with one tab per pay period (named by the period's end date, e.g. 11.24.26): use this period's tab
      const want = tcSheetNames(card.period_start);
      const dated = sheets.filter((n: string) => /^\s*\d{1,2}\.\d{1,2}\.\d{2,4}\s*$/.test(n));
      const hit = sheets.find((n: string) => want.includes(n.trim()));
      if (hit) { sheet = hit; grid = await g.formulas(item.id, hit, 'A1:K2100'); }
      else if (dated.length === 1 && fresh) { await g.retry(() => g.renameSheet(item.id, dated[0], want[0])); sheet = want[0]; grid = await g.formulas(item.id, sheet, 'A1:K2100'); }
      else if (dated.length > 1) throw new Error(`${tmplName} has no tab for this pay period (${want[0]}). Add the tab in Excel, then submit again.`);
      for (const s of sheet ? [] : sheets.filter((n: string) => !/^codes$/i.test(n))) {
        const f = await g.formulas(item.id, s, 'A1:K2100');
        if (f.some((row) => /^\s*EMPLOYEE/i.test(String((row || [])[0] ?? '')))) { sheet = s; grid = f; break; }
      }
      if (!sheet) throw new Error(tmplName + ' has no time card sheet (EMPLOYEE blocks)');
      const rc = db.receipts ? tcReceipts(workers, await db.receipts(card.period_start, tcEnd(card.period_start)), card.period_start) : {};
      const patches = tcPatches(grid, workers, card.period_start, rc);
      // the foreman's own card is first; with no hours it shows one "see below" line and the rest of his card is hidden
      const b0 = +patches[0].address.match(/^A(\d+)/)![1];
      const blocks = patches.filter((p) => /^A\d+:F\d+$/.test(p.address));
      const end0 = blocks[1] ? +blocks[1].address.match(/^A(\d+)/)![1] - 1 : b0 + 53;
      // a banked-hours card he fills in himself (no hours on his app card) is left exactly as it is
      const own0 = !(tcBankBlock(grid, b0 - 1) && (!workers.length || tcHours(workers[0]) === 0));
      const skip = (p: { address: string }) => !own0 && (p.address === patches[0].address || p.address === `K${b0 + 2}:K${b0 + 37}`);
      for (const p of patches) if (!skip(p)) await g.setFormulas(item.id, sheet, p.address, p.formulas);
      // receipts notes: give the cell its own look (Ken's card hid the text with the template's format: Dec 8)
      for (const p of blocks) if (!skip(p) && /^Receipts\b/.test(String((p.formulas[49] || [])[0] ?? ''))) {
        const cell = `A${+p.address.match(/^A(\d+)/)![1] + 49}`;
        await g.retry(() => g.req('PATCH', `${g.ws(item.id, sheet)}/range(address='${cell}')`, { numberFormat: [['General']] }));
        await g.retry(() => g.req('PATCH', `${g.ws(item.id, sheet)}/range(address='${cell}')/format`, { horizontalAlignment: 'Left', wrapText: false }));
        await g.retry(() => g.req('PATCH', `${g.ws(item.id, sheet)}/range(address='${cell}')/format/font`, { color: '#C00000', bold: true }));
      }
      for (const p of patches) if (/^A\d+:A\d+$/.test(p.address) && !skip(p) && p.formulas.some((r) => r[0])) {
        await g.retry(() => g.req('PATCH', `${g.ws(item.id, sheet)}/range(address='${p.address}')`, { numberFormat: [['General'], ['General'], ['General']] }));
        await g.retry(() => g.req('PATCH', `${g.ws(item.id, sheet)}/range(address='${p.address}')/format`, { horizontalAlignment: 'Left', wrapText: false }));
        await g.retry(() => g.req('PATCH', `${g.ws(item.id, sheet)}/range(address='${p.address}')/format/font`, { color: '#C00000', bold: false }));
      }
      if (own0) {
      const note = `D${b0 + 2}`;
      await g.retry(() => g.rowsHidden(item.id, sheet, `A${b0}:A${end0}`, false));
      // put the note cell back to the card's normal look (copied from the cell below it)
      const plain: any = await g.retry(() => g.req('GET', `${g.ws(item.id, sheet)}/range(address='D${b0 + 3}')/format/font`));
      for (const c of [note, `C${b0 + 2}`]) await g.retry(() => g.req('PATCH', `${g.ws(item.id, sheet)}/range(address='${c}')/format/font`, { bold: !!plain.bold, color: plain.color || '#000000', size: plain.size || 11, italic: !!plain.italic }));
      if (workers.length && tcHours(workers[0]) === 0) {
        await g.setFormulas(item.id, sheet, `${note}:${note}`, [['SEE BELOW']]);
        await g.retry(() => g.req('PATCH', `${g.ws(item.id, sheet)}/range(address='${note}')/format/font`, { bold: true, color: '#FF0000', size: plain.size || 11 }));
        await g.retry(() => g.req('PATCH', `${g.ws(item.id, sheet)}/range(address='${note}')/format`, { horizontalAlignment: 'Center', wrapText: false }));
        await g.retry(() => g.rowsHidden(item.id, sheet, `A${b0 + 3}:A${end0}`, true));
        const chk: any = await g.req('GET', `${g.ws(item.id, sheet)}/range(address='A${b0 + 10}')/format`);
        if (chk && chk.rowHidden === false) throw new Error('Excel did not hide the foreman rows (rows ' + (b0 + 3) + '-' + end0 + ')');
      }
      }
      const patch = { filed_at: new Date().toISOString(), file_name: `${folder}/${item.name || name}`, file_error: null, file_tries: tries };
      // receipts found for this card and the notes written (office can see why a note is or isn't there)
      const rcpt = { found: Object.values(rc).map((r) => `${r.name}: ${r.n}`), notes: blocks.map((p) => String((p.formulas[49] || [])[0] ?? '')).filter((v) => /^Receipts\b/.test(v)).length };
      if (opt.dryRun) { results.push({ id: card.id, ok: true, test: true, file: `${folder}/${item.name || name}`, sheet, patches: patches.map((p) => p.address), rcpt }); continue; }
      await db.setTimecard(card.id, patch); results.push({ id: card.id, ok: true, ...patch, rcpt });
    } catch (e) { const msg = String((e as Error).message || e).slice(0, 300); if (!opt.dryRun) await db.setTimecard(card.id, { file_error: msg, file_tries: tries }); results.push({ id: card.id, error: msg }); }
  }
  return results;
}
// Supabase Edge Function: crew-sync
// POST {action:'reports'|'labor'|'timecards'|'all', job_id?}
//  - reports: file daily report PDFs to <job folder>/Daily Reports and email the GC from DAILY_FROM
//  - labor:   read the newest job cost sheet in the job folder into the Labor tab
// Called by pg_cron (service role) or by an office login from the app.

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// ---- Takeoff -> bid sheet TAKEOFF tab (matching and planning in tkmatch.js; never inserts rows) ----
export type TkRow = { id: string; sec: string; code: string; desc: string; qty: number; unit: string };
export type TkPrev = Record<string, { row: number; code: string; sec?: string; own?: boolean }>;
export type TkPicks = Record<string, { row: number; code: string } | 'new' | 'skip'>;

/** preview = plan only, write nothing (the app shows it, the user picks rows for unsure items, then sends again with picks) */
export async function sendTakeoff(g: Graph, folderIn: string, rows: TkRow[], prev: TkPrev, picks: TkPicks = {}, preview = false) {
  const dr = await g.drive();
  const BASE = 'ESTIMATING-SUBMITTAL INFO/BID TRANSFER';
  const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  let folder = folderIn.includes('/') ? folderIn.replace(/^\/+|\/+$/g, '') : `${BASE}/${folderIn.trim()}`;
  let files: any[] | null = null;
  try { files = await g.children(folder); } catch { files = null; }
  if (!files) {
    const list = (await g.children(BASE)).filter((x: any) => x.folder);
    const want = norm(folderIn.split('/').pop() || folderIn);
    const hit = list.find((x: any) => norm(x.name) === want) || list.find((x: any) => norm(x.name).startsWith(want) || want.startsWith(norm(x.name)));
    // not straight under BID TRANSFER: an old bid moved into XXX ... REVIEWED JOBS[/year] (bidsheet.js)
    const mv = hit ? `${BASE}/${hit.name}` : await BidSheet.moved(g, encPath, BASE, folderIn.split('/').pop() || folderIn, '');
    if (!mv) throw new Error(`No folder named "${folderIn}" in BID TRANSFER. Type the folder name exactly, or the full path under Shared Documents.`);
    folder = mv; files = await g.children(folder);
  }
  const f = files.filter((x: any) => x.file && /bid\s*sheet.*\.xls[xm]$/i.test(x.name) && !/template/i.test(x.name)).sort((a: any, b: any) => (a.lastModifiedDateTime < b.lastModifiedDateTime ? 1 : -1))[0];
  if (!f) throw new Error(`No BID SHEET .xlsx in ${folder}`);
  const meta: any = await g.req('GET', `/drives/${dr}/items/${f.id}?$select=webUrl,name`);
  const book = `/drives/${dr}/items/${f.id}/workbook`;
  const sess: any = await g.retry(() => g.req('POST', `${book}/createSession`, { persistChanges: !preview }));
  const H = { 'workbook-session-id': sess.id };
  try {
    const wsl: any = await g.req('GET', `${book}/worksheets?$select=id,name`, undefined, H);
    const tabs = (wsl.value || []).filter((w: any) => /^TAKE\s*OF+$/i.test(String(w.name).trim()));
    if (tabs.length !== 1) throw new Error(tabs.length ? 'More than one TAKEOFF tab in ' + f.name : 'No TAKEOFF tab in ' + f.name);
    const tab = tabs[0].name as string;
    const wsp = `${book}/worksheets('${encodeURIComponent(tab.replace(/'/g, "''"))}')`;
    const ur: any = await g.retry(() => g.req('GET', `${wsp}/usedRange?$select=address,values,formulas`, undefined, H));
    const m = String(ur.address || '').match(/!?\$?([A-Z]+)\$?(\d+)/);
    if (!m || m[1] !== 'A') throw new Error('TAKEOFF tab should start in column A');
    const top = +m[2];
    const plan = TkMatch.plan(ur.values || [], ur.formulas || [], top, rows, prev, picks);
    if (preview) return { preview: true, file: f.name, url: meta.webUrl, tab, folder, lines: plan.lines, rows: plan.rows, updated: plan.updated, same: plan.same, written: plan.written, skipped: plan.skipped, cleared: plan.clears.length, warnings: plan.warnings, changes: plan.writes.map((w: any) => ({ row: w.row, qty: w.qty != null ? w.qty : w.values[2], own: !!w.own })) };
    // rows the app wrote get A:D; rows the estimator made get only the qty in C
    for (const w of plan.writes) await g.retry(() => w.qty != null ? g.req('PATCH', `${wsp}/range(address='C${w.row}')`, { values: [[w.qty]] }, H) : g.req('PATCH', `${wsp}/range(address='A${w.row}:D${w.row}')`, { values: [w.values] }, H));
    for (const r of plan.clears) await g.retry(() => g.req('PATCH', `${wsp}/range(address='A${r}:D${r}')`, { values: [['', '', '', '']] }, H));
    // check wall heights parsed (column E) for LF rows written
    try {
      const lf = plan.writes.filter((w: any) => w.values && w.values[3] === 'LF');
      if (lf.length) {
        const lo = Math.min(...lf.map((w: any) => w.row)), hi = Math.max(...lf.map((w: any) => w.row));
        const e: any = await g.req('GET', `${wsp}/range(address='E${lo}:E${hi}')?$select=values`, undefined, H);
        for (const w of lf) { const v = Number(((e.values || [])[w.row - lo] || [])[0]); if (!(v > 0)) plan.warnings.push(`Row ${w.row} "${w.values[0]}": the sheet found no wall height in the code (column E is 0). Check the height tag, like FF14.`); }
      }
    } catch { /* checking is best effort */ }
    return { file: f.name, url: meta.webUrl, tab, written: plan.written, updated: plan.updated, same: plan.same, skipped: plan.skipped, cleared: plan.clears.length, warnings: plan.warnings, map: plan.map, folder };
  } finally {
    try { await g.req('POST', `${book}/closeSession`, {}, H); } catch { /* ignore */ }
  }
}

// ---- Plans from the job folder (read only): list the plan PDFs in a job's SharePoint folder and hand back a short-lived download link ----
// The app downloads the file itself from that link, so plan sets (often 50-400 MB) never pass through this function. Nothing here writes to SharePoint.
const PF_BASE = 'ESTIMATING-SUBMITTAL INFO/BID TRANSFER';
const PF_MAX_DEPTH = 3, PF_MAX_FOLDERS = 80, PF_MAX_FILES = 500;
export class PlanFolderError extends Error { status: number; code: string; constructor(code: string, msg: string, status = 400) { super(msg); this.code = code; this.status = status; } }
const pfNorm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
/** Folder path under Shared Documents for a job: bid_folder (a BID TRANSFER folder name, or a full Shared Documents path), else the awarded job's sp_folder. */
export function planFolderPath(job: { bid_folder?: string | null; sp_folder?: string | null }) {
  const bf = String(job.bid_folder || '').trim().replace(/\\/g, '/');
  if (bf) {
    const p = bf.replace(/^\/+|\/+$/g, '').replace(/^Shared Documents\//i, '');
    return { path: p.includes('/') ? p : `${PF_BASE}/${p}`, name: p.split('/').pop() || p, from: 'bid_folder' };
  }
  const sp = String(job.sp_folder || '').trim().replace(/^\/+|\/+$/g, '');
  if (sp) return { path: sp, name: sp.split('/').pop() || sp, from: 'sp_folder' };
  return null;
}
/** Graph item path ("/drives/x/root:/A/B") -> "A/B" */
export const pfItemPath = (parentPath: string, name: string) => {
  const p = decodeURIComponent(String(parentPath || '').replace(/^.*?root:/, '')).replace(/^\/+|\/+$/g, '');
  return (p ? p + '/' : '') + name;
};
async function pfItem(g: Graph, path: string) {
  const dr = await g.drive();
  try { return await g.req('GET', `/drives/${dr}/root:/${encPath(path)}?$select=id,name,folder,parentReference,webUrl`); }
  catch (e) { if (/-> 404/.test(String((e as Error).message))) return null; throw e; }
}
/** Find the job's folder item (exact path first, then a close name match in BID TRANSFER, like sending the takeoff does). */
export async function resolvePlanFolder(g: Graph, job: { bid_folder?: string | null; sp_folder?: string | null; name?: string; stage?: string }) {
  let want = planFolderPath(job);
  if (!want && job.stage && job.stage !== 'bid' && job.name && jobNumber(job.name)) {
    try { want = { path: await jobFolder(g, { name: job.name }, {}), name: '', from: 'job number' }; want.name = want.path; } catch { /* no numbered folder */ }
  }
  if (!want) throw new PlanFolderError('no_folder', 'No job folder is set for this job. Office: Edit the bid and fill in "Folder in BID TRANSFER".');
  let it: any = await pfItem(g, want.path);
  if ((!it || !it.folder) && want.from === 'bid_folder') {
    const dr = await g.drive();
    const base: any = await pfItem(g, PF_BASE);
    if (base) {
      const list: any[] = []; let url: string | null = `/drives/${dr}/items/${base.id}/children?$select=id,name,folder,parentReference&$top=999`;
      while (url) { const j: any = await g.req('GET', url); list.push(...(j.value || [])); url = j['@odata.nextLink'] || null; }
      const w = pfNorm(want.name);
      it = list.filter((x) => x.folder).find((x) => pfNorm(x.name) === w) || list.filter((x) => x.folder).find((x) => pfNorm(x.name).startsWith(w) || (w && w.startsWith(pfNorm(x.name)) && pfNorm(x.name).length > 6)) || null;
    }
    // moved since: the job's numbered folder ("288-...", top level or X COMPLETED JOBS), or XXX ... REVIEWED JOBS[/year] (bidsheet.js)
    if (!it || !it.folder) { const p = await BidSheet.moved(g, encPath, PF_BASE, want.name, jobNumber(job.name || '')); if (p) it = await pfItem(g, p); }
  }
  if (!it || !it.folder) throw new PlanFolderError('folder_not_found', `Folder not found in SharePoint: "${want.path}". Check the folder name on the bid (Edit bid → Folder in BID TRANSFER).`, 404);
  return { id: it.id as string, path: pfItemPath(it.parentReference && it.parentReference.path, it.name), webUrl: it.webUrl as string };
}
/** Every PDF under the folder, up to 3 folder levels down (Bid Documents / Plans / Addendum 1 ...), newest first. */
export async function listPlanFiles(g: Graph, folder: { id: string; path: string }) {
  const dr = await g.drive();
  const files: any[] = []; const queue: { id: string; rel: string; depth: number }[] = [{ id: folder.id, rel: '', depth: 0 }];
  let visited = 0, truncated = false;
  while (queue.length) {
    const f = queue.shift()!; if (++visited > PF_MAX_FOLDERS) { truncated = true; break; }
    let url: string | null = `/drives/${dr}/items/${f.id}/children?$select=id,name,folder,file,size,lastModifiedDateTime&$top=999`;
    while (url) {
      const j: any = await g.req('GET', url);
      for (const x of j.value || []) {
        const rel = f.rel ? f.rel + '/' + x.name : x.name;
        if (x.folder) { if (f.depth + 1 <= PF_MAX_DEPTH) queue.push({ id: x.id, rel, depth: f.depth + 1 }); else truncated = true; }
        else if (x.file && /\.pdf$/i.test(x.name)) { if (files.length < PF_MAX_FILES) files.push({ id: x.id, name: x.name, path: rel, folder: f.rel, size: x.size || 0, lastModified: x.lastModifiedDateTime || null }); else truncated = true; }
      }
      url = j['@odata.nextLink'] || null;
    }
  }
  files.sort((a, b) => ((a.lastModified || '') < (b.lastModified || '') ? 1 : (a.lastModified || '') > (b.lastModified || '') ? -1 : a.path.localeCompare(b.path)));
  return { files, truncated };
}
/** A short-lived, pre-signed download link for one PDF, only if it sits inside the job's folder. */
export async function planFileUrl(g: Graph, folder: { path: string }, itemId: string) {
  const dr = await g.drive();
  if (!/^[A-Za-z0-9!._-]{6,200}$/.test(itemId)) throw new PlanFolderError('bad_item', 'That file id is not valid.');
  let it: any;
  try { it = await g.req('GET', `/drives/${dr}/items/${encodeURIComponent(itemId)}`); }
  catch (e) { if (/-> (400|404)/.test(String((e as Error).message))) throw new PlanFolderError('file_not_found', 'That file is no longer in the job folder.', 404); throw e; }
  const full = pfItemPath(it.parentReference && it.parentReference.path, it.name);
  const root = folder.path.replace(/\/+$/, '');
  if (!it.file || !full.toLowerCase().startsWith(root.toLowerCase() + '/')) throw new PlanFolderError('outside_folder', 'That file is not in this job\'s folder.', 403);
  if (!/\.pdf$/i.test(it.name)) throw new PlanFolderError('not_pdf', 'Only PDF plan files can be added.');
  const url = it['@microsoft.graph.downloadUrl'];
  if (!url) throw new PlanFolderError('no_link', 'SharePoint did not give a download link for that file. Try again.', 502);
  return { url, name: it.name as string, size: it.size || 0, lastModified: it.lastModifiedDateTime || null, path: full.slice(root.length + 1) };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const body = await req.json().catch(() => ({}));
    const action = body.action || 'all';
    const cronSecret = Deno.env.get('CRON_SECRET');
    let isCron = auth === SERVICE || (!!cronSecret && req.headers.get('x-cron-secret') === cronSecret);
    let who = '';
    if (!isCron) {
      const u = createClient(URL_, ANON, { global: { headers: { Authorization: 'Bearer ' + auth } } });
      if (action === 'reports' || action === 'timecards' || action === 'receipts') {
        // any signed-in crew/office user may nudge filing of pending reports (it only processes saved reports)
        const { data: who, error } = await u.auth.getUser(auth);
        if (error || !who || !who.user) return json({ error: 'Sign in required' }, 401);
      } else if (action === 'pins') {
        // any signed-in user may nudge the pin pings (pinping.js): it only reads saved pins and posts each one once
        const { data: w, error } = await u.auth.getUser(auth);
        if (error || !w || !w.user) return json({ error: 'Sign in required' }, 401);
      } else {
        const { data: admin, error } = await u.rpc('is_admin');
        // a foreman (edit access on that job) may sync that job's labor
        let ok = !error && !!admin;
        if (!ok && action === 'labor' && body.job_id) { const { data: w } = await u.rpc('can_write', { j: body.job_id }); ok = !!w; }
        if (!ok) return json({ error: 'Office login required' }, 403);
        try { const { data: w } = await u.auth.getUser(auth); who = (w && w.user && w.user.email) || ''; } catch { /* ignore */ }
      }
    }
    const tenant = Deno.env.get('MS_TENANT_ID') || 'daefacad-c951-4a88-b254-a40bada1b8bc', clientId = Deno.env.get('MS_CLIENT_ID') || '07224194-df2d-456b-aa0f-784b11b3885e', secret = Deno.env.get('MS_CLIENT_SECRET');
    if (!secret) return json({ error: 'Microsoft connection is not set up yet (MS_CLIENT_SECRET missing)' }, 503);
    const sb = createClient(URL_, SERVICE, { auth: { persistSession: false } });
    const must0 = async (p: PromiseLike<{ data: any; error: any }>) => { const { data, error } = await p; if (error) throw new Error(error.message); return data; };
    const conn = async () => (await must0(sb.from('ms_conn').select('*').eq('id', 1).maybeSingle())) || null;
    const redirect = Deno.env.get('MS_REDIRECT') || 'https://alpha-drywall.github.io/crew-plans/';
    // ---- Microsoft connection (office only) ----
    if (action === 'ms_status') { const c = await conn(); return json({ connected: !!(c && c.refresh_token), account: c && c.account, connected_at: c && c.connected_at }); }
    if (action === 'ms_connect_url') {
      const state = 'ms_' + crypto.randomUUID();
      await must0(sb.from('ms_conn').upsert({ id: 1, state, updated_at: new Date().toISOString() }, { onConflict: 'id' }));
      const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirect, response_mode: 'query', scope: MS_SCOPES, state, prompt: 'select_account' });
      return json({ url: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize?${q}` });
    }
    if (action === 'ms_connect') {
      const c = await conn();
      if (!c || !c.state || c.state !== body.state) return json({ error: 'That sign-in link expired. Tap Connect again.' }, 400);
      const form = new URLSearchParams({ client_id: clientId, client_secret: secret, grant_type: 'authorization_code', code: String(body.code || ''), redirect_uri: redirect, scope: MS_SCOPES });
      const r = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, { method: 'POST', body: form });
      const j = await r.json();
      if (!r.ok || !j.refresh_token) return json({ error: 'Microsoft sign-in failed: ' + (j.error_description || j.error || r.status) }, 400);
      let account = '';
      try { const me = await (await fetch('https://graph.microsoft.com/v1.0/me?$select=userPrincipalName,mail', { headers: { Authorization: 'Bearer ' + j.access_token } })).json(); account = me.mail || me.userPrincipalName || ''; } catch { /* ignore */ }
      await must0(sb.from('ms_conn').upsert({ id: 1, refresh_token: j.refresh_token, account, state: null, connected_by: who, connected_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: 'id' }));
      return json({ connected: true, account });
    }
    if (action === 'ms_disconnect') { await must0(sb.from('ms_conn').upsert({ id: 1, refresh_token: null, state: null, updated_at: new Date().toISOString() }, { onConflict: 'id' })); return json({ connected: false }); }
    const c0 = await conn();
    const delegated = !!(c0 && c0.refresh_token) || Deno.env.get('MS_MODE') !== 'app';
    const g = new Graph({ tenant, clientId, secret, siteHost: Deno.env.get('SP_HOST') || 'netorgft5949674.sharepoint.com', sitePath: Deno.env.get('SP_SITE') || 'sites/alpha-drywallcom',
      refresh: delegated ? { get: async () => ((await conn()) || {}).refresh_token || null, set: async (rt) => { await must0(sb.from('ms_conn').update({ refresh_token: rt, updated_at: new Date().toISOString() }).eq('id', 1)); } } : undefined });
    const must = async (p: PromiseLike<{ data: any; error: any }>) => { const { data, error } = await p; if (error) throw new Error(error.message); return data; };
    const db: Db = {
      jobs: (ids) => { let q = sb.from('jobs').select('id,name,gc_name,gc_email,sp_folder,addr').neq('stage', 'bid'); if (ids && ids.length) q = q.in('id', ids); return must(q); },
      setJob: async (id, patch) => { await must(sb.from('jobs').update(patch).eq('id', id)); },
      budget: async (id) => ((await must(sb.from('job_budget').select('labor').eq('job_id', id).maybeSingle())) || {}).labor || null,
      setBudget: async (id, labor) => { await must(sb.from('job_budget').upsert({ job_id: id, labor }, { onConflict: 'job_id' })); },
      pendingReports: () => must(sb.from('logs').select('id,job_id,date,name,pdf_path,send_gc,filed_at,sent_at,file_tries').not('pdf_path', 'is', null).lt('file_tries', 6).or('filed_at.is.null,and(send_gc.eq.true,sent_at.is.null)').order('updated_at').limit(25)),
      setLog: async (id, patch) => { await must(sb.from('logs').update(patch).eq('id', id)); },
      pendingTalks: () => must(sb.from('safety_talks').select('id,job_id,date,topic,title,leader,crew,pdf_path,send_gc,filed_at,sent_at,file_tries').not('pdf_path', 'is', null).lt('file_tries', 6).or('filed_at.is.null,and(send_gc.eq.true,sent_at.is.null)').order('updated_at').limit(25)),
      setTalk: async (id, patch) => { await must(sb.from('safety_talks').update(patch).eq('id', id)); },
      result: async (no) => must(sb.from('job_results').select('job_no,status,source').eq('job_no', no).maybeSingle()),
      setResult: async (row, insert) => { await must(insert ? sb.from('job_results').insert(row) : sb.from('job_results').update(row).eq('job_no', String(row.job_no))); },
      pdf: async (path) => { const { data, error } = await sb.storage.from('files').download(path); if (error) throw new Error('PDF download: ' + error.message); return new Uint8Array(await data.arrayBuffer()); },
    };
    if (action === 'takeoff') {
      if (!body.job_id || !body.folder || !Array.isArray(body.rows)) return json({ error: 'job_id, folder and rows required' }, 400);
      const rows = (body.rows as any[]).slice(0, 400).map((r) => ({ id: String(r.id), sec: String(r.sec || 'INTERIOR'), code: String(r.code || '').trim().slice(0, 250), desc: String(r.desc || '').trim().slice(0, 250), qty: Number(r.qty) || 0, unit: ['LF', 'SF', 'EA'].includes(r.unit) ? r.unit : 'LF' })).filter((r) => r.code && r.qty > 0);
      const obj = (x: unknown) => (x && typeof x === 'object' ? x : {}) as any;
      return json(await sendTakeoff(g, String(body.folder), rows, obj(body.prev), obj(body.picks), !!body.preview));
    }
    // ---- Open bid sheet (office only, read only): the newest BID SHEET in the job folder (bidsheet.js); the app opens its link in Excel Online ----
    if (action === 'bid_sheet') {
      if (!body.job_id) return json({ error: 'job_id required' }, 400);
      try {
        if (delegated && (!c0 || !c0.refresh_token)) throw new PlanFolderError('not_connected', 'Microsoft is not connected. Office: ☰ → Microsoft connection → Connect.', 409);
        const job = await must(sb.from('jobs').select('id,name,stage,bid_folder,sp_folder').eq('id', String(body.job_id)).maybeSingle());
        if (!job) return json({ error: 'Job not found', code: 'no_job' }, 404);
        // a bid with no folder set: try its name, like Send to bid sheet does
        if (!job.bid_folder && !job.sp_folder && job.stage === 'bid' && job.name) job.bid_folder = String(job.name);
        let folder: any;
        try { folder = await resolvePlanFolder(g, job); } catch (e) {
          // an awarded job whose BID TRANSFER folder was moved: use its job folder (sp_folder / job number) instead
          if (!(e instanceof PlanFolderError && e.code === 'folder_not_found' && job.bid_folder && job.stage !== 'bid')) throw e;
          folder = await resolvePlanFolder(g, { ...job, bid_folder: null });
        }
        return json(await BidSheet.find(g, folder, (c: string, m: string, st: number) => new PlanFolderError(c, m, st)));
      } catch (e) {
        if (e instanceof PlanFolderError) return json({ error: e.message, code: e.code, folder_url: (e as any).folder_url || '' }, e.status);
        const m = String((e as Error).message || e);
        if (/Microsoft (is not connected|sign-in expired)/.test(m)) return json({ error: m, code: 'not_connected' }, 409);
        throw e;
      }
    }
    // ---- Takeoff job files in the job folder (office only): <job folder>/TAKEOFF FILES/*.json ----
    if (action === 'takeoff_file_save' || action === 'takeoff_file_list' || action === 'takeoff_file_get') {
      if (!body.job_id) return json({ error: 'job_id required' }, 400);
      try {
        if (delegated && (!c0 || !c0.refresh_token)) throw new PlanFolderError('not_connected', 'Microsoft is not connected. Office: ☰ → Microsoft connection → Connect.', 409);
        const job = await must(sb.from('jobs').select('id,name,stage,bid_folder,sp_folder').eq('id', String(body.job_id)).maybeSingle());
        if (!job) return json({ error: 'Job not found', code: 'no_job' }, 404);
        const folder = await resolvePlanFolder(g, job);
        return json({ folder: folder.path, ...(await TkFiles.run(g, encPath, (c: string, m: string, st: number) => new PlanFolderError(c, m, st), folder, action, body)) });
      } catch (e) {
        if (e instanceof PlanFolderError) return json({ error: e.message, code: e.code }, e.status);
        const m = String((e as Error).message || e);
        if (/Microsoft (is not connected|sign-in expired)/.test(m)) return json({ error: m, code: 'not_connected' }, 409);
        throw e;
      }
    }
    // ---- Sub work orders (office only): a pay period's tab in SUBCONTRACTORS/<sub>/<sub>  WO- <year>.xlsx (subwo.js) ----
    if (action === 'sub_wo_info' || action === 'sub_wo_write') {
      try {
        if (delegated && (!c0 || !c0.refresh_token)) return json({ error: 'Microsoft is not connected. Office: ☰ → Microsoft connection → Connect.', code: 'not_connected' }, 409);
        if (action === 'sub_wo_info') return json(await SubWo.info(g, body));
        return json(await SubWo.write(g, { unzip: (b: Uint8Array) => unzipSync(b), zip: (f: Record<string, Uint8Array>) => zipSync(f, { level: 6 }) }, body, encPath));
      } catch (e) {
        const m = String((e as Error).message || e);
        if (/Microsoft (is not connected|sign-in expired)/.test(m)) return json({ error: m, code: 'not_connected' }, 409);
        return json({ error: m.slice(0, 400) }, 400);
      }
    }
    // ---- Plans from the job folder (office only, read only) ----
    if (action === 'plan_files' || action === 'plan_file_url') {
      if (!body.job_id) return json({ error: 'job_id required' }, 400);
      if (action === 'plan_file_url' && !body.item_id) return json({ error: 'item_id required' }, 400);
      try {
        if (delegated && (!c0 || !c0.refresh_token)) throw new PlanFolderError('not_connected', 'Microsoft is not connected. Office: ☰ → Microsoft connection → Connect.', 409);
        const job = await must(sb.from('jobs').select('id,name,stage,bid_folder,sp_folder').eq('id', String(body.job_id)).maybeSingle());
        if (!job) return json({ error: 'Job not found', code: 'no_job' }, 404);
        const folder = await resolvePlanFolder(g, job);
        if (action === 'plan_files') { const r = await listPlanFiles(g, folder); return json({ folder: folder.path, web_url: folder.webUrl, files: r.files, truncated: r.truncated }); }
        return json({ folder: folder.path, ...(await planFileUrl(g, folder, String(body.item_id))) });
      } catch (e) {
        if (e instanceof PlanFolderError) return json({ error: e.message, code: e.code }, e.status);
        const m = String((e as Error).message || e);
        if (/Microsoft (is not connected|sign-in expired)/.test(m)) return json({ error: m, code: 'not_connected' }, 409);
        throw e;
      }
    }
    // ---- PO PDFs from the job's own numbered folder (office only, read only): <job #>-NAME/MATERIAL (Materials → Upload PO PDF → From job folder) ----
    if (action === 'po_files' || action === 'po_file_url') {
      if (!body.job_id) return json({ error: 'job_id required' }, 400);
      if (action === 'po_file_url' && !body.item_id) return json({ error: 'item_id required' }, 400);
      try {
        if (delegated && (!c0 || !c0.refresh_token)) throw new PlanFolderError('not_connected', 'Microsoft is not connected. Office: ☰ → Microsoft connection → Connect.', 409);
        const job = await must(sb.from('jobs').select('id,name,stage,sp_folder').eq('id', String(body.job_id)).maybeSingle());
        if (!job) return json({ error: 'Job not found', code: 'no_job' }, 404);
        let root = '';
        try { root = await jobFolder(g, { name: String(job.name || ''), sp_folder: job.sp_folder }, {}); }
        catch (e) { throw new PlanFolderError('folder_not_found', String((e as Error).message || e), 404); }
        root = String(root).replace(/^\/+|\/+$/g, '');
        const mat: any = await pfItem(g, root + '/MATERIAL');
        const it: any = mat && mat.folder ? mat : await pfItem(g, root);
        if (!it || !it.folder) throw new PlanFolderError('folder_not_found', `Folder not found in SharePoint: "${root}".`, 404);
        const folder = { id: it.id as string, path: pfItemPath(it.parentReference && it.parentReference.path, it.name) };
        if (action === 'po_files') { const r = await listPlanFiles(g, folder); return json({ folder: folder.path, web_url: it.webUrl, files: r.files, truncated: r.truncated }); }
        return json({ folder: folder.path, ...(await planFileUrl(g, folder, String(body.item_id))) });
      } catch (e) {
        if (e instanceof PlanFolderError) return json({ error: e.message, code: e.code }, e.status);
        const m = String((e as Error).message || e);
        if (/Microsoft (is not connected|sign-in expired)/.test(m)) return json({ error: m, code: 'not_connected' }, 409);
        throw e;
      }
    }
    // ---- Time cards with receipts (office only, read only): the Ready to Print PDFs, downloaded in the browser from SharePoint's short-lived link ----
    if (action === 'tc_print_files' || action === 'tc_print_url') {
      if (action === 'tc_print_url' && !body.item_id) return json({ error: 'item_id required' }, 400);
      try {
        if (delegated && (!c0 || !c0.refresh_token)) throw new PlanFolderError('not_connected', 'Microsoft is not connected. Office: ☰ → Microsoft connection → Connect.', 409);
        const it: any = await pfItem(g, TC_PRINT_FOLDER);
        if (!it || !it.folder) throw new PlanFolderError('folder_not_found', 'Not found in SharePoint: ' + TC_PRINT_FOLDER, 404);
        const folder = { id: it.id as string, path: TC_PRINT_FOLDER };
        if (action === 'tc_print_files') { const r = await listPlanFiles(g, folder); return json({ folder: folder.path, web_url: it.webUrl, files: r.files, truncated: r.truncated }); }
        return json({ folder: folder.path, ...(await planFileUrl(g, folder, String(body.item_id))) });
      } catch (e) {
        if (e instanceof PlanFolderError) return json({ error: e.message, code: e.code }, e.status);
        const m = String((e as Error).message || e);
        if (/Microsoft (is not connected|sign-in expired)/.test(m)) return json({ error: m, code: 'not_connected' }, 409);
        throw e;
      }
    }
    const out: Record<string, unknown> = {};
    // the Alpha Time Cards mailbox (office_settings 'tc_mail', added by docs/timecards-mail.sql); null = nothing is emailed yet
    const tcMail = async () => { try { return TcMail.mailSet(((await must(sb.from('office_settings').select('value').eq('key', 'tc_mail').maybeSingle())) || {}).value); } catch { return null; } };
    // final review of a pay period's time cards (tcreview.js): office_settings 'tc_review' holds who reviews, Alpha Office and what was sent
    const revDb: TcRevDb = {
      settings: async () => ((await must(sb.from('office_settings').select('value').eq('key', 'tc_review').maybeSingle())) || {}).value || null,
      saveP: async (fn) => {
        const cur = ((await must(sb.from('office_settings').select('value').eq('key', 'tc_review').maybeSingle())) || {}).value || {};
        const p = { ...(cur.p || {}) }; fn(p);
        await must(sb.from('office_settings').upsert({ key: 'tc_review', value: { ...cur, p: TcReview.prune(p, denverToday()) }, updated_at: new Date().toISOString() }, { onConflict: 'key' }));
      },
      fms: async () => { const { data, error } = await sb.rpc('foreman_accounts'); return error ? [] : (data || []); },
      missSet: async () => ((await must(sb.from('office_settings').select('value').eq('key', 'tc_missing').maybeSingle())) || {}).value || {},
      cards: async (a: string, b: string) => must(sb.from('timecards').select('id,owner,foreman,folder,period_start,status,workers,pdf_path,file_name,submitted_at').gte('period_start', a).lte('period_start', b).order('period_start').limit(1000)),
      receipts: async (a: string, b: string) => must(sb.from('expenses').select('id,user_name,payee_name,amount,date,deleted_at,vendor,paid_with,job_name,cost_code').gte('date', a).lte('date', b).is('deleted_at', null).limit(1000)),
      rcptLinks: async (ids: string[]) => ids.length ? must(sb.from('expense_filing').select('expense_id,file_url').in('expense_id', ids)) : [],
      fileUrl: async (name: string) => { const dr = await g.drive(); const it: any = await g.req('GET', `/drives/${dr}/root:/${encPath(name)}?$select=webUrl`); return (it && it.webUrl) || ''; },
    };
    if (action === 'tc_review_ask' || action === 'tc_send_office') {
      const per = String(body.per || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(per) || TcReview.periodOf(per) !== per) return json({ error: 'per (pay period start) required' }, 400);
      let by = who; try { const a = await must(sb.from('admins').select('name').ilike('email', who).maybeSingle()); if (a && a.name) by = a.name; } catch { /* keep the email */ }
      out.review = await reviewTimecards(g, revDb, denverToday(), new Date().toISOString(), { kind: action === 'tc_send_office' ? 'send' : 'ask', per, by });
      return json(out);
    }
    // office test: file one card into a test folder without marking it filed
    if (action === 'tc_test') {
      if (!body.card_id || !body.folder) return json({ error: 'card_id and folder required' }, 400);
      out.timecards = await fileTimecards(g, {
        pendingTimecards: async () => must(sb.from('timecards').select('id,foreman,folder,period_start,workers,submitted_at,filed_at,file_tries').eq('id', body.card_id)),
        setTimecard: async () => {},
      }, { folder: String(body.folder), dryRun: true });
      return json(out);
    }
    if (action === 'timecards' || action === 'all') out.timecards = await fileTimecards(g, {
      pendingTimecards: async () => ((await must(sb.from('timecards').select('id,foreman,folder,period_start,workers,submitted_at,filed_at,file_tries').eq('status', 'submitted').lt('file_tries', 6).order('submitted_at').limit(20))) as any[]).filter((c) => !c.filed_at || c.filed_at < c.submitted_at),
      setTimecard: async (id, patch) => { await must(sb.from('timecards').update(patch).eq('id', id)); },
      receipts: async (a: string, b: string) => must(sb.from('expenses').select('id,user_name,payee_name,amount,date,deleted_at,vendor,paid_with,job_name,cost_code').gte('date', a).lte('date', b).is('deleted_at', null).limit(1000)),
    });
    if (action === 'timecards' || action === 'all') {
      const set = await tcMail();
      if (set) {
        try {
          out.mail = await mailTimecards(g, {
            // only what can still need an email: submitted cards changed in the last 30 days (tcmail.js decides)
            mailPending: async () => must(sb.from('timecards').select('id,foreman,folder,period_start,workers,status,pdf_path,submitted_at,filed_at,file_tries,file_name,mail_sent_at,mail_tries,mail_tried_at').eq('status', 'submitted').gte('submitted_at', set.since || new Date(Date.now() - 30 * 864e5).toISOString()).order('submitted_at').limit(20)),
            setTimecard: async (id, patch) => { await must(sb.from('timecards').update(patch).eq('id', id)); },
            pdf: db.pdf,
            receipts: async (a: string, b: string) => must(sb.from('expenses').select('id,user_name,payee_name,amount,date,deleted_at,vendor,paid_with,job_name,cost_code').gte('date', a).lte('date', b).is('deleted_at', null).limit(1000)),
            rcptLinks: async (ids: string[]) => ids.length ? must(sb.from('expense_filing').select('expense_id,file_url').in('expense_id', ids)) : [],
            fileUrl: async (name: string) => { const dr = await g.drive(); const it: any = await g.req('GET', `/drives/${dr}/root:/${encPath(name)}?$select=webUrl`); return (it && it.webUrl) || ''; },
          }, set);
        } catch (e) { out.mail = { error: String((e as Error).message || e).slice(0, 300) }; }
      }
    }
    // after filing and the timecards@ email: tell Rob and Josh once a period's cards are all in (or still missing after it ended)
    if (action === 'timecards' || action === 'all') { try { out.review = await reviewTimecards(g, revDb, denverToday(), new Date().toISOString()); } catch (e) { out.review = { error: String((e as Error).message || e).slice(0, 300) }; } }
    if (action === 'timecards' || action === 'all') out.teams = await sendTimecardPdfs(g, {
      teamsPending: async () => ((await must(sb.from('timecards').select('id,foreman,folder,period_start,workers,teams_to,pdf_path,submitted_at,teams_sent_at,teams_error,teams_tries').eq('status', 'submitted').not('teams_to', 'is', null).not('pdf_path', 'is', null).lt('teams_tries', 4).limit(10))) as any[]).filter((c) => !c.teams_sent_at || c.teams_sent_at < c.submitted_at),
      setTimecard: async (id, patch) => { await must(sb.from('timecards').update(patch).eq('id', id)); },
      pdf: db.pdf,
      rcptLinks: async (ids: string[]) => ids.length ? must(sb.from('expense_filing').select('expense_id,file_url').in('expense_id', ids)) : [],
      receipts: async (a: string, b: string) => must(sb.from('expenses').select('id,user_name,payee_name,amount,date,deleted_at,vendor,paid_with,job_name,cost_code').gte('date', a).lte('date', b).is('deleted_at', null).limit(1000)),
    });
    if (action === 'receipts' || action === 'all') out.receipts = await fileReceipts(g, {
      settings: async () => ((await must(sb.from('office_settings').select('value').eq('key', 'receipts').maybeSingle())) || {}).value || null,
      // newest first, only what can still need work: the last 60 days (a receipt edited or deleted later than that is left alone)
      receipts: async () => must(sb.from('expenses').select('id,user_name,payee_name,entered_by_name,date,amount,vendor,category,paid_with,job_name,cost_code,note,receipt_path,created_at,updated_at,deleted_at').gte('updated_at', new Date(Date.now() - 60 * 864e5).toISOString()).order('updated_at', { ascending: false }).limit(60)),
      filing: async (ids) => ids.length ? must(sb.from('expense_filing').select('*').in('expense_id', ids)) : [],
      setFiling: async (id, p) => { await must(sb.from('expense_filing').upsert({ ...p, expense_id: id, updated_at: new Date().toISOString() }, { onConflict: 'expense_id' })); },
      photo: async (path) => { const { data, error } = await sb.storage.from('files').download(path); if (error) throw new Error('Photo download: ' + error.message); return new Uint8Array(await data.arrayBuffer()); },
    }, undefined, await tcMail());
    // pins (pinping.js): Teams note to the PM for new Issue / Question / Extra work pins. teams_at is claimed first; before docs/pin-replies.sql it says so.
    if (action === 'pins' || action === 'all') {
      const pinDb: PinDb = {
        settings: async () => ((await must(sb.from('office_settings').select('value').eq('key', 'pin_ping').maybeSingle())) || {}).value || null,
        pins: (since: string) => must(sb.from('pins').select('id,job_id,sheet_id,layer,kind,text,photos,status,punch,created_by,created_at,teams_at').eq('layer', 'plans').is('teams_at', null).in('kind', Object.keys(PinPing.KINDS)).gte('created_at', since).order('created_at').limit(50)),
        claim: async (id: string, at: string) => ((await must(sb.from('pins').update({ teams_at: at }).eq('id', id).is('teams_at', null).select('id'))) || []).length > 0,
        setPin: async (id: string, p: Record<string, unknown>) => { await must(sb.from('pins').update(p).eq('id', id)); },
        job: async (id: string) => must(sb.from('jobs').select('name,pm').eq('id', id).maybeSingle()),
        pmEmail: async (pm: string) => (((await must(sb.from('admins').select('email').eq('id', pm).maybeSingle())) || {}).email || ''),
        sheet: async (id: string) => (((await must(sb.from('sheets').select('name').eq('id', id).maybeSingle())) || {}).name || ''),
        who: async (jobId: string, userId: string) => {
          const m = await must(sb.from('members').select('name').eq('job_id', jobId).eq('user_id', userId).maybeSingle()).catch(() => null);
          if (m && m.name) return m.name;
          const a = await must(sb.from('admins').select('name').eq('user_id', userId).maybeSingle()).catch(() => null); return (a && a.name) || '';
        },
      };
      try { out.pins = await pingPins(g, pinDb, new Date().toISOString()); }
      catch (e) { const m = String((e as Error).message || e); out.pins = { error: /teams_at|column/i.test(m) ? 'Pin pings need docs/pin-replies.sql run once.' : m }; }
    }
    if (action === 'reports' || action === 'all') out.reports = await fileReports(g, db, Deno.env.get('DAILY_FROM') || 'dailyreports@alpha-drywall.com');
    if (action === 'reports' || action === 'all') { try { out.talks = await fileTalks(g, db, Deno.env.get('DAILY_FROM') || 'dailyreports@alpha-drywall.com'); } catch (e) { out.talks = { error: String((e as Error).message || e).slice(0, 300) }; } }
    if (action === 'labor' || action === 'all') {
      if (!isCron && !body.job_id) return json({ error: 'job_id required' }, 400);
      out.results = await syncLabor(g, db, body.job_id ? [body.job_id] : undefined);
    }
    return json(out);
  } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
});

/* supabase/functions/crew-sync/jobresults.js: keeps Jobs > Results (table job_results, office only) up to date from the labor sync.
   After syncLabor reads a job's QuickBooks Job Cost sheet, the same dated tabs become that job's results row:
   contract (larger of Est. / Act. Revenue on the newest tab), billed (Act. Revenue), bid cost / cost (TOTAL row, or the code rows added up
   when TOTAL is empty), labor / material / travel (124) / other bid vs actual, every cost code, and the year most of the cost was spent
   (cost at the last tab on or before Dec 31 of each year, minus the year before).
   Status: 'done' once the job is moved to Retention in the app (labor.board.retention.on), otherwise 'open' (Still open, not in totals).
   Never overwrites a finished row that was loaded by hand from the job cost sheets (source 'job cost sheet', status 'done').
   On an existing row only the numbers, year, status and dates change; name, type, GC, location, PM and note stay as the office set them.
   Loading
     Deno (crew-sync/index.ts: import './jobresults.js') -> globalThis.JobRes
     Node / tests (require)                              -> module.exports */
(function () {
  const LAB = new Set(['112', '122', '132', '142', '152', '162', '172']);
  const MAT = new Set(['111', '121', '131', '141', '151', '161']);
  const n = (v) => { const x = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[$,\s]/g, '')); return isFinite(x) ? x : 0; };
  const r2 = (v) => Math.round(v * 100) / 100;

  /** One dated tab -> { codes: { '112': [estCost, actCost, estRev, actRev] }, total: [estCost, actCost, estRev, actRev] | null } or null */
  function parseTab(values) {
    const c = { e: -1, a: -1, er: -1, ar: -1 };
    for (let r = 0; r < Math.min(values.length, 8); r++) (values[r] || []).forEach((v, i) => {
      const t = String(v == null ? '' : v).trim().toLowerCase();
      if (t === 'est. cost' && c.e < 0) c.e = i; if (t === 'act. cost' && c.a < 0) c.a = i;
      if (t === 'est. revenue' && c.er < 0) c.er = i; if (t === 'act. revenue' && c.ar < 0) c.ar = i;
    });
    if (c.e < 0 || c.a < 0) return null;
    const get = (row, i) => (i < 0 ? 0 : n(row[i]));
    const codes = {}; let total = null;
    for (const row of values) {
      const cells = (row || []).slice(0, Math.max(1, c.e));
      const lab = cells.map((v) => (typeof v === 'string' ? v.trim() : '')).find((t) => /^\d{3}\b/.test(t) || /^no item$/i.test(t) || /^total$/i.test(t));
      if (!lab) continue;
      const v = [get(row, c.e), get(row, c.a), get(row, c.er), get(row, c.ar)];
      if (/^total$/i.test(lab)) { total = v; continue; }
      const k = /^no item$/i.test(lab) ? 'none' : lab.slice(0, 3);
      const o = codes[k] || (codes[k] = [0, 0, 0, 0]); v.forEach((x, i) => { o[i] += x; });
    }
    return Object.keys(codes).length || total ? { codes, total } : null;
  }

  /** Totals of a parsed tab: the TOTAL row, or the code rows added up when TOTAL is missing or all zero */
  function totals(p) {
    if (p.total && p.total.some((x) => x)) return p.total.slice();
    const t = [0, 0, 0, 0]; Object.keys(p.codes).forEach((k) => p.codes[k].forEach((x, i) => { t[i] += x; })); return t;
  }

  /** Year most of the cost was spent. tabs = [{ date: 'YYYY-MM-DD', act }] (cumulative cost), any order. Ties go to the later year. */
  function yearOf(tabs) {
    const s = tabs.filter((t) => t.date).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!s.length) return null;
    const y0 = +s[0].date.slice(0, 4), y1 = +s[s.length - 1].date.slice(0, 4);
    let best = y1, bestV = -Infinity, prev = 0;
    for (let y = y0; y <= y1; y++) {
      const upTo = s.filter((t) => t.date <= y + '-12-31'); const cum = upTo.length ? n(upTo[upTo.length - 1].act) : 0;
      const spent = cum - prev; prev = cum;
      if (spent >= bestV) { bestV = spent; best = y; }
    }
    return best;
  }

  const sizeOf = (c) => (c < 50000 ? 'Under $50k' : c < 250000 ? '$50k-$250k' : c <= 1000000 ? '$250k-$1M' : 'Over $1M');
  const jobNo = (name) => (String(name || '').match(/^\s*(\d{3,6})\b/) || [])[1] || '';
  const jobName = (name) => String(name || '').replace(/^\s*\d{3,6}\s*[-–—:.]?\s*/, '').trim().slice(0, 160);

  /** May the sync write this row? New rows, rows the sync wrote before, and rows still open. Never a finished hand-loaded row. */
  const canWrite = (existing) => !existing || existing.source === 'crew-sync' || existing.status === 'open';

  /**
   * sheets: [{ name, date: 'YYYY-MM-DD', values }] (dated job cost tabs); job: { name, gc_name, addr }; budget: job_budget.labor (for retention);
   * existing: the job's current job_results row or null. Returns { row, insert } to write, or null (nothing to write / not allowed).
   */
  function build(sheets, job, budget, existing) {
    const no = jobNo(job && job.name); if (!no || !canWrite(existing)) return null;
    const tabs = (sheets || []).filter((s) => s && s.date).slice().sort((a, b) => (a.date < b.date ? -1 : 1))
      .map((s) => ({ name: s.name, date: s.date, p: parseTab(s.values || []) })).filter((t) => t.p);
    if (!tabs.length) return null;
    const last = tabs[tabs.length - 1], T = totals(last.p), codes = {}, sum = { bl: 0, l: 0, bm: 0, m: 0, bt: 0, t: 0, bo: 0, o: 0 };
    Object.keys(last.p.codes).forEach((k) => {
      const [e, a] = last.p.codes[k]; codes[k] = [r2(e), r2(a)];
      if (LAB.has(k)) { sum.bl += e; sum.l += a; } else if (MAT.has(k)) { sum.bm += e; sum.m += a; } else if (k === '124') { sum.bt += e; sum.t += a; } else { sum.bo += e; sum.o += a; }
    });
    const ret = !!(budget && budget.board && budget.board.retention && budget.board.retention.on);
    const contract = r2(Math.max(T[2], T[3]));
    const row = {
      job_no: no, status: ret ? 'done' : 'open', year: yearOf(tabs.map((t) => ({ date: t.date, act: totals(t.p)[1] }))),
      start_date: tabs[0].date, finish_date: last.date, as_of: String(last.name).slice(0, 60),
      contract, billed: r2(T[3]), bid_cost: T[0] ? r2(T[0]) : null, cost: r2(T[1]),
      bid_labor: r2(sum.bl), labor: r2(sum.l), bid_mat: r2(sum.bm), mat: r2(sum.m), bid_travel: r2(sum.bt), travel: r2(sum.t), bid_other: r2(sum.bo), other: r2(sum.o),
      codes, size: sizeOf(contract), source: 'crew-sync', updated_at: new Date().toISOString(),
    };
    if (!existing) Object.assign(row, { name: jobName(job.name) || no, gc: (job.gc_name || '').trim().slice(0, 120) || null, loc: (job.addr || '').trim().slice(0, 120) || null });
    return { row, insert: !existing };
  }

  const api = { LAB, MAT, parseTab, totals, yearOf, sizeOf, jobNo, jobName, canWrite, build };
  globalThis.JobRes = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

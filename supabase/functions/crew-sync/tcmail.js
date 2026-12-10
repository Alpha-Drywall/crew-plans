/* supabase/functions/crew-sync/tcmail.js: the Alpha Time Cards mailbox (timecards@alpha-drywall.com).
   PURE LOGIC: no network, no database, no clock (callers pass "now"). Same input -> same output.
   Loading
     Deno (crew-sync/index.ts: import './tcmail.js')  -> globalThis.TcMail
     Node / tests (require)                            -> module.exports
   What goes to the mailbox (crew-sync actions 'timecards' / 'receipts' and the nightly 'all'):
     1. every submitted time card: one email per card (submitted again = one "Updated" email), hours per worker day by day, the job / code
        totals, each worker's receipts for the pay period (what to reimburse) and a link to the Excel file it was filed in. Hours only, no wages.
        A card that has a PDF (Ken's banked-hours card) has it attached.
     2. every receipt, once it is filed in OFFICE FOLDERS/Receipts/<year>: one email with the filed copy (info strip + photo) attached
        (edited later = one "Updated" email).
   Teams: each card's email is followed by a short Teams post to office_settings 'tc_mail'.teams (default office@alpha-drywall.com, the
     Alpha Office account Shayla uses); '' or [] turns it off. See teamsTo below.
   Settings: office_settings 'tc_mail' = {to, since}. Nothing is emailed until it exists (docs/timecards-mail.sql adds it), and only cards and
   receipts turned in after "since" are emailed, so turning it on doesn't send the whole history. Status: timecards.mail_* / expense_filing.mail_*. */
(function () {
  const TO = 'timecards@alpha-drywall.com';
  const DAY_OFFSETS = [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 12, 13];
  const num = (v) => { const n = Number(v); return isFinite(n) ? n : 0; };
  const r2 = (n) => Math.round(n * 100) / 100;
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const isoAdd = (iso, d) => { const t = new Date(String(iso).slice(0, 10) + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
  const md = (iso) => { const [, m, d] = String(iso).split('-'); return +m + '/' + +d; };
  const mdy = (iso) => { const [y, m, d] = String(iso).split('-'); return +m + '/' + +d + '/' + y.slice(2); };
  const after = (a, b) => !!a && (!b || String(a) > String(b));
  const okMail = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || '').trim());
  const money = (c) => '$' + (num(c) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  /** The mailbox settings, cleaned. null when emailing is off (no settings row, or a blank / bad address). */
  function mailSet(v) {
    const o = v && typeof v === 'object' ? v : null; if (!o) return null;
    const to = String(o.to === undefined ? TO : o.to || '').trim(); if (!okMail(to)) return null;
    const from = okMail(o.from) ? String(o.from).trim() : to;
    return { to, from, since: o.since ? String(o.since) : '' };
  }

  /** Does this card still need its email? 'new' | 'updated' | null. Submitted cards only, turned in after "since", 4 tries. */
  function cardTodo(c, set) {
    if (!set || !c || c.status !== 'submitted' || !c.submitted_at) return null;
    if (set.since && String(c.submitted_at) < set.since) return null;
    if (c.mail_sent_at && !after(c.submitted_at, c.mail_sent_at)) return null;
    // waits for the Excel filing (so the email can link the file), unless filing gave up (6 tries)
    if (!(c.filed_at && !after(c.submitted_at, c.filed_at)) && num(c.file_tries) < 6) return null;
    // tries count since the last submit: a new submit after a give-up starts over
    if (num(c.mail_tries) >= 4 && !(c.mail_tried_at && after(c.submitted_at, c.mail_tried_at))) return null;
    return c.mail_sent_at ? 'updated' : 'new';
  }
  const hrsOf = (l) => num(l && l.hrs);
  function workerHrs(w) { let t = 0; for (const k of Object.keys((w && w.days) || {})) for (const l of w.days[k] || []) if (l && l.kind !== 'off') t += hrsOf(l); return r2(t); }
  /** "Time card – Hugo Aguas – 11/25–12/8/26" (+ " (updated)") */
  function cardSubject(c, kind) {
    const s = String(c.period_start).slice(0, 10), e = isoAdd(s, 13);
    return 'Time card – ' + (String(c.foreman || '').trim() || 'Foreman') + ' – ' + md(s) + '–' + mdy(e) + (kind === 'updated' ? ' (updated)' : '');
  }
  /** The email body: per worker, each day's lines (job, name, code, hours), the job / code totals, receipts; then where the Excel is. */
  function cardHtml(c, opt) {
    const o = opt || {}, s = String(c.period_start).slice(0, 10), e = isoAdd(s, 13);
    const rc = o.receipts || {}, links = o.links || {};
    const key = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const td = 'style="border:1px solid #ccc;padding:3px 6px"', th = 'style="border:1px solid #ccc;padding:3px 6px;background:#f2f2f2;text-align:left"';
    const ws = (c.workers || []).filter(Boolean);
    let tot = 0; ws.forEach((w) => { tot += workerHrs(w); });
    let h = '<p><b>' + esc(cardSubject(c, o.kind)) + '</b><br>' + ws.length + ' worker' + (ws.length === 1 ? '' : 's') + ' · ' + r2(tot) + ' hrs · submitted ' + esc(o.submittedText || '') + '</p>';
    for (const w of ws) {
      const sub = String(w.sub || '').trim();
      h += '<p style="margin:14px 0 4px"><b>' + esc(w.name || 'Worker') + '</b>' + (sub ? ' (' + esc(sub) + ')' : '') + ' – ' + workerHrs(w) + ' hrs</p>';
      const rows = []; const sum = new Map();
      for (let d = 0; d < 12; d++) {
        const L = ((w.days && w.days[d]) || []).filter((l) => l && l.kind !== 'off' && hrsOf(l) > 0);
        L.forEach((l) => {
          const job = l.kind === 'vac' ? '' : String(l.job || ''), name = l.kind === 'vac' ? 'Vacation' : String(l.name || '');
          rows.push('<tr><td ' + td + '>' + esc(mdy(isoAdd(s, DAY_OFFSETS[d]))) + '</td><td ' + td + '>' + esc(job) + '</td><td ' + td + '>' + esc(name) + '</td><td ' + td + '>' + esc(l.code || '') + '</td><td ' + td + ' align="right">' + r2(hrsOf(l)).toFixed(2) + '</td></tr>');
          const k = job + '|' + String(l.code || ''); const x = sum.get(k) || { job: job || name, code: String(l.code || ''), h: 0 }; x.h += hrsOf(l); sum.set(k, x);
        });
      }
      if (!rows.length) { h += '<p style="margin:0;color:#777">No hours this period.</p>'; }
      else {
        h += '<table style="border-collapse:collapse;font-size:13px"><tr><th ' + th + '>Date</th><th ' + th + '>Job #</th><th ' + th + '>Job name</th><th ' + th + '>Code</th><th ' + th + '>Hours</th></tr>' + rows.join('') + '</table>';
        h += '<p style="margin:4px 0;font-size:13px">' + [...sum.values()].map((x) => esc(x.job) + ' / ' + esc(x.code || '–') + ': ' + r2(x.h).toFixed(2) + ' hrs').join(' · ') + '</p>';
      }
      const r = rc[key(w.name)];
      if (r && r.n > 0) {
        h += '<p style="margin:4px 0;font-size:13px"><b style="color:' + (r.own > 0 ? '#c00000' : '#000') + '">Receipts: ' + (r.own > 0 ? 'reimburse ' + money(r.own) : 'Alpha card, nothing owed') + '</b>';
        (r.items || []).slice().sort((a, b) => String(a.d).localeCompare(String(b.d))).forEach((i) => {
          const u = i.id && links[i.id];
          h += '<br>• ' + esc(md(i.d) + ' ' + (i.vendor || 'receipt') + ' ' + money(i.cents) + ' – ' + (i.own ? 'own money, pay back' : 'Alpha card')) + (u && /^https:\/\//.test(u) ? ' <a href="' + esc(u) + '">receipt</a>' : '');
        });
        h += '</p>';
      }
    }
    if (o.fileName) h += '<p style="margin-top:14px">Filed in Excel: ' + (o.fileUrl && /^https:\/\//.test(o.fileUrl) ? '<a href="' + esc(o.fileUrl) + '">' + esc(o.fileName) + '</a>' : esc(o.fileName)) + '</p>';
    h += '<p style="color:#777;font-size:12px">Sent by Alpha Operations. Hours only; rates and totals are on the printed time cards.</p>';
    return h;
  }

  /** Teams copy of each submitted card (Ken, Dec 10: "send to folder as normal and also send to Shayla in Teams"; Shayla uses the Alpha Office
      account). office_settings 'tc_mail'.teams: an address or a list. Not set = office@alpha-drywall.com; '' or [] = no Teams copy.
      It goes out right after the card's email, from the Microsoft login connected in the app, in its 1:1 chat with each address. */
  const TEAMS_TO = 'office@alpha-drywall.com';
  function teamsTo(v) {
    const o = v && typeof v === 'object' ? v : {};
    const raw = o.teams === undefined ? [TEAMS_TO] : Array.isArray(o.teams) ? o.teams : String(o.teams || '').split(/[,;\s]+/);
    const out = []; for (const x of raw) { const e = String(x || '').trim().toLowerCase(); if (okMail(e) && !out.includes(e)) out.push(e); }
    return out;
  }
  /** Who still gets the Teams copy of this card: skips an address the card's own PDF already goes to in Teams (same chat, same card). */
  function teamsFor(c, list) {
    const own = c && c.pdf_path && c.teams_to ? String(c.teams_to).trim().toLowerCase() : '';
    return (list || []).filter((e) => e !== own);
  }
  /** The Teams post: one line per worker (hours, by job / code), receipts, the Excel link. Hours only, like the email. Short, so a big crew fits. */
  function cardTeamsHtml(c, opt) {
    const o = opt || {}, rc = o.receipts || {}, links = o.links || {};
    const key = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const ws = (c.workers || []).filter(Boolean);
    let tot = 0; ws.forEach((w) => { tot += workerHrs(w); });
    let h = '<p><b>' + esc(cardSubject(c, o.kind)) + '</b><br>' + ws.length + ' worker' + (ws.length === 1 ? '' : 's') + ' · ' + r2(tot) + ' hrs' + (o.submittedText ? ' · submitted ' + esc(o.submittedText) : '') + '</p><p>';
    ws.forEach((w, i) => {
      const sum = new Map();
      for (let d = 0; d < 12; d++) ((w.days && w.days[d]) || []).filter((l) => l && l.kind !== 'off' && hrsOf(l) > 0).forEach((l) => {
        const job = l.kind === 'vac' ? 'Vacation' : String(l.job || l.name || ''), k = job + '|' + String(l.code || ''); const x = sum.get(k) || { job, code: String(l.code || ''), h: 0 }; x.h += hrsOf(l); sum.set(k, x);
      });
      const sub = String(w.sub || '').trim();
      h += (i ? '<br>' : '') + '<b>' + esc(w.name || 'Worker') + '</b>' + (sub ? ' (' + esc(sub) + ')' : '') + ': ' + workerHrs(w) + ' hrs' +
        (sum.size ? ' (' + [...sum.values()].map((x) => esc(x.job || '?') + (x.code ? ' / ' + esc(x.code) : '') + ' ' + r2(x.h)).join(', ') + ')' : '');
      const r = rc[key(w.name)];
      if (r && r.n > 0) h += '<br>&nbsp;&nbsp;Receipts: ' + (r.own > 0 ? '<b>reimburse ' + money(r.own) + '</b>' : 'Alpha card, nothing owed') +
        (r.items || []).filter((x) => x.id && links[x.id] && /^https:\/\//.test(links[x.id])).map((x) => ' <a href="' + esc(links[x.id]) + '">' + esc(md(x.d) + ' ' + (x.vendor || 'receipt')) + '</a>').join('');
    });
    h += '</p>';
    if (o.fileName) h += '<p>Excel: ' + (o.fileUrl && /^https:\/\//.test(o.fileUrl) ? '<a href="' + esc(o.fileUrl) + '">' + esc(o.fileName) + '</a>' : esc(o.fileName)) + '</p>';
    return h;
  }

  /** Does this receipt still need its email? 'new' | 'updated' | null. Waits until the photo is filed (so the filed copy can be attached). */
  function rcptTodo(r, f, set) {
    const F = f || {};
    if (!set || !r || r.deleted_at || !r.created_at) return null;
    if (set.since && String(r.created_at) < set.since) return null;
    if (r.receipt_path && !(F.filed_ver && !after(r.updated_at, F.filed_ver))) return null;
    if (F.mail_ver && !after(r.updated_at, F.mail_ver)) return null;
    if (num(F.mail_tries) >= 4 && !(F.mail_tried_ver && after(r.updated_at, F.mail_tried_ver))) return null;
    return F.mail_ver ? 'updated' : 'new';
  }
  /** "Receipt – Juan Romero – 11/30/26 Maverik $64.10 – REIMBURSE" */
  function rcptSubject(r, kind) {
    const who = String((r && (r.payee_name || r.user_name)) || '').trim() || 'Someone';
    const d = /^\d{4}-\d{2}-\d{2}/.test(String(r && r.date)) ? mdy(String(r.date).slice(0, 10)) : 'no date';
    const amt = num(r && r.amount) > 0 ? ' ' + money(Math.round(num(r.amount) * 100)) : '';
    return 'Receipt – ' + who + ' – ' + d + ' ' + (String((r && r.vendor) || '').trim() || 'receipt') + amt + ' – ' + (r && r.paid_with === 'own' ? 'REIMBURSE' : 'Alpha card') + (kind === 'updated' ? ' (updated)' : '');
  }

  const api = { TO, mailSet, cardTodo, cardSubject, cardHtml, workerHrs, rcptTodo, rcptSubject, TEAMS_TO, teamsTo, teamsFor, cardTeamsHtml };
  globalThis.TcMail = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

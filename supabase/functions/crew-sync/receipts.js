/* supabase/functions/crew-sync/receipts.js: receipt filing (OFFICE FOLDERS/Receipts/<year>) and the Teams note to the office.
   PURE LOGIC: no network, no database, no clock (callers pass "now"). Same input -> same output.
   Loading
     Deno (crew-sync/index.ts: import './receipts.js')  -> globalThis.Rcpt
     Node / tests (require)                              -> module.exports
   What happens to a receipt (expenses row), done by crew-sync action 'receipts' (and the nightly 'all'):
     1. its photo is copied to  OFFICE FOLDERS/Receipts/<year of the receipt date>/<M-D-YY> <Vendor> $<amount> <First name>.jpg
        (an edit later re-files the same file and renames it if the name changed; a deleted receipt's file stays, the office may have entered it)
     2. a Teams message goes to the office address (office_settings 'receipts'.teams_to, default office@alpha-drywall.com), in the same 1:1 chat
        the time card PDF uses: who turned it in, the job, cost code, store, amount, card or reimburse, the photo, and a link to the filed copy.
        An edit after it was sent sends one "Updated" note; deleting it after it was sent sends one "Deleted" note.
     Receipts turned in before the office turned this on (settings.since) are filed but not sent in Teams.
   Status lives in public.expense_filing (one row per receipt), never on the expenses row, so filing never touches what people typed. */
(function () {
  const ROOT = 'OFFICE FOLDERS/Receipts';
  const pad = (n) => String(n);
  const BAD = /["*:<>?\/\\|#%\u0000-\u001f]/g;
  const clean = (s, max) => String(s == null ? '' : s).replace(BAD, ' ').replace(/\s+/g, ' ').trim().slice(0, max).replace(/[ .]+$/, '');
  const money = (a) => { const n = Number(a); return n > 0 ? '$' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''; };
  const ymd = (d) => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? { y: m[1], m: +m[2], d: +m[3] } : null; };
  /** The person the receipt is for (a foreman can turn one in for a crew member). */
  function rcptPerson(r) { return String((r && (r.payee_name || r.user_name)) || '').trim() || 'Someone'; }
  function rcptFirst(r) { return clean(rcptPerson(r).split(/\s+/)[0], 30) || 'Someone'; }
  /** Folder for the receipt's year: OFFICE FOLDERS/Receipts/2026 */
  function rcptFolder(r) { const t = ymd(r && r.date); return ROOT + '/' + (t ? t.y : 'Undated'); }
  /** 11-30-26 Maverik $64.10 Juan.jpg (vendor and amount left out when blank) */
  function rcptFileName(r) {
    const t = ymd(r && r.date);
    const parts = [t ? pad(t.m) + '-' + pad(t.d) + '-' + t.y.slice(2) : 'undated', clean(r && r.vendor, 40), money(r && r.amount), rcptFirst(r)].filter(Boolean);
    return parts.join(' ') + '.jpg';
  }
  function rcptPath(r) { return rcptFolder(r) + '/' + rcptFileName(r); }
  // same names as the app's Expenses cost code picker (EXP_CC in index.html; expenses-test checks they match)
  const CODES = { '001': '001 Office', '111': '111 Framing', '121': '121 Hanging / Board', '131': '131 Finishing', '141': '141 Misc / Clean / Sup', '151': '151 Acoustical', '161': '161 Insulation', '171': '171 Extra work' };
  function rcptCode(c) { c = String(c || '').trim(); return c ? (CODES[c] || c) : ''; }
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  /** The Teams note. kind: 'new' | 'updated' | 'deleted'. imgRef: hosted image id to show the photo inline (or null). */
  function rcptTeamsHtml(r, opt) {
    const o = opt || {}, kind = o.kind || 'new', t = ymd(r && r.date);
    const head = kind === 'deleted' ? 'Receipt DELETED (don’t enter it)' : kind === 'updated' ? 'Receipt UPDATED' : 'Receipt';
    const who = rcptPerson(r) + (r && r.entered_by_name ? ' (entered by ' + r.entered_by_name + ')' : '');
    const line = [t ? t.m + '/' + t.d + '/' + t.y.slice(2) : '', String((r && r.vendor) || '').trim() || '(no store)', money(r && r.amount) || 'no amount'].filter(Boolean).join(' · ');
    const job = String((r && r.job_name) || '').trim() || 'No job (office)';
    const rows = [['From', who], ['Receipt', line], ['Job', job], ['Cost code', rcptCode(r && r.cost_code) || '–'],
      ['Paid with', r && r.paid_with === 'own' ? 'Own money – reimburse' : 'Alpha card'], ['Category', (r && r.category) || 'Other']];
    if (r && String(r.note || '').trim()) rows.push(['Note', String(r.note).trim()]);
    let h = '<p><b>🧾 ' + esc(head) + '</b></p><p>' + rows.map(([k, v]) => '<b>' + esc(k) + ':</b> ' + esc(v)).join('<br>') + '</p>';
    if (o.fileUrl) h += '<p><a href="' + esc(o.fileUrl) + '">Filed copy: ' + esc(o.fileName || 'receipt') + '</a></p>';
    else if (kind !== 'deleted' && !(r && r.receipt_path)) h += '<p><i>No photo was turned in with this receipt.</i></p>';
    if (o.imgRef && kind !== 'deleted') h += '<p><img src="../hostedContents/' + esc(o.imgRef) + '/$value" alt="Receipt photo" style="max-width:360px"></p>';
    return h;
  }
  const after = (a, b) => !!a && (!b || String(a) > String(b));
  /** What the server still has to do for one receipt. f = its expense_filing row (or null). since = ISO time the office turned Teams on. */
  function rcptTodo(r, f, opt) {
    const o = opt || {}, F = f || {}, del = !!(r && r.deleted_at);
    const file = !del && !!(r && r.receipt_path) && rcptTries(r, F, 'file') < 6 && (!F.filed_ver || after(r.updated_at, F.filed_ver));
    const sendOn = !!o.to && !!o.since && !!(r && r.created_at) && String(r.created_at) >= String(o.since) && rcptTries(r, F, 'teams') < 4;
    let teams = null;
    if (sendOn) {
      if (del) teams = F.teams_sent_at && !F.teams_deleted_at ? 'deleted' : null;
      else if (!F.teams_sent_at) teams = 'new';
      else if (after(r.updated_at, F.teams_ver)) teams = 'updated';
    }
    // with a photo, the note waits until the photo is filed (the server files first, then asks again), so it can link the filed copy
    if (teams && teams !== 'deleted' && file) teams = null;
    return { file, teams };
  }
  function num(v) { const n = Number(v); return isFinite(n) ? n : 0; }
  /** Failed tries that still count: an edit after the last try (the receipt's updated_at is newer than the status row's) starts over at 0,
      so a receipt whose filing gave up (e.g. its photo never uploaded) is filed again once someone fixes it. kind: 'file' | 'teams'. */
  function rcptTries(r, f, kind) { const F = f || {}; if (F.updated_at && after(r && r.updated_at, F.updated_at)) return 0; return num(F[kind + '_tries']); }
  const api = { ROOT, rcptPerson, rcptFirst, rcptFolder, rcptFileName, rcptPath, CODES, rcptCode, rcptTeamsHtml, rcptTodo, rcptTries, money };
  globalThis.Rcpt = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

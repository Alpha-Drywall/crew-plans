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
  function rcptFileName(r, ext) {
    const t = ymd(r && r.date);
    const parts = [t ? pad(t.m) + '-' + pad(t.d) + '-' + t.y.slice(2) : 'undated', clean(r && r.vendor, 40), money(r && r.amount), rcptFirst(r)].filter(Boolean);
    return parts.join(' ') + '.' + (ext || 'jpg');
  }
  /** Width / height / color channels of a JPEG (from its SOF marker), or null when it isn't a JPEG we can place in a PDF. */
  function jpegInfo(b) {
    if (!b || b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null;
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xFF) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7) || m === 0xFF) { i++; continue; }
      const len = (b[i + 2] << 8) | b[i + 3];
      if ((m >= 0xC0 && m <= 0xC3) || (m >= 0xC5 && m <= 0xC7) || (m >= 0xC9 && m <= 0xCB) || (m >= 0xCD && m <= 0xCF)) {
        const h = (b[i + 5] << 8) | b[i + 6], w = (b[i + 7] << 8) | b[i + 8], c = b[i + 9];
        return w > 0 && h > 0 && (c === 1 || c === 3) ? { w, h, c } : null;
      }
      i += 2 + len;
    }
    return null;
  }
  /** The lines of the info strip on the filed copy (no wages; only what is on the receipt itself). */
  function rcptStrip(r) {
    const t = ymd(r && r.date);
    const who = rcptPerson(r) + (r && r.entered_by_name ? ' (entered by ' + r.entered_by_name + ')' : '');
    const l1 = [t ? t.m + '/' + t.d + '/' + t.y.slice(2) : 'No date', String((r && r.vendor) || '').trim() || '(no store)', money(r && r.amount) || 'no amount', who].join('  |  ');
    const l2 = ['Job: ' + (String((r && r.job_name) || '').trim() || 'No job (office)'), 'Cost code: ' + (rcptCode(r && r.cost_code) || '-'),
      r && r.paid_with === 'own' ? 'Own money - REIMBURSE' : 'Alpha card', (r && r.category) || 'Other'].join('  |  ');
    const note = String((r && r.note) || '').replace(/\s+/g, ' ').trim();
    return [l1, l2].concat(note ? ['Note: ' + note] : []).map((x) => x.length > 100 ? x.slice(0, 99) + '...' : x);
  }
  /** The filed copy: a one-page PDF with the info strip on top and the receipt photo under it (the JPEG goes in as is, nothing is re-compressed).
      Returns null when the photo isn't a JPEG we can read; then the photo itself is filed. */
  function rcptPdf(r, jpg) {
    const J = jpegInfo(jpg); if (!J) return null;
    const W = 612, M = 20, lines = rcptStrip(r), stripH = 18 + lines.length * 15;
    const sc = Math.min((W - 2 * M) / J.w, 1400 / J.h), iw = J.w * sc, ih = J.h * sc, H = Math.ceil(M + stripH + ih + M);
    const hex = (str) => '<' + Array.from(str).map((ch) => { const c = ch.charCodeAt(0); return (c >= 32 && c < 256 ? c : 63).toString(16).padStart(2, '0'); }).join('') + '>';
    let y = H - M - 14, txt = '0.95 0.95 0.95 rg ' + M + ' ' + (H - M - stripH) + ' ' + (W - 2 * M) + ' ' + stripH + ' re f 0 0 0 rg BT ';
    lines.forEach((ln, k) => { txt += '/F' + (k === 0 ? 2 : 1) + ' ' + (k === 0 ? 11 : 10) + ' Tf 1 0 0 1 ' + (M + 8) + ' ' + y.toFixed(1) + ' Tm ' + hex(ln) + ' Tj '; y -= 15; });
    txt += 'ET q ' + iw.toFixed(2) + ' 0 0 ' + ih.toFixed(2) + ' ' + ((W - iw) / 2).toFixed(2) + ' ' + M + ' cm /Im1 Do Q';
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> /XObject << /Im1 7 0 R >> >> /Contents 4 0 R >>',
      '<< /Length ' + txt.length + ' >>\nstream\n' + txt + '\nendstream',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      null];
    const parts = [], offs = []; let pos = 0;
    const add = (x) => { const u = typeof x === 'string' ? Uint8Array.from(x, (ch) => ch.charCodeAt(0) & 255) : x; parts.push(u); pos += u.length; };
    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    objs.forEach((o, k) => {
      offs.push(pos);
      if (o) add((k + 1) + ' 0 obj\n' + o + '\nendobj\n');
      else { add((k + 1) + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + J.w + ' /Height ' + J.h + ' /ColorSpace /' + (J.c === 1 ? 'DeviceGray' : 'DeviceRGB') + ' /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpg.length + ' >>\nstream\n'); add(jpg); add('\nendstream\nendobj\n'); }
    });
    const xref = pos;
    add('xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    const out = new Uint8Array(pos); let o = 0; parts.forEach((u) => { out.set(u, o); o += u.length; });
    return out;
  }
  function rcptPath(r) { return rcptFolder(r) + '/' + rcptFileName(r); }
  // same names as the app's Expenses cost code picker (EXP_CC in index.html; expenses-test checks they match)
  const CODES = { '001': '001 Office', '111': '111 Framing', '121': '121 Hanging / Board', '124': '124 Travel (gas/hotel)', '131': '131 Finishing', '141': '141 Misc / Clean / Sup', '151': '151 Acoustical', '161': '161 Insulation', '171': '171 Extra work' };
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
  const api = { ROOT, rcptPerson, rcptFirst, rcptFolder, rcptFileName, rcptPath, CODES, rcptCode, rcptTeamsHtml, rcptTodo, rcptTries, money, jpegInfo, rcptStrip, rcptPdf };
  globalThis.Rcpt = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

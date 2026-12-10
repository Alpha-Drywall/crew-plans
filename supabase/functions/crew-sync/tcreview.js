/* supabase/functions/crew-sync/tcreview.js: final review of a pay period's time cards before they go to Shayla (Alpha Office).
   PURE LOGIC: no network, no database, no clock (callers pass "today" / "now"). Same input -> same output.
   Loading
     Deno (crew-sync/index.ts: import './tcreview.js')  -> globalThis.TcReview  (needs tcmail.js loaded first)
     Node / tests (require)                              -> module.exports
   The flow (Ken, Dec 10, from Josh: "after all time submitted notify them for final review"; "rob or josh will make changes as needed and hit
   submit and then they all go to shayla"):
     1. Each card is filed in its folder and emailed to timecards@ on submit, as before (tcmail.js). Nothing goes to Shayla per card.
     2. Once every expected card for the period is in (the same people as the app's Missing time cards box), the server posts ONCE in Teams to
        the reviewers (Rob and Josh): "All N time cards for 11/25 - 12/8 are in. Final review in the app."
     3. If the period has ended and cards are still missing, the server posts ONCE to the reviewers who is still missing (Excel foremen never
        turn in an app card, so "all in" may never come). The office can also press "Ask for final review" in the app any time.
     4. Rob or Josh fix what's needed in the app, then press "Send all to Shayla": ONE Teams post to Alpha Office with every submitted card of
        the period (hours by job / code, receipts to pay back, Excel links). Hours only, no wages.
   Teams posts come from the Microsoft login connected in the app (1:1 chat with each person); a reviewer who IS that login is skipped.
   State: office_settings 'tc_review' = {reviewers?:[emails], to?:email, p:{<period start>:{allin_at, missing_at, review_at, review_by,
   sent_at, sent_by, sent_n}}}. No new table or column. */
(function () {
  const REVIEWERS = ['rob@alpha-drywall.com', 'josh@alpha-drywall.com'];
  const OFFICE = 'office@alpha-drywall.com';
  const APP = 'https://alpha-drywall.github.io/crew-plans/';
  const ANCHOR = '2026-09-30';
  const okMail = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || '').trim());
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const isoAdd = (iso, d) => { const t = new Date(String(iso).slice(0, 10) + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
  const days = (a, b) => Math.round((Date.parse(String(b).slice(0, 10) + 'T12:00:00Z') - Date.parse(String(a).slice(0, 10) + 'T12:00:00Z')) / 864e5);
  const md = (iso) => { const [, m, d] = String(iso).split('-'); return +m + '/' + +d; };
  const perText = (per) => md(per) + ' – ' + md(isoAdd(per, 13));
  const key = (n) => String(n || '').trim().toLowerCase();
  const mails = (v, def) => { const raw = v === undefined ? def : Array.isArray(v) ? v : String(v || '').split(/[,;\s]+/); const out = []; for (const x of raw) { const e = String(x || '').trim().toLowerCase(); if (okMail(e) && !out.includes(e)) out.push(e); } return out; };

  /** settings, cleaned: reviewers (default Rob + Josh, [] = off), to (default Alpha Office), p (per-period state) */
  function settings(v) {
    const o = v && typeof v === 'object' ? v : {};
    return { reviewers: mails(o.reviewers, REVIEWERS), to: mails(o.to, [OFFICE])[0] || '', p: o.p && typeof o.p === 'object' ? o.p : {} };
  }
  /** The pay period (Wed start, 14 days) a day falls in. Same anchor as the app (TC_ANCHOR). */
  function periodOf(iso) { return isoAdd(ANCHOR, Math.floor(days(ANCHOR, iso) / 14) * 14); }
  /** Periods the server still looks at on a day: this one and the one before (cards for a period are often turned in after it ends). */
  function periodsToCheck(today) { const p = periodOf(today); return [isoAdd(p, -14), p]; }

  /** Same person: same name, or same first name when one side is only a first name. Same rule as the app (tcNameMatch). */
  function nameMatch(a, b) { a = key(a).replace(/\s+/g, ' '); b = key(b).replace(/\s+/g, ' '); if (!a || !b) return false; if (a === b) return true; const x = a.split(' '), y = b.split(' '); return x[0] === y[0] && (x.length === 1 || y.length === 1); }
  function hrs(c) { let t = 0; for (const w of (c && c.workers) || []) for (const k of Object.keys((w && w.days) || {})) for (const l of w.days[k] || []) if (l && l.kind !== 'off') t += Number(l.hrs) || 0; return Math.round(t * 100) / 100; }
  /** Who should turn in a card for the period, with st = in | draft | none | nologin | skip. The same people and rules as the app's
      Missing time cards box (tcMissRows): foreman logins, anyone with a card in the 6 weeks before, names the office added; skips per period. */
  function rows(per, fms, cards, set) {
    set = set || {}; const skip = new Set(((set.skip || {})[per]) || []), P = [], from = isoAdd(per, -42);
    const add = (o) => { if (!o.name && !o.uid) return; const ex = P.find((p) => (o.uid && p.uid === o.uid) || (!(o.uid && p.uid) && nameMatch(p.name, o.name))); if (ex) { if (!ex.uid && o.uid) ex.uid = o.uid; if (!ex.email && o.email) ex.email = o.email; if (!ex.name) ex.name = o.name; return; } P.push({ uid: o.uid || null, name: String(o.name || '').trim(), email: o.email || '' }); };
    (fms || []).forEach((f) => add({ uid: f.user_id, name: f.name, email: f.email }));
    (cards || []).filter((c) => c.period_start <= per && c.period_start >= from).sort((a, b) => (a.period_start < b.period_start ? 1 : -1)).forEach((c) => add({ uid: c.owner, name: c.foreman }));
    (set.expect || []).forEach((e) => add({ name: e.name, email: e.email }));
    return P.map((p) => {
      const c = (cards || []).find((x) => x.period_start === per && (p.uid ? x.owner === p.uid : nameMatch(x.foreman, p.name))) || null;
      const st = c && c.status === 'submitted' ? 'in' : skip.has(key(p.name)) ? 'skip' : c && hrs(c) > 0 ? 'draft' : !p.uid ? 'nologin' : 'none';
      return Object.assign(p, { card: c, st });
    });
  }
  const missing = (R) => (R || []).filter((r) => r.st === 'draft' || r.st === 'none' || r.st === 'nologin');
  const inN = (R) => (R || []).filter((r) => r.st === 'in').length;

  /** What the server still has to post for a period: 'allin' (every card in, once), 'missing' (period over a day, cards still missing, once,
      never after 'allin'), or null. Nothing for a period with no card in, or more than 10 days after it ended (no old news). */
  function todo(per, R, st, today) {
    st = st || {}; const end = isoAdd(per, 13), late = days(end, today);
    if (late > 10 || !inN(R)) return null;
    if (!missing(R).length) return st.allin_at ? null : 'allin';
    if (late >= 1 && !st.missing_at && !st.allin_at) return 'missing';
    return null;
  }
  const ST = { draft: 'started, not submitted', none: 'nothing yet', nologin: 'no app login (Excel?)' };
  /** Teams post to the reviewers. kind: allin | missing | ask (an office person pressed Ask for final review). by = who pressed it. */
  function reviewHtml(kind, per, R, by) {
    const miss = missing(R), n = inN(R);
    let h = '<p><b>' + (kind === 'allin' ? 'All ' + n + ' time card' + (n === 1 ? ' is' : 's are') + ' in for ' + perText(per) + '. Ready for final review.' :
      'Time cards ' + perText(per) + ': ' + n + ' of ' + (n + miss.length) + ' in' + (kind === 'ask' ? '. Final review, please.' : '. The pay period is over.')) + '</b></p>';
    const ins = R.filter((r) => r.st === 'in').map((r) => esc(r.name));
    if (ins.length) h += '<p>In: ' + ins.join(', ') + '</p>';
    if (miss.length) h += '<p>Missing: ' + miss.map((r) => esc(r.name) + ' (' + ST[r.st] + ')').join(', ') + '</p>';
    h += '<p>Open <a href="' + APP + '">Alpha Operations</a> → ⏱ Time cards, fix what\'s needed, then press <b>Send all to Shayla</b>.' + (by ? ' (Sent by ' + esc(by) + '.)' : '') + '</p>';
    return h;
  }
  /** Teams post to Alpha Office: every submitted card of the period. cardHtml(c) = the card's own block (TcMail.cardTeamsHtml). */
  function officeHtml(per, cards, cardHtml, by) {
    const L = (cards || []).filter((c) => c && c.status === 'submitted' && c.period_start === per).sort((a, b) => String(a.foreman || '').localeCompare(String(b.foreman || '')));
    return '<p><b>Time cards ' + perText(per) + ': ' + L.length + ' card' + (L.length === 1 ? '' : 's') + ', reviewed' + (by ? ' by ' + esc(by) : '') + '.</b></p>' + L.map((c) => cardHtml(c)).join('');
  }
  /** Keep the last 12 weeks of period state. */
  function prune(p, today) { const keep = isoAdd(periodOf(today), -84), o = {}; Object.keys(p || {}).forEach((k) => { if (k >= keep) o[k] = p[k]; }); return o; }
  /** Reviewer list for a send: drop the connected login itself (a 1:1 chat with yourself can't be made). */
  function sendList(list, me) { const m = key(me); return (list || []).filter((e) => key(e) !== m); }

  const api = { REVIEWERS, OFFICE, APP, settings, periodOf, periodsToCheck, nameMatch, rows, missing, inN, todo, reviewHtml, officeHtml, prune, sendList, perText };
  globalThis.TcReview = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

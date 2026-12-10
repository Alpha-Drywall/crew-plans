/* supabase/functions/crew-sync/pinping.js: Teams note to the office when someone drops an Issue, Question or Extra work pin on a Plans sheet.
   PURE LOGIC: no network, no database, no clock (callers pass "now"). Same input -> same output.
   Loading
     Deno (crew-sync/index.ts: import './pinping.js')  -> globalThis.PinPing
     Node / tests (require)                            -> module.exports
   The flow (Ken + Josh, Dec 10: "RFIs and extra work ping the office, notes just go in the list"):
     1. A pin of kind issue / question / extra (not a punch item) on the Plans layer, still open, not pinged yet (teams_at null), made in the last
        3 days, gets ONE Teams post: to the job's PM (jobs.pm -> admins.email), or to office_settings 'pin_ping'.to when the job has no PM.
        office_settings 'pin_ping' = {to?:[emails] (fallback, default Josh), cc?:[emails] (always added), off?:true}.
     2. The post says the kind, job, sheet, the note, who dropped it, photo count, and links to the pin in the app (?pin=<id>).
     3. The server stamps teams_at (claimed before posting so two runs never both post) and teams_to, or teams_err when nobody got it.
   Posts come from the Microsoft login connected in the app (1:1 chat with each person). Teams can't chat with yourself, so a person who IS
   that login (Ken: he connected it and is PM on most jobs) gets the same note as an email to himself instead (Ken's pick, Dec 10).
   Notes and punch items never post. */
(function () {
  const KINDS = { issue: 'Issue', question: 'Question', extra: 'Extra work' };
  const FALLBACK = ['josh@alpha-drywall.com'];
  const APP = 'https://alpha-drywall.github.io/crew-plans/';
  const DAYS = 3;
  const okMail = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || '').trim());
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const key = (e) => String(e || '').trim().toLowerCase();
  const mails = (v, def) => { const raw = v === undefined ? def : Array.isArray(v) ? v : String(v || '').split(/[,;\s]+/); const out = []; for (const x of raw || []) { const e = key(x); if (okMail(e) && !out.includes(e)) out.push(e); } return out; };

  /** settings, cleaned: to (fallback when the job has no PM, default Josh), cc (always), off */
  function settings(v) { const o = v && typeof v === 'object' ? v : {}; return { to: mails(o.to, FALLBACK), cc: mails(o.cc, []), off: o.off === true }; }
  /** does this pin get a Teams post now? */
  function due(p, nowMs) {
    if (!p || p.punch || p.teams_at || p.status === 'done' || (p.layer && p.layer !== 'plans') || !KINDS[p.kind]) return false;
    const t = Date.parse(p.created_at || ''); return isFinite(t) && nowMs - t <= DAYS * 864e5;
  }
  /** who gets it: the job's PM (or the fallback list), plus cc. teams = Teams chats; mail = the connected login itself (emailed, Teams can't chat with yourself) */
  function route(pmEmail, set, me) { const base = okMail(pmEmail) ? [key(pmEmail)] : set.to; const teams = [], mail = []; for (const e of base.concat(set.cc)) { if (teams.includes(e) || mail.includes(e)) continue; (e === key(me) ? mail : teams).push(e); } return { teams, mail }; }
  function recipients(pmEmail, set, me) { return route(pmEmail, set, me).teams; }
  /** the email subject for the connected login's own copy */
  function subject(p, o) { o = o || {}; return '📍 ' + (KINDS[p.kind] || 'Pin') + ' on ' + (o.job || 'a job') + (o.sheet ? ' · ' + o.sheet : '') + (p.text ? ': ' + String(p.text).replace(/\s+/g, ' ').slice(0, 60) : ''); }
  /** the Teams message (html: plain text loses its line breaks in Teams) */
  function html(p, o) {
    o = o || {}; const n = Array.isArray(p.photos) ? p.photos.length : 0;
    return '<p><b>📍 ' + esc(KINDS[p.kind] || 'Pin') + '</b> on <b>' + esc(o.job || 'a job') + '</b>' + (o.sheet ? ' · ' + esc(o.sheet) : '') + '</p>' +
      '<p>' + (p.text ? esc(String(p.text).slice(0, 1500)).replace(/\n/g, '<br>') : '<i>(no note)</i>') + '</p>' +
      '<p>From ' + esc(o.from || 'the field') + (n ? ' · ' + n + ' photo' + (n === 1 ? '' : 's') : '') + '</p>' +
      '<p><a href="' + APP + '?pin=' + encodeURIComponent(p.id) + '">Open the pin in Alpha Operations</a> to see it on the sheet and reply.</p>';
  }
  const api = { KINDS, FALLBACK, APP, DAYS, settings, due, route, recipients, subject, html };
  globalThis.PinPing = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

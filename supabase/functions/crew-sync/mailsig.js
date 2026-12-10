/* supabase/functions/crew-sync/mailsig.js: the general Alpha Drywall signature on emails the app sends to general contractors
   (daily reports and toolbox talks, from the daily report address). No one's phone or email; the person who sent it (foreman on a daily report, leader on a toolbox talk) is one name line on top.
   Same look as the office's own Outlook signatures (red bar on the left). Text only, no picture, so nothing to host.
   PURE LOGIC: no network, no database. Same input -> same output.
   Loading
     Deno (crew-sync/index.ts: import './mailsig.js')  -> globalThis.MailSig
     Node / tests (require)                             -> module.exports */
(function () {
  const CO = {
    name: 'ALPHA DRYWALL, LLC',
    trades: 'Drywall · Metal Stud Framing · Suspended Ceilings',
    phone: '(801) 682-4447', tel: '+18016824447',
    email: 'office@alpha-drywall.com',
    web: 'www.alpha-drywall.com', url: 'https://www.alpha-drywall.com',
    addr: '2724 S. 3600 W., Suite L, West Valley City, UT 84119',
  };
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const P = 'margin:0;font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.35;color:#222';
  const A = 'color:#0563C1;text-decoration:underline';
  /** The person line(s) on top (foreman's name + role), or nothing. No personal phone or email: replies go to the office. */
  function who(person) {
    const n = String((person && person.name) || '').trim(); if (!n) return '';
    let r = String((person && person.role) || '').trim(); if (r.toLowerCase() === n.toLowerCase()) r = ''; // no name saved: just 'Foreman' once
    return `<p style="${P}"><b>${esc(n)}</b></p>` + (r ? `<p style="${P}">${esc(r)}</p>` : '') + '<p style="margin:0;font-size:4pt">&nbsp;</p>';
  }
  /** The signature as HTML (a table, the way Outlook draws signatures). person: optional { name, role } line on top. */
  function sigHtml(person) { return '<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:14px"><tr>'
    + '<td style="border-left:3px solid #B22234;padding:0 0 0 14px">' + who(person)
    + `<p style="${P}"><b>${esc(CO.name)}</b></p>`
    + `<p style="${P}">${esc(CO.trades)}</p>`
    + `<p style="${P};margin-top:4px"><b>O</b> <a href="tel:${CO.tel}" style="${A}">${esc(CO.phone)}</a></p>`
    + `<p style="${P}"><a href="mailto:${CO.email}" style="${A}">${esc(CO.email)}</a> &nbsp;|&nbsp; <a href="${CO.url}" style="${A}">${esc(CO.web)}</a></p>`
    + `<p style="${P}">${esc(CO.addr)}</p>`
    + '</td></tr></table>'; }
  const SIG_HTML = sigHtml();
  /** The same signature as plain text. */
  const SIG_TEXT = [CO.name, CO.trades, 'O ' + CO.phone, CO.email + '  |  ' + CO.web, CO.addr].join('\n');
  /** A plain-text email body (blank lines = paragraphs) as an HTML body with the signature under it: pass the result to sendMail.
      person: optional { name, role }, e.g. the foreman who sent the daily report. */
  function withSig(text, person) {
    const paras = String(text || '').replace(/\r/g, '').trim().split(/\n{2,}/).filter(Boolean)
      .map((p) => `<p style="${P};margin-bottom:10px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
    return { html: `<div>${paras}${sigHtml(person)}</div>` };
  }
  const api = { CO, SIG_HTML, SIG_TEXT, sigHtml, withSig };
  globalThis.MailSig = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

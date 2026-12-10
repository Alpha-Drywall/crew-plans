// General Alpha signature on the GC emails the app sends (Ken, Dec 10): daily reports and toolbox talks.
// Checks: company signature (no one's cell or email), the sender's name line on top, text kept safe as HTML, both senders use it.
const fs = require('fs');
const assert = require('assert');
const S = require('../../supabase/functions/crew-sync/mailsig.js');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
const talks = fs.readFileSync('supabase/functions/crew-sync/talks.js', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const strip = h => h.replace(/<[^>]+>/g, '\n').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').split('\n').map(x => x.trim()).filter(Boolean);

const plain = strip(S.SIG_HTML);
assert.deepStrictEqual(plain, ['ALPHA DRYWALL, LLC', 'Drywall · Metal Stud Framing · Suspended Ceilings', 'O', '(801) 682-4447', 'office@alpha-drywall.com', '|', 'www.alpha-drywall.com', '2724 S. 3600 W., Suite L, West Valley City, UT 84119']);
assert.ok(!/ken@|josh@|979-1074|VanSickle/i.test(S.SIG_HTML + S.SIG_TEXT), 'nobody\'s own name, cell or email');
assert.ok(/border-left:3px solid #B22234/.test(S.SIG_HTML), 'red bar like the office Outlook signatures');
assert.ok(!/<img/i.test(S.SIG_HTML), 'no picture to host');
ok('company signature: name, trades, office phone, office email, website, address; no one person');

const dr = S.withSig('Attached is the daily report for 905 - TEST SHOP, 12/8/2026, submitted by Pepe Adame (foreman), Alpha Drywall.', { name: 'Pepe Adame', role: 'Foreman' });
const lines = strip(dr.html);
assert.strictEqual(lines[0].startsWith('Attached is the daily report'), true);
assert.deepStrictEqual(lines.slice(1, 4), ['Pepe Adame', 'Foreman', 'ALPHA DRYWALL, LLC']);
assert.strictEqual((dr.html.match(/ALPHA DRYWALL, LLC/g) || []).length, 1, 'signature once');
assert.ok(!/682-4447[\s\S]*682-4447/.test(dr.html), 'office phone once (old text tail gone)');
ok('daily report: body, then the foreman\'s name line, then the company signature');

assert.deepStrictEqual(strip(S.withSig('x', { name: 'Foreman', role: 'Foreman' }).html).slice(0, 3), ['x', 'Foreman', 'ALPHA DRYWALL, LLC'], 'no name saved: "Foreman" once');
assert.deepStrictEqual(strip(S.withSig('x').html).slice(0, 2), ['x', 'ALPHA DRYWALL, LLC'], 'no person: company only');
const evil = S.withSig('Line <b>1</b> & "2"\nsame para\n\nnext para', { name: '<script>x</script>', role: 'Foreman' }).html;
assert.ok(!/<script>|<b>1/.test(evil) && /&lt;script&gt;/.test(evil) && /&amp; &quot;2&quot;<br>same para<\/p><p/.test(evil), evil);
ok('names and text are escaped; line breaks and paragraphs kept');

// both GC senders use it, with the person who sent it; the old plain-text tail is gone
assert.ok(/import '\.\/mailsig\.js';/.test(ts) && /const MailSig = \(globalThis as any\)\.MailSig;/.test(ts), 'index.ts loads mailsig.js');
assert.ok(/MailSig\.withSig\(`Attached is the daily report[^`]*`, \{ name: t\.who, role: 'Foreman' \}\)/.test(ts), 'daily report email');
assert.ok(/MailSig\.withSig\(n\.body, \{ name: n\.who, role: 'Toolbox talk leader' \}\)/.test(ts), 'toolbox talk email');
assert.ok(!/Office \(801\) 682-4447/.test(ts + talks), 'old "Alpha Drywall, LLC / Office" text tail removed');
ok('daily report and toolbox talk GC emails both send the signature');

console.log(`mailsig-test: ${n} passed`);

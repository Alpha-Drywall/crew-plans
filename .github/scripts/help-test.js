// Tests for the in-app Help guide (☰ → Help → Help guide): who sees which topics (view-only crew, foreman, office), the search filter,
// Spanish for every topic, no passwords / keys / links / dollar amounts in the text, no banked hours text, the menu entry, and docs/HELP-GUIDE.md in sync.
const fs = require('fs');
const assert = require('assert');
const { loadHelp, buildDoc, DOC } = require('./build-help-doc.js');
const html = fs.readFileSync('index.html', 'utf8');
const H = loadHelp(html);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const ids = l => Array.from(l, x => x.id);
const T = H.HELP_TOPICS;

t('topics are well formed (unique ids, known audience, title and 1-7 steps)', () => {
  assert.ok(T.length >= 15, 'expected the full topic list');
  assert.strictEqual(new Set(ids(T)).size, T.length, 'ids are unique');
  for (const x of T) {
    assert.ok(/^[a-z0-9]+$/.test(x.id), 'id ' + x.id);
    assert.ok(['field', 'foreman', 'office'].includes(x.aud), x.id + ' audience');
    assert.ok(Array.isArray(x.s) && x.s.length >= 1 && x.s.length <= 7, x.id + ' steps');
  }
  for (const id of ['plans', 'progress', 'photos', 'receipt', 'offline', 'update', 'signin']) assert.strictEqual(T.find(x => x.id === id).aud, 'field', id);
  for (const id of ['timecard', 'daily', 'turninfor']) assert.strictEqual(T.find(x => x.id === id).aud, 'foreman', id);
  for (const id of ['tcoffice', 'expoffice', 'droffice', 'lookahead', 'bids', 'claude']) assert.strictEqual(T.find(x => x.id === id).aud, 'office', id);
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(H.HELP_UPDATED), 'Last updated is a date string');
});

t('audience: view-only crew, foreman logins and edit crew links, office, view as', () => {
  const crewView = { me: { id: 'a', is_anonymous: true }, myRoles: [{ role: 'viewer' }] };
  const crewEdit = { me: { id: 'b', is_anonymous: true }, myRoles: [{ role: 'viewer' }, { role: 'editor' }] };
  const foreman = { me: { id: 'c', is_anonymous: false }, isAdmin: false };
  const office = { me: { id: 'd', is_anonymous: false }, isAdmin: true, realAdmin: true };
  assert.strictEqual(H.helpAudience(crewView), 'field');
  assert.strictEqual(H.helpAudience(crewEdit), 'foreman', 'crew link with edit access fills time cards and daily reports');
  assert.strictEqual(H.helpAudience(foreman), 'foreman');
  assert.strictEqual(H.helpAudience(office), 'office');
  assert.strictEqual(H.helpAudience({ me: { id: 'd' }, isAdmin: false, realAdmin: true, viewAs: 'viewer' }), 'field', 'office viewing as view-only');
  assert.strictEqual(H.helpAudience({ me: { id: 'd' }, isAdmin: false, realAdmin: true, viewAs: 'field' }), 'foreman', 'office viewing as field');
  assert.strictEqual(H.helpAudience({}), 'field', 'nobody signed in');
  assert.strictEqual(H.helpAudience(null), 'field');
  const f = H.helpTopicsFor('field'), fm = H.helpTopicsFor('foreman'), o = H.helpTopicsFor('office');
  assert.ok(f.length && f.every(x => x.aud === 'field'), 'crew: Field only');
  assert.ok(fm.every(x => x.aud !== 'office') && fm.some(x => x.aud === 'foreman') && fm.some(x => x.aud === 'field'), 'foreman: Field + Foreman');
  assert.deepStrictEqual(ids(o), ids(T), 'office: all, in order');
  assert.deepStrictEqual(ids(H.helpTopicsFor('nonsense')), ids(f), 'unknown audience falls back to Field');
});

t('search: words in title or steps, either language, accents and case ignored, empty shows all', () => {
  const o = H.helpTopicsFor('office');
  assert.deepStrictEqual(ids(H.helpFilter(o, '')), ids(o));
  assert.deepStrictEqual(ids(H.helpFilter(o, '   ')), ids(o));
  assert.ok(ids(H.helpFilter(o, 'receipt')).includes('receipt'));
  assert.ok(ids(H.helpFilter(o, 'RECIBO')).includes('receipt'), 'Spanish word finds it');
  assert.ok(ids(H.helpFilter(o, 'senal')).includes('offline'), 'señal without the tilde');
  assert.deepStrictEqual(ids(H.helpFilter(o, 'quickbooks')), ['expoffice']);
  const tc = ids(H.helpFilter(o, 'time card'));
  assert.deepStrictEqual(tc.slice(0, 2), ['timecard', 'tcoffice'], 'title matches first: ' + tc);
  assert.ok(!tc.includes('plans'), 'all words must match');
  assert.deepStrictEqual(ids(H.helpFilter(H.helpTopicsFor('field'), 'quickbooks')), [], 'crew search never finds office topics');
  assert.strictEqual(H.helpFilter(o, 'zzzz nothing').length, 0);
  assert.ok(ids(H.helpFilter(o, '172')).includes('timecard'), 'cost code numbers');
});

t('Spanish: every title and step has its own Spanish text', () => {
  for (const x of T) {
    const en = H.helpText(x, 0), es = H.helpText(x, 1);
    assert.ok(en.title && es.title && en.title !== es.title, x.id + ' title');
    assert.strictEqual(es.steps.length, en.steps.length, x.id + ' steps');
    x.s.forEach((p, i) => { assert.ok(Array.isArray(p) && p.length === 2 && p[0].trim() && p[1].trim(), x.id + ' step ' + (i + 1)); assert.notStrictEqual(p[0], p[1], x.id + ' step ' + (i + 1) + ' not translated'); });
  }
  for (const k of Object.keys(H.HELP_AUD)) assert.ok(H.HELP_AUD[k][1] && H.HELP_AUD[k][1] !== H.HELP_AUD[k][0]);
});

t('no passwords, keys, links, emails, phone numbers; no dollars or pay rates outside office topics', () => {
  const all = T.map(x => [x, [x.t[0], x.t[1]].concat(...x.s).join('\n')]);
  for (const [x, txt] of all) {
    // the only allowed mention is the sign-in screen's own button label
    const pw = txt.replace(/Forgot password\?/g, '');
    assert.ok(!/password|passcode|contraseña|clave/i.test(pw), x.id + ': password');
    assert.ok(!/secret|api ?key|service.?role|token|anon key|sb_/i.test(txt), x.id + ': key / secret');
    assert.ok(!/supabase|https?:|www\.|\.com\b|\.co\b|\.io\b/i.test(txt), x.id + ': link');
    assert.ok(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(txt), x.id + ': email address');
    assert.ok(!/\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/.test(txt), x.id + ': phone number');
    assert.ok(!/admin\.html|\?office|invite=|oauth|client.?id/i.test(txt), x.id + ': admin / sign-in links');
    if (x.aud !== 'office') assert.ok(!/\$\s*\d|\d\s*\$|dollar|\brates?\b|\/hr\b|pay rate|tarifa|salario/i.test(txt), x.id + ': money for non-office');
  }
  const blk = html.slice(html.indexOf('/* ===== Help guide ('), html.indexOf('/* ===== end Help guide ===== */'));
  assert.ok(!/https?:|supabase\.co|@alpha|password\s*[:=]/i.test(blk.replace(/Forgot password\?/g, '')), 'the help code itself has no links or secrets');
});

t('menu: Help guide entry in the ☰ Account menu Help section, opens helpOpen; sheet has search, cards, footer, Last updated', () => {
  const i = html.indexOf("H(vl('Help','Ayuda'))");
  assert.ok(i > 0, 'Help section in the menu');
  const sec = html.slice(i, html.indexOf('\n', i));
  assert.ok(/data-help>📖 '\+vl\('Help guide/.test(sec), 'Help guide button in the Help section');
  assert.ok(sec.indexOf('data-help') < sec.indexOf('data-tips') && sec.indexOf('failLogHtml()') > 0, 'next to Tips and Recent save problems');
  assert.strictEqual((html.match(/data-help>/g) || []).length, 1, 'one menu entry');
  assert.ok(/\$\('\[data-help\]',m\)\.onclick=\(\)=>\{m\.close\(\);helpOpen\(\)\}/.test(html), 'menu entry opens the guide');
  assert.ok(/function helpOpen\(\)/.test(html) && /helpAudience\(S\)/.test(html), 'the sheet picks topics for the signed-in person');
  for (const s of ['id="helpQ"', 'data-htog', 'Still stuck? Ask your office.', 'HELP_UPDATED', 'aria-expanded', 'data-hlg', 'Escape']) assert.ok(html.includes(s), 'sheet has ' + s);
  assert.ok(/\.helpw\{position:fixed;inset:0/.test(html), 'full-screen sheet CSS');
});

t('docs/HELP-GUIDE.md matches the topics (rebuild with node .github/scripts/build-help-doc.js)', () => {
  const doc = fs.readFileSync(DOC, 'utf8');
  for (const x of T) assert.ok(doc.includes('{#' + x.id + '}'), 'doc has topic ' + x.id);
  assert.strictEqual(doc, buildDoc(H), 'docs/HELP-GUIDE.md is out of date: run node .github/scripts/build-help-doc.js');
});

t('no banked hours anywhere in Help (topics in English and Spanish, docs/HELP-GUIDE.md)', () => {
  const bad = /bank|banco|banked|acumulad/i;
  for (const x of T) {
    assert.ok(!bad.test(x.id), x.id + ': id');
    assert.ok(!bad.test(JSON.stringify(x)), x.id + ': topic text mentions banked hours');
  }
  assert.ok(!bad.test(fs.readFileSync(DOC, 'utf8')), 'docs/HELP-GUIDE.md mentions banked hours');
  const block = html.slice(html.indexOf('/* ===== Help guide ('), html.indexOf('/* ===== end Help guide ===== */'));
  assert.ok(block.length > 100 && !bad.test(block), 'the Help guide block of index.html mentions banked hours');
});

console.log(n + ' help guide tests passed');

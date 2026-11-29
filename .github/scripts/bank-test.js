// Tests for the banked hours box on the time card (only for the sign-in emails in BANK_USERS, on their own office card): hidden behind
// one slim "Use banked hours" switch, the switch is the same bank on/off setting as before, a one-line bank balance when on, a Details
// fold remembered per device, and for everyone not in BANK_USERS nothing shows and a saved bank setting is ignored (kept, not deleted).
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const src = (fs.readFileSync('index.html', 'utf8').match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];

const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}

/* ---- a tiny DOM (from tcform-test.js, plus #id selectors and outerHTML) ---- */
const VOID = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'source', 'col', 'wbr']);
const unesc = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
class El {
  constructor(tag, attrs, parent) {
    this.tagName = tag; this.attrs = attrs; this.parent = parent; this.children = []; this.text = '';
    this.inTemplate = !!(parent && (parent.tagName === 'template' || parent.inTemplate));
    this.value = attrs.value != null ? attrs.value : '';
    this.checked = 'checked' in attrs;
    this.dataset = {};
    Object.keys(attrs).forEach(k => { if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = attrs[k]; });
  }
  get type() { return this.tagName === 'input' ? (this.attrs.type || 'text') : this.tagName; }
  get classList() { const c = (this.attrs.class || '').split(/\s+/); return { contains: x => c.includes(x) }; }
  all() { const out = []; const walk = e => e.children.forEach(c => { if (!c.inTemplate) { out.push(c); walk(c); } }); walk(this); return out; }
  querySelectorAll(sel) { const parts = sel.trim().split(/\s+/).map(parse1); return this.all().filter(e => matchChain(e, parts, this)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { const p = parse1(sel); let e = this; while (e) { if (e.tagName && match1(e, p)) return e; e = e.parent; } return null; }
  get textContent() { return this.text + this.children.map(c => c.textContent).join(''); }
}
function parse1(s) {
  const o = { tag: null, attrs: [], cls: [] };
  const m = s.match(/^[a-z][a-z0-9]*/i); if (m) { o.tag = m[0].toLowerCase(); s = s.slice(m[0].length); }
  const re = /\[([\w-]+)(?:=("([^"]*)"|'([^']*)'|([^\]]*)))?\]|\.([\w-]+)|#([\w-]+)/g; let x;
  while ((x = re.exec(s))) { if (x[7]) o.attrs.push(['id', x[7]]); else if (x[6]) o.cls.push(x[6]); else o.attrs.push([x[1], x[2] == null ? null : (x[3] ?? x[4] ?? x[5])]); }
  return o;
}
function match1(e, p) {
  if (p.tag && e.tagName !== p.tag) return false;
  if (p.cls.some(c => !e.classList.contains(c))) return false;
  return p.attrs.every(([k, v]) => k in e.attrs && (v == null || e.attrs[k] === v));
}
function matchChain(e, parts, root) {
  if (!match1(e, parts[parts.length - 1])) return false;
  let i = parts.length - 2, a = e.parent;
  while (i >= 0 && a && a !== root.parent) { if (match1(a, parts[i])) i--; if (a === root) break; a = a.parent; }
  return i < 0;
}
function parseHtml(html) {
  const root = new El('#root', {}, null); let cur = root;
  const re = /<!--[\s\S]*?-->|<\/([a-z0-9]+)\s*>|<([a-z0-9]+)((?:\s+[^\s=>\/]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>|([^<]+)/gi; let m;
  while ((m = re.exec(html))) {
    if (m[1]) { const t = m[1].toLowerCase(); let e = cur; while (e && e.tagName !== t) e = e.parent; if (e && e.parent) cur = e.parent; continue; }
    if (m[2]) {
      const attrs = {}; const ar = /([^\s=>\/]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g; let a;
      while ((a = ar.exec(m[3] || ''))) attrs[a[1].toLowerCase()] = unesc(a[2] ?? a[3] ?? a[4] ?? '');
      const e = new El(m[2].toLowerCase(), attrs, cur); cur.children.push(e);
      if (!VOID.has(e.tagName)) cur = e; continue;
    }
    if (m[4]) { cur.text += unesc(m[4]); if (cur.tagName === 'textarea') cur.value += unesc(m[4]); }
  }
  return root;
}

/* outerHTML on an element swaps it for freshly parsed HTML (what tcBankRedraw does in the page) */
Object.defineProperty(El.prototype, 'outerHTML', { set(html) { const p = this.parent, k = p.children.indexOf(this); const kids = parseHtml(html).children; kids.forEach(x => { x.parent = p; }); p.children.splice(k, 1, ...kids); } });
Object.defineProperty(El.prototype, 'innerHTML', { set(html) { this._html = html; this.text = ''; this.children = parseHtml(html).children; this.children.forEach(x => { x.parent = this; }); }, get() { return this._html; } });
El.prototype.focus = function () { log.focus = this.attrs.id || this.tagName; };

/* ---- the app's functions ---- */
const names = ['esc', 'vl', 'lsGet', 'lsSet', 'num', 'r2', 'tcKey', 'isoAddD', 'TC_ANCHOR', 'TC_OFF', 'TC_CODES', 'TC_SAT', 'tcHrs', 'tcDayHrs', 'tcWHrs', 'tcRate', 'tcMoney',
  'tcJobNo', 'tcJobShort', 'tcLineNo', 'tcFmt', 'tcSameFrom', 'tcShowUpTo', 'TC_LOGO', 'isForeman', 'tcAllowed', 'tcJobOptions', 'tcLine', 'tcDoU',
  'TC_VIEW_K', 'tcView', 'tcSetView', 'tcToggleHtml', 'tcSeeMoney', 'TC_CREW_K', 'tcCrewOpen', 'tcCrewSet', 'tcOwnIdx', 'tcCrewIdx', 'tcCrewLabel', 'tcCrewHead',
  'tcLineHtml', 'tcWorkerCard', 'tcAppWorkers', 'tcFormJobName', 'tcFormDays', 'tcFormSum', 'tcPaperHtml', 'tcFormWorkerIdx', 'tcFormSection', 'tcSheetHtml', 'tcBindLines',
  'tcCodeTotals', 'tcSideCodes', 'tcSideHtml',
  'BANK_USERS', 'tcBankUser', 'tcBankCalc', 'TC_BANK_K', 'tcBankOpen', 'tcBankSetOpen', 'tcBankLine', 'tcBankBox', 'tcBankSum', 'tcBankBind', 'tcBankRedraw', 'tcBankRefresh'];
const helpers = 'const $=(s,r=document)=>r.querySelector(s);\nconst $$=(s,r=document)=>[...r.querySelectorAll(s)];\n';
const code = helpers + names.filter(x => x !== 'TC_OFF').map(grab).join('\n') + '\n;({' + names.join(',') + '})';
const store = {};
const log = { changed: 0, toasts: [], focus: null };
const ctx = {
  S: { me: { id: 'u1', is_anonymous: false, email: 'ken@alpha-drywall.com' }, isAdmin: true, jobs: [{ id: 'j330', name: '330 - U OF U OR5 HYBRID ROOM UPGRADE' }, { id: 'j331', name: '331 - NORDIC VALLEY WWTP' }] },
  TC: { start: '2026-11-25', open: 0, fw: 0, card: null },
  Math, Date, String, Number, Set, Map, Object, Array, JSON, isFinite, parseFloat, Error, Promise, Infinity, navigator: { language: 'en-US' }, document: null,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  tipLang: () => store['acv.lang'] || 'en', today: () => '2026-12-08', tcChanged: () => { log.changed++; }, tcTotals: () => {},
  toast: (m) => { log.toasts.push(m); }, formBox: async () => null, densChip: () => '',
  tcPdf: async () => { log.pdf = (log.pdf || 0) + 1; return {}; }, window: { open: () => null }, URL: { createObjectURL: () => 'blob:x' }, location: {}, errMsg: e => String(e),
};
const T = vm.runInNewContext(code, ctx);
let n = 0; const tests = [];
const t = (name, fn) => tests.push([name, fn]);
const START = '2026-11-25';
const q = (root, id) => root.querySelector('[id="' + id + '"]');
const strip = h => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
/** The bank line's text as shown (the tiny DOM loses text order, so read the HTML it was drawn from). */
const lineText = (root, c) => { const e = q(root, 'tcBankLine'); assert.ok(e, 'no bank line'); return strip(e.innerHTML != null ? e.innerHTML : T.tcBankLine(T.tcBankCalc(c.workers[0]))); };
/** Ken's own card: 10 hrs every weekday both weeks (100 worked: 80 paid, 20 to the bank). */
function kenCard(bank) {
  const days = {}; for (let d = 0; d < 12; d++) if (d !== 3 && d !== 9) days[d] = [{ job: '331', code: '112', hrs: '10' }];
  const w = { name: 'Ken VanSickle', rate: '40', days }; if (bank !== undefined) w.bank = bank;
  return { id: 'c1', owner: 'u1', period_start: START, foreman: 'Ken VanSickle', status: 'draft', teams_to: null, workers: [w, { name: 'Luis Mena', rate: '22', days: {} }] };
}
/** Put a card's bank box in a page, bind it with the real handlers, and make it the page the handlers look at. */
function page(c) { const root = parseHtml('<main>' + T.tcBankBox(c, c.workers[0]) + '</main>'); ctx.document = root; ctx.TC.card = c; T.tcBankBind(c); return root; }
const details = ['tcBankStart', 'tcTeams', 'tcBankSum', 'tcPdfPrev', 'tcBankDet'];

t('collapsed by default: switch only when off, switch + bank line + Details when on, full box hidden', () => {
  assert.strictEqual(T.TC_BANK_K, 'acv.tcBankOpen');
  delete store['acv.tcBankOpen'];
  assert.strictEqual(T.tcBankOpen(), false);
  // off: one slim row, nothing else
  let root = parseHtml(T.tcBankBox(kenCard({ on: false, start: '12.5' }), kenCard({ on: false, start: '12.5' }).workers[0]));
  const sw = q(root, 'tcBankOn');
  assert.ok(sw && sw.attrs.type === 'checkbox' && sw.attrs.role === 'switch' && !sw.checked);
  assert.ok(root.textContent.includes('Use banked hours'));
  ['tcBankLine', 'tcBankTog', ...details].forEach(id => assert.ok(!q(root, id), 'off shows no ' + id));
  // no bank saved yet: same as off
  const c0 = kenCard(); root = parseHtml(T.tcBankBox(c0, c0.workers[0]));
  assert.ok(q(root, 'tcBankOn') && !q(root, 'tcBankOn').checked && !q(root, 'tcBankLine') && !q(root, 'tcBankTog'));
  // on: summary line + Details toggle, collapsed
  const c = kenCard({ on: true, start: '12.5' }); root = parseHtml(T.tcBankBox(c, c.workers[0]));
  assert.ok(q(root, 'tcBankOn').checked);
  assert.ok(q(root, 'tcBankLine'));
  assert.strictEqual(q(root, 'tcBankTog').attrs['aria-expanded'], 'false');
  assert.strictEqual(q(root, 'tcBankTog').attrs.type, 'button');
  details.forEach(id => assert.ok(!q(root, id), 'collapsed shows no ' + id));
  // a saved "open" never shows the details while the bank is off
  store['acv.tcBankOpen'] = '1';
  root = parseHtml(T.tcBankBox(kenCard({ on: false, start: '5' }), kenCard({ on: false, start: '5' }).workers[0]));
  ['tcBankTog', ...details].forEach(id => assert.ok(!q(root, id), 'off + open saved shows no ' + id));
  delete store['acv.tcBankOpen'];
  // Spanish
  store['acv.lang'] = 'es'; root = parseHtml(T.tcBankBox(c, c.workers[0]));
  assert.ok(root.textContent.includes('Usar horas acumuladas') && root.textContent.includes('Detalles') && root.textContent.includes('Acumuladas:'));
  delete store['acv.lang'];
});

t('the switch is the existing bank on/off setting (same field, same math, Teams default, no fold change)', () => {
  delete store['acv.tcBankOpen'];
  const c = kenCard(); log.changed = 0;
  let root = page(c);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(c.workers[0].bank)), { on: false, start: '' }, 'binding sets up the bank like before');
  const off = T.tcBankCalc(c.workers[0]);
  q(root, 'tcBankOn').checked = true; q(root, 'tcBankOn').onchange({ target: q(root, 'tcBankOn') });
  assert.strictEqual(c.workers[0].bank.on, true);
  assert.strictEqual(c.teams_to, 'office@alpha-drywall.com', 'turning it on still fills in the Teams address');
  assert.strictEqual(log.changed, 1, 'the card is saved');
  assert.ok(!('acv.tcBankOpen' in store), 'the switch does not touch the fold');
  assert.ok(q(root, 'tcBankLine') && q(root, 'tcBankTog') && !q(root, 'tcBankStart'), 'redrawn: on + collapsed');
  assert.strictEqual(log.focus, 'tcBankOn');
  const on = T.tcBankCalc(c.workers[0]);
  assert.strictEqual(on.on, true); assert.strictEqual(on.paid, 80); assert.strictEqual(on.toBank, 20);
  assert.strictEqual(off.paid, 100); assert.strictEqual(off.toBank, 0);
  // and back off
  q(root, 'tcBankOn').checked = false; q(root, 'tcBankOn').onchange({ target: q(root, 'tcBankOn') });
  assert.strictEqual(c.workers[0].bank.on, false);
  assert.ok(!q(root, 'tcBankLine') && !q(root, 'tcBankTog'));
  assert.strictEqual(c.teams_to, 'office@alpha-drywall.com', 'a Teams address already set is kept');
  // a Teams address already chosen is not replaced
  const c2 = kenCard(); c2.teams_to = 'me@x.com'; root = page(c2);
  q(root, 'tcBankOn').checked = true; q(root, 'tcBankOn').onchange({ target: q(root, 'tcBankOn') });
  assert.strictEqual(c2.teams_to, 'me@x.com');
});

t('the bank line shows the bank after this period and updates with the hours and the start', () => {
  delete store['acv.tcBankOpen'];
  const c = kenCard({ on: true, start: '12.5' });
  assert.strictEqual(T.tcBankCalc(c.workers[0]).end, 32.5);
  let root = page(c);
  assert.strictEqual(lineText(root, c), 'Banked: 32.5 h');
  // a short day: filled from that period's overtime before any goes to the bank
  c.workers[0].days[0] = [{ job: '331', code: '112', hrs: '2' }]; T.tcBankRefresh();
  const x = T.tcBankCalc(c.workers[0]);
  assert.strictEqual(lineText(root, c), 'Banked: ' + x.end + ' h');
  assert.strictEqual(x.end, 24.5, 'short day filled from the overtime first');
  // start changed in the opened box: the line follows
  store['acv.tcBankOpen'] = '1'; root = page(c);
  const s = q(root, 'tcBankStart'); s.value = '40'; s.oninput({ target: s });
  assert.strictEqual(c.workers[0].bank.start, '40');
  assert.strictEqual(lineText(root, c), 'Banked: 52 h');
  assert.ok(strip(q(root, 'tcBankSum').innerHTML).includes('Bank after 52'));
  delete store['acv.tcBankOpen'];
  store['acv.lang'] = 'es'; assert.strictEqual(strip(T.tcBankLine({ end: 7 })), 'Acumuladas: 7 h'); delete store['acv.lang'];
});

t('Details opens the full box and the choice is remembered per device in acv.tcBankOpen', () => {
  delete store['acv.tcBankOpen'];
  const c = kenCard({ on: true, start: '12.5' }); c.teams_to = 'office@alpha-drywall.com';
  let root = page(c);
  q(root, 'tcBankTog').onclick();
  assert.strictEqual(store['acv.tcBankOpen'], '1');
  assert.strictEqual(q(root, 'tcBankTog').attrs['aria-expanded'], 'true');
  details.forEach(id => assert.ok(q(root, id), 'expanded shows ' + id));
  assert.strictEqual(q(root, 'tcBankStart').value, '12.5');
  assert.strictEqual(q(root, 'tcTeams').value, 'office@alpha-drywall.com');
  assert.strictEqual(log.focus, 'tcBankTog');
  // the fields still work
  const tm = q(root, 'tcTeams'); tm.value = ' office2@alpha-drywall.com '; tm.oninput({ target: tm });
  assert.strictEqual(c.teams_to, 'office2@alpha-drywall.com');
  // a fresh screen (another card, another visit) opens the same way
  root = parseHtml(T.tcBankBox(c, c.workers[0]));
  assert.ok(q(root, 'tcBankStart'), 'still open after a redraw');
  root = page(c); q(root, 'tcBankTog').onclick();
  assert.strictEqual(store['acv.tcBankOpen'], '0');
  details.forEach(id => assert.ok(!q(root, id), 'collapsed again hides ' + id));
  assert.ok(!q(parseHtml(T.tcBankBox(c, c.workers[0])), 'tcBankStart'), 'stays collapsed');
  delete store['acv.tcBankOpen'];
});

t('only the office user\'s own card has it, in App view, Form view and the side panel', () => {
  delete store['acv.tcBankOpen'];
  ctx.TC.start = START; ctx.TC.open = 0; ctx.TC.fw = 0;
  const c = kenCard({ on: true, start: '3' });
  const has = h => !!parseHtml(h).querySelector('.tcbank');
  ctx.S.isAdmin = true;
  assert.ok(has(T.tcWorkerCard(c, 0, true, false, true)), 'App view, office, own card');
  assert.ok(has(T.tcFormSection(c, true, false, true)), 'Form view, office, own card');
  assert.ok(has(T.tcSideHtml(c, true, true)), 'side panel, office, own card');
  assert.ok(!has(T.tcWorkerCard(c, 0, true, true, true)) && !has(T.tcFormSection(c, true, true, true)), 'wide: only in the side panel');
  ctx.TC.open = 1; assert.ok(!has(T.tcWorkerCard(c, 1, true, false, true)), 'not on crew members');
  ctx.TC.open = 0;
  assert.ok(!has(T.tcWorkerCard(c, 0, false, false, true)) && !has(T.tcSideHtml(c, false, true)), 'not on someone else\'s card');
  ctx.S.isAdmin = false;
  assert.ok(!has(T.tcWorkerCard(c, 0, true, false, true)) && !has(T.tcFormSection(c, true, false, true)) && !has(T.tcSideHtml(c, true, true)), 'foremen never see it');
  ctx.S.isAdmin = true;
  ctx.S.me.email = 'owner@alpha-drywall.com';
  assert.ok(!has(T.tcWorkerCard(c, 0, true, false, true)) && !has(T.tcFormSection(c, true, false, true)) && !has(T.tcSideHtml(c, true, true)), 'other office users never see it');
  ctx.S.me.email = 'ken@alpha-drywall.com';
  // side panel: no separate "Banked hours" heading, just the slim row
  assert.ok(!parseHtml(T.tcSideHtml(kenCard(), true, true)).textContent.includes('Banked hours'));
});

t('math, PDF, submit and crew sync are not touched by the fold', () => {
  ['tcBankCalc', 'tcPdf', 'tcFlush'].forEach(f => assert.ok(!/tcBankOpen|TC_BANK_K|tcBankLine/.test(grab(f)), f + ' does not read the fold'));
  assert.ok(/w0&&w0\.bank&&c\.owner===S\.me\.id&&tcBankUser\(\)\)\{const x=tcBankCalc\(w0\)/.test(src), 'submit still uses the same bank setting, for BANK_USERS only');
  assert.ok(/tcBankBind\(c\);\n\s*tcBindLines\(c,document\);/.test(src), 'the time card screen binds the bank box');
});

/** Log in as someone: email (any case), office or not. */
function as(email, office) { ctx.S.me = { id: 'u1', is_anonymous: false, email }; ctx.S.isAdmin = !!office; }
/** The submit step's bank part from index.html, run on a card: returns {up, w0, pdf, put}. */
const SUBMIT = (src.match(/\n(\s*if\(w0&&w0\.bank&&c\.owner===S\.me\.id[^\n]*\n[^\n]*\n\s*else if\(w0\)\{delete w0\.paid;delete w0\.bankRes\})/) || [])[1];
async function submit(c) {
  assert.ok(SUBMIT, 'submit bank step not found in index.html');
  const calls = { pdf: 0, put: 0 };
  const fn = vm.runInNewContext('(async(c,up)=>{const w0=c.workers[0];' + SUBMIT + '\nreturn up})', Object.assign({}, ctx, T, {
    tcPdf: async () => { calls.pdf++; return {}; }, putFile: async () => { calls.put++; return 'p.pdf'; }, toast: () => {} }));
  const up = await fn(c, { status: 'submitted' });
  return Object.assign(calls, { up, w0: c.workers[0] });
}
/** The new-period carry-forward of each worker's bank from index.html. */
const CARRY = (src.match(/workers:\(p\.workers\|\|\[\]\)\.map\((w=>\{const o=\{name:[\s\S]*?return o\})\)/) || [])[1];
function carry(p) { assert.ok(CARRY, 'carry-forward not found in index.html'); return vm.runInNewContext('(p=>(p.workers||[]).map(' + CARRY + '))', Object.assign({}, ctx, T))(p); }

t('BANK_USERS is one list of sign-in emails, Ken only, matched in any capital letters, office logins only', () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(T.BANK_USERS)), ['ken@alpha-drywall.com']);
  assert.ok(/\/\*[^\n]*add an email here to turn banked hours on for someone else[^\n]*\*\/\nconst BANK_USERS=/i.test(src), 'the list has its how-to comment');
  as('ken@alpha-drywall.com', true); assert.strictEqual(T.tcBankUser(), true, 'Ken');
  as('Ken@Alpha-Drywall.COM', true); assert.strictEqual(T.tcBankUser(), true, 'Ken, capital letters');
  as(' KEN@alpha-drywall.com ', true); assert.strictEqual(T.tcBankUser(), true, 'Ken, spaces');
  as('owner@alpha-drywall.com', true); assert.strictEqual(T.tcBankUser(), false, 'another office user');
  as('ken@alpha-drywall.com.evil', true); assert.strictEqual(T.tcBankUser(), false, 'look-alike email');
  as('ken@alpha-drywall.com', false); assert.strictEqual(T.tcBankUser(), false, 'not an office login (foreman, view-as)');
  as('foreman@alpha-drywall.com', false); assert.strictEqual(T.tcBankUser(), false, 'a foreman');
  as('', true); assert.strictEqual(T.tcBankUser(), false, 'no email (crew link, practice)');
  ctx.S.me = null; assert.strictEqual(T.tcBankUser(), false, 'signed out');
  // adding an email turns it on for that person
  T.BANK_USERS.push('Owner@Alpha-Drywall.com'); as('owner@alpha-drywall.com', true); assert.strictEqual(T.tcBankUser(), true, 'added email');
  T.BANK_USERS.pop();
  as('ken@alpha-drywall.com', true);
});

t('Ken sees it on his own card, another office user and a foreman do not (App view, Form view, side panel)', () => {
  delete store['acv.tcBankOpen'];
  ctx.TC.start = START; ctx.TC.open = 0; ctx.TC.fw = 0;
  const has = h => !!parseHtml(h).querySelector('.tcbank');
  const views = c => [T.tcWorkerCard(c, 0, true, false, true), T.tcFormSection(c, true, false, true), T.tcSideHtml(c, true, true)];
  as('KEN@alpha-drywall.com', true);
  views(kenCard({ on: true, start: '3' })).forEach((h, i) => assert.ok(has(h), 'Ken view ' + i));
  views(kenCard()).forEach((h, i) => assert.ok(has(h), 'Ken, no bank yet, view ' + i));
  for (const [email, office, who] of [['owner@alpha-drywall.com', true, 'another office user'], ['foreman@alpha-drywall.com', false, 'a foreman']]) {
    as(email, office);
    views(kenCard({ on: true, start: '3' })).forEach((h, i) => {
      assert.ok(!has(h), who + ' view ' + i + ' has no bank box');
      const txt = parseHtml(h).textContent;
      ['Use banked hours', 'Banked:', 'Bank after', 'Preview PDF', 'Send my PDF in Teams'].forEach(w => assert.ok(!txt.includes(w), who + ' view ' + i + ' shows no ' + w));
    });
  }
  as('ken@alpha-drywall.com', true);
});

t('a saved bank on for someone not listed is ignored (no binding, no bank line, no PDF, no paid hours, no Teams send) and kept', async () => {
  as('owner@alpha-drywall.com', true);
  // the handlers do nothing even if a bank box were on the page
  const c = kenCard({ on: true, start: '12.5' }); c.teams_to = 'office@alpha-drywall.com';
  const root = parseHtml('<main>' + T.tcBankBox(c, c.workers[0]) + '</main>'); ctx.document = root; ctx.TC.card = c;
  T.tcBankBind(c);
  assert.ok(!q(root, 'tcBankOn').onchange && !q(root, 'tcBankTog').onchange && !q(root, 'tcBankTog').onclick, 'nothing wired');
  const before = q(root, 'tcBankLine').innerHTML; T.tcBankRefresh();
  assert.strictEqual(q(root, 'tcBankLine').innerHTML, before, 'bank line not recalculated');
  // submit: no bank math, no PDF, no Teams, stale paid hours cleared, the saved setting itself kept
  c.workers[0].paid = { 0: [] }; c.workers[0].bankRes = { end: 1 };
  let r = await submit(c);
  assert.strictEqual(r.pdf, 0, 'no PDF'); assert.strictEqual(r.put, 0, 'nothing uploaded');
  assert.ok(!('pdf_path' in r.up) && !('teams_sent_at' in r.up), 'nothing goes to Teams');
  assert.ok(!('paid' in r.w0) && !('bankRes' in r.w0), 'paid hours and bank summary not saved (worked hours are filed)');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r.w0.bank)), { on: true, start: '12.5' }, 'saved bank setting kept as is');
  // a foreman with a saved bank: same
  as('foreman@alpha-drywall.com', false);
  r = await submit(kenCard({ on: true, start: '4' }));
  assert.ok(r.pdf === 0 && !('paid' in r.w0) && !('bankRes' in r.w0) && r.w0.bank.on === true);
  // next period: the saved setting is carried as is, with no bank math on the start
  as('owner@alpha-drywall.com', true);
  const prev = kenCard({ on: true, start: '12.5' }); prev.status = 'submitted'; prev.workers[0].bankRes = { end: 99 };
  assert.deepStrictEqual(JSON.parse(JSON.stringify(carry(prev)[0].bank)), { on: true, start: '12.5' });
  assert.ok(!('bank' in carry(prev)[1]));
  // Ken, any capital letters: the same card does the bank math, the PDF and the Teams send as before
  as('Ken@Alpha-Drywall.com', true);
  const k = kenCard({ on: true, start: '12.5' }); k.teams_to = 'office@alpha-drywall.com';
  r = await submit(k);
  assert.strictEqual(r.pdf, 1); assert.strictEqual(r.up.pdf_path, 'p.pdf'); assert.strictEqual(r.up.teams_sent_at, null);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r.w0.bankRes)), { on: true, start: 12.5, worked: 100, paid: 80, fromBank: 0, toBank: 20, end: 32.5 });
  assert.ok(r.w0.paid, 'paid hours saved for Ken');
  assert.strictEqual(carry(prev)[0].bank.start, 99, 'Ken: submitted bank after carries forward');
  const draft = kenCard({ on: true, start: '12.5' });
  assert.strictEqual(carry(draft)[0].bank.start, 32.5, 'Ken: draft bank math carries forward');
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log('ok - ' + name); }
  console.log(n + ' banked hours tests passed');
})().catch(e => { console.error(e); process.exit(1); });

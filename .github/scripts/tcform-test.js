// Tests for the time card Form view / App view switch, the My crew fold and the wide layout's side panel.
// Pulls the time card functions out of index.html, renders App view, Form view and the day sheet, parses them into a tiny DOM,
// binds the real line handlers and checks: the choices are remembered per device, edits through the day sheet store the same card as App view,
// the grid draws the pay period like the printed card, the summary math, and that no rate / dollar cells show for anyone who can't see them.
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

/* ---- a tiny DOM: enough HTML parsing and selectors for the daily report form ---- */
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
  const re = /\[([\w-]+)(?:=("([^"]*)"|'([^']*)'|([^\]]*)))?\]|\.([\w-]+)/g; let x;
  while ((x = re.exec(s))) { if (x[6]) o.cls.push(x[6]); else o.attrs.push([x[1], x[2] == null ? null : (x[3] ?? x[4] ?? x[5])]); }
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

/* ---- the app's functions ---- */
const names = ['esc', 'vl', 'lsGet', 'lsSet', 'num', 'r2', 'tcKey', 'isoAddD', 'TC_ANCHOR', 'TC_OFF', 'TC_CODES', 'TC_SAT', 'tcHrs', 'tcDayHrs', 'tcWHrs', 'tcRate', 'tcMoney',
  'tcJobNo', 'tcJobShort', 'tcLineNo', 'tcFmt', 'tcSameFrom', 'tcShowUpTo', 'TC_LOGO', 'isForeman', 'tcAllowed', 'tcJobOptions', 'tcLine', 'tcDoU',
  'TC_VIEW_K', 'tcView', 'tcSetView', 'tcToggleHtml', 'tcSeeMoney', 'TC_CREW_K', 'tcCrewOpen', 'tcCrewSet', 'tcOwnIdx', 'tcCrewIdx', 'tcCrewLabel', 'tcCrewHead',
  'tcLineHtml', 'tcWorkerCard', 'tcAppWorkers', 'tcFormSection', 'tcTopCtl', 'tcFormJobName', 'tcFormDays', 'tcFormSum', 'tcPaperHtml', 'tcFormWorkerIdx', 'tcSheetHtml', 'tcBindLines',
  'tcCodeTotals', 'tcSideCodes', 'tcSideHtml'];
const helpers = 'const $=(s,r=document)=>r.querySelector(s);\nconst $$=(s,r=document)=>[...r.querySelectorAll(s)];\n';
const code = helpers + names.filter(x => x !== 'TC_OFF').map(grab).join('\n') + '\n;({' + names.join(',') + '})';
const store = {};
const log = { changed: 0, toasts: [] };
const ctx = {
  S: { me: { id: 'u1', is_anonymous: false }, isAdmin: false, jobs: [{ id: 'j330', name: '330 - U OF U OR5 HYBRID ROOM UPGRADE' }, { id: 'j331', name: '331 - NORDIC VALLEY WWTP' }] },
  TC: { start: '2026-11-25', open: 0, fw: 0, card: null },
  Math, Date, String, Number, Set, Map, Object, Array, JSON, isFinite, parseFloat, Error, Promise, navigator: { language: 'en-US' }, document: null,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  tipLang: () => store['acv.lang'] || 'en', today: () => '2026-12-08', tcChanged: () => { log.changed++; }, tcTotals: () => {}, tcBankRefresh: () => {},
  toast: (m) => { log.toasts.push(m); }, formBox: async () => null, densChip: () => '', tcBankBox: () => '<div class="tcbank" data-bank></div>',
};
const T = vm.runInNewContext(code, ctx);
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const tests = [];
const t = (name, fn) => tests.push([name, fn]);
const START = '2026-11-25'; // a pay period start (Wednesday)
assert.strictEqual(vm.runInNewContext(grab('isoAddD') + ';' + grab('TC_ANCHOR') + ';' + grab('tcPeriodOf') + ';tcPeriodOf("2026-11-29")'), START);

t('toggle: remembered per device in acv.tcView, App view by default', () => {
  assert.strictEqual(T.TC_VIEW_K, 'acv.tcView');
  delete store['acv.tcView'];
  assert.strictEqual(T.tcView(), 'app');
  assert.strictEqual(T.tcSetView('form'), 'form'); assert.strictEqual(store['acv.tcView'], 'form'); assert.strictEqual(T.tcView(), 'form');
  assert.strictEqual(T.tcSetView('app'), 'app'); assert.strictEqual(store['acv.tcView'], 'app'); assert.strictEqual(T.tcView(), 'app');
  store['acv.tcView'] = 'junk'; assert.strictEqual(T.tcView(), 'app');
  assert.strictEqual(T.tcSetView('weird'), 'app');
  delete store['acv.tcView'];
  // not the daily report's key
  assert.notStrictEqual(T.TC_VIEW_K, 'acv.drView');
});

t('toggle: Form view | App view buttons, current one pressed, English and Spanish', () => {
  ['app', 'form'].forEach(v => {
    const b = parseHtml(T.tcToggleHtml(v)).querySelectorAll('[data-tcv]');
    assert.deepStrictEqual(b.map(x => x.attrs['data-tcv']), ['form', 'app']);
    assert.deepStrictEqual(b.map(x => x.attrs['aria-pressed']), [String(v === 'form'), String(v === 'app')]);
    assert.ok(b.every(x => x.attrs.type === 'button'));
  });
  store['acv.lang'] = 'en';
  assert.deepStrictEqual(parseHtml(T.tcToggleHtml('app')).querySelectorAll('[data-tcv]').map(x => x.textContent), ['Form view', 'App view']);
  store['acv.lang'] = 'es';
  assert.deepStrictEqual(parseHtml(T.tcToggleHtml('app')).querySelectorAll('[data-tcv]').map(x => x.textContent), ['Vista de formulario', 'Vista de la app']);
  delete store['acv.lang'];
});

t('My crew fold: closed by default with no crew, open with crew, the choice remembered per device', () => {
  assert.strictEqual(T.TC_CREW_K, 'acv.tcCrewOpen');
  delete store['acv.tcCrewOpen'];
  const solo = { foreman: 'Ken VanSickle', workers: [{ name: 'Ken VanSickle', days: {} }] };
  const crew = { foreman: 'Jose Adame', workers: [{ name: 'Jose Adame', days: {} }, { name: 'Luis Mena', days: {} }, { name: 'Ana Ruiz', days: {} }] };
  assert.deepStrictEqual(J(T.tcCrewIdx(solo)), []);
  assert.deepStrictEqual(J(T.tcCrewIdx(crew)), [1, 2]);
  assert.strictEqual(T.tcOwnIdx(crew), 0);
  assert.deepStrictEqual(J(T.tcCrewIdx({ foreman: 'Nobody', workers: [{ name: 'A' }, { name: 'B' }] })), [0, 1], 'no own row: everyone is crew');
  assert.strictEqual(T.tcCrewOpen(T.tcCrewIdx(solo).length), false);
  assert.strictEqual(T.tcCrewOpen(T.tcCrewIdx(crew).length), true);
  T.tcCrewSet(false); assert.strictEqual(store['acv.tcCrewOpen'], '0');
  assert.strictEqual(T.tcCrewOpen(2), false, 'closed stays closed even with crew');
  T.tcCrewSet(true); assert.strictEqual(store['acv.tcCrewOpen'], '1');
  assert.strictEqual(T.tcCrewOpen(0), true, 'open stays open even with no crew');
  delete store['acv.tcCrewOpen'];
});

t('My crew fold in App view: own card always shown, crew cards only when open, Spanish heading', () => {
  delete store['acv.tcCrewOpen'];
  ctx.TC.open = -1; ctx.TC.start = START;
  const c = { owner: 'u1', period_start: START, foreman: 'Jose Adame', workers: [{ name: 'Jose Adame', rate: '30', days: {} }, { name: 'Luis Mena', rate: '22', days: {} }] };
  let root = parseHtml(T.tcAppWorkers(c, true, false, true));
  assert.deepStrictEqual(root.querySelectorAll('[data-w]').map(x => x.attrs['data-w']), ['0', '1']);
  assert.strictEqual(root.querySelector('[id="tcCrewTog"]').attrs['aria-expanded'], 'true');
  T.tcCrewSet(false);
  root = parseHtml(T.tcAppWorkers(c, true, false, true));
  assert.deepStrictEqual(root.querySelectorAll('[data-w]').map(x => x.attrs['data-w']), ['0'], 'collapsed: crew hidden, own card stays');
  assert.strictEqual(root.querySelector('[id="tcCrewTog"]').attrs['aria-expanded'], 'false');
  assert.ok(root.querySelector('[id="tcCrewTog"]').textContent.includes('My crew'));
  store['acv.lang'] = 'es'; assert.ok(parseHtml(T.tcAppWorkers(c, true, false, true)).querySelector('[id="tcCrewTog"]').textContent.includes('Mi cuadrilla')); delete store['acv.lang'];
  delete store['acv.tcCrewOpen'];
});

t('computer screens: My crew toggle, Crew list & rates, + Add worker, picker and Copy move to the name row (one of each), phones unchanged', () => {
  delete store['acv.tcCrewOpen'];
  ctx.TC.open = -1; ctx.TC.start = START; ctx.TC.fw = 1;
  const c = { owner: 'u1', period_start: START, foreman: 'Jose Adame', workers: [{ name: 'Jose Adame', rate: '30', days: {} }, { name: 'Luis Mena', rate: '22', days: {} }] };
  const count = (h, s) => parseHtml(h).querySelectorAll(s).length;
  // App view
  let body = T.tcAppWorkers(c, true, true, true), top = T.tcTopCtl(c, 'app');
  assert.strictEqual(count(body, '[id="tcCrewTog"]'), 0, 'wide App view: no toggle in the crew section');
  assert.strictEqual(count(top, '[id="tcCrewTog"]'), 1); assert.strictEqual(count(top, '[id="tcRosterBtn"]'), 1); assert.strictEqual(count(top, '[id="tcAddW"]'), 1);
  assert.strictEqual(count(top, '[id="tcFW"]') + count(top, '[data-copyall]'), 0, 'App view keeps Copy on each worker card');
  assert.ok(parseHtml(body).querySelector('.tccrewl').textContent.includes('My crew'), 'open crew section keeps a plain heading');
  T.tcCrewSet(false);
  assert.strictEqual(count(T.tcAppWorkers(c, true, true, true), '.tccrew'), 0, 'wide, folded: no empty crew section');
  assert.strictEqual(parseHtml(T.tcTopCtl(c, 'app')).querySelector('[id="tcCrewTog"]').attrs['aria-expanded'], 'false');
  T.tcCrewSet(true);
  // Form view
  body = T.tcFormSection(c, true, true, true); top = T.tcTopCtl(c, 'form');
  assert.strictEqual(count(body, '[id="tcFW"]') + count(body, '[data-copyall]') + count(body, '[id="tcCrewTog"]'), 0, 'wide Form view: picker, Copy and toggle not in the card');
  assert.strictEqual(parseHtml(top).querySelector('[id="tcFW"]').querySelectorAll('option').length, 2);
  assert.strictEqual(parseHtml(top).querySelector('[data-copyall]').attrs['data-copyall'], '1', 'Copy is for the picked worker');
  assert.strictEqual(count(body, '[data-rmw="1"]'), 1, 'Remove worker stays on the card');
  assert.strictEqual(count(T.tcTopCtl({ owner: 'u1', foreman: 'A', workers: [{ name: 'A', days: {} }] }, 'form'), '[id="tcFW"]'), 0, 'no picker with one worker');
  // phones: everything stays in the card / section
  body = T.tcFormSection(c, true, false, true);
  assert.strictEqual(count(body, '[id="tcFW"]') + count(body, '[data-copyall]') + count(body, '[id="tcCrewTog"]'), 3);
  assert.strictEqual(count(T.tcAppWorkers(c, true, false, true), '[id="tcCrewTog"]'), 1);
  ctx.TC.fw = 0; delete store['acv.tcCrewOpen'];
});

/* the card a day sheet / App view edits */
const blank = () => ({ id: 'c1', owner: 'u1', period_start: START, foreman: 'Jose Adame', status: 'draft', workers: [{ name: 'Jose Adame', rate: '30', days: {} }, { name: 'Luis Mena', rate: '22', days: {} }] });
/** Run the same steps through a view: render the view's controls for the day, bind them with the real handlers (tcBindLines), act, re-render. */
async function drive(view, steps) {
  const c = blank(); ctx.TC.card = c; ctx.TC.start = START; ctx.TC.open = 0;
  const html = d => view === 'app' ? T.tcWorkerCard(c, 0, true, false, true) : T.tcSheetHtml(c, 0, d);
  for (const [d, act] of steps) {
    const root = parseHtml(html(d)); T.tcBindLines(c, root);
    const q = s => { const e = root.querySelector(s); assert.ok(e, view + ' view has no ' + s); return e; };
    await act(q, root);
  }
  return J(c);
}
const steps = [
  [0, q => q('[data-addl="0-0"]').onclick()],
  [0, async q => { const s = q('select[data-job="0-0-0"]'); s.value = 'j:j330'; await s.onchange(); }],
  [0, q => { const s = q('select[data-code="0-0-0"]'); s.value = '112'; s.onchange(); }],
  [0, q => { const s = q('input[data-hrs="0-0-0"]'); s.value = ' 6.5 '; s.oninput(); }],
  [0, q => q('[data-addl="0-0"]').onclick()],
  [0, async q => { const s = q('select[data-job="0-0-1"]'); s.value = 'office'; await s.onchange(); }],
  [0, q => { const s = q('select[data-code="0-0-1"]'); s.value = '001'; s.onchange(); }],
  [0, q => q('[data-qh="0-0-1-10"]').onclick()],
  [1, q => q('[data-same="0-1"]').onclick()],
  [1, q => q('[data-rml="0-1-1"]').onclick()],
  [1, q => { const s = q('input[data-hrs="0-1-0"]'); s.value = '8'; s.oninput(); }],
  [2, q => q('[data-addl="0-2"]').onclick()],
  [2, async q => { const s = q('select[data-job="0-2-0"]'); s.value = 'off'; await s.onchange(); }],
  [3, q => q('[data-addl="0-3"]').onclick()],
  [3, async q => { const s = q('select[data-job="0-3-0"]'); s.value = 'j:j331'; await s.onchange(); }],
  [3, q => { const s = q('select[data-code="0-3-0"]'); s.value = '142'; s.onchange(); }],
  [3, q => q('[data-qh="0-3-0-8"]').onclick()],
  [4, q => q('[data-addl="0-4"]').onclick()],
  [4, async q => { const s = q('select[data-job="0-4-0"]'); s.value = 'vac'; await s.onchange(); }],
  [4, q => { const s = q('input[data-hrs="0-4-0"]'); s.value = '8'; s.oninput(); }],
];

t('edits through the Form view day sheet store the same card as App view for the same inputs', async () => {
  ctx.today = () => '2026-12-08'; // all 12 days shown in App view
  const app = await drive('app', steps), form = await drive('form', steps);
  assert.deepStrictEqual(form, app);
  const d = form.workers[0].days;
  assert.deepStrictEqual(d[0], [{ kind: 'job', hrs: '6.5', job: '330', name: 'U OF U OR5 HYBRID ROOM UPGRADE', code: '112' }, { kind: 'job', job: '1', name: 'Office', code: '001', hrs: '10' }]);
  assert.deepStrictEqual(d[1], [{ kind: 'job', hrs: '8', job: '330', name: 'U OF U OR5 HYBRID ROOM UPGRADE', code: '112' }]);
  assert.deepStrictEqual(d[2], [{ kind: 'off' }]);
  assert.strictEqual(d[3][0].hrs, '8'); assert.strictEqual(d[4][0].kind, 'vac');
  assert.deepStrictEqual(form.workers[1], blank().workers[1], 'other worker untouched');
});

t('the day sheet has the big controls for every line, + Line up to 3, Same as, Done and day arrows', () => {
  const c = blank(); c.workers[0].days = { 5: [{ kind: 'job', job: '330', code: '122', hrs: '4' }, { kind: 'job', job: '331', code: '132', hrs: '4' }, { kind: 'job', job: '1', name: 'Office', code: '001', hrs: '1' }] };
  let root = parseHtml(T.tcSheetHtml(c, 0, 5));
  assert.strictEqual(root.querySelectorAll('select[data-job]').length, 3);
  assert.strictEqual(root.querySelectorAll('select[data-code]').length, 3);
  assert.strictEqual(root.querySelectorAll('input[data-hrs]').length, 3);
  assert.ok(!root.querySelector('[data-addl]'), 'no + Line past 3 lines');
  assert.ok(root.querySelector('[data-same="0-5"]') && root.querySelector('[data-shx]'));
  assert.strictEqual(root.querySelector('[data-dh="0-5"]').textContent, '9');
  assert.deepStrictEqual(root.querySelectorAll('[data-shd]').map(b => [b.attrs['data-shd'], 'disabled' in b.attrs]), [['-1', false], ['1', false]]);
  root = parseHtml(T.tcSheetHtml(c, 0, 0));
  assert.ok(root.querySelector('[data-addl="0-0"]') && !root.querySelector('[data-same]'));
  assert.ok('disabled' in root.querySelector('[data-shd="-1"]').attrs);
  // codes offered are the time card codes
  assert.deepStrictEqual(parseHtml(T.tcSheetHtml(c, 0, 5)).querySelector('select[data-code]').querySelectorAll('option').map(o => o.attrs.value).slice(1), J(T.TC_CODES.map(x => x[0])));
});

const sample = () => {
  const c = blank();
  c.workers[0].days = {
    0: [{ kind: 'job', job: '330', name: 'OLD NAME', code: '112', hrs: '6' }, { kind: 'job', job: '1', name: 'Office', code: '001', hrs: '2' }],
    1: [{ kind: 'job', job: '330', code: '112', hrs: '8' }],
    2: [{ kind: 'job', job: '331', code: '142', hrs: '5' }, { kind: 'job', job: '330', code: '122', hrs: '3' }],
    3: [{ kind: 'job', job: '331', code: '142', hrs: '4' }],
    5: [{ kind: 'off' }],
    6: [{ kind: 'vac', code: '142', hrs: '8' }],
    7: [{ kind: 'job', job: '999', name: 'Smith Remodel', code: '172', hrs: '10' }],
  };
  return c;
};

t('Form view grid: 12 days of the period, up to 3 lines a day, job name from the job list, Saturdays and days off red with a - total', () => {
  const c = sample(), root = parseHtml(T.tcPaperHtml(c, 0, true, ctx.S.jobs));
  const txt = root.textContent;
  ['EMPLOYEE:', 'Jose Adame', 'TIME CARD', 'DATE', 'JOB #', 'JOB NAME', 'DESCRIPTION', 'HRS PER JOB', 'TOTAL HRS', 'TOTAL HOURS FOR WEEKENDING'].forEach(s => assert.ok(txt.includes(s), 'missing ' + s));
  assert.ok(root.querySelector('.tcp-logo img').attrs.src.startsWith('data:image/jpeg;base64,'));
  const days = root.querySelectorAll('[data-fday]');
  assert.strictEqual(days.length, 12);
  assert.deepStrictEqual(days.map(x => x.querySelector('.tcp-dt').textContent), ['11/25/26', '11/26/26', '11/27/26', '11/28/26', '11/30/26', '12/1/26', '12/2/26', '12/3/26', '12/4/26', '12/5/26', '12/7/26', '12/8/26'], 'no Sundays, like the paper card');
  const red = days.map(x => x.querySelector('.tcp-dt').classList.contains('red'));
  assert.deepStrictEqual(red, [false, false, false, true, false, true, false, false, false, true, false, false], 'Saturdays (11/28, 12/5) and the day off (12/1) are red');
  const tots = days.map(x => x.querySelector('.tcp-tot').textContent);
  assert.deepStrictEqual(tots, ['8.00', '8.00', '8.00', '4.00', '-', '-', '8.00', '10.00', '-', '-', '-', '-']);
  // each day: 3 ruled rows x 4 cells; one line sits on the middle row like the paper card
  days.forEach(x => assert.strictEqual(x.querySelectorAll('.tcp-c').length, 12));
  const d1 = days[1]; assert.strictEqual(d1.querySelector('.tcp-job.r2').textContent, '330'); assert.strictEqual(d1.querySelector('.tcp-job.r1').textContent, '');
  assert.strictEqual(d1.querySelector('.tcp-name.r2').textContent, 'U OF U OR5 HYBRID ROOM UPGRADE', 'job name filled from the job number');
  assert.strictEqual(days[0].querySelector('.tcp-name.r2').textContent, 'U OF U OR5 HYBRID ROOM UPGRADE', 'job list name wins over the old saved name');
  assert.strictEqual(days[0].querySelector('.tcp-name.r3').textContent, 'OFFICE');
  assert.strictEqual(days[7].querySelector('.tcp-name.r2').textContent, 'SMITH REMODEL', 'other job keeps its typed name');
  assert.strictEqual(days[6].querySelector('.tcp-name.r2').textContent, 'VACATION');
  assert.strictEqual(days[5].querySelector('.tcp-name.r2').textContent, 'OFF');
  assert.strictEqual(d1.querySelector('.tcp-code.r2').textContent, '112');
  assert.strictEqual(d1.querySelector('.tcp-hrs.r2').textContent, '8.00');
  assert.strictEqual(d1.attrs['data-fday'], '0-1');
  assert.strictEqual(d1.attrs.role, 'button');
  // grid cells are display only: no inputs in the paper card
  assert.strictEqual(root.querySelectorAll('input,select,textarea').length, 0);
  assert.ok(txt.includes('12/8/26'), 'weekending date');
});

t('Form view summary: one row per job + code, hours, rate and dollars add up', () => {
  const w = sample().workers[0], s = T.tcFormSum(w);
  assert.deepStrictEqual(J(s.rows), [
    { job: '330', code: '112', h: 14, dol: 420 }, { job: '1', code: '001', h: 2, dol: 60 }, { job: '331', code: '142', h: 9, dol: 270 },
    { job: '330', code: '122', h: 3, dol: 90 }, { job: 'VAC', code: '142', h: 8, dol: 240 }, { job: '999', code: '172', h: 10, dol: 300 }]);
  assert.strictEqual(s.hrs, 46); assert.strictEqual(s.hrs, T.tcWHrs(w)); assert.strictEqual(s.dol, 1380); assert.strictEqual(s.rate, 30);
  const frac = T.tcFormSum({ rate: '23.5', days: { 0: [{ job: '330', code: '112', hrs: '7.25' }], 1: [{ job: '330', code: '112', hrs: '0.5' }, { job: '330', code: '112', hrs: 'x' }] } });
  assert.deepStrictEqual(J(frac.rows), [{ job: '330', code: '112', h: 7.75, dol: 182.13 }]);
  assert.strictEqual(T.tcFormSum({ days: {} }).rows.length, 0);
  const root = parseHtml(T.tcPaperHtml(sample(), 0, true, ctx.S.jobs));
  const rows = root.querySelectorAll('[data-sum]').map(r => r.querySelectorAll('span').map(x => x.textContent));
  assert.deepStrictEqual(rows[0], ['330', '112', '14.00', '$30.00', '$420.00']);
  assert.strictEqual(rows.length, 6);
  assert.strictEqual(root.querySelector('[data-sumh]').textContent, '46.00');
  assert.strictEqual(root.querySelector('[data-sumd]').textContent, '$1,380.00');
});

t('no rate or dollar cells for anyone who cannot see them', () => {
  const c = sample();
  const no = parseHtml(T.tcPaperHtml(c, 0, false, ctx.S.jobs)), yes = parseHtml(T.tcPaperHtml(c, 0, true, ctx.S.jobs));
  assert.ok(yes.textContent.includes('HOURLY RATE') && yes.textContent.includes('$'));
  assert.ok(!no.textContent.includes('$') && !no.textContent.includes('HOURLY RATE') && !no.textContent.includes('TOTAL PER CODE'));
  assert.ok(!no.querySelector('[data-sumd]'));
  no.querySelectorAll('[data-sum]').forEach(r => assert.strictEqual(r.querySelectorAll('span').length, 3));
  // App view worker card and side panel follow the same switch
  ctx.TC.open = 1; ctx.TC.start = START;
  const card = parseHtml(T.tcWorkerCard(c, 1, true, false, false));
  assert.ok(!card.querySelector('[data-rate]') && !card.querySelector('[data-wd]') && !card.textContent.includes('$'));
  assert.ok(parseHtml(T.tcWorkerCard(c, 1, true, false, true)).querySelector('[data-rate]'));
  assert.ok(!parseHtml(T.tcSideHtml(c, true, false)).textContent.includes('$'));
  assert.ok(parseHtml(T.tcSideHtml(c, true, true)).querySelector('[id="tcDol"]'));
  // who that is: office only (Ken OK'd Dec 9: foremen see hours, never pay rates or $); view-only crew and phone-link users get no time cards
  const who = s => { Object.assign(ctx.S, { isAdmin: false, viewAs: undefined }, s); return T.tcSeeMoney(); };
  assert.strictEqual(who({ isAdmin: true, me: { id: 'o', is_anonymous: false } }), true);
  assert.strictEqual(who({ me: { id: 'f', is_anonymous: false } }), false);
  assert.strictEqual(who({ me: { id: 'f', is_anonymous: false }, viewAs: 'viewer' }), false);
  assert.strictEqual(who({ me: { id: 'a', is_anonymous: true } }), false);
  assert.strictEqual(who({ me: null }), false);
  Object.assign(ctx.S, { isAdmin: false, viewAs: undefined, me: { id: 'u1', is_anonymous: false } });
});

t('side panel hours by code add up across the crew', () => {
  const c = sample(); c.workers[1].days = { 0: [{ job: '330', code: '112', hrs: '8' }], 1: [{ job: '330', code: '', hrs: '2' }] };
  assert.deepStrictEqual(J(T.tcCodeTotals(c)), { '112': 22, '001': 2, '142': 9, '122': 3, Vacation: 8, '172': 10, 'No code': 2 });
  const txt = parseHtml(T.tcSideHtml(c, true, true)).textContent;
  assert.ok(txt.includes('112 Framing') && txt.includes('Vacation') && txt.includes('No code'));
});

t('the Excel / PDF and crew-sync paths are not touched by the views', () => {
  const pdf = grab('tcPdf');
  assert.ok(!/tcp-|tcView|Form view|tcPaper/.test(pdf));
  const fl = grab('tcFlush');
  assert.ok(!/tcView|tcPaper/.test(fl));
  assert.ok(/function tcBindLines\(c,root\)/.test(src) && /tcBindLines\(c,document\)/.test(src) && /tcBindLines\(c,box\)/.test(src), 'App view and the day sheet share tcBindLines');
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log('ok - ' + name); }
  console.log(n + ' time card view tests passed');
})().catch(e => { console.error(e); process.exit(1); });

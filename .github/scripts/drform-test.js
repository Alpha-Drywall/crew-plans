// Tests for the Daily Report Form view / App view switch. Pulls the daily report form functions out of index.html,
// builds both views' HTML, parses it into a tiny DOM, and checks: the choice is remembered per device (acv.drView, default App view),
// Form view has every field the save code reads, and saving from Form view gives the same logs row as App view for the same inputs.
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
function body(name) { return grab(name); }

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
const names = ['esc', 'num', 'today', 'lsGet', 'lsSet', 'vl', 'LOGO_PNG', 'WORKFORCE', 'DAYS', 'dayName', 'jobNo', 'rowsEditor', 'readRows', 'matDLOpts', 'matRowsEditor',
  'DR_VIEW_K', 'drView', 'drSetView', 'drToggleHtml', 'drGcHtml', 'drSubmitHtml', 'drAppHtml', 'drFormHtml', 'drHtml', 'drRead', 'drPayload'];
const helpers = 'const $=(s,r=document)=>r.querySelector(s);\nconst $$=(s,r=document)=>[...r.querySelectorAll(s)];\n';
const code = helpers + names.map(grab).join('\n') + '\n;({' + names.join(',') + '})';
const store = {};
const ctx = {
  S: { job: null }, Math, Date, String, Number, Set, Object, Array, JSON, isFinite, parseFloat, Error, navigator: { language: 'en-US' }, document: null,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  tipLang: () => store['acv.lang'] || 'en', matHere: () => false, matQ: x => x,
};
const T = vm.runInNewContext(code, ctx);
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

const job = { id: 'j1', name: '322 - TRONA VALLEY COMMUNITY CENTER', gc_name: 'Layton Construction', gc_email: 'super@example.com' };
const gce = ['super@example.com'];
const formOf = view => { const root = parseHtml(T.drHtml(view, job, gce, true)); const f = root.querySelector('form'); assert.ok(f, 'no <form> in ' + view + ' view'); return f; };

t('toggle: remembered per device in acv.drView, App view by default', () => {
  assert.strictEqual(T.DR_VIEW_K, 'acv.drView');
  delete store['acv.drView'];
  assert.strictEqual(T.drView(), 'app');
  assert.strictEqual(T.drSetView('form'), 'form');
  assert.strictEqual(store['acv.drView'], 'form');
  assert.strictEqual(T.drView(), 'form');
  assert.strictEqual(T.drSetView('app'), 'app');
  assert.strictEqual(store['acv.drView'], 'app');
  assert.strictEqual(T.drView(), 'app');
  store['acv.drView'] = 'junk'; assert.strictEqual(T.drView(), 'app'); // anything else = App view
  assert.strictEqual(T.drSetView('weird'), 'app');
  delete store['acv.drView'];
});

t('toggle: both buttons in both views, the current one pressed, English and Spanish labels', () => {
  ['app', 'form'].forEach(v => {
    const root = parseHtml(T.drHtml(v, job, gce, true));
    const b = root.querySelectorAll('[data-drv]');
    assert.deepStrictEqual(b.map(x => x.attrs['data-drv']), ['form', 'app']);
    assert.deepStrictEqual(b.map(x => x.attrs['aria-pressed']), [String(v === 'form'), String(v === 'app')]);
    assert.ok(b.every(x => x.attrs.type === 'button'), 'toggle buttons must not submit the form');
    assert.ok(!root.querySelector('form [data-drv]'), 'toggle sits outside the form');
  });
  store['acv.lang'] = 'en';
  assert.deepStrictEqual(parseHtml(T.drToggleHtml('app')).querySelectorAll('[data-drv]').map(x => x.textContent), ['Form view', 'App view']);
  store['acv.lang'] = 'es';
  assert.deepStrictEqual(parseHtml(T.drToggleHtml('app')).querySelectorAll('[data-drv]').map(x => x.textContent), ['Vista de formulario', 'Vista de la app']);
  delete store['acv.lang'];
});

t('Form view has every field and hook the daily report code reads', () => {
  const code = body('renderLogForm') + '\n' + body('drRead');
  const sels = new Set();
  // form.<name> (named controls), $('…',form) / $$('…',form), and [name="…"] built by drRead's v('…')
  (code.match(/form\.(\w+)\.(?:value|focus|onchange)/g) || []).forEach(x => sels.add('[name="' + x.split('.')[1] + '"]'));
  (code.match(/\$\$?\('([^']+)',form\)/g) || []).forEach(x => { const s = x.match(/'([^']+)'/)[1]; if (!/[+]/.test(s)) sels.add(s.replace(/:checked$/, '')); });
  (code.match(/\bv\('(\w+)'\)/g) || []).forEach(x => sels.add('[name="' + x.match(/'(\w+)'/)[1] + '"]'));
  ['[data-rows="equip"]', '[data-rows="mat"]', '[data-tpl="equip"]', '[data-tpl="mat"]', '[data-add="equip"]', '[data-add="mat"]'].forEach(s => sels.add(s));
  // sanity: the scan found the core fields
  ['date', 'who', 'weather', 'work', 'problems', 'subs', 'damage'].forEach(k => assert.ok(sels.has('[name="' + k + '"]'), 'scan missed ' + k));
  ['[data-wf]', '[data-sig]', '[data-tm]', '[data-tch]', '[data-wft]', '[data-st]', '[data-sigclr]', '[data-tmadd]', 'button[type=submit]', '[name=gc]'].forEach(s => assert.ok(sels.has(s), 'scan missed ' + s));
  const app = formOf('app'), form = formOf('form');
  const has = (f, s) => f.querySelectorAll(s).length > 0;
  [...sels].forEach(s => {
    if (s !== '[data-drday]') assert.ok(has(app, s), 'App view is missing ' + s); // Day: is Form view only (the code checks for it)
    assert.ok(has(form, s), 'Form view is missing ' + s);
  });
  assert.strictEqual(form.querySelectorAll('[data-wf]').length, T.WORKFORCE.length);
  assert.deepStrictEqual(form.querySelectorAll('[data-wf]').map(i => i.dataset.wf), J(T.WORKFORCE));
  assert.strictEqual(form.querySelectorAll('button[type=submit]').length, 1);
  assert.strictEqual(form.querySelector('[name="who"]').attrs.required, '');
});

t('both views have the same form controls (same names, data hooks and types)', () => {
  const sig = f => f.querySelectorAll('input,textarea,select,canvas').map(e => [e.tagName, e.type, e.attrs.name || '', e.attrs.value && e.type === 'radio' ? e.attrs.value : '', e.dataset.wf || '', e.dataset.c || '',
    (e.closest('[data-rows]') || { attrs: {} }).attrs['data-rows'] || '', 'data-sig' in e.attrs ? 'sig' : ''].join('|')).sort();
  assert.deepStrictEqual(sig(formOf('form')), sig(formOf('app')));
});

t('Form view is laid out like the paper daily report', () => {
  const root = parseHtml(T.drHtml('form', job, gce, true)); const txt = root.textContent;
  ['Contractor:', 'Date:', 'Job Name:', 'Job No.:', 'Work Performed Today:', 'Problems/Delays:', 'Subcontractor Progress:', 'Trade Damage:', 'Day:', 'Weather:', 'Workforce', 'Quantity', 'Total:',
    'Equipment', 'Materials Delivered (PO)', 'Additional Work', 'Authorized By', 'AWA #', '(Print)', 'Supervisor Signature:', 'More', 'Hours', 'Send to general contractor?', 'Save daily report']
    .concat(T.WORKFORCE).forEach(s => assert.ok(txt.includes(s), 'Form view is missing the label ' + s));
  assert.ok(root.querySelector('.drp-logo img').attrs.src.startsWith('data:image/png;base64,'), 'Alpha logo');
  assert.ok(txt.includes('Layton Construction') && txt.includes('TRONA VALLEY COMMUNITY CENTER') && txt.includes('322'), 'GC, job name and job no. from the job');
  assert.ok(!/322 - TRONA/.test(root.querySelector('.drp-hd').textContent + root.querySelectorAll('.drp-hd')[1].textContent), 'job name without the number');
  assert.strictEqual(root.querySelector('[data-drday]').textContent, T.dayName(T.today()));
  // the box: left column sections, right column workforce / equipment / materials; hours in the More strip
  const L = root.querySelector('.drp-l'), R = root.querySelector('.drp-r');
  assert.deepStrictEqual(L.querySelectorAll('textarea').map(x => x.attrs.name), ['work', 'problems', 'subs', 'damage']);
  assert.ok(R.querySelector('[name="weather"]') && R.querySelectorAll('[data-wf]').length === 10 && R.querySelector('[data-rows="equip"]') && R.querySelector('[data-rows="mat"]'));
  assert.ok(root.querySelector('.drp-more [data-tch]'), 'hours reachable in the More strip');
  assert.ok(root.querySelector('.drp-aw [data-tm]') && root.querySelector('.drp-aw [data-tmadd]'), 'additional work table holds the T&M rows');
  assert.ok(root.querySelector('.drp-sigrow [name="who"]') && root.querySelector('.drp-sigrow [data-sig]'), 'supervisor name and signature pad');
  // App view is not the paper layout
  assert.ok(!parseHtml(T.drHtml('app', job, gce, true)).querySelector('.drp'));
});

t('saving from Form view gives the same logs row as App view for the same inputs', () => {
  const fillIn = f => {
    const set = (s, v, i) => { const e = f.querySelectorAll(s)[i || 0]; assert.ok(e, 'no ' + s); e.value = v; };
    set('[name="date"]', '2026-11-30'); set('[name="who"]', '  Jose Adame '); set('[name="weather"]', 'Sunny, 45°');
    set('[name="work"]', 'Framed corridor 2nd floor\nhung lids 201-204'); set('[name="problems"]', 'Waiting on electrician in 205');
    set('[name="subs"]', 'Electrical rough-in 50%'); set('[name="damage"]', 'Dented wall in 204');
    set('[data-wf="Foreman"]', '1'); set('[data-wf="Framer"]', '4'); set('[data-wf="Taper"]', '2'); set('[data-wf="Laborer"]', '0'); set('[data-wf="Super"]', 'x');
    set('[data-rows="equip"] [data-c="name"]', 'Scissor lift'); set('[data-rows="equip"] [data-c="qty"]', '2');
    set('[data-rows="mat"] [data-c="text"]', '5/8 Type X 12ft'); set('[data-rows="mat"] [data-c="qty"]', '120'); set('[data-rows="mat"] [data-c="unit"]', 'sheets');
    set('[data-rows="mat"] [data-c="po"]', '4471'); set('[data-rows="mat"] [data-c="note"]', '40 coming Tue');
    f.querySelector('[data-rows="mat"] [data-c="short"]').checked = true;
    f.querySelectorAll('[name="gc"]').forEach(r => { r.checked = r.attrs.value === 'yes'; });
  };
  const x = { job_id: 'j1', user_id: 'u1', extra_work: [{ work: 'Patch at 104', by: 'Bob', awa: '18' }], signature: 'data:image/png;base64,AAA', send: true, now: '2026-11-30T20:00:00.000Z' };
  const out = {};
  ['app', 'form'].forEach(v => { const f = formOf(v); fillIn(f); const r = T.drRead(f); assert.strictEqual(r.gc, 'yes'); out[v] = J(T.drPayload(r, x)); });
  assert.deepStrictEqual(out.form, out.app);
  assert.deepStrictEqual(out.form, {
    job_id: 'j1', user_id: 'u1', name: 'Jose Adame', date: '2026-11-30', crew: 7, weather: 'Sunny, 45°', work: 'Framed corridor 2nd floor\nhung lids 201-204',
    problems: 'Waiting on electrician in 205', sub_progress: 'Electrical rough-in 50%', trade_damage: 'Dented wall in 204',
    workforce: { Foreman: 1, Framer: 4, Taper: 2 }, equipment: [{ name: 'Scissor lift', qty: 2 }],
    materials: [{ text: '5/8 Type X 12ft', qty: 120, unit: 'sheets', po: '4471', short: true, note: '40 coming Tue' }],
    extra_work: [{ work: 'Patch at 104', by: 'Bob', awa: '18' }], signature: 'data:image/png;base64,AAA', send_gc: true,
    filed_at: null, sent_at: null, file_error: null, updated_at: '2026-11-30T20:00:00.000Z',
  });
  // empty form: same row from both views too (date falls back to today, nothing else filled)
  const e = {}; ['app', 'form'].forEach(v => { const f = formOf(v); f.querySelector('[name="date"]').value = ''; e[v] = J(T.drPayload(T.drRead(f), Object.assign({}, x, { send: false }))); });
  assert.deepStrictEqual(e.form, e.app);
  assert.strictEqual(e.form.date, T.today());
  assert.strictEqual(e.form.crew, 0);
  assert.deepStrictEqual(e.form.equipment, []);
});

t('no GC email: same message in both views, no Yes / No', () => {
  ['app', 'form'].forEach(v => {
    const root = parseHtml(T.drHtml(v, Object.assign({}, job, { gc_email: '' }), [], false));
    assert.strictEqual(root.querySelectorAll('[name="gc"]').length, 0);
    assert.ok(root.textContent.includes('No GC email on this job yet. Ask the office to add it.'));
    assert.strictEqual(T.drRead(root.querySelector('form')).gc, '');
  });
});

t('the daily report PDF code is not touched by the views', () => {
  const pdf = grab('reportPdf');
  assert.ok(!/drp|drView|Form view/.test(pdf));
  assert.ok(/renderLogForm\(keep\)/.test(src) && /drPayload\(r,\{job_id:S\.job\.id/.test(src), 'save goes through drRead / drPayload');
});

console.log(n + ' daily report view tests passed');

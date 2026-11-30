// Tests for the Billing tab (pay app) Form view / App view switch.
// Pulls the billing functions out of index.html, renders App view and Form view of the Billing card, parses them into a tiny DOM,
// binds the real handlers (bindBilling, the Form view line sheet) and checks: the choice is remembered per device (App view by default),
// a line edited in Form view's sheet saves the same billing history as the same % typed in App view, the Continuation Sheet / G702 math
// (previous, this period, total completed, % and balance to finish; original / change order / revised totals), what the app doesn't keep is
// left blank, and nobody who can't see dollars (foremen, crew, view-as, practice) gets the Billing tab or any $ from it.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];

const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}

/* ---- a tiny DOM: HTML parsing, simple selectors, innerHTML / value / handlers ---- */
const VOID = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'source', 'col', 'wbr']);
const unesc = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
class El {
  constructor(tag, attrs, parent) {
    this.tagName = tag; this.attrs = attrs; this.parent = parent; this.children = []; this.text = '';
    this.value = attrs.value != null ? attrs.value : '';
    this.dataset = {}; this._cls = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
    Object.keys(attrs).forEach(k => { if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = attrs[k]; });
  }
  get classList() { const s = this._cls; return { contains: x => s.has(x), add: (...x) => x.forEach(c => s.add(c)), remove: (...x) => x.forEach(c => s.delete(c)), toggle: (c, on) => (on ? s.add(c) : s.delete(c)) }; }
  get firstChild() { return this.children[0] || null; }
  set innerHTML(h) { const r = parseHtml(h); this.children = r.children; this.children.forEach(c => { c.parent = this; }); this.text = ''; }
  set textContent(t) { this.children = []; this.text = String(t); }
  get textContent() { return this.text + this.children.map(c => c.textContent).join(''); }
  all() { const out = []; const walk = e => e.children.forEach(c => { out.push(c); walk(c); }); walk(this); return out; }
  querySelectorAll(sel) { const parts = sel.trim().split(/\s+/).map(parse1); return this.all().filter(e => matchChain(e, parts, this)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  focus() {}
}
function parse1(s) {
  const o = { tag: null, attrs: [], cls: [], id: null };
  const m = s.match(/^[a-z][a-z0-9]*/i); if (m) { o.tag = m[0].toLowerCase(); s = s.slice(m[0].length); }
  const re = /\[([\w-]+)(?:=("([^"]*)"|'([^']*)'|([^\]]*)))?\]|\.([\w-]+)|#([\w-]+)/g; let x;
  while ((x = re.exec(s))) { if (x[6]) o.cls.push(x[6]); else if (x[7]) o.attrs.push(['id', x[7]]); else o.attrs.push([x[1], x[2] == null ? null : (x[3] ?? x[4] ?? x[5])]); }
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
function parseHtml(h) {
  const root = new El('#root', {}, null); let cur = root;
  const re = /<!--[\s\S]*?-->|<\/([a-z0-9]+)\s*>|<([a-z0-9]+)((?:\s+[^\s=>\/]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>|([^<]+)/gi; let m;
  while ((m = re.exec(h))) {
    if (m[1]) { const t = m[1].toLowerCase(); let e = cur; while (e && e.tagName !== t) e = e.parent; if (e && e.parent) cur = e.parent; continue; }
    if (m[2]) {
      const attrs = {}; const ar = /([^\s=>\/]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g; let a;
      while ((a = ar.exec(m[3] || ''))) attrs[a[1].toLowerCase()] = unesc(a[2] ?? a[3] ?? a[4] ?? '');
      const e = new El(m[2].toLowerCase(), attrs, cur); cur.children.push(e);
      if (!VOID.has(e.tagName)) cur = e; continue;
    }
    if (m[4]) cur.text += unesc(m[4]);
  }
  return root;
}

/* ---- the app's functions ---- */
const names = ['esc', 'num', 'r2', 'f0', 'vl', 'lsGet', 'lsSet', 'money', 'isAdminRole', 'isPractice', 'canEditLaborRate', 'billTabOk',
  'PCT_SKIP', 'pctGroupName', 'pctCode', 'HRS_CODES', 'lineCode', 'hoursByCode', 'BILL_MAT', 'billHoursPct', 'billCut', 'billHoursByCode', 'billHrsNote',
  'billMonth', 'billAdd', 'billSel', 'billMonthText', 'billKey', 'billPcts', 'billCtx', 'billDraft', 'billDraftSet', 'billingCard', 'bindBilling', 'renderBilling',
  'BILL_VIEW_K', 'billView', 'billSetView', 'billToggleHtml', 'billIsCO', 'payFormCalc', 'payFormAppNo', 'payFormHead', 'papN', 'papD', 'papP', 'PAP_COLS', 'papRow',
  'payFormHtml', 'payFormBind', 'payFormRefresh', 'payFormSheet'];
const helpers = 'const $=(s,r=document)=>r.querySelector(s);\nconst $$=(s,r=document)=>[...r.querySelectorAll(s)];\n';
const code = helpers + names.map(grab).join('\n') + '\n;({' + names.join(',') + '})';
const store = {};
const db = { labor: null, upserts: [] };
const log = { toasts: [], renders: 0, modals: [] };
const chain = () => { const c = { _op: 'select' }; ['select', 'eq'].forEach(k => { c[k] = () => c; }); c.maybeSingle = () => ({ then: r => r({ labor: JSON.parse(JSON.stringify(db.labor)) }) }); c.upsert = row => { c._op = 'upsert'; c._row = row; return c; }; return c; };
const ctx = {
  S: {}, Math, Date, String, Number, Set, Map, Object, Array, JSON, isFinite, parseFloat, Error, Promise, navigator: { language: 'en-US' }, document: null,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  tipLang: () => store['acv.lang'] || 'en', fmtWhen: v => String(v), who: id => 'User ' + id, laborCalc: () => null, laborCut: () => '',
  matchMedia: () => ({ matches: true }), toast: m => { log.toasts.push(m); }, confirmBox: async () => true, render: () => { log.renders++; },
  sb: { from: () => chain() }, q: async c => (c.maybeSingle ? null : c), run: async c => { if (c._op === 'upsert') { db.upserts.push(JSON.parse(JSON.stringify(c._row))); db.labor = c._row.labor; } return true; },
  modal: inner => { const w = new El('div', { class: 'mwrap' }, null); w.innerHTML = '<div class="mcard">' + inner + '</div>'; w.close = () => { w.closed = true; }; log.modals.push(w); return w; },
};
ctx.q = async c => (c && c._op === 'select' ? { labor: JSON.parse(JSON.stringify(db.labor)) } : c);
const T = vm.runInNewContext(code, ctx);
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const tests = [];
const t = (name, fn) => tests.push([name, fn]);

const MONTH = T.billMonth(); const PREV = T.billAdd(MONTH, -1);
/* a realistic job: 22 lines on the pay app (areas x trades, mobilization, submittals) plus 2 change orders, last month confirmed */
const LINES = [{ n: 'Mobilization', v: 5759 }, { n: 'Submittals', v: 5759 }];
['Bldg A', 'Bldg B'].forEach(a => ['Framing', 'Hanging', 'Finishing', 'Insulation', 'FRP'].forEach(tr => {
  LINES.push({ n: a + ' ' + tr + ' Labor', v: 10000 + LINES.length * 1234 }, { n: a + ' ' + tr + ' Material', v: 6000 + LINES.length * 777 });
}));
LINES.push({ n: 'C.O.#1 Shop pass-through headers', v: 3541.92 }, { n: 'CO # 2 - Deduct FRP', v: -828 });
const lastPct = LINES.map((l, i) => (i < 2 ? 100 : i % 3 === 0 ? 50 : i % 3 === 1 ? 25 : 0));
const job = { id: 'j327', name: '327-NATIONAL VISION', gc_name: 'Aspen Lake Construction', addr: '2525 W 1700 S, Salt Lake City, UT 84104', pm: 'me' };
function freshBilling() {
  return { lines: LINES.map(l => ({ ...l })), source: 'Pay App 2 ' + PREV, loaded_at: '2026-11-01', history: [{ period: PREV, pcts: lastPct.slice(), names: LINES.map(l => l.n), at: '2026-10-28T12:00:00Z', by: 'u1', from: 'Pay App 2 October 2026' }] };
}
function office(extra) {
  Object.assign(ctx.S, { role: 'admin', isAdmin: true, asUser: null, viewAs: null, myOfficeId: 'me', me: { id: 'me' }, job, billing: freshBilling(), loaded: { billing: true, labor: false }, labor: null, billTc: null, billEdit: null, billPer: null, billPerJob: null }, extra || {});
  db.labor = { hpd: 10, billing: ctx.S.billing }; db.upserts = [];
}
/** render the Billing tab body into a document and bind it (what render() does for S.tab==='billing') */
function mount() {
  const doc = new El('#doc', {}, null); doc.innerHTML = '<main id="tabBody">' + T.renderBilling() + '</main>';
  ctx.document = doc; T.bindBilling(); return doc;
}

t('toggle: remembered per device in acv.billView, App view by default, its own key', () => {
  assert.strictEqual(T.BILL_VIEW_K, 'acv.billView');
  delete store['acv.billView'];
  assert.strictEqual(T.billView(), 'app');
  assert.strictEqual(T.billSetView('form'), 'form'); assert.strictEqual(store['acv.billView'], 'form'); assert.strictEqual(T.billView(), 'form');
  assert.strictEqual(T.billSetView('app'), 'app'); assert.strictEqual(store['acv.billView'], 'app');
  store['acv.billView'] = 'junk'; assert.strictEqual(T.billView(), 'app');
  assert.strictEqual(T.billSetView('weird'), 'app');
  assert.ok(!['acv.tcView', 'acv.drView'].includes(T.BILL_VIEW_K));
  delete store['acv.billView'];
});

t('toggle: Form view | App view buttons on the Billing card, current one pressed, English and Spanish; clicking switches and re-renders', () => {
  office(); delete store['acv.billView'];
  let doc = mount();
  let b = doc.querySelectorAll('[data-blv]');
  assert.deepStrictEqual(b.map(x => x.attrs['data-blv']), ['form', 'app']);
  assert.deepStrictEqual(b.map(x => x.attrs['aria-pressed']), ['false', 'true']);
  assert.ok(doc.querySelector('#billTab'), 'App view = the table'); assert.ok(!doc.querySelector('#payForm'));
  const r0 = log.renders; b[0].onclick(); assert.strictEqual(store['acv.billView'], 'form'); assert.strictEqual(log.renders, r0 + 1);
  doc = mount();
  assert.ok(doc.querySelector('#payForm'), 'Form view = the paper pay app'); assert.ok(!doc.querySelector('#billTab'));
  assert.deepStrictEqual(doc.querySelectorAll('[data-blv]').map(x => x.attrs['aria-pressed']), ['true', 'false']);
  store['acv.lang'] = 'es';
  assert.deepStrictEqual(parseHtml(T.billToggleHtml('app')).querySelectorAll('[data-blv]').map(x => x.textContent), ['Vista de formulario', 'Vista de la app']);
  assert.ok(mount().querySelector('#billCard').textContent.includes('Toca una línea'), 'Spanish tap hint');
  delete store['acv.lang']; delete store['acv.billView'];
});

t('math: previous (D), this period (E), total completed (G), % and balance to finish (I) per line; original / change order / revised totals; G702 lines 1-4', () => {
  const ls = [{ n: 'Framing Labor', v: 4235 }, { n: 'Framing Material', v: 4240 }, { n: 'Finishing Labor', v: 2122 }, { n: 'CO # 1 - Shop pass-through headers', v: 3541.92 }, { n: 'C.O.#2 deduct', v: -500 }];
  const P = T.payFormCalc(ls, [100, 50, 0, 0, 0], [100, 75, 40, 100, 100]);
  const R = J(P.rows);
  assert.deepStrictEqual(R.map(r => [r.item, r.co, r.sv, r.d, r.e, r.g, r.pct, r.bal]), [
    [1, false, 4235, 4235, 0, 4235, 100, 0],
    [2, false, 4240, 2120, 1060, 3180, 75, 1060],
    [3, false, 2122, 0, 848.8, 848.8, 40, 1273.2],
    [4, true, 3541.92, 0, 3541.92, 3541.92, 100, 0],
    [5, true, -500, 0, -500, -500, 100, 0]]);
  assert.ok(R.every(r => r.f === null && r.ret === null), 'stored materials and retainage are not kept: blank');
  assert.deepStrictEqual(J(P.orig), { sv: 10597, d: 6355, e: 1908.8, g: 8263.8, bal: 2333.2, pct: 77.98, n: 3 });
  assert.deepStrictEqual(J(P.co), { sv: 3041.92, d: 0, e: 3041.92, g: 3041.92, bal: 0, pct: 100, n: 2 });
  assert.deepStrictEqual(J(P.all), { sv: 13638.92, d: 6355, e: 4950.72, g: 11305.72, bal: 2333.2, pct: 82.89, n: 5 });
  const G = J(P.g702);
  assert.strictEqual(G.orig, 10597); assert.strictEqual(G.net, 3041.92); assert.strictEqual(G.sum, 13638.92); assert.strictEqual(G.done, 11305.72);
  assert.strictEqual(G.prev, 6355); assert.strictEqual(G.per, 4950.72); assert.strictEqual(G.bal, 2333.2);
  ['ret', 'earned', 'prevCert', 'due', 'balRet'].forEach(k => assert.strictEqual(G[k], null, k + ' needs retainage, which the app does not keep'));
  // no previous month: D = 0, E = G; %s clamped 0..100
  const Q = J(T.payFormCalc([{ n: 'Hanging Labor', v: 1000 }], null, [130]).rows[0]);
  assert.deepStrictEqual([Q.d, Q.e, Q.g, Q.pct, Q.bal], [0, 1000, 1000, 100, 0]);
  // change order names
  ['C.O.#1 x', 'CO # 2 - y', 'co3', 'Change Order 4'].forEach(s => assert.ok(T.billIsCO(s), s));
  ['Coach Framing Labor', 'Corridor Hanging', 'Mobilization'].forEach(s => assert.ok(!T.billIsCO(s), s));
});

t('math matches Alpha’s National Vision pay app 02 (Nov 2026): $14,509 original, $3,541.92 CO, $18,050.92 completed, $11,963 previous, $6,087.92 this period', () => {
  const ls = [['Framing Labor', 4235], ['Framing Material', 4240], ['Hanging Labor', 1821], ['Hanging Material', 1667], ['Finishing Labor', 2122], ['Finishing Material', 424], ['CO # 1 - Shop pass-through headers', 3541.92]].map(([n, v]) => ({ n, v }));
  const P = J(T.payFormCalc(ls, [100, 100, 100, 100, 0, 0, 0], [100, 100, 100, 100, 100, 100, 100]));
  assert.strictEqual(P.g702.orig, 14509); assert.strictEqual(P.g702.net, 3541.92); assert.strictEqual(P.g702.sum, 18050.92);
  assert.strictEqual(P.g702.done, 18050.92); assert.strictEqual(P.all.d, 11963); assert.strictEqual(P.all.e, 6087.92); assert.strictEqual(P.all.bal, 0);
  assert.strictEqual(P.orig.e, 2546);
});

t('application #: from the loaded pay app’s “Pay App N”, counting confirmed months after it; blank when no loaded pay app says it', () => {
  const H = [{ period: '2026-08', from: 'Pay App 01 August 2026' }, { period: '2026-09' }, { period: '2026-10' }];
  assert.strictEqual(T.payFormAppNo(H, '2026-08'), 1);
  assert.strictEqual(T.payFormAppNo(H, '2026-09'), 2);
  assert.strictEqual(T.payFormAppNo(H, '2026-10'), 3);
  assert.strictEqual(T.payFormAppNo(H, '2026-11'), 4, 'next month, not confirmed yet');
  assert.strictEqual(T.payFormAppNo(H.concat([{ period: '2026-11', from: 'Pay App 7 November 2026' }]), '2026-11'), 7, 'the month’s own pay app wins');
  assert.strictEqual(T.payFormAppNo([{ period: '2026-10' }], '2026-11'), null);
  assert.strictEqual(T.payFormAppNo([], '2026-11'), null);
});

t('Form view: header from the job (GC, project, address, job #, application #, period to), 24 lines + totals, blanks for what isn’t kept', () => {
  office(); store['acv.billView'] = 'form';
  const doc = mount(); const f = doc.querySelector('[data-pap]');
  const txt = f.textContent;
  ['APPLICATION AND CERTIFICATE FOR PAYMENT', 'Aspen Lake Construction', 'NATIONAL VISION', '2525 W 1700 S', 'Alpha Drywall, LLC', 'CONTINUATION SHEET',
    'ORIGINAL CONTRACT SUM', 'Net change by Change Orders', 'CONTRACT SUM TO DATE', 'TOTAL COMPLETED & STORED TO DATE', 'RETAINAGE', 'CURRENT PAYMENT DUE', 'BALANCE TO FINISH INCLUDING RETAINAGE',
    'ORIGINAL CONTRACT TOTALS', 'CHANGE ORDER TOTALS', 'REVISED CONTRACT TOTALS', 'not kept in the app'].forEach(s => assert.ok(txt.includes(s), 'form has ' + s));
  const hd = f.querySelectorAll('.pap-fl').map(x => x.querySelector('b').textContent + ' ' + x.querySelector('.pap-u').textContent.trim());
  assert.ok(hd.includes('SUB PROJECT NUMBER: 327'), hd.join(' | '));
  assert.ok(hd.includes('APPLICATION NO.: 3'), 'Pay App 2 last month -> 3 this month');
  assert.ok(hd.some(x => x.startsWith('FOR WORK THROUGH:') && x.length > 'FOR WORK THROUGH:'.length + 4));
  assert.ok(hd.some(x => /^CONTRACT DATE:\s*$/.test(x)), 'contract date blank');
  const rows = f.querySelectorAll('[data-pfl]');
  assert.strictEqual(rows.length, LINES.length); assert.ok(LINES.length >= 20);
  assert.strictEqual(f.querySelectorAll('.pap-t').length, 3);
  // every line row's F (stored) and J (retainage) cells are blank
  f.querySelectorAll('.pap-l').forEach(r => { assert.strictEqual(r.querySelector('.pap-f').textContent, ''); assert.strictEqual(r.querySelector('.pap-j').textContent, ''); });
  // G702 line 3 = sum of lines; line 4 = sum of this month's % (default = last month's %, no % from hours loaded)
  const P = J(T.payFormCalc(LINES, lastPct, lastPct));
  const sl = f.querySelectorAll('.pap-sl').map(x => x.querySelector('.pap-sv').textContent);
  assert.strictEqual(sl[2], T.papD(P.g702.sum)); assert.strictEqual(sl[3], T.papD(P.g702.done));
  assert.ok(sl.slice(4).every(x => x === 'not kept in the app'), 'lines 5-9 blank');
  delete store['acv.billView'];
});

/** set line k to pct through a view, then Confirm; returns the saved billing */
async function through(view, edits) {
  office(); store['acv.billView'] = view;
  let doc = mount();
  for (const [k, p] of edits) {
    if (view === 'app') { const el = doc.querySelector('[data-bp="' + k + '"]'); el.value = String(p); el.oninput(); }
    else {
      doc.querySelector('[data-pfl="' + k + '"]').onclick();
      const m = log.modals[log.modals.length - 1];
      const inp = m.querySelector('[data-pfp]'); inp.value = String(p); inp.oninput();
      m.querySelector('[data-pfx]').onclick();
    }
  }
  doc = mount(); // a re-render keeps what's typed
  await doc.querySelector('#billOk').onclick();
  delete store['acv.billView'];
  return J(db.upserts[db.upserts.length - 1].labor.billing);
}

t('same stored result: the same %s typed in App view and set in Form view’s line sheet save the same billing history (same save path)', async () => {
  const edits = [[2, 60], [3, 40], [7, 100], [12, 33.33], [LINES.length - 2, 100]];
  const a = await through('app', edits), b = await through('form', edits);
  const strip = x => ({ lines: x.lines, source: x.source, history: x.history.map(h => ({ period: h.period, pcts: h.pcts, names: h.names, by: h.by })) });
  assert.deepStrictEqual(strip(b), strip(a));
  const mine = a.history.find(h => h.period === MONTH);
  assert.ok(mine, 'this month saved');
  edits.forEach(([k, p]) => assert.strictEqual(mine.pcts[k], p));
  assert.strictEqual(mine.pcts[0], 100); assert.strictEqual(mine.pcts[5], lastPct[5], 'untouched lines keep the default');
  assert.ok(a.history.find(h => h.period === PREV), 'last month kept');
  assert.strictEqual(ctx.S.billEdit, null, 'draft cleared after Confirm');
});

t('line sheet: % and $ to date stay in step, quick buttons, live this period / balance, below-last warning, ‹ › lines; form totals update live', () => {
  office(); store['acv.billView'] = 'form';
  const doc = mount();
  const k = 3, sv = LINES[k].v, last = lastPct[k];
  doc.querySelector('[data-pfl="' + k + '"]').onclick();
  const m = log.modals[log.modals.length - 1];
  assert.ok(m.textContent.includes(LINES[k].n)); assert.ok(m.textContent.includes(T.papD(sv)));
  const P = m.querySelector('[data-pfp]'), D = m.querySelector('[data-pfd]');
  assert.strictEqual(+P.value, last); assert.strictEqual(+D.value, Math.round(sv * last) / 100);
  D.value = String(sv * 0.8); D.oninput();
  assert.strictEqual(+P.value, 80); assert.strictEqual(ctx.S.billEdit.v[k], 80);
  const live = m.querySelector('[data-pflive]').textContent;
  assert.ok(live.includes(T.papD(Math.round(sv * 80 - sv * last) / 100)), 'this period'); assert.ok(live.includes(T.papD(Math.round(sv * 20) / 100)), 'balance');
  // the form behind redrew with the new line
  const row = doc.querySelector('[data-prow="' + k + '"]');
  assert.strictEqual(row.querySelector('.pap-h').textContent, '80%'); assert.strictEqual(row.querySelector('.pap-g').textContent, T.papN(sv * 0.8));
  m.querySelector('[data-pfq="100"]').onclick(); assert.strictEqual(+P.value, 100);
  m.querySelector('[data-pfq="' + last + '"]').onclick(); assert.strictEqual(ctx.S.billEdit.v[k], last);
  P.value = '10'; P.oninput(); assert.ok(m.querySelector('[data-pflive]').textContent.includes('Below the previous application'));
  m.querySelector('[data-pfn="1"]').onclick(); assert.ok(m.querySelector('h2').textContent.startsWith((k + 2) + '. '));
  delete store['acv.billView'];
});

t('PM only edits: other office users see Form view read-only (no tappable lines, no Confirm)', () => {
  office({ job: { ...job, pm: 'someone-else' } }); store['acv.billView'] = 'form';
  const doc = mount();
  assert.strictEqual(doc.querySelectorAll('[data-pfl]').length, 0); assert.ok(!doc.querySelector('#billOk'));
  assert.ok(doc.querySelector('#billCard').textContent.includes('PM sets the %s'));
  assert.strictEqual(T.payFormSheet(T.billCtx(), 0), undefined, 'the sheet does not open');
  delete store['acv.billView'];
});

t('no dollars for who can’t see them: foremen, crew, view-as and practice get no Billing tab, no form and no $', () => {
  const cases = [{ role: 'editor', isAdmin: false }, { role: 'viewer', isAdmin: false }, { viewAs: { id: 'x' } }, { asUser: { practice: true } }, { asUser: { id: 'f1' } }];
  cases.forEach(c => {
    ['form', 'app'].forEach(v => {
      office(c); store['acv.billView'] = v;
      assert.strictEqual(T.billTabOk(), false, JSON.stringify(c));
      const h = T.renderBilling();
      assert.ok(!/\$/.test(h), 'no $ for ' + JSON.stringify(c)); assert.ok(!h.includes('data-pap') && !h.includes('billTab'));
    });
  });
  delete store['acv.billView'];
  // the Money tab (Billing) is only offered with billTabOk, and the billing tab falls back for everyone else
  assert.ok(html.includes("billTabOk()?['money']:[]"));
  assert.ok(html.includes("if(S.tab==='billing'&&!billTabOk())S.tab='progress';"));
});

t('Form view on computers uses the wider page; App view keeps the normal column', () => {
  assert.ok(html.includes("$('#tabBody').className=billView()==='form'?'mw-grid tb-billing':''"));
  assert.ok(/\.pap-r\{display:grid;grid-template-columns:26px minmax\(0,2\.4fr\)/.test(html), 'one row per line on wide screens');
  assert.ok(/@media\(max-width:699px\)\{[\s\S]*?\.pap-r>\.pap-b\{grid-row:1;grid-column:2\/-1/.test(html), 'phones: description on its own row, numbers below');
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log('ok - ' + name); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

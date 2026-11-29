// Tests for Continue takeoff (button next to the Takeoff tab in the Estimating section bar): remembers the last takeoff on this device, falls back to the user's most recent takeoff, hides when gone, label (English / Spanish), placement.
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
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
function world(over) {
  const store = {}, opened = [];
  const ctx = Object.assign({
    store, opened, S: { bids: [{ id: 'b1', name: 'Barnes & Noble, Canyon Creek' }, { id: 'b2', name: 'Postinos' }], me: { email: 'ken@alpha-drywall.com' }, tkRows: [] },
    lsGet: k => (k in store ? store[k] : null), lsSet: (k, v) => { v == null ? delete store[k] : store[k] = v; },
    esc: s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'), tkContOk: () => true, tipLang: () => 'en',
    window: { scrollTo() {} }, openJob: id => opened.push(id), JSON, String,
    tkSheets: () => [{ id: 's1', name: 'A-101 - FIRST FLOOR PLAN' }], TK: { job: 'b1' },
  }, over);
  vm.runInNewContext(['tkLastGet', 'tkLastSet', 'tkShortSheet', 'tkContPick', 'tkContLabel', 'tkContHtml', 'tkContGo'].map(grab).join('\n').replace(/^/, "const TK_LAST='acv.tkLast';\n") + '\n;globalThis.__f={tkLastGet,tkLastSet,tkContPick,tkContLabel,tkContHtml,tkContGo,tkShortSheet}', Object.assign(ctx, { globalThis: ctx }));
  ctx.f = ctx.__f; return ctx;
}
t('remembers job + sheet + name, per device (localStorage), try/catch safe', () => {
  const w = world(); w.f.tkLastSet('b1', 's1', 'A-101 - FIRST FLOOR PLAN');
  assert.strictEqual(JSON.stringify(w.f.tkLastGet()), JSON.stringify({ job: 'b1', sheet: 's1', name: 'A-101 - FIRST FLOOR PLAN' }));
  w.store['acv.tkLast'] = '{bad'; assert.strictEqual(w.f.tkLastGet(), null);
  const w2 = world({ lsGet: () => { throw new Error('x'); } }); assert.strictEqual(w2.f.tkLastGet(), null);
  const w3 = world(); w3.f.tkLastSet('', 's', 'n'); assert.strictEqual(w3.f.tkLastGet(), null);
});
t('the viewer writes it when a sheet opens or changes (tkTabsInit)', () => {
  assert(/tkTabsSave\(\);\s*\n\s*\{const sh=tkSheets\(\)\.find\(x=>x\.id===sid\);tkLastSet\(TK\.job,sid,sh&&sh\.name\)\}/.test(src));
});
t('stored takeoff wins; label has bid and short sheet', () => {
  const w = world(); w.f.tkLastSet('b1', 's1', 'A-101 - FIRST FLOOR PLAN');
  const c = w.f.tkContPick(w.f.tkLastGet(), w.S.bids, [], 'x');
  assert.strictEqual(w.f.tkContLabel(c, false), 'Continue takeoff · Barnes & Noble, Canyon Creek · A-101');
  assert.strictEqual(w.f.tkContLabel(c, true), 'Continuar takeoff · Barnes & Noble, Canyon Creek · A-101');
});
t('fallback: most recently updated takeoff this user touched', () => {
  const w = world(); const rows = [{ job_id: 'b1', updated_at: '2026-11-01T10:00:00Z', updated_by: 'KEN@alpha-drywall.com' }, { job_id: 'b2', updated_at: '2026-11-20T10:00:00Z', updated_by: 'ken@alpha-drywall.com' }, { job_id: 'b1', updated_at: '2026-11-25T10:00:00Z', updated_by: 'rob@alpha-drywall.com' }];
  assert.strictEqual(w.f.tkContPick(null, w.S.bids, rows, 'ken@alpha-drywall.com').job, 'b2');
  assert.strictEqual(w.f.tkContPick(null, w.S.bids, [], 'ken@alpha-drywall.com'), null);
  assert.strictEqual(w.f.tkContPick(null, w.S.bids, rows, 'nobody@x.com'), null);
});
t('hidden when the bid is deleted / not visible (stored falls back, none left hides)', () => {
  const w = world(); w.f.tkLastSet('gone', 's1', 'A-101'); w.S.bids = [];
  assert.strictEqual(w.f.tkContHtml(), '');
  w.S.bids = [{ id: 'b2', name: 'Postinos' }]; w.S.tkRows = [{ job_id: 'b2', updated_at: '2026-11-20T10:00:00Z', updated_by: 'ken@alpha-drywall.com' }];
  assert.strictEqual(world({ S: w.S, store: w.store, lsGet: w.lsGet }).f.tkContPick(w.f.tkLastGet(), w.S.bids, w.S.tkRows, 'ken@alpha-drywall.com').job, 'b2');
  assert.strictEqual(world().f.tkContHtml(), '');
});
t('hidden when the user cannot open takeoffs', () => {
  const w = world({ tkContOk: () => false }); w.f.tkLastSet('b1', 's1', 'A-101'); assert.strictEqual(w.f.tkContHtml(), '');
});
t('button html: short label, full text in title / aria-label, Spanish', () => {
  const w = world(); w.f.tkLastSet('b1', 's1', 'A-101 - FIRST FLOOR PLAN'); const h = w.f.tkContHtml();
  assert(h.includes('data-tkcont') && h.includes('<span>Continue</span>') && h.includes('aria-label="Continue takeoff · Barnes &amp; Noble, Canyon Creek · A-101"'), h);
  const es = world({ tipLang: () => 'es' }); es.f.tkLastSet('b1', 's1', 'A-101'); assert(es.f.tkContHtml().includes('<span>Continuar</span>'));
});
t('click opens the bid (Takeoff tab) and makes the stored sheet the one the viewer restores', () => {
  const w = world(); w.f.tkLastSet('b1', 's2', 'A-102'); w.store['acv.tkTabs.b1'] = JSON.stringify({ ids: ['s1'], act: 's1' }); w.S.tkPick = true;
  w.f.tkContGo(); assert.strictEqual(w.opened.join(), 'b1'); assert.strictEqual(w.S.tkPick, false);
  assert.deepStrictEqual(JSON.parse(w.store['acv.tkTabs.b1']), { ids: ['s1', 's2'], act: 's2' });
});
t('placement: right after the Takeoff tab in the Estimating bar; picker and per-row buttons unchanged', () => {
  assert(html.includes("tk.insertAdjacentHTML('afterend',tkContHtml())"));
  assert(!html.includes('tkContW'), 'no banner above the list');
  assert(html.includes("data-tkp=\"'+esc(j.id)+'\" tabindex=\"0\" role=\"button\" aria-label=\"Open takeoff for"));
  assert(html.includes("[['list','Bid list'],['pipe','Summary'],['tk','Takeoff']]"));
});
console.log(n + ' tests passed');

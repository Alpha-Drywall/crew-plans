// Tests for the PO delivery checklist (Materials → a PO → crew copy): the received math (partial deliveries, ✓ All here, a second delivery picking up
// where the first stopped, short / damaged rows, Complete status, short_ok), the rows it writes into the daily report, and no prices in the crew copy.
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
  if (!lines[i].startsWith('const ') || /=>\{$|\{$/.test(lines[i]) && !/;$/.test(lines[i])) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
const names = ['esc', 'num', 'MAT_UNITS', 'MAT_SYN', 'MAT_STOP', 'matUnit', 'matQ', 'matPO', 'matPOEq', 'MAT_MON', 'matDay', 'matDays', 'matTok', 'matCat', 'matScore',
  'matParseText', 'matCalc', 'matRowText', 'PO_ST', 'poKey', 'poLeft', 'poLineDone', 'poGroups', 'poLen', 'poDelRows', 'poMerge', 'poHist', 'poStChip', 'poRecvTxt', 'poCopyHtml'];
let LANG = 'en';
const ctx = { Math, Date, String, Number, Set, Map, Object, Array, JSON, vl: (e, s) => LANG === 'es' ? s : e };
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const plain = x => JSON.parse(JSON.stringify(x));

/* an order like Alpha's PO 330-001 (FBM) and 330-002 (LKL). Lines never carry prices; a stray one must still never show. */
const M = { lines: [
  { id: 'a1', po: '330-001', sup: 'FBM', item: '362S162-43 STUD 10\'', unit: 'PCS', qty: 400, exp: '2026-12-03', code: '111', loc: 'P1' },
  { id: 'a2', po: '330-001', sup: 'FBM', item: '362T125-43 TRACK 10\'', unit: 'PCS', qty: 120, exp: '2026-12-03' },
  { id: 'a3', po: '330-001', sup: 'FBM', item: '5/8" DRYWALL 4x12 12\'', unit: 'SHT', qty: 240, exp: '2026-12-02', price: 14.25 },
  { id: 'b1', po: '330-002', sup: 'LKL', item: 'R-13 BATTS (WALLS)', unit: 'BDL', qty: 30 }] };
const pick = (C, id) => C.lines.find(l => l.id === id);
const report = (date, name, materials) => ({ date, name, user_id: 'u-' + name, materials });
const group = (lines, po) => T.poGroups(lines).find(g => g.po === po);

t('groups by PO in PO order: supplier, earliest expected date, Ordered before anything came', () => {
  const C = T.matCalc(M, [], '2026-12-01');
  const G = T.poGroups(C.lines);
  assert.deepStrictEqual(plain(G.map(g => [g.key, g.po, g.sup, g.exp, g.total, g.done, g.st])), [
    ['330-001|FBM', '330-001', 'FBM', '2026-12-02', 3, 0, 'ordered'],
    ['330-002|LKL', '330-002', 'LKL', '', 1, 0, 'ordered']]);
  assert.deepStrictEqual(plain(G[0].lines.map(l => l.id)), ['a1', 'a2', 'a3'], 'lines stay in PO order');
  assert.strictEqual(T.poLeft(pick(C, 'a1')), 400);
});

t('first delivery: ✓ All here on two lines, a partial with Short on the board -> rows for the daily report', () => {
  const C = T.matCalc(M, [], '2026-12-02');
  const g = group(C.lines, '330-001');
  const picks = { a1: { qty: T.poLeft(pick(C, 'a1')), all: true }, a2: { qty: 120, all: true }, a3: { qty: 160, short: true, note: '80 coming Tue' } };
  const rows = T.poDelRows(g.lines, picks, { at: '2026-12-02T15:00:00Z', photo: 'J/photos/t.jpg' });
  assert.deepStrictEqual(plain(rows), [
    { text: '362S162-43 STUD 10\'', qty: 400, unit: 'PCS', po: '330-001', line: 'a1', photo: 'J/photos/t.jpg', at: '2026-12-02T15:00:00Z' },
    { text: '362T125-43 TRACK 10\'', qty: 120, unit: 'PCS', po: '330-001', line: 'a2', photo: 'J/photos/t.jpg', at: '2026-12-02T15:00:00Z' },
    { text: '5/8" DRYWALL 4x12 12\'', qty: 160, unit: 'SHT', po: '330-001', line: 'a3', short: true, note: '80 coming Tue', photo: 'J/photos/t.jpg', at: '2026-12-02T15:00:00Z' }]);
  rows.forEach(r => assert.ok(!('price' in r) && !('code' in r) && !('loc' in r), 'only daily report fields, never a price'));
  const C2 = T.matCalc(M, [report('2026-12-02', 'Juan', rows)], '2026-12-02');
  assert.deepStrictEqual(plain(['a1', 'a2', 'a3'].map(id => [pick(C2, id).got, pick(C2, id).st, T.poLeft(pick(C2, id))])), [[400, 'complete', 0], [120, 'complete', 0], [160, 'partial', 80]]);
  const g2 = group(C2.lines, '330-001');
  assert.deepStrictEqual([g2.st, g2.done, g2.total], ['partial', 2, 3], 'Partly delivered, 2 of 3 lines');
  assert.ok(C2.flags.some(f => f.lvl === 'short' && f.id === 'a3' && /short 80 SHT \(80 coming Tue\)/.test(f.t)), 'the office still gets the short flag: ' + JSON.stringify(C2.flags));
});

t('second delivery picks up where the first stopped and the PO flips to Complete (the short flag clears)', () => {
  const first = [{ text: '5/8" DRYWALL 4x12 12\'', qty: 160, unit: 'SHT', po: '330-001', line: 'a3', short: true, note: '80 coming Tue' },
    { text: 'x', qty: 400, unit: 'PCS', po: '330-001', line: 'a1' }, { text: 'y', qty: 120, unit: 'PCS', po: '330-001', line: 'a2' }];
  const C = T.matCalc(M, [report('2026-12-02', 'Juan', first)], '2026-12-04');
  const a3 = pick(C, 'a3');
  assert.strictEqual(T.poLeft(a3), 80, 'shows 80 left');
  const rows = T.poDelRows(group(C.lines, '330-001').lines, { a3: { qty: T.poLeft(a3), all: true } });
  assert.deepStrictEqual(plain(rows), [{ text: '5/8" DRYWALL 4x12 12\'', qty: 80, unit: 'SHT', po: '330-001', line: 'a3' }], 'only the 80 left');
  const C2 = T.matCalc(M, [report('2026-12-02', 'Juan', first), report('2026-12-04', 'Dave', rows)], '2026-12-04');
  const g = group(C2.lines, '330-001');
  assert.deepStrictEqual([g.st, g.done, pick(C2, 'a3').got, pick(C2, 'a3').short], ['complete', 3, 240, null]);
  assert.ok(!C2.flags.some(f => f.lvl === 'short'), 'no short flag once all of it came');
  assert.strictEqual(group(C2.lines, '330-002').st, 'ordered', 'the other PO is untouched');
});

t('damaged and short-only rows: flagged for the office, counted as what really came; nothing tapped = no row', () => {
  const g = group(T.matCalc(M, [], '2026-12-05').lines, '330-002');
  const rows = T.poDelRows(g.lines, { b1: { qty: 0, short: true, dmg: false, note: 'none came' } });
  assert.deepStrictEqual(plain(rows), [{ text: 'R-13 BATTS (WALLS)', qty: 0, unit: 'BDL', po: '330-002', line: 'b1', short: true, note: 'none came' }]);
  const C = T.matCalc(M, [report('2026-12-05', 'Juan', rows)], '2026-12-05');
  assert.strictEqual(pick(C, 'b1').got, 0, 'a linked row with qty 0 is not re-read from the item text (R-13 is not 13 bundles)');
  assert.ok(C.flags.some(f => f.lvl === 'short' && f.id === 'b1'));
  const dm = T.poDelRows(g.lines, { b1: { qty: 26, dmg: true, note: '4 torn' } });
  assert.deepStrictEqual(plain(dm), [{ text: 'R-13 BATTS (WALLS)', qty: 26, unit: 'BDL', po: '330-002', line: 'b1', short: true, note: 'Damaged: 4 torn' }]);
  assert.deepStrictEqual(plain(T.poDelRows(g.lines, { b1: { qty: 0 } })), [], 'qty 0 with no mark is left off');
  assert.deepStrictEqual(plain(T.poDelRows(g.lines, {})), []);
});

t('Complete when the office closed a short (short_ok) or the PO was delivered before the app; a newer short reopens it', () => {
  const M2 = { lines: [{ id: 'c1', po: '7', sup: 'FBM', item: 'Corner bead 10\'', unit: 'PCS', qty: 50, short_ok: '2026-12-03' }, { id: 'c2', po: '7', sup: 'FBM', item: 'Screws', unit: 'BX', qty: 4, pre: { date: '2026-11-20' } }] };
  const r1 = report('2026-12-02', 'Juan', [{ text: 'Corner bead 10\'', qty: 40, unit: 'PCS', po: '7', line: 'c1', short: true }]);
  let g = group(T.matCalc(M2, [r1], '2026-12-05').lines, '7');
  assert.deepStrictEqual([g.st, g.done], ['complete', 2]);
  const r2 = report('2026-12-04', 'Juan', [{ text: 'Corner bead 10\'', qty: 0, unit: 'PCS', po: '7', line: 'c1', short: true, note: 'still missing' }]);
  g = group(T.matCalc(M2, [r1, r2], '2026-12-05').lines, '7');
  assert.deepStrictEqual([g.st, g.done], ['partial', 1]);
});

t('merging into today\'s report keeps what is there (and an old free-text delivery line), drops blank form rows', () => {
  const add = [{ text: 'A', qty: 1, line: 'a1' }];
  assert.deepStrictEqual(plain(T.poMerge(null, add)), add);
  assert.deepStrictEqual(plain(T.poMerge({ materials: [{ text: 'Mud', qty: 10, unit: 'BKT' }, {}] }, add)), [{ text: 'Mud', qty: 10, unit: 'BKT' }].concat(add));
  assert.deepStrictEqual(plain(T.poMerge({ materials: [], deliveries: '20 sheets 5/8' }, add)), [{ text: '20 sheets 5/8' }].concat(add));
});

t('delivery history per PO: by day and person, with the ticket photo', () => {
  const C = T.matCalc(M, [], '2026-12-05');
  const g = group(C.lines, '330-001');
  const H = T.poHist(g, [report('2026-12-02', 'Juan', [{ text: 'a', qty: 1, line: 'a1', at: 'T1', photo: 'p.jpg' }, { text: 'b', qty: 1, line: 'a2', at: 'T1', photo: 'p.jpg' }, { text: 'mud', qty: 3 }]),
    report('2026-12-04', 'Dave', [{ text: 'c', qty: 1, line: 'a3', at: 'T2', short: true }, { text: 'd', qty: 1, line: 'b1', at: 'T2' }])]);
  assert.deepStrictEqual(plain(H.map(h => [h.date, h.by, h.n, h.photo])), [['2026-12-04', 'Dave', 1, ''], ['2026-12-02', 'Juan', 2, 'p.jpg']]);
});

t('length comes off the end of the item for the PO Length column', () => {
  assert.deepStrictEqual(plain(T.poLen('5/8" DRYWALL 4x12 12\'')), { desc: '5/8" DRYWALL 4x12', len: '12\'' });
  assert.deepStrictEqual(plain(T.poLen('362S162-43 STUD CUT 3 12\'')), { desc: '362S162-43 STUD CUT 3', len: '12\'' });
  assert.deepStrictEqual(plain(T.poLen('Studs 7\'-1"')), { desc: 'Studs', len: '7\'-1"' });
  assert.deepStrictEqual(plain(T.poLen('R-13 BATTS (WALLS)')), { desc: 'R-13 BATTS (WALLS)', len: '' });
});

t('crew copy: PO header, lines in order with qty / unit / description / length, picks shown, and no prices anywhere', () => {
  const C = T.matCalc(M, [report('2026-12-02', 'Juan', [{ text: 'x', qty: 400, unit: 'PCS', po: '330-001', line: 'a1' }])], '2026-12-02');
  const g = group(C.lines, '330-001');
  const job = { name: '330 - U OF U OR5 HYBRID ROOM UPGRADE', addr: '50 N Medical Dr, Salt Lake City' };
  const h = T.poCopyHtml(g, job, { a3: { qty: 160, short: true } }, 'a3', {});
  ['PURCHASE ORDER', 'PO # 330-001', 'U OF U OR5 HYBRID ROOM UPGRADE', '>330<', '50 N Medical Dr', 'FBM', 'Dec 2', 'Partly delivered', '1 of 3 lines received',
    '362S162-43 STUD', '362T125-43 TRACK', '5/8&quot; DRYWALL 4x12', '>12&#39;<', 'Not checked', '160</b> here', 'How many came now?', 'No prices'].forEach(x => assert.ok(h.includes(x), 'has ' + x));
  assert.ok(h.indexOf('362S162-43 STUD') < h.indexOf('362T125-43 TRACK') && h.indexOf('362T125-43 TRACK') < h.indexOf('5/8&quot; DRYWALL'), 'PO order');
  assert.ok(!/\$|14\.25|price|precio|cost code/i.test(h.replace(/No prices/g, '')), 'no price, $ or cost code in the crew copy');
  assert.ok(!/111|P1/.test(h.replace(/330-001|U OF U OR5|4x12|50 N Medical/g, '')), 'cost code and location are office-only');
  const ro = T.poCopyHtml(g, job, {}, '', { ro: true });
  assert.ok(!/data-pall|data-pl=|data-pevery|data-ped/.test(ro), 'read-only: nothing to tap');
  LANG = 'es';
  const es = T.poCopyHtml(g, job, {}, '', {});
  LANG = 'en';
  ['ORDEN DE COMPRA', 'Sin revisar', 'Entrega parcial', 'Sin precios', 'Proveedor'].forEach(x => assert.ok(es.includes(x), 'Spanish ' + x));
});

t('crew copy: the right box says the result (✓ Good, red Missing n on a short, amber Missing n partly here, grey Not checked), picks show what will be saved, header counts', () => {
  const C = T.matCalc({ lines: M.lines.concat([{ id: 'a4', po: '330-001', sup: 'FBM', item: 'SCREWS 1-1/4"', unit: 'BX', qty: 10 }, { id: 'a5', po: '330-001', sup: 'FBM', item: 'CORNER BEAD', unit: 'PCS', qty: 50 }]) },
    [report('2026-12-02', 'Juan', [{ text: 'x', qty: 400, unit: 'PCS', po: '330-001', line: 'a1' }, { text: 'x', qty: 0, unit: 'PCS', po: '330-001', line: 'a2', short: true },
      { text: 'x', qty: 4, unit: 'BX', po: '330-001', line: 'a4' }, { text: 'x', qty: 52, unit: 'PCS', po: '330-001', line: 'a5' }])], '2026-12-02');
  const g = group(C.lines, '330-001');
  const ln = (h, id) => { const i = h.indexOf('data-pl="' + id + '"'); const s = h.lastIndexOf('<div class="poln', i); const e = h.indexOf('<div class="poln', i); return h.slice(s, e < 0 ? undefined : e); };
  assert.ok(pick(C, 'a2').short, 'a2 is short');
  const h = T.poCopyHtml(g, {}, {}, '', {});
  const sh = ln(h, 'a2');
  assert.ok(/class="poln short/.test(sh) && sh.includes('class="poshort">Short<'), 'short line: red Short label and row');
  assert.ok(sh.includes('class="poall miss" data-pall="a2"') && sh.includes('>Missing 120 PCS<small>Tap if it came</small>') && !sh.includes('✓') && !/poall (on|done)/.test(sh), 'short line: red Missing n, tappable, no ✓, no green');
  const cm = ln(h, 'a1');
  assert.ok(cm.includes('<span class="poall done">✓ Good</span>') && /class="poln done/.test(cm), 'complete line: ✓ Good');
  assert.ok(ln(h, 'a5').includes('✓ Good · +2 extra'), 'over: ✓ Good · +n extra');
  const pa = ln(h, 'a4');
  assert.ok(pa.includes('class="poall amb" data-pall="a4"') && pa.includes('>Missing 6 BX<small>4 of 10 here</small>'), 'partly here, not short: amber Missing n');
  const un = ln(h, 'a3');
  assert.ok(un.includes('class="poall act" data-pall="a3"') && un.includes('>Not checked<small>Tap ✓ if all here</small>') && !un.includes('poshort'), 'untouched line: grey Not checked');
  assert.ok(h.includes('2 good · 2 missing · 1 not checked'), 'counts in the header');
  assert.ok(!/data-pevery[^>]*>✓/.test(h), 'Everything left came is an action, no ✓');
  const pk = T.poCopyHtml(g, {}, { a2: { qty: 120, all: true }, a3: { qty: 100, short: true }, a4: { qty: 2 } }, '', {});
  assert.ok(ln(pk, 'a2').includes('class="poall on"') && ln(pk, 'a2').includes('✓ <b>120</b> here') && !ln(pk, 'a2').includes('poshort'), 'picked all: green ✓ n here');
  assert.ok(ln(pk, 'a3').includes('class="poall part bad"') && ln(pk, 'a3').includes('<b>100</b> here · Short'), 'picked part short: red n here · Short');
  assert.ok(ln(pk, 'a4').includes('class="poall part"') && ln(pk, 'a4').includes('<b>2</b> here<'), 'picked part: amber n here');
  const ro = T.poCopyHtml(g, {}, {}, '', { ro: true });
  assert.ok(ro.includes('<span class="poall miss">Missing 120 PCS') && !ro.includes('data-pall'), 'read-only still shows the result, nothing to tap');
  LANG = 'es';
  const es = T.poCopyHtml(g, {}, {}, '', {});
  LANG = 'en';
  ['Faltan 120 PCS', 'Toca si llegó', '✓ Bien', 'Sin revisar', 'class="poshort">Faltante<', '2 bien · 2 faltan · 1 sin revisar'].forEach(x => assert.ok(es.includes(x), 'Spanish ' + x));
});

t('wiring: saves through the daily report row (job, user, date upsert), photo through the photos outbox path, read-only rules, roles', () => {
  const w = src.slice(src.indexOf('async function poWrite('), src.indexOf('/* daily log tab */'));
  assert.ok(/sb\.from\('logs'\)\.upsert\(Object\.assign\(\{job_id:jid,user_id:uid,date:d,materials:mats\}/.test(w) && w.includes("onConflict:'job_id,user_id,date'"), 'upserts my report for today');
  assert.ok(w.includes("jid+'/photos/'+uuid()+'.jpg'"), 'ticket photo uses the queued photos path');
  assert.ok(/loadLogs\(\)/.test(w), 'refreshes the reports and the received totals');
  assert.ok(/const poRo=\(\)=>roView\(\)\|\|vwPreview\(\)\|\|!canLog\(\);/.test(src), 'View as / view-only preview / view-only crew are read-only');
  assert.ok(src.includes('<input type="hidden" data-c="photo"><input type="hidden" data-c="at">'), 'the daily report form keeps the photo and time on re-save');
  const ui = src.slice(src.indexOf('const PO_ST='), src.indexOf('/* daily log tab */'));
  assert.ok(!/['"]\$|\$\s*\d|\.price\b|price:/i.test(ui), 'no $ text or price fields in the checklist code');
  assert.ok(!/bank/i.test(ui), 'nothing about banked hours');
});

console.log(n + ' tests passed');

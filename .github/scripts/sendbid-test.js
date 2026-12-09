// Send to bid sheet matches rows already on the sheet (Ken, Dec 9: "sometimes we need to add rows, sometimes just update quantities to a row that was already there").
//  1 crew-sync tkmatch.js: same code / "APP CODE:" in the description / close code -> update only the qty of that row; several items (wall + its door openings) add up;
//    unsure (loose) items hold their candidate rows until picked; formulas never overwritten; new rows in the section; app-written rows behave like before
//    (A:D, cleared when the item goes); an app row that duplicates an estimator row is moved onto it; a second send changes nothing; stale picks refused
//  2 the app: Send to bid sheet shows a preview (nothing written), unsure items get a row picker, Write sends the picks and saves the sent map
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const M = require('../../supabase/functions/crew-sync/tkmatch.js');
const SRC = fs.readFileSync(path.join(__dirname, '../../supabase/functions/crew-sync/tkmatch.js'), 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";

// a bid sheet built by hand: longer codes than the app, ceilings typed in INTERIOR, a formula qty, empty CEILINGS/HMDFS rows, alternates
function sheet() {
  const v = [['Name', 'Description', 'Qty', 'Units'], ['INTERIOR', '', '', ''],
    ['H GYP13', 'exterior wall', 817, 'LF'],                                     // 3: 620 wall + 19 doors + 178 window head (typed by hand)
    ['K GYP20 RC-1(5) SB10 FR2.08', 'corridor wall', 977, 'LF'],                 // 4: close match for "K GYP20 (5)RC FR2.5"
    ['M GYP30 NF10 SB10', 'demising [BID-SHEET CODE: M GYP30 NF10 SB10 | APP CODE: M GYP30]', 1700, 'LF'], // 5: APP CODE
    ['CLG ASSY01 RC-1(1) GYP2 NF1', 'L2 lid [APP CODE: CLG ASSY01 RC GYP2]', 27050, 'SF'], // 6
    ['CLG ASSY01 RC-1(1) GYP2 NF1', 'L1 lid [APP CODE: CLG ASSY01 RC GYP2]', 14790, 'SF'], // 7: same code twice: qty decides
    ['ALT SEALANT', 'formula', '', 'LF'],                                         // 8: formula qty
    ['', '', '', ''], ['', '', '', ''],                                           // 9-10 free INTERIOR rows
    ['CEILINGS', '', '', ''], ['', '', '', ''], ['', '', '', ''],                 // 11, 12-13
    ['HMDFS', '', '', ''], ['', '', '', ''],                                      // 14, 15
    ['ALTERNATES (never in base bid)', '', '', ''], ["ALT ACT 2X2 D 8'", 'alt', 1372, 'SF'], ['', '', '', '']]; // 16, 17, 18
  const f = v.map((r) => r.slice()); f[7][2] = '=SUMIF(A:A,"K*",C:C)';
  return { v, f };
}
const rows = [
  { id: 'h', sec: 'INTERIOR', code: 'H GYP13', desc: '', qty: 620, unit: 'LF' },
  { id: 'h-dh', sec: 'INTERIOR', code: 'H GYP13', desc: '', qty: 19, unit: 'LF' },
  { id: 'wh', sec: 'INTERIOR', code: 'H GYP13 WINDOW HEAD + PONY', desc: '', qty: 178, unit: 'LF' },
  { id: 'k', sec: 'INTERIOR', code: 'K GYP20 (5)RC FR2.5', desc: '', qty: 962, unit: 'LF' },
  { id: 'k-dh', sec: 'INTERIOR', code: 'K GYP20 (5)RC FR2.5', desc: '', qty: 15, unit: 'LF' },
  { id: 'm', sec: 'INTERIOR', code: 'M GYP30', desc: '', qty: 1740, unit: 'LF' },
  { id: 'c2', sec: 'CEILINGS', code: 'CLG ASSY01 RC GYP2', desc: '', qty: 27050, unit: 'SF' },
  { id: 'c1', sec: 'CEILINGS', code: 'CLG ASSY01 RC GYP2', desc: '', qty: 14790, unit: 'SF' },
  { id: 'seal', sec: 'INTERIOR', code: 'ALT SEALANT', desc: '', qty: 2000, unit: 'LF' },
  { id: 'act', sec: 'CEILINGS', code: 'CLG ACT 2X4', desc: 'new ceiling', qty: 500, unit: 'SF' },
  { id: 'door', sec: 'INTERIOR', code: 'SET HM DOOR FRAMES', desc: '', qty: 40, unit: 'EA' },
  { id: 'alt', sec: 'ALTERNATES', code: "ALT ACT 2X2 D 8'", desc: '', qty: 1532, unit: 'SF' },
];
const apply = (s, p) => { const v = JSON.parse(JSON.stringify(s.v)); p.writes.forEach((w) => { if (w.qty != null) v[w.row - 1][2] = w.qty; else v[w.row - 1] = w.values; }); p.clears.forEach((r) => { v[r - 1] = ['', '', '', '']; }); return { v, f: s.f }; };

(async () => {
  {
    // how codes fit
    assert.strictEqual(M.fit('M GYP30', 'M GYP30', ''), 'exact');
    assert.strictEqual(M.fit('M GYP30', 'X', '[APP CODE: M GYP30]'), 'exact', 'APP CODE in the description');
    assert.strictEqual(M.fit('K GYP20 (5)RC FR2.5', 'K GYP20 RC-1(5) SB10 FR2.08', ''), 'close', '(5)RC = RC-1(5), the FR rate is ignored');
    assert.strictEqual(M.fit('CLG ASSY01 RC GYP2', 'CLG ASSY01 RC-1(1) GYP2 NF1', ''), 'close', 'plain RC fits any RC');
    assert.strictEqual(M.fit('H GYP13 WINDOW HEAD', 'H GYP13', ''), 'loose');
    assert.strictEqual(M.fit('K GYP20', 'K GYP18 RC-1(5)', ''), '', 'other height = no fit');
    assert.strictEqual(M.fit('L 250CH-25 GYP24', 'M 250CH-25 GYP24', ''), '', 'other wall type = no fit');
    ok('1a code fit: exact, APP CODE, close ((5)RC = RC-1(5), FR ignored), loose, none');

    const s = sheet();
    const p = M.plan(s.v, s.f, 1, rows, {}, {});
    const L = Object.fromEntries(p.lines.map((l) => [l.id, l]));
    assert.deepStrictEqual([L.h.row, L['h-dh'].row, L.h.status], [3, 3, 'held'], 'wall and its door openings go to the same row (held: see the window head)');
    assert.deepStrictEqual([L.k.row, L.k.why, L['k-dh'].row], [4, 'close', 4]);
    assert.strictEqual(L.m.row, 5, 'APP CODE match');
    assert.deepStrictEqual([L.c2.row, L.c1.row], [6, 7], 'same code twice on the sheet: the row with the same qty');
    assert.deepStrictEqual([L.wh.status, L.wh.cands], ['unsure', [3]], 'window head: unsure, row 3 offered');
    assert.strictEqual(L.seal.status, 'formula', 'formula qty left alone');
    assert.deepStrictEqual([L.act.status, L.act.row, L.door.status, L.door.row], ['new', 12, 'new', 15], 'new rows in CEILINGS / HMDFS');
    assert.deepStrictEqual([L.alt.row], [17]);
    const W = Object.fromEntries(p.writes.map((w) => [w.row, w]));
    assert.ok(!W[3], 'row 3 held: the unsure window head might belong in it (else 817 -> 639 loses the hand-typed part)');
    assert.ok(p.warnings.some((w) => /Row 3 .*not changed.*H GYP13 WINDOW HEAD/.test(w)), p.warnings.join('|'));
    assert.ok(p.warnings.some((w) => /Row 8 .*formula/.test(w)));
    assert.deepStrictEqual([W[5].qty, W[5].values, W[17].qty], [1740, undefined, 1532], 'estimator rows: qty only');
    assert.ok(!W[4] && !W[6] && !W[7], 'unchanged rows are not written');
    assert.deepStrictEqual(W[12].values, ['CLG ACT 2X4', 'new ceiling', 500, 'SF']);
    assert.deepStrictEqual([p.updated, p.written, p.same], [2, 2, 3]);
    assert.deepStrictEqual(p.map.m, { row: 5, code: 'M GYP30 NF10 SB10', sec: 'INTERIOR', own: false });
    assert.deepStrictEqual(p.map.act, { row: 12, code: 'CLG ACT 2X4', sec: 'CEILINGS', own: true });
    ok('1b first send on a hand-built sheet: matches, sums, unsure holds its row, formula skipped, new rows in their section, qty-only writes');

    const pk = (r) => ({ row: r, code: s.v[r - 1][0] });
    const p2 = M.plan(s.v, s.f, 1, rows, {}, { wh: pk(3) });
    assert.strictEqual(p2.lines.find((l) => l.id === 'wh').row, 3);
    assert.ok(!p2.writes.some((w) => w.row === 3), '620 + 19 + 178 = 817 = no change');
    const s2 = apply(s, p2);
    const p3 = M.plan(s2.v, s2.f, 1, rows, p2.map, {});
    assert.deepStrictEqual([p3.writes.length, p3.clears.length, p3.lines.filter((l) => l.status === 'unsure').length], [0, 0, 0], 'second send: nothing to change, nothing to pick');
    const rows2 = rows.map((r) => (r.id === 'k' ? { ...r, qty: 1000 } : r)).filter((r) => r.id !== 'act');
    const p4 = M.plan(s2.v, s2.f, 1, rows2, p2.map, {});
    assert.deepStrictEqual(p4.writes.map((w) => [w.row, w.qty]), [[4, 1015]], 'takeoff change: only that row\'s qty');
    assert.deepStrictEqual(p4.clears, [12], 'deleted item: the row the app added is cleared');
    assert.throws(() => M.plan(s.v, s.f, 1, rows, {}, { wh: { row: 3, code: 'SOMETHING ELSE' } }), /changed since the preview/);
    ok('1c picks: the picked row adds up; a second send changes nothing; a later change updates one qty; deleted app row cleared; stale pick refused');

    // an app-started sheet (old behavior): rows it wrote get A:D, items share no rows
    const e = { v: [['Name', 'Description', 'Qty', 'Units'], ['INTERIOR', '', '', ''], ['', '', '', ''], ['', '', '', ''], ['', '', '', ''], ['CEILINGS', '', '', ''], ['', '', '', '']], f: null };
    e.f = e.v.map((r) => r.slice());
    const r3 = [{ id: 'a', sec: 'INTERIOR', code: 'A GYP10', desc: 'd', qty: 10, unit: 'LF' }, { id: 'a-dh', sec: 'INTERIOR', code: 'A GYP10', desc: 'd', qty: 2, unit: 'LF' }, { id: 'c', sec: 'CEILINGS', code: 'CLG GYP1', desc: '', qty: 99, unit: 'SF' }];
    const q1 = M.plan(e.v, e.f, 1, r3, {}, {});
    assert.deepStrictEqual(q1.writes.map((w) => [w.row, w.values[0], w.values[2]]), [[3, 'A GYP10', 12], [7, 'CLG GYP1', 99]], 'new rows: same code sent twice = one row, qty added');
    assert.deepStrictEqual([q1.map.a.row, q1.map['a-dh'].row], [3, 3]);
    const q1b = M.plan(apply(e, q1).v, e.f, 1, r3, q1.map, {});
    assert.strictEqual(q1b.writes.length, 0, 'sent again: nothing changes');
    // a sheet the app filled before this change: one row per item, sent map without the own flag
    const e2 = { v: e.v.map((r) => r.slice()), f: e.f }; e2.v[2] = ['A GYP10', 'd', 10, 'LF']; e2.v[3] = ['A GYP10', 'd', 2, 'LF']; e2.v[6] = ['CLG GYP1', '', 99, 'SF'];
    const old = { a: { row: 3, code: 'A GYP10', sec: 'INTERIOR' }, 'a-dh': { row: 4, code: 'A GYP10', sec: 'INTERIOR' }, c: { row: 7, code: 'CLG GYP1', sec: 'CEILINGS' } };
    const q2 = M.plan(e2.v, e2.f, 1, r3.map((r) => ({ ...r, qty: r.qty + 1 })), old, {});
    assert.deepStrictEqual(q2.writes.map((w) => [w.row, w.values[2]]), [[3, 11], [4, 3], [7, 100]], 'old sent map: same rows, updated in place');
    ok('1d app-started sheet: new rows A:D (same code = one row), old sent maps (one row per item) still update in place');

    // the TownePlace case: the app once added its own copy of a row the sheet already had
    const t = sheet(); t.v[11] = ['CLG ASSY01 RC GYP2', 'app copy', 27050, 'SF']; t.f = t.v.map((r) => r.slice()); t.f[7][2] = '=1';
    const t1 = M.plan(t.v, t.f, 1, rows, { c2: { row: 12, code: 'CLG ASSY01 RC GYP2', sec: 'CEILINGS' } }, {});
    const c2 = t1.lines.find((l) => l.id === 'c2');
    assert.deepStrictEqual([c2.row, c2.why], [6, 'twin'], 'moved onto the estimator\'s row, shown for a check');
    assert.ok(t1.clears.includes(12), 'the app\'s duplicate row is cleared');
    ok('1e an app row that duplicates an estimator row moves onto it and the copy is cleared');

    assert.ok(/import '\.\/tkmatch\.js';/.test(ts) && /TkMatch\.plan\(/.test(ts) && /persistChanges: !preview/.test(ts) && /range\(address='C\$\{w\.row\}'\)/.test(ts), 'crew-sync: preview writes nothing, matched rows get only column C');
    ok('1f crew-sync wires tkmatch.js, preview and qty-only writes');
  }

  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); return; }
  const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    const sh = sheet();
    await pg.eval(`(function(){var module=undefined;${SRC}})();window.__sheet=${JSON.stringify(sh)};window.__inv=[];
      tkDo({t:'scale',sheet:TKV.id,v:{fpp:0.05,label:'test'}});tkDo({t:'item',v:{id:'h1',code:'H GYP13',unit:'LF',sec:'INTERIOR',color:'#1e88e5'}});tkDo({t:'shape',v:{id:'p1',item:'h1',sheet:TKV.id,k:'line',p:[.1,.1,.5,.1]}});
      tkDo({t:'item',v:{id:'w1',code:'H GYP13 WINDOW HEAD',unit:'LF',sec:'INTERIOR',color:'#e53935'}});tkDo({t:'shape',v:{id:'p2',item:'w1',sheet:TKV.id,k:'line',p:[.1,.3,.3,.3]}});
      tkDo({t:'item',v:{id:'w2',code:'H GYP13 WINDOW HEAD',unit:'LF',sec:'INTERIOR',color:'#e53935'}});tkDo({t:'shape',v:{id:'p3',item:'w2',sheet:TKV.id,k:'line',p:[.1,.4,.2,.4]}});
      sb.functions.invoke=async(fn,o)=>{const b=o.body;window.__inv.push(b);if(b.action!=='takeoff')return {data:{},error:null};
        const p=TkMatch.plan(__sheet.v,__sheet.f,1,b.rows,b.prev,b.picks||{});
        if(b.preview)return {data:{preview:true,file:'TEST BID SHEET.xlsx',tab:'TAKEOFF',lines:p.lines,rows:p.rows,updated:p.updated,same:p.same,written:p.written,skipped:p.skipped,cleared:p.clears.length,warnings:p.warnings,changes:p.writes.map(w=>({row:w.row,qty:w.qty!=null?w.qty:w.values[2],own:!!w.own}))},error:null};
        window.__written=p.writes;return {data:{file:'TEST BID SHEET.xlsx',tab:'TAKEOFF',written:p.written,updated:p.updated,same:p.same,skipped:p.skipped,cleared:p.clears.length,warnings:p.warnings,map:p.map,folder:'x'},error:null}};` + CLEAN);
    await pg.eval('setTimeout(tkSendBid)'); await pg.wait("[...document.querySelectorAll('.mwrap button')].some(b=>b.textContent==='Preview')");
    await pg.eval("[...document.querySelectorAll('.mwrap button')].find(b=>b.textContent==='Preview').click()");
    await pg.wait("!!document.querySelector('[data-sp]')", 8000);
    const pv = await pg.eval("({n:window.__inv.length,prev:window.__inv[0].preview,txt:document.querySelector('.mwrap:last-child').textContent,sel:[...document.querySelectorAll('[data-sp]')].map(s=>[s.dataset.sp,s.value])})");
    assert.strictEqual(pv.n, 1); assert.strictEqual(pv.prev, true, 'preview first');
    assert.ok(/Nothing is written yet/.test(pv.txt) && /2 unsure/.test(pv.txt) && /Pick a row/.test(pv.txt), pv.txt);
    assert.deepStrictEqual(pv.sel, [['w1\nw2', 'skip']], 'unsure items start as Leave it out; same code = one picker');
    assert.ok(/H GYP13 WINDOW HEAD · [\d,]+ LF \(2 items\)/.test(pv.txt), pv.txt);
    assert.ok(/Row 3 .*not changed/.test(pv.txt), 'held row explained');
    await pg.eval("const s=document.querySelector('[data-sp]');s.value='3';[...document.querySelectorAll('.mwrap button')].find(b=>b.textContent==='Write to bid sheet').click()");
    await pg.wait("window.__inv.length===2&&!!window.__written&&TK.data.sent", 8000);
    const w = await pg.eval("({picks:window.__inv[1].picks,prev:!!window.__inv[1].preview,writes:window.__written,sent:TK.data.sent.rows,txt:document.querySelector('.mwrap:last-child').textContent})");
    assert.deepStrictEqual(w.picks, { w1: { row: 3, code: 'H GYP13' }, w2: { row: 3, code: 'H GYP13' } }); assert.strictEqual(w.prev, false);
    assert.strictEqual(w.writes.length, 1); assert.strictEqual(w.writes[0].row, 3, 'row 3 gets the wall + window head');
    assert.deepStrictEqual([w.sent.h1.row, w.sent.w1.row, w.sent.w2.row, w.sent.h1.own], [3, 3, 3, false]);
    assert.ok(/Sent to the bid sheet/.test(w.txt) && /1 updated/.test(w.txt), w.txt);
    ok('2 Send to bid sheet: preview first with a row picker for the unsure item, Write sends the pick, sent map remembers the rows');
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

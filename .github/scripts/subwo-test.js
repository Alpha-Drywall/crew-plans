// Sub work orders from the app (office only). Josh used to run a Claude skill that adds a pay period tab to the sub's yearly
// "<Sub>  WO- <year>.xlsx" in SharePoint SUBCONTRACTORS/<Sub>/. Now the office Time cards page has a Work order button per sub.
//  1 crew-sync subwo.js: tab name, folder/workbook pick, prices from recent tabs, old "hours x job code" totals flagged,
//    the tab copy at the XML level (pictures kept, comments left behind, selected + recalculated), new yearly workbook, 7-line limit,
//    write() copies the last tab only when this period's tab isn't there (running twice fills the same tab), then fills it through Excel.
//  2 the app helpers: hours by job + code for that sub's workers on submitted cards only, 124 travel hours left off,
//    per diem = days on the job, prefilled for jobs with a per diem line on recent tabs, prices from the same job/code first.
//  3 in the app: office sees the button and the preview, sends the lines; a foreman sees none of it.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert');
const W = require('../../supabase/functions/crew-sync/subwo.js');
const html = fs.readFileSync('index.html', 'utf8');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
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
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const dec = new TextDecoder();
const T = (files, p) => (typeof files[p] === 'string' ? files[p] : dec.decode(files[p]));

/* a small made-up workbook shaped like the real ones (no company files in this public repo) */
function book() {
  const sheet = (sel, extra) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:xr="http://schemas.microsoft.com/office/spreadsheetml/2014/revision" xr:uid="{11111111-2222-3333-4444-555555555555}"><sheetViews><sheetView ${sel ? 'tabSelected="1" ' : ''}workbookViewId="0"/></sheetViews><sheetData/><pageSetup r:id="rId1"/><drawing r:id="rId2"/>${extra || ''}</worksheet>`;
  const rels = (n, extra) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/printerSettings" Target="../printerSettings/printerSettings${n}.bin"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${n}.xml"/>${extra || ''}</Relationships>`;
  return {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="bin" ContentType="x"/><Override PartName="/xl/workbook.xml" ContentType="m"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/drawings/drawing2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/calcChain.xml" ContentType="c"/></Types>',
    'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView xWindow="0" firstSheet="1" activeTab="1"/></bookViews><sheets><sheet name="11.10.26" sheetId="239" r:id="rId1"/><sheet name="11.24.26" sheetId="240" r:id="rId2"/></sheets><calcPr calcId="191029"/></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/calcChain" Target="calcChain.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': sheet(false), 'xl/worksheets/_rels/sheet1.xml.rels': rels(1),
    'xl/worksheets/sheet2.xml': sheet(true, '<legacyDrawing r:id="rId3"/>'),
    'xl/worksheets/_rels/sheet2.xml.rels': rels(2, '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing" Target="../drawings/vmlDrawing1.vml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments1.xml"/>'),
    'xl/drawings/drawing1.xml': '<d1/>', 'xl/drawings/drawing2.xml': '<d2/>',
    'xl/drawings/_rels/drawing2.xml.rels': '<Relationships><Relationship Id="rId1" Target="../media/image1.emf"/></Relationships>',
    'xl/printerSettings/printerSettings1.bin': 'p1', 'xl/printerSettings/printerSettings2.bin': 'p2', 'xl/calcChain.xml': '<c/>',
    'docProps/app.xml': '<Properties><HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant><vt:variant><vt:i4>2</vt:i4></vt:variant></vt:vector></HeadingPairs><TitlesOfParts><vt:vector size="2" baseType="lpstr"><vt:lpstr>11.10.26</vt:lpstr><vt:lpstr>11.24.26</vt:lpstr></vt:vector></TitlesOfParts></Properties>',
  };
}
/* a tab's A1:K22 grid, rows 13-19 = lines [name, job, code, qty, price, H] */
function tabGrid(ls) {
  const g = Array.from({ length: 22 }, () => Array(11).fill(''));
  ls.forEach((l, i) => { const r = 12 + i; g[r][1] = l[0]; g[r][3] = l[1]; g[r][4] = l[2]; g[r][5] = l[3]; g[r][6] = l[4]; g[r][7] = l[5] || `=F${r + 1}*G${r + 1}`; });
  for (let i = ls.length; i < 7; i++) g[12 + i][7] = `=F${13 + i}*G${13 + i}`;
  return g;
}

(async () => {
  /* ---- 1 crew-sync ---- */
  assert.strictEqual(W.tabName('2026-12-08'), '12.8.26');
  assert.strictEqual(W.serial('2026-11-24'), 46350, 'Excel date serial');
  const top = [{ name: 'Alvarez Construction', folder: {} }, { name: 'SILUPU CONSTRUCTION', folder: {} }, { name: 'notes.xlsx', file: {} }];
  assert.strictEqual(W.pickFolder(top, 'Alvarez Construction LLC').name, 'Alvarez Construction');
  assert.strictEqual(W.pickFolder(top, 'Silupu Construction').name, 'SILUPU CONSTRUCTION');
  assert.strictEqual(W.pickFolder(top, 'Someone Else'), null);
  const kids = [{ name: '2025', folder: {} }, { name: 'Alvarez Construction  WO- 2026.xlsx', file: {}, lastModifiedDateTime: '2026-11-24' }, { name: '~$Alvarez Construction  WO- 2026.xlsx', file: {} }, { name: 'Alvarez Construction  WO- 2025.xlsx', file: {}, lastModifiedDateTime: '2026-01-01' }];
  assert.strictEqual(W.pickBook(kids, 2026).cur.name, 'Alvarez Construction  WO- 2026.xlsx');
  const y27 = W.pickBook(kids, 2027); assert.strictEqual(y27.cur, null); assert.strictEqual(y27.prev.name, 'Alvarez Construction  WO- 2026.xlsx');
  assert.strictEqual(W.bookName(y27.prev.name, 'x', 2027), 'Alvarez Construction  WO- 2027.xlsx');
  ok('1 tab name, Excel date, sub folder (LLC/case ignored), this year\'s workbook or last year\'s for a new one');

  const t1124 = { name: '11.24.26', lines: W.readTab(tabGrid([['Trona Valley Credit Union', 321, 142, 119, 35], ['Trona Valley Credit Union', 321, 112, 391, 35], ['Trona Valley Credit(PERD)', 321, 124, 36, 25], ['Dalling Hangar Elko', 328, 112, 36, 35], ['Dalling Hangar Elko(PERD)', 328, 124, 4, 25]])) };
  const t1013 = { name: '10.13.26', lines: W.readTab(tabGrid([['First Watch', 326, 122, 34, 30, '=F13*E13'], ['Trona Valley Credit Union', 321, 112, 300, 34]])) };
  assert.strictEqual(t1124.lines.length, 5, 'blank rows skipped');
  const P = W.priceBook([t1124, t1013]);
  assert.deepStrictEqual(P.byJob['321|112'], { price: 35, tab: '11.24.26' }, 'newest tab wins');
  assert.strictEqual(P.byJob['321|PERD'].price, 25); assert.strictEqual(P.byJob['326|122'].price, 30);
  assert.strictEqual(P.names['321'], 'Trona Valley Credit Union'); assert.strictEqual(P.perd['328'], 'Dalling Hangar Elko(PERD)');
  assert.deepStrictEqual(P.bad, ['10.13.26 row 13'], 'old "hours x job code" total is flagged');
  ok('1 prices + names from recent tabs (newest first), per diem lines, bad old totals flagged');

  const g7 = W.grid([{ name: 'A', job: '321', code: '112', qty: 10, price: 35 }]);
  assert.deepStrictEqual(g7[0], ['A', '', 321, 112, 10, 35, '=F13*G13']);
  assert.deepStrictEqual(g7[6], ['', '', '', '', '', '', '=F19*G19'], 'unused rows blank, total formula kept');
  assert.throws(() => W.cleanLines(Array.from({ length: 8 }, (_, i) => ({ name: 'x', job: '1', code: String(i), qty: 1, price: 1 }))), /room for 7/);
  assert.throws(() => W.cleanLines([{ name: 'x', job: '1', code: '112', qty: 3, price: '' }]), /Missing a price/);
  assert.throws(() => W.cleanLines([{ qty: 0, price: 5 }]), /No hours/);
  ok('1 the 7 form rows: total is always hours x price; 8 lines or a missing price stops before anything is written');

  {
    const f = book();
    W.addTab(f, '11.24.26', '12.8.26');
    assert.deepStrictEqual(W.tabNames(f), ['11.10.26', '11.24.26', '12.8.26']);
    const s3 = T(f, 'xl/worksheets/sheet3.xml');
    assert.ok(/tabSelected="1"/.test(s3) && !/tabSelected/.test(T(f, 'xl/worksheets/sheet2.xml')), 'new tab is the selected one');
    assert.ok(!/legacyDrawing/.test(s3) && /<drawing r:id="rId2"\/>/.test(s3) && /<pageSetup r:id="rId1"\/>/.test(s3), 'comments left behind, picture + print setup kept');
    assert.ok(!/11111111-2222/.test(s3), 'new tab id');
    const r3 = T(f, 'xl/worksheets/_rels/sheet3.xml.rels');
    assert.ok(/drawing3\.xml/.test(r3) && /printerSettings3\.bin/.test(r3) && !/vmlDrawing|comments/.test(r3));
    assert.strictEqual(T(f, 'xl/drawings/drawing3.xml'), '<d2/>'); assert.ok(/image1\.emf/.test(T(f, 'xl/drawings/_rels/drawing3.xml.rels')), 'same logo/signature pictures');
    assert.strictEqual(T(f, 'xl/printerSettings/printerSettings3.bin'), 'p2');
    const wb = T(f, 'xl/workbook.xml');
    assert.ok(/<sheet name="12\.8\.26" sheetId="241" r:id="rId4"\/><\/sheets>/.test(wb) && /activeTab="2"/.test(wb) && /fullCalcOnLoad="1"/.test(wb));
    assert.ok(/Id="rId4"[^>]*Target="worksheets\/sheet3\.xml"/.test(T(f, 'xl/_rels/workbook.xml.rels')));
    const ct = T(f, '[Content_Types].xml'); assert.ok(ct.includes('/xl/worksheets/sheet3.xml') && ct.includes('/xl/drawings/drawing3.xml'));
    const app = T(f, 'docProps/app.xml'); assert.ok(/<vt:i4>3<\/vt:i4>/.test(app) && /<vt:vector size="3" baseType="lpstr">.*12\.8\.26/.test(app));
    assert.throws(() => W.addTab(f, '11.24.26', '12.8.26'), /already there/, 'never a second tab for the same period');
    ok('1 new tab = XML copy of the last tab: pictures + print setup kept, comments not, selected, recalculated on open');
  }
  {
    const f = book();
    W.keepOnly(f, '11.24.26'); W.addTab(f, '11.24.26', '1.5.27');
    assert.deepStrictEqual(W.tabNames(f), ['11.24.26', '1.5.27']);
    assert.ok(!f['xl/worksheets/sheet1.xml'] && !f['xl/drawings/drawing1.xml'] && !f['xl/calcChain.xml'], 'other tabs and calc chain gone');
    assert.ok(!T(f, '[Content_Types].xml').includes('sheet1.xml') && !T(f, '[Content_Types].xml').includes('calcChain'));
    assert.ok(/<vt:i4>2<\/vt:i4>/.test(T(f, 'docProps/app.xml')));
    ok('1 new year: new workbook from last year\'s last tab, then the new tab');
  }
  {
    // write(): fake Graph + identity zip
    const mk = (sheets) => {
      const calls = [], st = { sheets: sheets.slice(), grid: {} };
      const g = {
        drive: async () => 'D', retry: fn => fn(), sheets: async () => st.sheets.slice(),
        children: async p => (p === 'SUBCONTRACTORS' ? top : kids),
        download: async () => book(),
        req: async (m, p, b, h) => { calls.push({ m, p, h }); if (m === 'PUT') { st.sheets = W.tabNames(b); return { id: 'NEW', name: 'x.xlsx' }; } return { id: 'B', name: 'Alvarez Construction  WO- 2026.xlsx', eTag: 'E1', webUrl: 'https://sp/wo' }; },
        setFormulas: async (id, tab, a, v) => { calls.push({ m: 'SET', tab, a, v }); if (a.startsWith('B13')) v.forEach((r, i) => { st.grid[12 + i] = st.grid[12 + i] || Array(11).fill(''); st.grid[12 + i][1] = r[0]; }); if (a.startsWith('D13')) v.forEach((r, i) => { const row = st.grid[12 + i] = st.grid[12 + i] || Array(11).fill(''); [3, 4, 5, 6, 7].forEach((c, k) => { row[c] = r[k]; }); }); },
        formulas: async () => Array.from({ length: 22 }, (_, i) => st.grid[i] || Array(11).fill('')),
      };
      kids[1].id = 'B';
      return { g, calls, st };
    };
    const zip = { unzip: b => b, zip: f => f };
    const body = { sub: 'Alvarez Construction', end: '2026-12-08', lines: [{ name: 'Trona Valley Credit Union', job: '321', code: '112', qty: 391, price: 35 }, { name: 'Trona Valley Credit(PERD)', job: '321', code: '124', qty: 8, price: 25 }] };
    const A = mk(['11.10.26', '11.24.26']);
    const r = await W.write(A.g, zip, body, p => p);
    const put = A.calls.find(c => c.m === 'PUT');
    assert.ok(put && put.p === '/drives/D/items/B/content' && put.h['If-Match'] === 'E1', 'uploads over the same file, only if nobody changed it');
    assert.deepStrictEqual(A.calls.filter(c => c.m === 'SET').map(c => c.tab + '!' + c.a), ['12.8.26!B9:B9', '12.8.26!E10:E10', '12.8.26!B13:B19', '12.8.26!D13:H19']);
    assert.deepStrictEqual(A.calls.find(c => c.a === 'E10:E10').v, [[46364]]);
    assert.deepStrictEqual(r, { ok: true, file: 'SUBCONTRACTORS/Alvarez Construction/Alvarez Construction  WO- 2026.xlsx', webUrl: 'https://sp/wo', tab: '12.8.26', total: 13885, newBook: null, lines: 2 });
    // Excel answers with the old copy at first after an upload: look again, don't fail
    const C = mk(['11.10.26', '11.24.26']); const f0 = C.g.formulas; let reads = 0;
    C.g.formulas = async (...a) => (++reads < 3 ? Array.from({ length: 22 }, () => Array(11).fill('')) : f0(...a));
    const rc = await W.write(C.g, zip, Object.assign({ wait_ms: 1 }, body), p => p);
    assert.ok(rc.ok && reads === 3, 'stale read-back retried: ' + reads);
    const D = mk(['11.10.26', '11.24.26']); D.g.formulas = async () => Array.from({ length: 22 }, () => Array(11).fill(''));
    await assert.rejects(W.write(D.g, zip, Object.assign({ wait_ms: 1 }, body), p => p), /did not fill/, 'still wrong after retries = error');
    const B2 = mk(['11.10.26', '11.24.26', '12.8.26']);
    await W.write(B2.g, zip, body, p => p);
    assert.ok(!B2.calls.some(c => c.m === 'PUT'), 'tab already there: no copy, just filled again');
    assert.strictEqual(B2.calls.filter(c => c.m === 'SET').length, 4);
    ok('1 write: copies the last tab once (If-Match), fills B9/E10/rows 13-19 through Excel; running it twice fills the same tab');
  }
  assert.ok(/import '\.\/subwo\.js';/.test(ts) && /from 'npm:fflate@/.test(ts) && /action === 'sub_wo_info' \|\| action === 'sub_wo_write'/.test(ts), 'crew-sync wires it');
  assert.ok(!/action === 'reports' \|\| action === 'timecards' \|\| action === 'receipts' \|\| action === 'sub_wo/.test(ts), 'office login required (not in the any-signed-in list)');
  ok('1 crew-sync: sub_wo_info / sub_wo_write, office only');

  /* ---- 2 app helpers ---- */
  const names = ['r2', 'tcKey', 'tcHrs', 'tcLineNo', 'tcJobNo', 'tcJobShort', 'tcFormJobName', 'tcSubOf', 'tcTopJob', 'swoKey', 'swoTotals', 'tcTitleCase', 'swoLines', 'swoPerdJobOn', 'swoPerdDefault', 'swoExtraRows', 'num', 'swoProper', 'swoRcptRows'];
  const H = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { S: {}, TC: { roster: [] }, tcRoster: () => null, String, Map, Set, Math, isFinite, parseFloat, Number });
  const day = (job, code, hrs) => ({ job, code, hrs });
  const cards = [
    { foreman: 'Juan Alvarez', status: 'submitted', workers: [
      { name: 'Juan Adame', sub: 'Alvarez Construction', days: { 0: [day('321', '112', 10)], 1: [day('321', '112', 6), day('321', '142 (clean up)', 4)], 2: [{ kind: 'off' }], 5: [day('321', '124', 2), day('321', '112', 8)] } },
      { name: 'Yobani Sanchez', sub: 'Alvarez Construction LLC', days: { 0: [day('321', '112', 10)], 3: [day('328', '112', 10)] }, extra: [{ what: 'Gas', amt: 100, code: '124', job: '' }, { what: 'zero', amt: 0 }] },
      { name: 'Alpha Guy', sub: '', days: { 0: [day('321', '112', 10)] } }] },
    { foreman: 'Pepe', status: 'draft', workers: [{ name: 'Late Card', sub: 'Alvarez Construction', days: { 0: [day('321', '112', 10)] } }] }];
  const jobs = [{ name: '321 - TRONA VALLEY CREDIT UNION' }, { name: '328 - DALLING HANGAR ELKO' }];
  const tot = H.swoTotals(cards, 'Alvarez Construction', jobs);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(tot.lines)), [{ job: '321', jobName: 'TRONA VALLEY CREDIT UNION', code: '142', hrs: 4 }, { job: '321', jobName: 'TRONA VALLEY CREDIT UNION', code: '112', hrs: 34 }, { job: '328', jobName: 'DALLING HANGAR ELKO', code: '112', hrs: 10 }]);
  assert.deepStrictEqual([...tot.drafts], ['Pepe'], 'cards not submitted are left off and named');
  assert.strictEqual(tot.skipped124, 2, '124 travel hours left off');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(tot.perdiem)).map(p => p.who + ' ' + p.job + ' ' + p.days), ['Juan Adame 321 3', 'Yobani Sanchez 321 1', 'Yobani Sanchez 328 1'], 'per diem days = days worked on the job');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(tot.extras)), [{ who: 'Yobani Sanchez', what: 'Gas', amt: 100, code: '124', job: '321', foreman: 'Juan Alvarez' }], 'extra pay from the card (no job = his main job, $0 ignored)');
  const XR = JSON.parse(JSON.stringify(H.swoExtraRows(tot, { names: { '321': 'Trona Valley Credit Union' } })));
  assert.deepStrictEqual(XR.map(r => [r.kind, r.name, r.job, r.code, r.qty, r.price]), [['extra', 'Trona Valley Credit Union (Gas - Yobani Sanchez)', '321', '124', 1, 100]]);
  assert.ok(/\(Gas - Juan Romero\)$/.test(H.swoExtraRows({ extras: [{ who: 'juan romero', what: 'Gas', amt: 1, code: '124', job: '321' }], lines: [] }, { names: { '321': 'X' } })[0].name), 'extra pay line spells the name properly');
  assert.ok(/Juan Alvarez's time card/.test(XR[0].flag));
  { // receipts a sub worker paid with his own money go on the work order (Ken, Dec 10); Alpha card and Alpha employees' receipts don't
    const ex = [{ user_name: 'yobani sanchez', amount: 10.7, date: '2026-12-01', vendor: 'AutoZone', paid_with: 'own', job_name: '321 Trona', cost_code: '121' },
      { payee_name: 'Yobani Sanchez', user_name: 'Juan Alvarez', amount: 61.99, date: '2026-12-02', vendor: 'Home Depot', paid_with: 'own' },
      { user_name: 'Yobani Sanchez', amount: 50, date: '2026-12-02', vendor: 'Maverik', paid_with: 'company' },
      { user_name: 'Alpha Guy', amount: 20, date: '2026-12-02', vendor: 'Maverik', paid_with: 'own' },
      { user_name: 'Yobani Sanchez', amount: 99, date: '2026-11-01', vendor: 'Old', paid_with: 'own' },
      { user_name: 'Yobani Sanchez', amount: 5, date: '2026-12-02', vendor: 'Gone', paid_with: 'own', deleted_at: '2026-12-03' }];
    const R = JSON.parse(JSON.stringify(H.swoRcptRows(cards, 'Alvarez Construction', ex, '2026-11-25', '2026-12-08', { names: { '321': 'Trona Valley Credit Union' } }, tot)));
    assert.deepStrictEqual(R.map(r => [r.kind, r.name, r.job, r.code, r.qty, r.price]), [['extra', 'Trona Valley Credit Union (Receipts - Yobani Sanchez)', '321', '124', 1, 72.69]], 'own money only, this period, summed per worker and job');
    assert.ok(/^Yobani Sanchez paid with his own money: 12\/1 AutoZone \$10\.70 · 321 Trona · code 121; 12\/2 Home Depot \$61\.99\.$/.test(R[0].flag), R[0].flag);
    assert.strictEqual(H.swoProper('juan  romero'), 'Juan Romero'); assert.strictEqual(H.swoProper('Ken VanSickle'), 'Ken VanSickle');
  }
  ok('2 totals: that sub\'s workers on submitted cards, by job + code (142 first), days per worker per job, extra pay');

  const info = { prices: P.byJob, codePrices: P.byCode, names: P.names, perd: { '321': 'Trona Valley Credit(PERD)' } };
  const on = H.swoPerdDefault(tot, info);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(on)), { 'Juan Adame|321': true, 'Yobani Sanchez|321': true, 'Yobani Sanchez|328': false }, 'prefilled for jobs that had per diem last time');
  const set = { jobs: { '321': { on: true, off: ['yobani sanchez'] }, '328': { on: true } } };
  assert.deepStrictEqual(JSON.parse(JSON.stringify(H.swoPerdDefault(tot, info, set))), { 'Juan Adame|321': true, 'Yobani Sanchez|321': false, 'Yobani Sanchez|328': true }, 'per diem job switch: everyone on, except the worker unchecked for that job');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(H.swoPerdDefault(tot, info, { jobs: { '321': { on: false } } }))), { 'Juan Adame|321': false, 'Yobani Sanchez|321': false, 'Yobani Sanchez|328': false }, 'local job switched off: nobody gets per diem');
  const LP = H.swoLines({ lines: [{ job: '340', jobName: 'X', code: '112', hrs: 5 }], perdiem: [{ who: 'A', job: '340', jobName: 'X', days: 2 }] }, { prices: {}, codePrices: {}, names: {}, perd: {} }, { 'A|340': true });
  assert.strictEqual(LP[1].price, 25, 'no per diem rate on any tab = $25/day'); assert.strictEqual(LP[1].qty, 2);
  on['Yobani Sanchez|321'] = false;
  const L = JSON.parse(JSON.stringify(H.swoLines(tot, info, on)));
  assert.deepStrictEqual(L.map(l => [l.name, l.job, l.code, l.qty, l.price]), [
    ['Trona Valley Credit Union', '321', '142', 4, 35], ['Trona Valley Credit Union', '321', '112', 34, 35], ['Trona Valley Credit(PERD)', '321', '124', 3, 25], ['Dalling Hangar Elko', '328', '112', 10, 35]]);
  assert.ok(L.every(l => !l.flag), 'known jobs/codes need no check');
  const L2 = H.swoLines({ lines: [{ job: '340', jobName: 'NEW JOB', code: '132', hrs: 5 }, { job: '340', jobName: 'NEW JOB', code: '112', hrs: 5 }], perdiem: [] }, info, {});
  assert.strictEqual(L2[0].price, 35, 'new job + new code = the sub\'s newest labor rate (11.24.26 $35, not 10.13.26 $30)'); assert.strictEqual(L2[0].flag, '');
  assert.strictEqual(L2[1].price, 35); assert.strictEqual(L2[1].flag, '');
  const L3 = H.swoLines({ lines: [{ job: '326', jobName: 'FIRST WATCH', code: '162', hrs: 5 }], perdiem: [] }, info, {});
  assert.strictEqual(L3[0].price, 30, 'new code on a job = that job\'s labor rate');
  const L4 = H.swoLines({ lines: [{ job: '340', jobName: 'X', code: '112', hrs: 5 }], perdiem: [] }, { prices: {}, codePrices: {}, names: {}, perd: {} }, {});
  assert.strictEqual(L4[0].price, ''); assert.ok(/type the price/.test(L4[0].flag), 'no rate anywhere = blank and flagged');
  assert.strictEqual(L2[0].name, 'New Job');
  ok('2 lines: names + prices from the workbook, per diem after its job, unknown prices blank and flagged');

  assert.ok(/function swoOpen\(sub\)\{\s*if\(!S\.isAdmin\)return;/.test(html), 'office only');
  assert.ok(/data-subwo="'\+esc\(e\.s\)\+'"/.test(grab('tcSubSummary')), 'button on the office "Works for a sub" list');

  /* ---- 3 in the app ---- */
  let browser; try { browser = require('./browser.js'); } catch (e) { browser = null; }
  const B = browser && await browser.launch();
  if (!B) { console.log('ok - (no Chrome here: in-app checks skipped)'); console.log(n + ' tests passed'); return; }
  const FIX = path.join(__dirname, 'fixtures');
  const MOCK = fs.readFileSync(path.join(FIX, 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(FIX, 'seed-office.js'), 'utf8');
  const PATCH = ";(window.__seedRoster||[]).forEach((r,i)=>{r.works_for=i===0?'Alvarez Construction':null});";
  async function withPage(w, fn) {
    const pg = await browser.openApp(B, { width: w, height: 900, app: html, mock: MOCK, init: browser.BASE_INIT + SEED + PATCH });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval("document.querySelectorAll('.mwrap,.splash,#splash').forEach(e=>e.remove())");
      await fn(pg);
      assert.deepStrictEqual(pg.errors, [], 'no page errors at ' + w);
    } finally { await pg.close(); }
  }
  try {
    for (const w of [390, 1440]) {
      await withPage(w, async pg => {
        await pg.eval('openTimecards()');
        await pg.wait("!!TC.card&&!TC.loading&&!!document.querySelector('[data-subwo]')");
        // make the sub worker's card submitted with hours on a real job
        await pg.eval(`(()=>{const nm=TC.roster[0].name;const x=TC.list.find(c=>(c.workers||[]).some(w=>w.name===nm));x.status='submitted';const j=S.jobs.find(j=>/^\\s*\\d{3}/.test(j.name))||S.jobs[0];window.__no=tcJobNo(j.name)||'321';
          x.workers.forEach(w=>{if(w.name===nm){w.days={0:[{job:__no,code:'112',hrs:10}],1:[{job:__no,code:'112',hrs:8}]};w.extra=[{what:'Bonus',amt:20,code:'172',job:__no}]}});
          window.__sent=null;pfCall=async b=>{if(b.action==='sub_wo_info')return {folder:'SUBCONTRACTORS/Alvarez Construction',file:'Alvarez Construction  WO- 2026.xlsx',tab:'12.8.26',exists:false,newBook:false,prices:{[__no+'|112']:{price:35,tab:'11.24.26'},[__no+'|PERD']:{price:25,tab:'11.24.26'}},codePrices:{},names:{},perd:{[__no]:'Job(PERD)'},badTabs:[]};
            window.__sent=b;return {ok:true,file:'SUBCONTRACTORS/Alvarez Construction/Alvarez Construction  WO- 2026.xlsx',webUrl:'https://sp/wo',tab:'12.8.26',total:880,lines:2,newBook:null}}})()`);
        await pg.eval("document.querySelector('[data-subwo]').click()");
        await pg.wait("!!document.querySelector('[data-swo] [data-go]')");
        const txt = await pg.eval("document.querySelector('[data-swo]').textContent");
        assert.ok(/\$630\.00/.test(txt) && /2 days/.test(txt) && /\$50\.00/.test(txt) && /\$700\.00/.test(txt) && /Bonus - /.test(txt), w + ': 18 hrs x $35 + 2 per diem days x $25 + $20 extra pay from the card: ' + txt);
        // App view (default): one card per line; Form view: the tab's 7-row grid with Weekending
        assert.ok(await pg.eval("document.querySelectorAll('[data-swo] .swoc').length>=3&&!document.querySelector('[data-swo] .swof')"), w + ': app view cards');
        await pg.eval("document.querySelector('[data-swv=form]').click()");
        await pg.wait("!!document.querySelector('[data-swo] .swof')");
        assert.ok(await pg.eval("(()=>{const t=document.querySelector('[data-swo] .swof');return t.rows.length===10&&/Weekending/.test(t.textContent)&&/\\$700\\.00/.test(t.textContent)})()"), w + ': form view = header + 7 lines + total, same total');
        await pg.eval("document.querySelector('[data-swv=app]').click()");
        await pg.wait("!!document.querySelector('[data-swo] .swoc')");
        if (w === 390) assert.ok(await pg.eval("document.querySelector('[data-swo]').scrollWidth<=document.querySelector('[data-swo]').clientWidth+1"), '390: app view fits the phone, no sideways scroll');
        await pg.eval("(()=>{const c=document.querySelector('[data-swd]');c.checked=false;c.onchange()})()");
        await pg.wait("(()=>{const r=(window.__db.office_settings||[]).find(r=>r.key==='sub_perdiem');return !!r&&Object.values(r.value.jobs)[0].off.length===1})()");
        await pg.wait("!/2 days/.test([...document.querySelectorAll('[data-swo] .swoc')].map(e=>e.textContent).join(' '))");
        await pg.eval("(()=>{const c=document.querySelector('[data-swd]');c.checked=true;c.onchange()})()");
        await pg.wait("(()=>{const r=(window.__db.office_settings||[]).find(r=>r.key==='sub_perdiem');const J=r&&Object.values(r.value.jobs)[0];return !!J&&J.on===true&&J.off.length===0})()");
        await pg.eval("(()=>{const c=document.querySelector('[data-swj]');c.checked=false;c.onchange()})()");
        await pg.wait("!/2 days/.test([...document.querySelectorAll('[data-swo] .swoc')].map(e=>e.textContent).join(' '))&&/Local job/.test(document.querySelector('[data-swo]').textContent)");
        await pg.eval("(()=>{const c=document.querySelector('[data-swj]');c.checked=true;c.onchange()})()");
        await pg.wait("/2 days/.test([...document.querySelectorAll('[data-swo] .swoc')].map(e=>e.textContent).join(' '))");
        await pg.wait("Object.values(window.__db.office_settings.find(r=>r.key==='sub_perdiem').value.jobs)[0].on===true");
        await pg.eval("window.__db.office_settings=[]");
        await pg.eval("(()=>{const i=document.querySelector('[data-swp=\"0\"]');i.value='40';i.onchange()})()");
        await pg.wait("/\\$790\\.00/.test(document.querySelector('[data-swo]').textContent)");
        // a flat amount (Ken: $100 gas for the driver)
        await pg.eval("document.querySelector('[data-swa]').click()");
        await pg.wait("!!document.querySelector('.mwrap form [name=what]')");
        await pg.eval("(()=>{const f=document.querySelector('.mwrap form');f.querySelector('[name=what]').value='Gas - Juan Romero';f.querySelector('[name=amt]').value='100';f.requestSubmit()})()");
        await pg.wait("/Gas - Juan Romero/.test(document.querySelector('[data-swo]').textContent)");
        assert.ok(/\$890\.00/.test(await pg.eval("document.querySelector('[data-swo]').textContent")), w + ': total with the $100 line');
        await pg.eval("document.querySelector('[data-swo] [data-go]').click()");
        await pg.wait('!!window.__sent');
        const sent = await pg.eval('window.__sent');
        assert.strictEqual(sent.action, 'sub_wo_write'); assert.strictEqual(sent.sub, 'Alvarez Construction');
        assert.deepStrictEqual(sent.lines.map(l => [l.code, l.qty, l.price]), [['112', 18, 40], ['124', 2, 25], ['172', 1, 20], ['124', 1, 100]], 'edited price kept, per diem, card extra pay and the flat $100 line sent');
        assert.ok(/\(Gas - Juan Romero\)$/.test(sent.lines[3].name), sent.lines[3].name);
        await pg.wait("/Work order saved/.test(document.body.textContent)");
        ok(w + ': office previews the work order, edits a price and per diem, and saves the tab');
        await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove())");
        await pg.eval("(()=>{const nm=TC.roster[0].name;const x=TC.list.find(c=>(c.workers||[]).some(w=>w.name===nm));document.querySelector('[data-tc=\"'+x.id+'\"]').click()})()");
        await pg.wait("!!document.querySelector('#tcMine')&&!TC.loading");
        const i = await pg.eval("TC.card.workers.findIndex(w=>w.name===TC.roster[0].name)");
        await pg.eval("lsSet(TC_VIEW_K,'app');TC.open=" + i + ";TC.force=true;render()");
        await pg.wait("!!document.querySelector('[data-xadd=\"" + i + "\"]')");
        await pg.eval("document.querySelector('[data-xadd=\"" + i + "\"]').click()");
        await pg.wait("!!document.querySelector('.mwrap form [name=amt]')");
        await pg.eval("(()=>{const f=document.querySelector('.mwrap form');f.querySelector('[name=what]').value='Gas';f.querySelector('[name=amt]').value='100';f.requestSubmit()})()");
        await pg.wait("(TC.card.workers[" + i + "].extra||[]).length>0");
        const ex = await pg.eval("TC.card.workers[" + i + "].extra.slice(-1)[0]");
        assert.strictEqual(ex.what, 'Gas'); assert.strictEqual(ex.amt, 100); assert.strictEqual(ex.code, '124');
        await pg.wait("/Gas · \\$100\\.00/.test(document.querySelector('[data-xw=\"" + i + "\"]').textContent)");
        ok(w + ': office adds extra pay on a sub worker\'s card');
      });
    }
    await withPage(390, async pg => {
      await pg.eval("S.isAdmin=false;openTimecards()");
      await pg.wait("!!TC.card&&!TC.loading");
      await pg.sleep(150);
      assert.strictEqual(await pg.eval("document.querySelectorAll('[data-subwo],[data-swo]').length"), 0);
      await pg.eval("TC.card.workers=[{name:TC.roster[0].name,sub:'Alvarez Construction',rate:'',days:{},extra:[{what:'Gas',amt:100}]}];TC.open=0;TC.force=true;render()");
      await pg.sleep(150);
      assert.strictEqual(await pg.eval("document.querySelectorAll('[data-xw],[data-xadd]').length"), 0, 'no extra pay for field users');
      assert.ok(!(await pg.eval("document.body.textContent")).includes('$100'), 'no dollar amount shown');
      await pg.eval("swoOpen('Alvarez Construction')"); await pg.sleep(100);
      assert.strictEqual(await pg.eval("document.querySelectorAll('[data-swo]').length"), 0, 'no work order for field users');
      ok('field users see no work order');
    });
    await withPage(1440, async pg => {
      await pg.eval('openTimecards()');
      await pg.wait("!!TC.card&&!TC.loading&&!!document.querySelector('[data-subwo]')");
      // Ken's case: the sub's crew is only on the office login's own card
      await pg.eval(`(()=>{const nm=TC.roster[0].name;TC.list.forEach(c=>{c.workers=(c.workers||[]).filter(w=>w.name!==nm)});TC.card.id=TC.card.id||'mine';
        TC.card.workers=(TC.card.workers||[]).concat([{name:nm,sub:'Alvarez Construction',days:{}}]);TC.list=TC.list.filter(c=>c.id!==TC.card.id);render()})()`);
      await pg.wait("!!document.querySelector('[data-subwo]')");
      ok("1440: sub crew on the office user's own card still shows under Works for a sub");
      // his own-money receipt this period shows as a line on the preview
      await pg.eval(`(()=>{const nm=TC.roster[0].name;TC.card.status='submitted';TC.list.push(TC.card);const w=TC.card.workers.find(w=>w.name===nm);w.days={0:[{job:'321',code:'112',hrs:8}]};
        (window.__db.expenses=window.__db.expenses||[]).push({id:'rx1',user_name:nm.toLowerCase(),amount:10.7,date:TC.start,vendor:'AutoZone',paid_with:'own',deleted_at:null});
        pfCall=async b=>({folder:'SUBCONTRACTORS/Alvarez Construction',file:'Alvarez Construction  WO- 2026.xlsx',tab:'x',exists:false,newBook:false,prices:{'321|112':{price:35,tab:'11.24.26'}},codePrices:{},names:{},perd:{},badTabs:[]})})()`);
      await pg.eval("document.querySelector('[data-subwo]').click()");
      await pg.wait("!!document.querySelector('[data-swo] [data-go]')");
      assert.ok(await pg.eval("/\\(Receipts - [^)]*\\)/.test(document.querySelector('[data-swo]').textContent)&&/\\$10\\.70/.test(document.querySelector('[data-swo]').textContent)"), 'receipt line in the preview');
      ok('1440: a sub worker\'s own-money receipt is a line on the work order preview');
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

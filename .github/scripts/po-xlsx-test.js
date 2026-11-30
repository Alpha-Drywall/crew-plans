// Tests for lib/po-xlsx.js: Alpha's real PO workbook (lib/po-template.xlsx = X START UP FOLDER/MATERIAL/ALPHA DRYWALL PO's 001-100 TEMPLATE.xls
// as .xlsx) filled from lib/matorder.js moToPoTabs, on the Dalling Hangar rows. The template's own labels sit where the module's cell map says,
// every mapped cell lands there, unused tabs stay as the template has them, the file is a valid zip / XML workbook, and (when installed)
// openpyxl opens it and LibreOffice prints a one-page PDF per PO tab.
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..', '..');
const M = require(path.join(root, 'lib', 'matorder.js'));
const P = require(path.join(root, 'lib', 'po-xlsx.js'));
const fx = n => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8'));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const have = (cmd, args) => { try { execFileSync(cmd, args || ['--version'], { stdio: 'ignore' }); return true; } catch (e) { return false; } };

const TPL = fs.readFileSync(P.TEMPLATE);
const HDR = { job_no: '328', job_name: 'DALLING HANGAR - ELKO', addr1: '975 Terminal Way, Elko Airport', addr2: 'Elko, NV 89801', pm: 'KVS', pm_title: 'KEN VANSICKLE', requested_by: 'KVS', ordered_by: 'KVS',
  site_contact: 'TBD', site_phone: 'TBD', vendor: { name: 'LKL', addr1: '134 North 1600 West', city: 'Orem, UT 84057-4404', phone: '801-802-2131/ fax 801-225-3841' }, vendor_contact: 'Derek',
  date_ordered: '2026-11-13', date_wanted: 'asap', note: '' };
const LINES = M.moBuild(fx('matorder-dalling-rows.json'), { scope: { insul: true }, prices: { '362S162-43': 1.675, '5/8" DRYWALL': 0.38, '7/8 Hat-20G': 0.63 } });
const PO = M.moToPoTabs(M.moSplit(LINES), HDR);
const OUT = P.poXlsx(TPL, PO);

t('the template is Alpha\'s real PO workbook: Start Here, Index, Vendors, tabs 001-100, and its labels sit where the module\'s cell map says', () => {
  const names = P.poSheetNames(TPL);
  assert.deepStrictEqual(names.slice(0, 3), ['Start Here', 'Index', 'Vendors']);
  assert.deepStrictEqual(names.slice(3), Array.from({ length: 100 }, (_, i) => String(i + 1).padStart(3, '0')));
  const sh = P.poCells(TPL, 'Start Here', ['C4', 'C5', 'C6', 'C8', 'C9', 'C10', 'C11', 'C12', 'C13', 'B2']);
  assert.deepStrictEqual(sh, { C4: 'Job Name', C5: 'Job Number', C6: 'Job Address', C8: 'Alpha PM', C9: 'Alpha PM w/ Title', C10: 'Requested By', C11: 'Ordered By', C12: 'Alpha Contact on Site', C13: 'On-site Phone Number', B2: 'START HERE' });
  const po = P.poCells(TPL, '001', ['I1', 'L2', 'A5', 'B5', 'C10', 'A12', 'C12', 'A14', 'B14', 'G14', 'H14', 'I14', 'J14', 'A50', 'B50', 'A61']);
  assert.deepStrictEqual(po, { I1: 'Purchase Order', L2: '001', A5: 'Vendor', B5: '(Enter Vendor Name)', C10: 'VENDOR CONTACT', A12: 'DATE OF ORDER', C12: 'DATE WANTED ON SITE',
    A14: 'QUANTITY', B14: 'DESCRIPTION', G14: 'Length', H14: 'COST CODE', I14: 'PRICE', J14: 'LOCATION REQUIRED', A50: 'Notes:', B50: 'Please attach a copy of this PO to your delivery receiver.', A61: 'PRINTED NAME' });
  assert.strictEqual(P.poCells(TPL, '035', ['L2']).L2, '035', 'each tab carries its own PO number');
  const wb = P.unzip(TPL).find(f => f.name === 'xl/workbook.xml').data.toString('utf8');
  assert(wb.includes('&apos;001&apos;!$A$1:$M$61'), 'print area A1:M61 on the PO tabs');
  const all = P.unzip(TPL).map(f => f.data.toString('utf8')).join('\n');
  assert(!/mailto:|@[a-z0-9-]+\.(com|net|org)/i.test(all), 'no vendor contact emails in the committed template (the repo is public)');
  assert.strictEqual(P.poCells(TPL, 'Vendors', ['A1', 'G1', 'G2', 'G3']).G3, null, 'Vendors tab: company names and addresses kept, contact names / emails removed');
  const idx = P.unzip(TPL).find(f => f.name === 'xl/worksheets/sheet2.xml').data.toString('utf8');
  assert(/&apos;001&apos;!\$B\$5/.test(idx) && /&apos;001&apos;!\$A\$13/.test(idx), 'the Index tab reads B5 (vendor) and A13 (date ordered) of each PO tab');
});

t('every cell moToPoTabs names lands in that cell of a COPY (Start Here D4-D13, B5-B8, C11, A13, C13, rows 15-49 A/B/G/H/I/J)', () => {
  assert.strictEqual(PO.tabs.length, 4);
  const sh = P.poCells(OUT, 'Start Here', Object.keys(PO.startHere));
  for (const [k, v] of Object.entries(PO.startHere)) assert.strictEqual(sh[k], k === 'D5' ? 328 : v, 'Start Here ' + k);
  for (const tab of PO.tabs) {
    const refs = ['B5', 'B6', 'B7', 'B8', 'C11', 'A13', 'C13'], c = P.poCells(OUT, tab.sheet, refs);
    for (const r of refs) assert.strictEqual(c[r], r === 'A13' ? P.isoSerial(tab.cells.A13) : tab.cells[r], tab.sheet + ' ' + r);
    const rr = []; for (const row of tab.rows) for (const col of ['A', 'B', 'G', 'H', 'I', 'J']) rr.push(col + row.r);
    const got = P.poCells(OUT, tab.sheet, rr);
    for (const row of tab.rows) for (const col of ['A', 'B', 'G', 'H', 'I', 'J']) {
      const want = row[col] == null || row[col] === '' ? null : row[col], g = got[col + row.r];
      assert.strictEqual(g === '' ? null : g, want, tab.sheet + ' ' + col + row.r);
    }
    const last = 15 + tab.rows.length;
    if (last <= 49) assert.deepStrictEqual(P.poCells(OUT, tab.sheet, ['A' + last, 'B' + last]), { ['A' + last]: null, ['B' + last]: null }, 'rows after the last line stay empty');
    assert.strictEqual(P.poCells(OUT, tab.sheet, ['B50']).B50, P.poCells(TPL, tab.sheet, ['B50']).B50, 'blank note keeps that tab\'s template text (it differs between tabs)');
  }
  const a = P.poCells(OUT, '001', ['A15', 'B15', 'G15', 'H15', 'J15']);
  assert.deepStrictEqual(a, { A15: PO.tabs[0].rows[0].A, B15: PO.tabs[0].rows[0].B, G15: PO.tabs[0].rows[0].G, H15: 111, J15: PO.tabs[0].rows[0].J });
  const priced = PO.tabs.flatMap(x => x.rows.map(r => [x.sheet, r])).find(([, r]) => r.I === 1.675);
  assert(priced, 'a priced line'); assert.strictEqual(P.poCells(OUT, priced[0], ['I' + priced[1].r])['I' + priced[1].r], 1.675, 'price as a number (the template formats it)');
  assert.strictEqual(P.isoSerial('2026-11-13'), 46339, 'Excel date serial (the template shows mm/dd/yy)');
  assert.strictEqual(P.poCells(OUT, '001', ['C13']).C13, 'asap', 'a word in date wanted stays text');
});

t('the template\'s formulas still work: cached values filled (PO header from Start Here, Index vendor / date), recalc on open, no calcChain', () => {
  assert.deepStrictEqual(P.poCells(OUT, '001', ['I5', 'I6', 'I7', 'I8', 'M6', 'A11', 'G11', 'I11', 'K11', 'K13', 'H2', 'A60']),
    { I5: 'DALLING HANGAR - ELKO', I6: 328, I7: '975 Terminal Way, Elko Airport', I8: 'Elko, NV 89801', M6: 'KVS', A11: 'KVS', G11: 'KEN VANSICKLE', I11: 'TBD', K11: 'TBD', K13: 'LKL', H2: 328, A60: 'KEN VANSICKLE' });
  assert.deepStrictEqual(P.poCells(OUT, 'Index', ['C1', 'C2', 'A5', 'B5', 'D5', 'A8', 'B8', 'B9']), { C1: 'DALLING HANGAR - ELKO', C2: 328, A5: '001', B5: 'LKL', D5: 46339, A8: '004', B8: 'LKL', B9: '' });
  const files = P.unzip(OUT), wb = files.find(f => f.name === 'xl/workbook.xml').data.toString('utf8');
  assert(/<calcPr[^>]*fullCalcOnLoad="1"/.test(wb), 'Excel recalculates on open');
  assert(!files.some(f => f.name === 'xl/calcChain.xml'));
  const s1 = files.find(f => f.name === 'xl/worksheets/sheet4.xml').data.toString('utf8');
  assert(/<c r="I5"[^>]*><f[^>]*>&apos;Start Here&apos;!D4<\/f>/.test(s1), 'formulas kept, not replaced by values');
});

t('a valid workbook: same parts as the template, well-formed XML, unused tabs byte-for-byte the template, deterministic output', () => {
  const a = P.unzip(TPL), b = P.unzip(OUT);
  assert.deepStrictEqual(b.map(f => f.name).sort(), a.map(f => f.name).filter(x => x !== 'xl/calcChain.xml').sort());
  const wellFormed = x => { const st = []; const re = /<(\/?)([A-Za-z_][\w:.-]*)[^>]*?(\/?)>|<\?[\s\S]*?\?>|<!--[\s\S]*?-->/g; let m;
    while ((m = re.exec(x))) { if (!m[2]) continue; if (m[3]) continue; if (m[1]) { if (st.pop() !== m[2]) return false; } else st.push(m[2]); } return st.length === 0; };
  for (const f of b) if (/\.xml$|\.rels$/.test(f.name)) assert(wellFormed(f.data.toString('utf8')), 'well-formed ' + f.name);
  for (const nm of ['xl/worksheets/sheet8.xml', 'xl/worksheets/sheet50.xml', 'xl/worksheets/sheet103.xml', 'xl/styles.xml', 'xl/sharedStrings.xml', 'xl/worksheets/sheet3.xml'])
    assert(a.find(f => f.name === nm).data.equals(b.find(f => f.name === nm).data), nm + ' unchanged (unused PO tabs, Vendors, styles)');
  assert(P.poXlsx(TPL, PO).equals(OUT), 'same order, same bytes');
  assert.strictEqual(P.crc32(Buffer.from('123456789')), 0xCBF43926, 'zip CRC-32');
});

t('text is escaped, a 36th line or a cell outside the map is refused, a long order is not silently cut', () => {
  const X = M.moToPoTabs([{ no: '007', lines: [{ id: 'x', qty: 3, desc: 'A&B <C> "D" 5/8\'', len: 12, cost_code: 141, price: null, loc: 'P1 & P2' }] }], { job_no: '331' });
  const o = P.poXlsx(TPL, X), c = P.poCells(o, '007', ['A15', 'B15', 'G15', 'J15']);
  assert.deepStrictEqual(c, { A15: 3, B15: 'A&B <C> "D" 5/8\'', G15: "12'", J15: 'P1 & P2' });
  assert.throws(() => P.poXlsx(TPL, { startHere: {}, tabs: [{ sheet: '001', cells: {}, rows: Array.from({ length: 36 }, (_, i) => ({ r: 15 + i, A: 1 })) }] }), /35/);
  assert.throws(() => P.poXlsx(TPL, { startHere: {}, tabs: [{ sheet: '001', cells: { Z9: 'x' }, rows: [] }] }), /not in the template map/);
  assert.throws(() => P.poXlsx(TPL, { startHere: { D20: 'x' }, tabs: [] }), /not in the template map/);
  assert.throws(() => P.poXlsx(TPL, { startHere: {}, tabs: [{ sheet: '101', cells: {}, rows: [] }] }), /no tab "101"/);
  assert.throws(() => P.poXlsx(TPL, null), /moToPoTabs/);
  const withNote = P.poXlsx(TPL, M.moToPoTabs(M.moSplit(LINES).slice(0, 1), Object.assign({}, HDR, { note: 'Ship board top off truck' })));
  assert.strictEqual(P.poCells(withNote, '001', ['B50']).B50, 'Ship board top off truck');
});

t('the exporter stays offline: no network, database, email or app code; it never touches index.html', () => {
  const src = fs.readFileSync(path.join(root, 'lib', 'po-xlsx.js'), 'utf8');
  for (const bad of [/fetch\(/, /supabase/i, /https?:\/\//, /XMLHttpRequest/, /sendMail|smtp|outlook/i, /index\.html/]) assert(!bad.test(src), 'po-xlsx.js uses ' + bad);
});

// opened by a real spreadsheet reader, and a PDF per PO tab, when those tools are installed (they are not on the CI runner)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'po-xlsx-'));
const xlsx = path.join(tmp, 'Alpha Drywall DALLING HANGAR POs (test).xlsx'); fs.writeFileSync(xlsx, OUT);
if (have('python3', ['-c', 'import openpyxl'])) t('openpyxl opens the file: tabs, a line, the date and the price format survive', () => {
  const py = 'import sys, warnings, json\nwarnings.filterwarnings("ignore")\nimport openpyxl\nwb = openpyxl.load_workbook(sys.argv[1])\nws = wb["001"]\n' +
    'print(json.dumps([len(wb.sheetnames), ws["B5"].value, ws["A15"].value, ws["B15"].value, str(ws["A13"].value)[:10], ws["A13"].number_format, wb["Start Here"]["D4"].value]))';
  const r = JSON.parse(execFileSync('python3', ['-I', '-c', py, xlsx]).toString());
  assert.deepStrictEqual(r, [103, 'LKL', PO.tabs[0].rows[0].A, PO.tabs[0].rows[0].B, '2026-11-13', 'mm/dd/yy', 'DALLING HANGAR - ELKO']);
}); else console.log('skip - openpyxl not installed: the file was checked as zip / XML only');
if (have('soffice') && !process.env.CI) t('PDF of each PO tab through LibreOffice: one page per tab', () => {
  for (const tab of PO.tabs.slice(0, 2)) {
    const pdf = P.poPdf(xlsx, tab.sheet, tmp); assert(pdf && fs.existsSync(pdf), 'pdf for ' + tab.sheet);
    const b = fs.readFileSync(pdf).toString('latin1'); assert.strictEqual((b.match(/\/Type\s*\/Page(?!s)/g) || []).length, 1, tab.sheet + ' is one page');
  }
}); else console.log('skip - LibreOffice not installed (or CI): PO tab PDFs not made here');
fs.rmSync(tmp, { recursive: true, force: true });

console.log(n + ' PO export tests passed');

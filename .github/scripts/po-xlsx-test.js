// Tests for lib/po-xlsx.js: fills a COPY of the PO workbook from lib/matorder.js moToPoTabs, on the Dalling Hangar rows.
// Alpha's real template (ALPHA DRYWALL PO's 001-100 TEMPLATE) is NOT in this public repo: it stays in SharePoint. These tests use a tiny
// synthetic workbook with the same cell layout and made-up values (po-template-synth.js). Checked: every mapped cell lands where the module
// says, formulas keep working, unused tabs stay as they were, the file is a valid zip / XML workbook, the template must be given
// (--template / PO_TEMPLATE) with a plain error otherwise, and (when installed) openpyxl opens it and LibreOffice prints one page per PO tab.
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync, spawnSync } = require('child_process');
const root = path.join(__dirname, '..', '..');
const M = require(path.join(root, 'lib', 'matorder.js'));
const P = require(path.join(root, 'lib', 'po-xlsx.js'));
const { synthTemplate } = require('./po-template-synth.js');
const fx = n => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8'));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const have = (cmd, args) => { try { execFileSync(cmd, args || ['--version'], { stdio: 'ignore' }); return true; } catch (e) { return false; } };

const TPL = synthTemplate(10);
const HDR = { job_no: '328', job_name: 'DALLING HANGAR - ELKO', addr1: '975 Terminal Way, Elko Airport', addr2: 'Elko, NV 89801', pm: 'KVS', pm_title: 'PM NAME', requested_by: 'KVS', ordered_by: 'KVS',
  site_contact: 'TBD', site_phone: 'TBD', vendor: { name: 'Example Supply', addr1: '1 Sample Rd', city: 'Sample City, UT 00000', phone: '000-000-0000' }, vendor_contact: 'Sales desk',
  date_ordered: '2026-11-13', date_wanted: 'asap', note: '' };
const LINES = M.moBuild(fx('matorder-dalling-rows.json'), { scope: { insul: true }, prices: { '362S162-43': 1.675, '5/8" DRYWALL': 0.38, '7/8 Hat-20G': 0.63 } });
const PO = M.moToPoTabs(M.moSplit(LINES), HDR);
const OUT = P.poXlsx(TPL, PO);

t('the real template is not in this public repo; its names are git-ignored; the test template has the real layout with made-up values', () => {
  const tracked = execFileSync('git', ['ls-files'], { cwd: root }).toString().split('\n');
  assert(!tracked.some(f => /\.xlsx?$/i.test(f) && /^lib\//.test(f)), 'no workbook under lib/');
  assert(!tracked.some(f => /PO'?s? 001-100|po-template\.xlsx/i.test(f)), 'no PO template tracked');
  const gi = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
  assert(/PO's 001-100\*\.xls/.test(gi) && /lib\/po-template\.xlsx/.test(gi), '.gitignore keeps the real template names out');
  const names = P.poSheetNames(TPL);
  assert.deepStrictEqual(names.slice(0, 3), ['Start Here', 'Index', 'Vendors']); assert.deepStrictEqual(names.slice(3), ['001', '002', '003', '004', '005', '006', '007', '008', '009', '010']);
  assert.deepStrictEqual(P.poCells(TPL, 'Start Here', ['C4', 'C5', 'C9', 'C13']), { C4: 'Job Name', C5: 'Job Number', C9: 'Alpha PM w/ Title', C13: 'On-site Phone Number' });
  assert.deepStrictEqual(P.poCells(TPL, '001', ['I1', 'L2', 'A5', 'B5', 'A14', 'B14', 'G14', 'H14', 'I14', 'J14', 'A50']),
    { I1: 'Purchase Order', L2: '001', A5: 'Vendor', B5: '(Enter Vendor Name)', A14: 'QUANTITY', B14: 'DESCRIPTION', G14: 'Length', H14: 'COST CODE', I14: 'PRICE', J14: 'LOCATION REQUIRED', A50: 'Notes:' });
  const all = P.unzip(TPL).map(f => f.data.toString('utf8')).join('\n');
  assert(!/mailto:|@[a-z0-9-]+\.(com|net|org)/i.test(all), 'no emails in the test template');
});

t('the template must be given: --template / PO_TEMPLATE, a plain error when missing, .xls refused, nothing read from the repo', () => {
  const env = Object.assign({}, process.env); delete env.PO_TEMPLATE;
  const keep = process.env.PO_TEMPLATE; delete process.env.PO_TEMPLATE;
  try { assert.throws(() => P.templatePath(), /No PO template given: pass --template .* or set PO_TEMPLATE\. .*SharePoint \(X START UP FOLDER\/MATERIAL/); }
  finally { if (keep != null) process.env.PO_TEMPLATE = keep; }
  assert.throws(() => P.templatePath('/x/ALPHA DRYWALL PO\'s 001-100 TEMPLATE.xls'), /must be \.xlsx, not \.xls/);
  assert.throws(() => P.templatePath('/nope/po.xlsx'), /PO template not found/);
  const cli = path.join(root, 'lib', 'po-xlsx.js'), tmp0 = fs.mkdtempSync(path.join(os.tmpdir(), 'po-cli-'));
  const order = path.join(tmp0, 'order.json'), tpl = path.join(tmp0, 'tpl.xlsx'), out = path.join(tmp0, 'out.xlsx');
  fs.writeFileSync(order, JSON.stringify(PO)); fs.writeFileSync(tpl, TPL);
  const r0 = spawnSync('node', [cli, order, out], { env }); assert.strictEqual(r0.status, 2); assert.match(r0.stderr.toString(), /No PO template given/); assert(!fs.existsSync(out));
  const r1 = spawnSync('node', [cli, '--template', tpl, order, out], { env }); assert.strictEqual(r1.status, 0, r1.stderr.toString());
  assert.strictEqual(P.poCells(fs.readFileSync(out), '001', ['B5']).B5, 'Example Supply');
  fs.unlinkSync(out);
  const r2 = spawnSync('node', [cli, order, out], { env: Object.assign({}, env, { PO_TEMPLATE: tpl }) }); assert.strictEqual(r2.status, 0, r2.stderr.toString()); assert(fs.existsSync(out), 'PO_TEMPLATE works too');
  fs.rmSync(tmp0, { recursive: true, force: true });
  const code = fs.readFileSync(cli, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); assert(!/po-template\.xlsx/.test(code), 'no template file in the repo is read');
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
  const x = P.unzip(OUT).find(f => f.name === 'xl/worksheets/sheet4.xml').data.toString('utf8');
  const cols = [...(/<row r="15">([\s\S]*?)<\/row>/.exec(x) || [])[1].matchAll(/<c r="([A-Z]+)15"/g)].map(m => m[1]);
  assert.deepStrictEqual(cols, cols.slice().sort((a, b) => a.length - b.length || a.localeCompare(b)), 'cells added in column order');
  assert(/<c r="I15" s="2"/.test(x), 'a styled template cell keeps its style (price format)');
  const priced = PO.tabs.flatMap(tb => tb.rows.map(r => [tb.sheet, r])).find(([, r]) => r.I === 1.675);
  assert(priced, 'a priced line'); assert.strictEqual(P.poCells(OUT, priced[0], ['I' + priced[1].r])['I' + priced[1].r], 1.675);
  assert.strictEqual(P.isoSerial('2026-11-13'), 46339, 'Excel date serial (the template shows mm/dd/yy)');
  assert.strictEqual(P.poCells(OUT, '001', ['C13']).C13, 'asap', 'a word in date wanted stays text');
});

t('the template\'s formulas still work: cached values filled (PO header from Start Here, Index vendor / date), recalc on open, no calcChain', () => {
  assert.deepStrictEqual(P.poCells(OUT, '001', ['I5', 'I6', 'I7', 'I8', 'M6', 'A11', 'G11', 'I11', 'K11', 'K13', 'H2', 'A60']),
    { I5: 'DALLING HANGAR - ELKO', I6: 328, I7: '975 Terminal Way, Elko Airport', I8: 'Elko, NV 89801', M6: 'KVS', A11: 'KVS', G11: 'PM NAME', I11: 'TBD', K11: 'TBD', K13: 'Example Supply', H2: 328, A60: 'PM NAME' });
  assert.deepStrictEqual(P.poCells(OUT, 'Index', ['C1', 'C2', 'A5', 'B5', 'D5', 'A8', 'B8', 'B9']), { C1: 'DALLING HANGAR - ELKO', C2: 328, A5: '001', B5: 'Example Supply', D5: 46339, A8: '004', B8: 'Example Supply', B9: '' });
  const files = P.unzip(OUT), wb = files.find(f => f.name === 'xl/workbook.xml').data.toString('utf8');
  assert(/<calcPr[^>]*fullCalcOnLoad="1"/.test(wb), 'Excel recalculates on open');
  assert(!files.some(f => f.name === 'xl/calcChain.xml'));
  assert(!/calcChain/.test(files.find(f => f.name === '[Content_Types].xml').data.toString()) && !/calcChain/.test(files.find(f => f.name === 'xl/_rels/workbook.xml.rels').data.toString()));
  const s1 = files.find(f => f.name === 'xl/worksheets/sheet4.xml').data.toString('utf8');
  assert(/<c r="I5"[^>]*><f>&apos;Start Here&apos;!D4<\/f>/.test(s1), 'formulas kept, not replaced by values');
});

t('a valid workbook: same parts as the template, well-formed XML, unused tabs byte-for-byte the template, deterministic output', () => {
  const a = P.unzip(TPL), b = P.unzip(OUT);
  assert.deepStrictEqual(b.map(f => f.name).sort(), a.map(f => f.name).filter(x => x !== 'xl/calcChain.xml').sort());
  const wellFormed = x => { const st = []; const re = /<(\/?)([A-Za-z_][\w:.-]*)[^>]*?(\/?)>|<\?[\s\S]*?\?>|<!--[\s\S]*?-->/g; let m;
    while ((m = re.exec(x))) { if (!m[2]) continue; if (m[3]) continue; if (m[1]) { if (st.pop() !== m[2]) return false; } else st.push(m[2]); } return st.length === 0; };
  for (const f of b) if (/\.xml$|\.rels$/.test(f.name)) assert(wellFormed(f.data.toString('utf8')), 'well-formed ' + f.name);
  for (const nm of ['xl/worksheets/sheet8.xml', 'xl/worksheets/sheet13.xml', 'xl/styles.xml', 'xl/sharedStrings.xml', 'xl/worksheets/sheet3.xml'])
    assert(a.find(f => f.name === nm).data.equals(b.find(f => f.name === nm).data), nm + ' unchanged (unused PO tabs, Vendors, styles)');
  assert(P.poXlsx(TPL, PO).equals(OUT), 'same order, same bytes');
  assert.strictEqual(P.crc32(Buffer.from('123456789')), 0xCBF43926, 'zip CRC-32');
});

t('text is escaped, a 36th line or a cell outside the map is refused, a missing tab is named', () => {
  const X = M.moToPoTabs([{ no: '007', lines: [{ id: 'x', qty: 3, desc: 'A&B <C> "D" 5/8\'', len: 12, cost_code: 141, price: null, loc: 'P1 & P2' }] }], { job_no: '331' });
  assert.deepStrictEqual(P.poCells(P.poXlsx(TPL, X), '007', ['A15', 'B15', 'G15', 'J15']), { A15: 3, B15: 'A&B <C> "D" 5/8\'', G15: "12'", J15: 'P1 & P2' });
  assert.throws(() => P.poXlsx(TPL, { startHere: {}, tabs: [{ sheet: '001', cells: {}, rows: Array.from({ length: 36 }, (_, i) => ({ r: 15 + i, A: 1 })) }] }), /35/);
  assert.throws(() => P.poXlsx(TPL, { startHere: {}, tabs: [{ sheet: '001', cells: { Z9: 'x' }, rows: [] }] }), /not in the template map/);
  assert.throws(() => P.poXlsx(TPL, { startHere: { D20: 'x' }, tabs: [] }), /not in the template map/);
  assert.throws(() => P.poXlsx(TPL, { startHere: {}, tabs: [{ sheet: '011', cells: {}, rows: [] }] }), /no tab "011"/);
  assert.throws(() => P.poXlsx(TPL, null), /moToPoTabs/);
  const withNote = P.poXlsx(TPL, M.moToPoTabs(M.moSplit(LINES).slice(0, 1), Object.assign({}, HDR, { note: 'Ship board top off truck' })));
  assert.strictEqual(P.poCells(withNote, '001', ['B50']).B50, 'Ship board top off truck');
});

t('the exporter stays offline: no network, database, email or app code; it never touches index.html', () => {
  const src = fs.readFileSync(path.join(root, 'lib', 'po-xlsx.js'), 'utf8');
  for (const bad of [/fetch\(/, /supabase/i, /https?:\/\//, /XMLHttpRequest/, /sendMail|smtp|outlook/i, /index\.html/]) assert(!bad.test(src), 'po-xlsx.js uses ' + bad);
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'po-xlsx-'));
const xlsx = path.join(tmp, 'Example DALLING HANGAR POs (test).xlsx'); fs.writeFileSync(xlsx, OUT);
if (have('python3', ['-c', 'import openpyxl'])) t('openpyxl opens the file: tabs, a line, the date and its format survive', () => {
  const py = 'import sys, warnings, json\nwarnings.filterwarnings("ignore")\nimport openpyxl\nwb = openpyxl.load_workbook(sys.argv[1])\nws = wb["001"]\n' +
    'print(json.dumps([len(wb.sheetnames), ws["B5"].value, ws["A15"].value, ws["B15"].value, str(ws["A13"].value)[:10], ws["A13"].number_format, wb["Start Here"]["D4"].value]))';
  const r = JSON.parse(execFileSync('python3', ['-I', '-c', py, xlsx]).toString());
  assert.deepStrictEqual(r, [13, 'Example Supply', PO.tabs[0].rows[0].A, PO.tabs[0].rows[0].B, '2026-11-13', 'mm/dd/yy', 'DALLING HANGAR - ELKO']);
}); else console.log('skip - openpyxl not installed: the file was checked as zip / XML only');
if (have('soffice') && !process.env.CI) t('PDF of each PO tab through LibreOffice: one page per tab', () => {
  for (const tab of PO.tabs.slice(0, 2)) {
    const pdf = P.poPdf(xlsx, tab.sheet, tmp); assert(pdf && fs.existsSync(pdf), 'pdf for ' + tab.sheet);
    const b = fs.readFileSync(pdf).toString('latin1'); assert.strictEqual((b.match(/\/Type\s*\/Page(?!s)/g) || []).length, 1, tab.sheet + ' is one page');
  }
}); else console.log('skip - LibreOffice not installed (or CI): PO tab PDFs not made here');
fs.rmSync(tmp, { recursive: true, force: true });

console.log(n + ' PO export tests passed');

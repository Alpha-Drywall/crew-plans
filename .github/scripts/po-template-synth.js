// A tiny synthetic PO workbook with the SAME cell layout as Alpha's real "ALPHA DRYWALL PO's 001-100 TEMPLATE" (which is not in this
// repo: it stays in SharePoint X START UP FOLDER/MATERIAL). No real names, contacts, addresses or numbers: every value here is made up.
// Used by po-xlsx-test.js. Start Here, Index, Vendors and PO tabs 001..nnn; the labels, formulas, styles (date mm/dd/yy, price) and
// print areas sit where the real template has them (checked against the real file when PR 2 was built).
const path = require('path');
const P = require(path.join(__dirname, '..', '..', 'lib', 'po-xlsx.js'));

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
function synthTemplate(nTabs = 10) {
  const sst = [], si = s => { let i = sst.indexOf(s); if (i < 0) { sst.push(s); i = sst.length - 1; } return i; };
  const str = (ref, s, st) => '<c r="' + ref + '"' + (st ? ' s="' + st + '"' : '') + ' t="s"><v>' + si(s) + '</v></c>';
  const num = (ref, n, st) => '<c r="' + ref + '"' + (st ? ' s="' + st + '"' : '') + ' t="n"><v>' + n + '</v></c>';
  const fs_ = (ref, f, v, st) => '<c r="' + ref + '"' + (st ? ' s="' + st + '"' : '') + ' t="str"><f>' + esc(f) + '</f><v>' + esc(v) + '</v></c>';
  const fn = (ref, f, v, st) => '<c r="' + ref + '"' + (st ? ' s="' + st + '"' : '') + ' t="n"><f>' + esc(f) + '</f><v>' + v + '</v></c>';
  const blank = (ref, st) => '<c r="' + ref + '" s="' + st + '"/>';
  const sheet = rows => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView tabSelected="false" workbookViewId="0"/></sheetViews><sheetData>' +
    Object.keys(rows).map(Number).sort((a, b) => a - b).map(r => '<row r="' + r + '">' + rows[r].join('') + '</row>').join('') +
    '</sheetData><pageSetup orientation="portrait" fitToWidth="1" fitToHeight="1"/></worksheet>';
  const names = ['Start Here', 'Index', 'Vendors'].concat(Array.from({ length: nTabs }, (_, i) => String(i + 1).padStart(3, '0')));
  const SH = {
    2: [str('B2', 'START HERE')],
    4: [str('C4', 'Job Name'), str('D4', 'Project')], 5: [str('C5', 'Job Number'), num('D5', 0)], 6: [str('C6', 'Job Address')],
    8: [str('C8', 'Alpha PM'), str('D8', 'PM')], 9: [str('C9', 'Alpha PM w/ Title'), str('F9', 'Project Manager')], 10: [str('C10', 'Requested By'), str('D10', 'GS')],
    11: [str('C11', 'Ordered By'), str('D11', 'PM')], 12: [str('C12', 'Alpha Contact on Site'), str('D12', 'Who')], 13: [str('C13', 'On-site Phone Number'), str('D13', 'Cell')],
    14: [str('C14', 'Alpha Information'), str('D14', '100 Example Way')], 15: [str('D15', 'Sample City, UT 00000')], 16: [str('D16', 'P 000.000.0000')] };
  const IX = { 1: [str('A1', 'Job Name:'), fs_('C1', "'Start Here'!D4", 'Project')], 2: [str('A2', 'Job Number:'), fn('C2', "'Start Here'!D5", 0)],
    4: [str('A4', 'PO Number'), str('B4', 'Vendor'), str('D4', 'Date Ordered')] };
  for (let i = 0; i < nTabs; i++) {
    const t = String(i + 1).padStart(3, '0'), r = 5 + i;
    IX[r] = [fs_('A' + r, "'" + t + "'!$L$2", t), fs_('B' + r, "IF('" + t + "'!$B$5=\"(Enter Vendor Name)\",\"\",'" + t + "'!$B$5)", ''), fs_('D' + r, "IF('" + t + "'!$A$13=\"(Enter Date Ordered)\",\"\",'" + t + "'!$A$13)", '')];
  }
  const VE = { 1: [str('A1', 'Example Supply'), str('G1', 'Contact')], 2: [str('A2', '1 Sample Rd'), blank('G2', 0)], 3: [str('A3', 'Sample City, UT 00000')], 4: [str('A4', '000-000-0000')] };
  const po = (t, k) => {
    const R = {
      1: [str('A1', 'Alpha Drywall, LLC'), str('I1', 'Purchase Order')], 2: [fs_('A2', "'Start Here'!D14", '100 Example Way'), fn('H2', "'Start Here'!D5", 0), str('L2', t)],
      4: [str('I4', 'SHIP TO:')], 5: [str('A5', 'Vendor'), str('B5', '(Enter Vendor Name)'), str('H5', 'Job Name'), fs_('I5', "'Start Here'!D4", 'Project')],
      6: [str('B6', '(Enter Vendor Address)'), str('H6', 'Job #'), fn('I6', "'Start Here'!D5", 0), str('L6', 'PM:'), fs_('M6', "'Start Here'!D8", 'PM')],
      7: [fs_('B7', 'IF($B$5="(Enter Vendor Name)","","(Enter Vendor City/State/Zip)")', ''), fs_('I7', "'Start Here'!D6", '')],
      8: [str('B8', '(Enter Vendor Phone/Fax)'), fs_('I8', "'Start Here'!D7", '')],
      10: [str('A10', 'REQUESTED BY'), str('C10', 'VENDOR CONTACT'), str('G10', 'ORDERED BY'), str('I10', 'Alpha CONTACT ON SITE'), str('K10', 'ON SITE PHONE #')],
      11: [fs_('A11', "'Start Here'!D10", 'GS'), fs_('C11', 'Vendors!G2', ''), fs_('G11', "'Start Here'!D9", ''), fs_('I11', "'Start Here'!D12", 'Who'), fs_('K11', "'Start Here'!D13", 'Cell')],
      12: [str('A12', 'DATE OF ORDER'), str('C12', 'DATE WANTED ON SITE'), str('F12', 'AM'), str('G12', 'EXACT TIME NEEDED'), str('I12', 'F.O.B.'), str('K12', 'SHIP VIA')],
      13: [str('A13', '(Enter Date Ordered)', 1), str('C13', '(Date)', 1), str('F13', 'PM'), str('I13', 'Jobsite'), fs_('K13', 'B5', '(Enter Vendor Name)')],
      14: [str('A14', 'QUANTITY'), str('B14', 'DESCRIPTION'), str('G14', 'Length'), str('H14', 'COST CODE'), str('I14', 'PRICE'), str('J14', 'LOCATION REQUIRED')],
      50: [str('A50', 'Notes:')].concat(k < 2 ? [str('B50', 'Please attach a copy of this PO to your delivery receiver.')] : k < 4 ? [] : [str('B50', 'A copy of this PO must be attached to your delivery receiver.')]),
      55: [str('A55', 'PERSONAL PROTECTIVE EQUIPMENT (PPE) MUST BE WORN BY ALL DELIVERY PERSONNEL.')], 60: [fs_('A60', 'G11', '')], 61: [str('A61', 'PRINTED NAME'), str('H61', 'SIGNATURE')] };
    for (let r = 15; r <= 49; r++) R[r] = r % 2 ? [blank('A' + r, 0), blank('I' + r, 2)] : [blank('I' + r, 2)];  // some cells missing: the exporter adds them in column order
    return R;
  };
  const sheets = [SH, IX, VE].concat(Array.from({ length: nTabs }, (_, k) => po(String(k + 1).padStart(3, '0'), k)));
  const files = [];
  const add = (name, s) => files.push({ name, data: Buffer.from(s, 'utf8') });
  const wsX = sheets.map(sheet); // built first, so the shared strings are complete
  add('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/calcChain.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.calcChain+xml"/>' +
    names.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>');
  add('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  add('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0" firstSheet="0"/></bookViews><sheets>' +
    names.map((n, i) => '<sheet name="' + esc(n) + '" sheetId="' + (i + 1) + '" state="visible" r:id="rId' + (i + 10) + '"/>').join('') + '</sheets><definedNames>' +
    names.slice(3).map((n, i) => '<definedName name="_xlnm.Print_Area" localSheetId="' + (i + 3) + '">&apos;' + n + '&apos;!$A$1:$M$61</definedName>').join('') + '</definedNames><calcPr iterate="false"/></workbook>');
  add('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/calcChain" Target="calcChain.xml"/>' +
    names.map((_, i) => '<Relationship Id="rId' + (i + 10) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '</Relationships>');
  add('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="mm/dd/yy"/><numFmt numFmtId="165" formatCode="\\$#,##0.000"/></numFmts>' +
    '<fonts count="1"><font><sz val="10"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>');
  add('xl/sharedStrings.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + sst.length + '" uniqueCount="' + sst.length + '">' + sst.map(s => '<si><t xml:space="preserve">' + esc(s) + '</t></si>').join('') + '</sst>');
  add('xl/calcChain.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><calcChain xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><c r="I5" i="4"/></calcChain>');
  wsX.forEach((x, i) => add('xl/worksheets/sheet' + (i + 1) + '.xml', x));
  return P.zip(files);
}
module.exports = { synthTemplate };

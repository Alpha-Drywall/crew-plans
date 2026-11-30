/* lib/po-xlsx.js: fill a COPY of Alpha's real PO workbook ("ALPHA DRYWALL PO's 001-100 TEMPLATE") from lib/matorder.js moToPoTabs output.
   Node only, no packages (zlib from Node itself). Never reads SharePoint, the database or the network; never sends anything.

   The template is NOT in this repo (it is public). The real one stays in SharePoint: X START UP FOLDER/MATERIAL/ALPHA DRYWALL PO's 001-100
   TEMPLATE.xls (and the office's synced copy). Save it as .xlsx once (Excel: Save As .xlsx, or LibreOffice: soffice --convert-to xlsx) and pass
   that path: --template <path> or the PO_TEMPLATE environment variable. Every tab is kept (Start Here, Index, Vendors, 001-100), so the Index
   formulas, print areas and styles still work. The connector / screens will read it from SharePoint or private storage later (not built yet).

   API
     poXlsx(templateBuf, po, opts) -> Buffer (.xlsx)
       po   = MatOrder.moToPoTabs(tabs, hdr) -> {startHere:{D4..D13}, tabs:[{sheet:'001', po_no, cells:{B5,B6,B7,B8,C11,A13,C13,B50}, rows:[{r,A,B,G,H,I,J}], line_ids}]}
       opts = {keepNoteWhenBlank: true}   B50: a blank note keeps the template's "Please attach a copy of this PO to your delivery receiver."
       Dates (A13, C13) given as ISO 'YYYY-MM-DD' are written as Excel dates (the template cells show mm/dd/yy); anything else ("asap", "TBD") as text.
       Start Here D5 (job #) is written as a number when it is one (the template's H2 shows it with format 0).
       Unused PO tabs are left exactly as the template has them.
     poCells(xlsxBuf, sheet, refs) -> {ref: value}   reads cells back (tests, checks)
     poPdf(xlsxPath, sheet, outDir) -> pdf path       one PO tab as a PDF, through LibreOffice (soffice) when it is installed; null when it is not
     templatePath(arg) -> the template path from the argument or PO_TEMPLATE, with a plain error when it is missing or not an .xlsx
   CLI
     node lib/po-xlsx.js --template <PO template .xlsx> <order.json (moToPoTabs output)> <out.xlsx> [--pdf <dir>]      (or PO_TEMPLATE=<path>)
*/
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/* ---------- zip (store / deflate, no zip64; the template is well under 4 GB) ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function unzip(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip / xlsx file');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = [];
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip central directory');
    const meth = buf.readUInt16LE(p + 10), csz = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('utf8');
    const d0 = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), raw = buf.slice(d0, d0 + csz);
    out.push({ name, data: meth === 8 ? zlib.inflateRawSync(raw) : meth === 0 ? Buffer.from(raw) : (() => { throw new Error('zip method ' + meth); })() });
    p += 46 + nl + xl + cl;
  }
  return out;
}
function zip(entries) {
  const loc = [], cen = []; let off = 0;
  const T = 0x0000, D = 0x5B7E; /* fixed 2025-11-30 00:00 stamp: same input, same bytes */
  for (const { name, data } of entries) {
    const nm = Buffer.from(name, 'utf8'), cmp = zlib.deflateRawSync(data, { level: 6 }), crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(T, 10); h.writeUInt16LE(D, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(cmp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nm.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(T, 12); c.writeUInt16LE(D, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(cmp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42);
    loc.push(h, nm, cmp); cen.push(c, nm); off += 30 + nm.length + cmp.length;
  }
  const cd = Buffer.concat(cen), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat(loc.concat([cd, end]));
}

/* ---------- sheet XML ---------- */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const unesc = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (a, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
const colNum = c => c.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
const splitRef = ref => { const m = /^([A-Z]+)(\d+)$/.exec(ref); if (!m) throw new Error('bad cell ' + ref); return { col: m[1], row: +m[2] }; };
/* find a cell element: [start, end, attrs, inner] */
function findCell(xml, ref) {
  const re = new RegExp('<c r="' + ref + '"([^>]*?)(/>|>([\\s\\S]*?)</c>)'), m = re.exec(xml);
  return m ? { i: m.index, j: m.index + m[0].length, attrs: m[1], inner: m[3] || '' } : null;
}
function cellXml(ref, s, v) {
  const sa = s != null ? ' s="' + s + '"' : '';
  if (v == null || v === '') return '<c r="' + ref + '"' + sa + '/>';
  if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + sa + ' t="n"><v>' + v + '</v></c>';
  return '<c r="' + ref + '"' + sa + ' t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
}
function setCell(xml, ref, v) {
  const c = findCell(xml, ref);
  if (c) { const s = (/\ss="(\d+)"/.exec(c.attrs) || [])[1]; return xml.slice(0, c.i) + cellXml(ref, s, v) + xml.slice(c.j); }
  /* not in the sheet yet: into its row in column order, or a new row in row order */
  const { col, row } = splitRef(ref), nc = cellXml(ref, null, v);
  const rm = new RegExp('<row r="' + row + '"([^>]*?)(/>|>([\\s\\S]*?)</row>)').exec(xml);
  if (rm) {
    if (rm[2] === '/>') return xml.slice(0, rm.index) + '<row r="' + row + '"' + rm[1] + '>' + nc + '</row>' + xml.slice(rm.index + rm[0].length);
    const body = rm[3], cells = [...body.matchAll(/<c r="([A-Z]+)\d+"/g)];
    const after = cells.find(x => colNum(x[1]) > colNum(col)), at = rm.index + rm[0].indexOf('>') + 1 + (after ? after.index : body.length);
    return xml.slice(0, at) + nc + xml.slice(at);
  }
  const rows = [...xml.matchAll(/<row r="(\d+)"/g)], nxt = rows.find(x => +x[1] > row);
  const at = nxt ? nxt.index : xml.indexOf('</sheetData>');
  if (at < 0) throw new Error('sheet has no sheetData');
  return xml.slice(0, at) + '<row r="' + row + '">' + nc + '</row>' + xml.slice(at);
}
function readCell(xml, ref, sst) {
  const c = findCell(xml, ref); if (!c) return null;
  const t = (/\st="(\w+)"/.exec(c.attrs) || [])[1], v = (/<v>([\s\S]*?)<\/v>/.exec(c.inner) || [])[1];
  if (t === 's') return v == null ? null : sst[+v];
  if (t === 'inlineStr') return unesc([...c.inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
  if (t === 'str' || t === 'e') return v == null ? '' : unesc(v);
  if (v == null) return null;
  return t === 'b' ? v === '1' : +v;
}
const parseSst = xml => xml ? [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(si => unesc([...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''))) : [];

/* ---------- workbook ---------- */
function openBook(buf) {
  const files = unzip(buf), get = n => files.find(f => f.name === n);
  const wb = get('xl/workbook.xml').data.toString('utf8'), rels = get('xl/_rels/workbook.xml.rels').data.toString('utf8');
  const relT = {}; for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) { const id = (/Id="([^"]+)"/.exec(m[0]) || [])[1], tg = (/Target="([^"]+)"/.exec(m[0]) || [])[1]; if (id) relT[id] = tg; }
  const sheets = {}, order = []; for (const m of wb.matchAll(/<sheet\b[^>]*\/>/g)) { const nm = unesc((/name="([^"]*)"/.exec(m[0]) || [])[1]), id = (/r:id="([^"]+)"/.exec(m[0]) || [])[1]; sheets[nm] = 'xl/' + relT[id].replace(/^\/?xl\//, ''); order.push(nm); }
  const sstF = get('xl/sharedStrings.xml'), sst = parseSst(sstF ? sstF.data.toString('utf8') : '');
  const xml = {}; const sheetXml = nm => { const p = sheets[nm]; if (!p) throw new Error('the template has no tab "' + nm + '"'); if (!(p in xml)) xml[p] = get(p).data.toString('utf8'); return { p, get: () => xml[p], set: x => { xml[p] = x; } }; };
  return { files, sheets, order, sst, xml, sheetXml };
}
const isoSerial = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim()); if (!m) return null; return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000); };

/* cached values of the template's simple formulas ('Start Here'!D4, =B5, Index IF(...)) so a viewer that does not recalculate (PDF export,
   phone previews) shows the filled values; Excel recalculates everything anyway (fullCalcOnLoad). */
function refreshFormulas(B, names) {
  const val = (sheet, ref) => { const s = B.sheetXml(sheet); return readCell(s.get(), ref, B.sst); };
  for (const nm of names) {
    const s = B.sheetXml(nm); let x = s.get();
    x = x.replace(/<c r="([A-Z]+\d+)"([^>]*?)>(<f[^>]*>([\s\S]*?)<\/f>)(?:<v>[\s\S]*?<\/v>)?<\/c>/g, (all, ref, attrs, fx, f) => {
      const F = unesc(f).replace(/\$/g, ''); let r, m;
      if ((m = /^(?:'([^']+)'|(\w[\w ]*))!([A-Z]+\d+)$/.exec(F))) r = val(m[1] || m[2], m[3]);
      else if ((m = /^([A-Z]+\d+)$/.exec(F))) r = val(nm, m[1]);
      else if ((m = /^IF\((?:'([^']+)'|(\w+))!([A-Z]+\d+)="([^"]*)","",(?:'([^']+)'|(\w+))!([A-Z]+\d+)\)$/.exec(F))) { const a = val(m[1] || m[2], m[3]); r = String(a == null ? '' : a) === m[4] ? '' : val(m[5] || m[6], m[7]); }
      else return all;
      const a2 = attrs.replace(/\st="\w+"/, '');
      if (typeof r === 'number') return '<c r="' + ref + '"' + a2 + ' t="n">' + fx + '<v>' + r + '</v></c>';
      return '<c r="' + ref + '"' + a2 + ' t="str">' + fx + '<v>' + esc(r == null ? '' : r) + '</v></c>';
    });
    s.set(x);
  }
}

function poXlsx(templateBuf, po, opts) {
  opts = Object.assign({ keepNoteWhenBlank: true }, opts || {});
  if (!po || typeof po !== 'object' || !Array.isArray(po.tabs)) throw new Error('po must be MatOrder.moToPoTabs output');
  const B = openBook(templateBuf);
  /* Start Here */
  const sh = B.sheetXml('Start Here'); let x = sh.get();
  for (const [ref, v] of Object.entries(po.startHere || {})) {
    if (!/^D(4|5|6|7|8|9|10|11|12|13)$/.test(ref)) throw new Error('Start Here cell not in the template map: ' + ref);
    x = setCell(x, ref, ref === 'D5' && /^\d+$/.test(String(v).trim()) ? +v : v);
  }
  sh.set(x);
  const filled = [];
  for (const t of po.tabs) {
    const s = B.sheetXml(t.sheet); x = s.get();
    for (const [ref, v] of Object.entries(t.cells || {})) {
      if (!/^(B5|B6|B7|B8|C11|A13|C13|B50)$/.test(ref)) throw new Error('PO cell not in the template map: ' + ref);
      if (ref === 'B50' && (v == null || v === '') && opts.keepNoteWhenBlank) continue;
      const d = (ref === 'A13' || ref === 'C13') ? isoSerial(v) : null;
      x = setCell(x, ref, d != null ? d : v);
    }
    const rows = t.rows || [];
    if (rows.length > 35) throw new Error('tab ' + t.sheet + ' has ' + rows.length + ' lines; the template holds 35 (rows 15-49)');
    for (const rw of rows) {
      if (!(rw.r >= 15 && rw.r <= 49)) throw new Error('line row ' + rw.r + ' is outside rows 15-49');
      for (const col of ['A', 'B', 'G', 'H', 'I', 'J']) {
        let v = rw[col]; if (v === undefined) continue;
        if (col === 'I' && v == null) v = '';
        x = setCell(x, col + rw.r, v);
      }
    }
    s.set(x); filled.push(t.sheet);
  }
  const fNames = ['Start Here'].concat(filled, ['Index']);
  refreshFormulas(B, fNames); refreshFormulas(B, fNames);  /* twice: a formula that points at another formula (A60 = G11) */
  /* recalc on open; drop calcChain (cells that lost their formula would make Excel "repair" the file) */
  const out = [];
  for (const f of B.files) {
    if (f.name === 'xl/calcChain.xml') continue;
    let data = f.data;
    if (B.xml[f.name] != null) data = Buffer.from(B.xml[f.name], 'utf8');
    else if (f.name === 'xl/workbook.xml') {
      let w = data.toString('utf8');
      w = /<calcPr\b/.test(w) ? w.replace(/<calcPr\b([^>]*?)\s*(\/?)>/, (a, at, sl) => '<calcPr' + at.replace(/\sfullCalcOnLoad="[^"]*"/, '') + ' fullCalcOnLoad="1"' + (sl ? '/' : '') + '>') : w.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
      data = Buffer.from(w, 'utf8');
    } else if (f.name === 'xl/_rels/workbook.xml.rels') data = Buffer.from(data.toString('utf8').replace(/<Relationship\b[^>]*calcChain[^>]*\/>/g, ''), 'utf8');
    else if (f.name === '[Content_Types].xml') data = Buffer.from(data.toString('utf8').replace(/<Override\b[^>]*calcChain[^>]*\/>/g, ''), 'utf8');
    out.push({ name: f.name, data });
  }
  return zip(out);
}

function poCells(buf, sheet, refs) {
  const B = openBook(buf), s = B.sheetXml(sheet).get(), o = {};
  for (const r of refs) o[r] = readCell(s, r, B.sst);
  return o;
}
function poSheetNames(buf) { return openBook(buf).order; }

/* one PO tab as a PDF, through LibreOffice. The copy it prints holds only that tab, with the formulas replaced by their values
   (LibreOffice prints hidden tabs too, so hiding the others is not enough). null when soffice is not installed. */
function poOneTab(buf, sheet) {
  const files = unzip(buf), get = n => files.find(f => f.name === n);
  let w = get('xl/workbook.xml').data.toString('utf8'), rels = get('xl/_rels/workbook.xml.rels').data.toString('utf8'), ct = get('[Content_Types].xml').data.toString('utf8');
  const relT = {}; for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) relT[(/Id="([^"]+)"/.exec(m[0]) || [])[1]] = (/Target="([^"]+)"/.exec(m[0]) || [])[1];
  const sh = [...w.matchAll(/<sheet\b[^>]*\/>/g)].map(m => ({ x: m[0], name: unesc((/name="([^"]*)"/.exec(m[0]) || [])[1]), rid: (/r:id="([^"]+)"/.exec(m[0]) || [])[1] }));
  const idx = sh.findIndex(q => q.name === sheet); if (idx < 0) throw new Error('no tab ' + sheet);
  const drop = new Set(sh.filter((q, i) => i !== idx).map(q => 'xl/' + relT[q.rid].replace(/^\/?xl\//, '')));
  const dropRid = new Set(sh.filter((q, i) => i !== idx).map(q => q.rid));
  w = w.replace(/<sheets>[\s\S]*?<\/sheets>/, '<sheets>' + sh[idx].x.replace(/\sstate="\w+"/, '') + '</sheets>')
    .replace(/<definedName\b[^>]*>[\s\S]*?<\/definedName>/g, m => { const l = /localSheetId="(\d+)"/.exec(m); return l && +l[1] === idx ? m.replace(/localSheetId="\d+"/, 'localSheetId="0"') : ''; })
    .replace(/<definedNames>\s*<\/definedNames>/, '').replace(/activeTab="\d+"/, 'activeTab="0"').replace(/firstSheet="\d+"/, 'firstSheet="0"');
  rels = rels.replace(/<Relationship\b[^>]*\/>/g, m => dropRid.has((/Id="([^"]+)"/.exec(m) || [])[1]) ? '' : m);
  ct = ct.replace(/<Override\b[^>]*\/>/g, m => drop.has(((/PartName="\/?([^"]+)"/.exec(m) || [])[1])) ? '' : m);
  const keep = 'xl/' + relT[sh[idx].rid].replace(/^\/?xl\//, '');
  return zip(files.filter(f => !drop.has(f.name) && !drop.has(f.name.replace(/_rels\/(sheet\d+\.xml)\.rels$/, '$1'))).map(f => {
    if (f.name === 'xl/workbook.xml') return { name: f.name, data: Buffer.from(w, 'utf8') };
    if (f.name === 'xl/_rels/workbook.xml.rels') return { name: f.name, data: Buffer.from(rels, 'utf8') };
    if (f.name === '[Content_Types].xml') return { name: f.name, data: Buffer.from(ct, 'utf8') };
    if (f.name === keep) return { name: f.name, data: Buffer.from(f.data.toString('utf8').replace(/<f\b[^>]*\/>|<f\b[^>]*>[\s\S]*?<\/f>/g, '').replace(/tabSelected="(false|0)"/, 'tabSelected="true"'), 'utf8') };
    return f;
  }));
}
function poPdf(xlsxPath, sheet, outDir) {
  const cp = require('child_process'), os = require('os');
  const bin = ['soffice', 'libreoffice'].find(b => { try { cp.execFileSync('which', [b], { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!bin) return null;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'po-pdf-')), base = path.basename(xlsxPath).replace(/\.xlsx$/i, '') + ' PO ' + sheet;
  const one = path.join(tmp, base + '.xlsx');
  fs.writeFileSync(one, poOneTab(fs.readFileSync(xlsxPath), sheet));
  try { cp.execFileSync(bin, ['--headless', '-env:UserInstallation=file://' + path.join(tmp, 'lo'), '--convert-to', 'pdf', '--outdir', outDir, one], { stdio: 'ignore', timeout: 180000 }); }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const pdf = path.join(outDir, base + '.pdf');
  return fs.existsSync(pdf) ? pdf : null;
}

function templatePath(arg) {
  const p = String(arg || process.env.PO_TEMPLATE || '').trim();
  const where = 'The PO template is not in this repo. Use the real one from SharePoint (X START UP FOLDER/MATERIAL/ALPHA DRYWALL PO\'s 001-100 TEMPLATE.xls, also in the office\'s synced folder), saved as .xlsx.';
  if (!p) throw new Error('No PO template given: pass --template <path to the PO template .xlsx> or set PO_TEMPLATE. ' + where);
  if (/\.xls$/i.test(p)) throw new Error('The PO template must be .xlsx, not .xls: open ' + path.basename(p) + ' and save it as .xlsx (or: soffice --headless --convert-to xlsx "' + p + '"). ' + where);
  if (!fs.existsSync(p)) throw new Error('PO template not found: ' + p + '. ' + where);
  return p;
}
module.exports = { poXlsx, poCells, poSheetNames, poPdf, poOneTab, unzip, zip, crc32, isoSerial, templatePath };

if (require.main === module) {
  const a = process.argv.slice(2), pi = a.indexOf('--pdf'), pdfDir = pi >= 0 ? a.splice(pi, 2)[1] : null, ti = a.indexOf('--template'), tArg = ti >= 0 ? a.splice(ti, 2)[1] : null;
  if (a.length < 2) { console.error('usage: node lib/po-xlsx.js --template <PO template .xlsx> <order.json (moToPoTabs output)> <out.xlsx> [--pdf <dir>]   (or PO_TEMPLATE=<path>)'); process.exit(2); }
  let tpl; try { tpl = templatePath(tArg); } catch (e) { console.error(e.message); process.exit(2); }
  const po = JSON.parse(fs.readFileSync(a[0], 'utf8')), out = poXlsx(fs.readFileSync(tpl), po);
  fs.writeFileSync(a[1], out); console.log('wrote ' + a[1] + ' (' + po.tabs.map(t => t.po_no).join(', ') + ')');
  if (pdfDir) { fs.mkdirSync(pdfDir, { recursive: true }); for (const t of po.tabs) { const p = poPdf(a[1], t.sheet, pdfDir); console.log(p ? 'wrote ' + p : 'PDF skipped: LibreOffice (soffice) is not installed'); if (!p) break; } }
}

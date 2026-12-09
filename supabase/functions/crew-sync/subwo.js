/* supabase/functions/crew-sync/subwo.js: sub work orders (lien releases) from app time cards (crew-sync actions sub_wo_info / sub_wo_write, office only).
   Each sub has one workbook a year in SharePoint: SUBCONTRACTORS/<Sub>/<Sub>  WO- <YYYY>.xlsx, one tab per pay period named by its end date (M.D.YY).
   A new tab is an exact copy of the last tab (logo and signature pictures kept), made in the file's XML (never load/save with a spreadsheet library:
   it drops the WMF/EMF pictures). The cells are then filled through Excel (Graph), so Excel does the math:
     B9 sign date, E10 Weekending, rows 13-19: B job name, D job #, E code, F hours/days, G price, H =F*G. F20/H20/H22 sums and K22/C35 stay as they are.
   Running it again for the same period fills the same tab again (never a second tab).
   Save as new tab (Ken, Dec 9): body.tab + body.new_tab = a tab with its own name (e.g. "12.8.26 Dalling") when the office already made the period's tab by hand;
   it is never written over (an existing name is refused).
   Loading
     Deno (crew-sync/index.ts: import './subwo.js')  -> globalThis.SubWo
     Node / tests (require)                           -> module.exports */
(function () {
  const ROOT = 'SUBCONTRACTORS', FIRST = 13, ROWS = 7;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const txt = (files, p) => (files[p] == null ? null : typeof files[p] === 'string' ? files[p] : dec.decode(files[p]));
  const put = (files, p, s) => { files[p] = enc.encode(s); };
  const xesc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[$,\s]/g, '')); return isFinite(n) ? n : 0; };

  /** pay period end (YYYY-MM-DD) -> tab name M.D.YY */
  /** a tab name the office typed: Excel's rules (no [ ] : * ? / \\, max 31, not blank) -> cleaned name or '' */
  function cleanTab(n) { return String(n == null ? '' : n).replace(/[\[\]:*?\/\\]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g, '').slice(0, 31).trim(); }
  function tabName(iso) { const [y, m, d] = String(iso).split('-'); return `${+m}.${+d}.${y.slice(2)}`; }
  /** YYYY-MM-DD -> Excel date serial */
  function serial(iso) { return Math.round((Date.parse(iso + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 864e5); }
  /** sub name -> compare key (case, punctuation, LLC/Inc ignored) */
  function subKey(n) { return String(n || '').toLowerCase().replace(/\b(llc|inc|co|corp|company|the)\b\.?/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  /** the sub's folder among SUBCONTRACTORS' children */
  function pickFolder(children, sub) {
    const k = subKey(sub); if (!k) return null;
    const fs = (children || []).filter((f) => f && f.folder);
    return fs.find((f) => subKey(f.name) === k) || fs.find((f) => subKey(f.name).startsWith(k) || k.startsWith(subKey(f.name))) || null;
  }
  /** the yearly workbooks in the sub's folder: { cur: this year's, prev: the newest older one } */
  function pickBook(children, year) {
    const books = (children || []).filter((f) => f && f.file && !/^~\$/.test(f.name)).map((f) => ({ f, y: +((String(f.name).match(/WO-?\s*(\d{4})\.xlsx$/i) || [])[1] || 0) })).filter((x) => x.y);
    const cur = books.filter((x) => x.y === year).sort((a, b) => (a.f.lastModifiedDateTime < b.f.lastModifiedDateTime ? 1 : -1))[0];
    const prev = books.filter((x) => x.y < year).sort((a, b) => b.y - a.y || (a.f.lastModifiedDateTime < b.f.lastModifiedDateTime ? 1 : -1))[0];
    return { cur: cur ? cur.f : null, prev: prev ? prev.f : null };
  }
  /** name of the new yearly workbook, from last year's ("Alvarez Construction  WO- 2026.xlsx" -> "... WO- 2027.xlsx") */
  function bookName(prevName, sub, year) {
    if (prevName && /\d{4}(\.xlsx)$/i.test(prevName)) return prevName.replace(/\d{4}(\.xlsx)$/i, year + '$1');
    return `${String(sub).trim()}  WO- ${year}.xlsx`;
  }
  /** read one tab's rows 13-19 from its A1:K22 formulas grid */
  function readTab(grid) {
    const out = [];
    for (let r = FIRST; r < FIRST + ROWS; r++) {
      const row = (grid && grid[r - 1]) || [];
      const name = String(row[1] == null ? '' : row[1]).trim(), job = String(row[3] == null ? '' : row[3]).trim(), code = String(row[4] == null ? '' : row[4]).trim();
      const qty = row[5], price = row[6], h = String(row[7] == null ? '' : row[7]);
      if (!name && !job && !code && (qty === '' || qty == null)) continue;
      out.push({ row: r, name, job, code: (code.match(/^\d{3}/) || [code])[0], qty: num(qty), price: price === '' || price == null ? null : num(price), h });
    }
    return out;
  }
  /** a total cell that isn't hours x price (older tabs had =F*E, hours x job code) */
  function badFormula(l) { return l.qty > 0 && !new RegExp('^=\\s*\\$?F\\$?' + l.row + '\\s*\\*\\s*\\$?G\\$?' + l.row + '\\s*$', 'i').test(l.h) && !new RegExp('^=\\s*\\$?G\\$?' + l.row + '\\s*\\*\\s*\\$?F\\$?' + l.row + '\\s*$', 'i').test(l.h); }
  /** prices and names from recent tabs (newest first): byJob["321|112"], byCode["112"] (newest price on any job), perd["321"] = per diem line name */
  function priceBook(tabs) {
    const byJob = {}, byCode = {}, names = {}, perd = {}, bad = [];
    for (const t of tabs) for (const l of t.lines) {
      if (badFormula(l)) bad.push(t.name + ' row ' + l.row);
      if (!l.job) continue;
      const isPerd = /\(\s*perd/i.test(l.name) || l.code === '124';
      const k = l.job + '|' + (isPerd ? 'PERD' : l.code);
      if (l.price != null && l.price > 0 && !byJob[k]) byJob[k] = { price: l.price, tab: t.name };
      if (l.price != null && l.price > 0 && !byCode[isPerd ? 'PERD' : l.code]) byCode[isPerd ? 'PERD' : l.code] = { price: l.price, tab: t.name };
      if (isPerd) { if (!perd[l.job]) perd[l.job] = l.name; } else if (!names[l.job]) names[l.job] = l.name;
    }
    return { byJob, byCode, names, perd, bad };
  }
  /** the 7 rows (B..H) to write; lines = [{name, job, code, qty, price}] */
  function grid(lines) {
    const rows = [];
    for (let i = 0; i < ROWS; i++) {
      const l = lines[i], r = FIRST + i;
      rows.push(l ? [String(l.name || ''), '', l.job === '' || l.job == null ? '' : isNaN(+l.job) ? String(l.job) : +l.job, l.code === '' || l.code == null ? '' : isNaN(+l.code) ? String(l.code) : +l.code, num(l.qty), num(l.price), `=F${r}*G${r}`]
        : ['', '', '', '', '', '', `=F${r}*G${r}`]);
    }
    return rows;
  }
  /** check the lines from the app before anything is written */
  function cleanLines(lines) {
    const out = (Array.isArray(lines) ? lines : []).map((l) => ({ name: String((l && l.name) || '').trim().slice(0, 60), job: String((l && l.job) || '').trim().slice(0, 12), code: String((l && l.code) || '').trim().slice(0, 12), qty: Math.round(num(l && l.qty) * 100) / 100, price: Math.round(num(l && l.price) * 100) / 100 })).filter((l) => l.qty > 0);
    if (!out.length) throw new Error('No hours to put on the work order.');
    if (out.length > ROWS) throw new Error(`The work order has room for ${ROWS} lines; this one has ${out.length}. Combine some lines first.`);
    const miss = out.filter((l) => !(l.price > 0)); if (miss.length) throw new Error('Missing a price on: ' + miss.map((l) => `${l.name || l.job} ${l.code}`).join(', '));
    return out;
  }

  // ---------- the workbook's XML ----------
  const sheetsOf = (wb) => [...wb.matchAll(/<sheet\b[^>]*\/>/g)].map((m) => ({ tag: m[0], name: (m[0].match(/\bname="([^"]*)"/) || [])[1], id: +((m[0].match(/\bsheetId="(\d+)"/) || [])[1] || 0), rid: (m[0].match(/\br:id="([^"]*)"/) || [])[1] }));
  const unx = (s) => String(s).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const relsOf = (x) => [...String(x || '').matchAll(/<Relationship\b[^>]*\/>/g)].map((m) => ({ tag: m[0], id: (m[0].match(/\bId="([^"]*)"/) || [])[1], type: (m[0].match(/\bType="([^"]*)"/) || [])[1] || '', target: (m[0].match(/\bTarget="([^"]*)"/) || [])[1] || '', ext: /TargetMode="External"/.test(m[0]) }));
  /** relative Target -> package path */
  function resolve(base, target) {
    if (target.startsWith('/')) return target.slice(1);
    const parts = base.split('/'); parts.pop();
    for (const seg of target.split('/')) { if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg); }
    return parts.join('/');
  }
  const relsPath = (p) => { const i = p.lastIndexOf('/'); return p.slice(0, i) + '/_rels/' + p.slice(i + 1) + '.rels'; };
  const nextNum = (files, re) => Object.keys(files).reduce((a, k) => { const m = k.match(re); return m ? Math.max(a, +m[1]) : a; }, 0) + 1;
  function guid() { const h = '0123456789ABCDEF'; let s = ''; for (let i = 0; i < 32; i++) s += h[Math.floor(Math.random() * 16)]; return `{${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}}`; }
  function sheetPath(files, name) {
    const wb = txt(files, 'xl/workbook.xml'); const sh = sheetsOf(wb).find((s) => unx(s.name) === name);
    if (!sh) throw new Error('No tab named ' + name);
    const rel = relsOf(txt(files, 'xl/_rels/workbook.xml.rels')).find((r) => r.id === sh.rid);
    if (!rel) throw new Error('Tab ' + name + ' has no sheet file');
    return resolve('xl/workbook.xml', rel.target);
  }
  function addOverride(ct, part, type) { return ct.includes(`PartName="/${part}"`) ? ct : ct.replace('</Types>', `<Override PartName="/${part}" ContentType="${type}"/></Types>`); }
  const WS_T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml', DR_T = 'application/vnd.openxmlformats-officedocument.drawing+xml';

  /** copy tab `from` to a new last tab `to` (files = { path: Uint8Array|string } of the unzipped .xlsx; changed in place) */
  function addTab(files, from, to) {
    let wb = txt(files, 'xl/workbook.xml'), wbr = txt(files, 'xl/_rels/workbook.xml.rels'), ct = txt(files, '[Content_Types].xml');
    const list = sheetsOf(wb);
    if (list.some((s) => unx(s.name) === to)) throw new Error('Tab ' + to + ' is already there');
    const src = sheetPath(files, from);
    const n = nextNum(files, /^xl\/worksheets\/sheet(\d+)\.xml$/), dst = `xl/worksheets/sheet${n}.xml`;
    let x = txt(files, src);
    // the copy is the selected tab; no other tab stays selected
    for (const k of Object.keys(files)) if (/^xl\/worksheets\/sheet\d+\.xml$/.test(k)) { const s = txt(files, k); if (/tabSelected="1"/.test(s)) put(files, k, s.replace(/\s*tabSelected="1"/g, '')); }
    x = x.replace(/\s*tabSelected="1"/g, '').replace(/<sheetView\b/, '<sheetView tabSelected="1"');
    x = x.replace(/xr:uid="\{[0-9A-Fa-f-]+\}"/, `xr:uid="${guid()}"`);
    // comments and their VML belong to the old tab only
    x = x.replace(/<legacyDrawing\b[^>]*\/>/g, '');
    const srcRels = txt(files, relsPath(src));
    if (srcRels != null) {
      const keep = [];
      for (const r of relsOf(srcRels)) {
        const t = r.type.split('/').pop();
        if (t === 'vmlDrawing' || t === 'comments' || /threadedComment/i.test(t)) continue;
        if (t === 'table' || t === 'pivotTable') throw new Error('The last tab has a table; make the new tab in Excel this time.');
        if (r.ext) { keep.push(r.tag); continue; }
        const part = resolve(src, r.target);
        if (t === 'drawing') {
          const dn = nextNum(files, /^xl\/drawings\/drawing(\d+)\.xml$/), dp = `xl/drawings/drawing${dn}.xml`;
          files[dp] = files[part]; const dr = relsPath(part); if (files[dr] != null) files[relsPath(dp)] = files[dr];
          ct = addOverride(ct, dp, DR_T); keep.push(r.tag.replace(/Target="[^"]*"/, `Target="../drawings/drawing${dn}.xml"`));
        } else if (t === 'printerSettings') {
          const pn = nextNum(files, /^xl\/printerSettings\/printerSettings(\d+)\.bin$/), pp = `xl/printerSettings/printerSettings${pn}.bin`;
          files[pp] = files[part]; keep.push(r.tag.replace(/Target="[^"]*"/, `Target="../printerSettings/printerSettings${pn}.bin"`));
        } else keep.push(r.tag);
      }
      const ids = new Set(relsOf(keep.join('')).map((r) => r.id));
      // drop any element still pointing at a relationship that was left out
      x = x.replace(/<(\w+)\b[^>]*\br:id="([^"]*)"[^>]*\/>/g, (m, el, id) => (ids.has(id) || el === 'sheet' ? m : ''));
      put(files, relsPath(dst), '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + keep.join('') + '</Relationships>');
    }
    put(files, dst, x);
    ct = addOverride(ct, dst, WS_T);
    // workbook: new sheet entry last, active, recalculated on open
    const rid = 'rId' + (relsOf(wbr).reduce((a, r) => Math.max(a, +((r.id || '').replace(/\D/g, '') || 0)), 0) + 1);
    const sid = list.reduce((a, s) => Math.max(a, s.id), 0) + 1;
    wb = wb.replace('</sheets>', `<sheet name="${xesc(to)}" sheetId="${sid}" r:id="${rid}"/></sheets>`);
    wb = wb.replace(/(<workbookView\b[^>]*?)\s*activeTab="\d+"/, '$1').replace(/<workbookView\b/, `<workbookView activeTab="${list.length}"`);
    if (/<calcPr\b/.test(wb)) wb = /<calcPr\b[^>]*fullCalcOnLoad=/.test(wb) ? wb.replace(/(<calcPr\b[^>]*fullCalcOnLoad=")[^"]*"/, '$11"') : wb.replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"');
    else wb = wb.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
    wbr = wbr.replace('</Relationships>', `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/></Relationships>`);
    put(files, 'xl/workbook.xml', wb); put(files, 'xl/_rels/workbook.xml.rels', wbr); put(files, '[Content_Types].xml', ct);
    appTitles(files, (t) => { t.push(to); return t; }, list.length);
    return { path: dst, sheetId: sid };
  }
  /** docProps/app.xml: change the worksheet titles (first `count` titles are the worksheets) */
  function appTitles(files, fn, count) {
    let a = txt(files, 'docProps/app.xml'); if (a == null) return;
    const m = a.match(/<TitlesOfParts>\s*<vt:vector size="(\d+)" baseType="lpstr">([\s\S]*?)<\/vt:vector>\s*<\/TitlesOfParts>/); if (!m) return;
    const all = [...m[2].matchAll(/<vt:lpstr>([\s\S]*?)<\/vt:lpstr>/g)].map((x) => x[1]);
    const ws = fn(all.slice(0, count).map(unx)).map(xesc), rest = all.slice(count);
    const next = ws.concat(rest);
    a = a.replace(m[0], `<TitlesOfParts><vt:vector size="${next.length}" baseType="lpstr">${next.map((t) => `<vt:lpstr>${t}</vt:lpstr>`).join('')}</vt:vector></TitlesOfParts>`);
    a = a.replace(/(<vt:lpstr>Worksheets<\/vt:lpstr><\/vt:variant>\s*<vt:variant>\s*<vt:i4>)\d+(<\/vt:i4>)/, `$1${ws.length}$2`);
    put(files, 'docProps/app.xml', a);
  }
  /** new yearly workbook: keep only tab `name` (last year's last tab) */
  function keepOnly(files, name) {
    let wb = txt(files, 'xl/workbook.xml'), wbr = txt(files, 'xl/_rels/workbook.xml.rels'), ct = txt(files, '[Content_Types].xml');
    const list = sheetsOf(wb), keep = list.find((s) => unx(s.name) === name); if (!keep) throw new Error('No tab named ' + name);
    const rels = relsOf(wbr);
    for (const s of list) {
      if (s === keep) continue;
      const r = rels.find((x) => x.id === s.rid); if (!r) continue;
      const p = resolve('xl/workbook.xml', r.target), rp = relsPath(p);
      for (const sr of relsOf(txt(files, rp))) {
        const t = sr.type.split('/').pop(); if (sr.ext) continue;
        const part = resolve(p, sr.target);
        if (t === 'drawing' || t === 'printerSettings') { delete files[part]; delete files[relsPath(part)]; ct = ct.replace(new RegExp(`<Override PartName="/${part.replace(/[.]/g, '\\.')}"[^>]*/>`), ''); }
      }
      delete files[p]; delete files[rp];
      ct = ct.replace(new RegExp(`<Override PartName="/${p.replace(/[.]/g, '\\.')}"[^>]*/>`), '');
      wb = wb.replace(s.tag, ''); wbr = wbr.replace(r.tag, '');
    }
    // calcChain points at tabs by position, and names may point at removed tabs: Excel rebuilds both
    const cc = relsOf(wbr).find((r) => /calcChain$/.test(r.type));
    if (cc) { delete files[resolve('xl/workbook.xml', cc.target)]; wbr = wbr.replace(cc.tag, ''); ct = ct.replace(/<Override PartName="\/xl\/calcChain\.xml"[^>]*\/>/, ''); }
    wb = wb.replace(/<definedNames>[\s\S]*?<\/definedNames>/, '');
    wb = wb.replace(/\s*(activeTab|firstSheet)="\d+"/g, '');
    put(files, 'xl/workbook.xml', wb); put(files, 'xl/_rels/workbook.xml.rels', wbr); put(files, '[Content_Types].xml', ct);
    appTitles(files, () => [name], list.length);
  }
  function tabNames(files) { return sheetsOf(txt(files, 'xl/workbook.xml')).map((s) => unx(s.name)); }

  // ---------- Graph (SharePoint) ----------
  async function locate(g, sub, end, test) {
    const year = +String(end).slice(0, 4);
    // office test run: a copy of the sub's workbook in another folder (body.test_folder), never the real one
    if (test) { const tp = String(test).replace(/^\/+|\/+$/g, ''); const b = pickBook(await g.children(tp), year); if (!b.cur && !b.prev) throw new Error('No WO workbook in ' + tp); return { path: tp, year, cur: b.cur, prev: b.prev }; }
    const top = await g.children(ROOT);
    const folder = pickFolder(top, sub);
    if (!folder) throw new Error(`No folder for ${sub} in ${ROOT}. Make the folder (or fix the name on Crew list & rates), then try again.`);
    const path = ROOT + '/' + folder.name;
    const { cur, prev } = pickBook(await g.children(path), year);
    if (!cur && !prev) throw new Error(`No work order workbook (… WO- ${year}.xlsx) in ${path}.`);
    return { path, year, cur, prev };
  }
  const isTab = (n) => /^\s*\d{1,2}\.\d{1,2}\.\d{2,4}/.test(n);
  /** what the preview needs: file, last tab, prices, whether this period's tab is already there */
  async function info(g, body) {
    const sub = String(body.sub || '').trim(), end = String(body.end || '');
    if (!sub || !/^\d{4}-\d{2}-\d{2}$/.test(end)) throw new Error('sub and end (YYYY-MM-DD) required');
    const L = await locate(g, sub, end, body.test_folder), book = L.cur || L.prev, tab = tabName(end);
    const sheets = await g.retry(() => g.sheets(book.id));
    const recent = sheets.filter(isTab).slice(-6).reverse();
    const tabs = [];
    for (const n of recent) tabs.push({ name: n, lines: readTab(await g.formulas(book.id, n, 'A1:K22')) });
    const p = priceBook(tabs);
    return { folder: L.path, file: book.name, newBook: !L.cur, newBookName: L.cur ? null : bookName(L.prev.name, sub, L.year), tab, exists: !!L.cur && sheets.includes(tab), lastTab: recent[0] || null,
      prices: p.byJob, codePrices: p.byCode, names: p.names, perd: p.perd, badTabs: p.bad, last: tabs.find((t) => t.name !== tab) || null,
      tabs: L.cur ? sheets : [] };
  }
  /** write the tab: copy the last tab when it isn't there yet, then fill it through Excel */
  async function write(g, zip, body, encPath) {
    const sub = String(body.sub || '').trim(), end = String(body.end || '');
    if (!sub || !/^\d{4}-\d{2}-\d{2}$/.test(end)) throw new Error('sub and end (YYYY-MM-DD) required');
    const own = body.tab != null && body.tab !== '', tab = own ? cleanTab(body.tab) : tabName(end);
    if (own && !tab) throw new Error('Type a name for the new tab.');
    const lines = cleanLines(body.lines), dr = await g.drive();
    const L = await locate(g, sub, end, body.test_folder);
    let book = L.cur, made = '';
    const sheets = book ? await g.retry(() => g.sheets(book.id)) : [];
    if (own && body.new_tab && sheets.some((n) => n.toLowerCase() === tab.toLowerCase())) throw new Error(`Tab ${tab} is already in ${book.name}. Pick another name.`);
    if (!book || !sheets.includes(tab)) {
      const srcBook = book || L.prev;
      const meta = await g.req('GET', `/drives/${dr}/items/${srcBook.id}?$select=id,name,eTag`);
      const files = zip.unzip(await g.download(srcBook.id));
      const names = tabNames(files), last = names.filter(isTab).pop() || names[names.length - 1];
      if (!book) keepOnly(files, last);
      addTab(files, last, tab);
      const bytes = zip.zip(files), type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      if (book) {
        try { book = await g.req('PUT', `/drives/${dr}/items/${book.id}/content`, bytes, { 'Content-Type': type, 'If-Match': meta.eTag }); }
        catch (e) { const m = String(e.message || e); if (/-> (412|409)/.test(m)) throw new Error(`${book.name} changed while this ran. Try again.`); if (/-> 423/.test(m)) throw new Error(`${book.name} is open and locked. Close it in Excel, then try again.`); throw e; }
      } else {
        const name = bookName(L.prev.name, sub, L.year);
        book = await g.req('PUT', `/drives/${dr}/root:/${encPath(L.path + '/' + name)}:/content?@microsoft.graph.conflictBehavior=fail`, bytes, { 'Content-Type': type });
        made = name;
      }
    }
    const d = serial(end), rows = grid(lines);
    await g.setFormulas(book.id, tab, 'B9:B9', [[d]]);
    await g.setFormulas(book.id, tab, 'E10:E10', [[d]]);
    await g.setFormulas(book.id, tab, `B${FIRST}:B${FIRST + ROWS - 1}`, rows.map((r) => [r[0]]));
    await g.setFormulas(book.id, tab, `D${FIRST}:H${FIRST + ROWS - 1}`, rows.map((r) => r.slice(2)));
    // read it back; right after a new upload Excel can answer with the old copy for a few seconds, so look again before calling it wrong
    const total = lines.reduce((a, l) => a + l.qty * l.price, 0);
    const good = (b) => b.length === lines.length && !b.some(badFormula) && b.every((x, i) => x.qty === lines[i].qty && x.price === lines[i].price);
    let back = [];
    for (let i = 0; i < 6; i++) { back = readTab(await g.formulas(book.id, tab, 'A1:K22')); if (good(back)) break; if (i < 5) await new Promise((r) => setTimeout(r, (body.wait_ms ?? 2000))); }
    if (!good(back)) throw new Error('The tab did not fill the way it should. Check ' + tab + ' in Excel.');
    const meta = await g.req('GET', `/drives/${dr}/items/${book.id}?$select=webUrl,name`);
    return { ok: true, file: L.path + '/' + meta.name, webUrl: meta.webUrl, tab, total: Math.round(total * 100) / 100, newBook: made || null, lines: lines.length };
  }

  const api = { tabName, cleanTab, serial, subKey, pickFolder, pickBook, bookName, readTab, badFormula, priceBook, grid, cleanLines, addTab, keepOnly, tabNames, sheetPath, info, write, ROWS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else globalThis.SubWo = api;
})();

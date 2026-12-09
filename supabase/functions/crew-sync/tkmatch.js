/* supabase/functions/crew-sync/tkmatch.js: plan "Send to bid sheet" (crew-sync action 'takeoff') against the BID SHEET's TAKEOFF tab.
   For each takeoff row (one per item, from the app's tkRows) it finds the sheet row to update, in this order:
     1. a pick the user made in the preview ({row, code}: refused if column A at that row no longer has that code)
     2. the row it used last time (prev map) when column A still has the same code
     3. the same code in column A, or "APP CODE: <code>" in the description (bid sheets Claude built say that), anywhere on the tab
     4. a close code: same first word (wall type / CLG), and every other word of the app code is in the sheet code
        ("(5)RC" = "RC-1(5)", the app's FRx rate is ignored) -> preselected, shown for a check
     5. a loose code (same first word and at least one more word in common) -> "unsure", left out unless the user picks it
     6. nothing -> a new row in the item's section (the first empty row there), like before
   Several takeoff rows may go into one sheet row (a wall and its door-opening item share a code); their quantities add up.
   When two sheet rows fit equally, the one whose quantity equals the item's today wins (it was clearly typed from it); else unsure.
   Rows the app did not write: only column C (qty) is written, never the code, description, units, prices or formulas.
   A qty that is a formula is never overwritten. Rows the app wrote itself (own) get A:D like before and are cleared when the item goes away.
   Loading
     Deno (crew-sync/index.ts: import './tkmatch.js') -> globalThis.TkMatch
     Node / tests (require)                           -> module.exports */
(function () {
  const LABELS = ['INTERIOR', 'EXTERIOR', 'CEILINGS', 'HMDFS'];
  const str = (v) => String(v == null ? '' : v).trim();
  const norm = (s) => str(s).toUpperCase().replace(/\s+/g, ' ');
  /** one code word, written the same way however it was typed: (5)RC / RC-1(5) / RC(5) -> RC5; plain RC stays RC */
  function tok(t) {
    let m = t.match(/^\((\d+)\)RC$/) || t.match(/^RC-?1?\((\d+)\)$/) || t.match(/^RC(\d+)$/);
    if (m) return 'RC' + m[1];
    return t;
  }
  const words = (s) => norm(s).split(' ').filter(Boolean).map(tok);
  const isRate = (t) => /^FR\d/.test(t); // framing rate: the sheet's own pricing number, often written differently
  /** 'exact' | 'close' | 'loose' | '' : how an app code fits a sheet row (code in column A, description in B) */
  function fit(app, code, desc) {
    const a = norm(app), c = norm(code);
    if (!a || !c) return '';
    if (a === c) return 'exact';
    const m = str(desc).match(/APP CODE:\s*([^\]|]+)/i);
    if (m && norm(m[1]) === a) return 'exact';
    const A = words(a), C = words(c);
    if (A[0] !== C[0]) return '';
    const set = new Set(C), rcAny = C.some((t) => /^RC\d*$/.test(t));
    const has = (t) => set.has(t) || (t === 'RC' && rcAny);
    const rest = A.slice(1).filter((t) => !isRate(t));
    if (rest.length && rest.every(has)) return 'close';
    if (!rest.length && C.length === 1) return 'close';
    // loose: shares a word, and every board / liner count of the app code (GYP13, MR1, BD13, LINER12...) is on the sheet row too
    return rest.some(has) && rest.filter((t) => /^(GYP|MR|BD|LINER|SB|TB|SL)\d/.test(t)).every(has) ? 'loose' : '';
  }
  /** where a row of this item goes when it is new */
  function homeSec(r) {
    if (r.sec === 'ALTERNATES') return 'ALTERNATES';
    return r.unit === 'EA' ? 'HMDFS' : r.sec === 'CEILINGS' || r.unit === 'SF' ? 'CEILINGS' : r.sec;
  }
  /** Plan the writes. values/formulas = the TAKEOFF tab's used range from sheet row `top`. rows = [{id,sec,code,desc,qty,unit}].
      prev = {[id]: {row, code, sec, own?}} from the last send (entries without own were all written by the app).
      picks = {[id]: {row, code} | 'new' | 'skip'} from the preview. */
  function plan(values, formulas, top, rows, prev, picks) {
    prev = prev || {}; picks = picks || {};
    const R = values.length, warnings = [];
    const A = (i) => str((values[i] || [])[0]);
    const F = (i) => str((formulas[i] || [])[2]);
    const blank = (i) => [0, 1, 2, 3].every((c) => str((values[i] || [])[c]) === '') && !/^=/.test(F(i));
    const label = (i) => { const a = A(i).toUpperCase(); return LABELS.includes(a) ? a : a.startsWith('ALTERNATES') ? 'ALTERNATES' : ''; };
    const subtotal = (i) => !A(i) && /^=\s*(SUBTOTAL|SUM)\(/i.test(F(i));
    if (str((values[0] || [])[0]).toLowerCase() !== 'name' || str((values[0] || [])[2]).toLowerCase() !== 'qty') throw new Error('TAKEOFF tab row 1 should start Name / Description / Qty / Units');
    const secs = {}, secOf = {};
    for (let i = 0; i < R; i++) {
      const L = label(i); if (!L || secs[L]) continue;
      const list = [];
      for (let j = i + 1; j < R && !label(j) && !subtotal(j); j++) { list.push(j); secOf[j] = L; }
      secs[L] = list;
    }
    if (!secs.INTERIOR) throw new Error('No INTERIOR section label in column A of the TAKEOFF tab');
    // sheet rows that can be matched: in a section, with a code
    const cand = Object.keys(secOf).map(Number).filter((i) => A(i));
    const info = (i) => ({ row: i + top, code: A(i), desc: str((values[i] || [])[1]).slice(0, 120), qty: (values[i] || [])[2], unit: str((values[i] || [])[3]), sec: secOf[i], formula: /^=/.test(F(i)) });
    // rows the app wrote itself (still holding the code it wrote)
    const own = new Set();
    for (const p of Object.values(prev)) { const i = p.row - top; if (p.own !== false && i >= 0 && i < R && A(i) === str(p.code)) own.add(i); }
    const out = [], rowsUsed = {};
    const want = new Set(rows.map((r) => r.id));
    const idx = (row) => row - top;
    for (const r of rows) {
      const alt = homeSec(r) === 'ALTERNATES';
      const ok = (i) => (secOf[i] === 'ALTERNATES') === alt; // close/loose matches stay on their side of base bid / alternates
      const line = { id: r.id, code: r.code, qty: r.qty, unit: r.unit, sec: homeSec(r), status: '', row: null, cands: [], why: '' };
      const pk = picks[r.id];
      const p = prev[r.id];
      // all sheet rows this code fits, best first
      const ex = [], cl = [], lo = [];
      for (const i of cand) {
        const f = fit(r.code, A(i), (values[i] || [])[1]);
        if (f === 'exact') ex.push(i); else if (f === 'close' && ok(i)) cl.push(i); else if (f === 'loose' && ok(i)) lo.push(i);
      }
      const notOwn = (l) => l.filter((i) => !own.has(i));
      line.cands = [...new Set([...ex, ...cl, ...lo])].slice(0, 8).map((i) => i + top);
      if (pk === 'skip') { line.status = 'skip'; line.why = 'picked'; out.push(line); continue; }
      if (pk === 'new') { line.status = 'new'; line.why = 'picked'; out.push(line); continue; }
      if (pk && typeof pk === 'object') {
        const i = idx(+pk.row);
        if (!(i >= 0 && i < R) || A(i) !== str(pk.code)) throw new Error(`Row ${pk.row} of the TAKEOFF tab changed since the preview. Tap Send to bid sheet again.`);
        line.status = own.has(i) ? 'own' : 'match'; line.row = i + top; line.why = 'picked'; out.push(line); continue;
      }
      if (p) {
        const i = idx(p.row);
        if (i >= 0 && i < R && A(i) === str(p.code)) {
          const isOwn = own.has(i);
          // an app-written row whose code is also on a row the estimator made: probably counted twice
          const twin = isOwn ? notOwn(ex.length ? ex : cl) : [];
          if (!twin.length) { line.status = isOwn ? 'own' : 'match'; line.row = i + top; line.why = 'last time'; out.push(line); continue; }
          line.dup = i + top;
        }
      }
      // fresh match (own rows of other items are not offered)
      const pool = (l) => l.filter((i) => !own.has(i) || (p && idx(p.row) === i));
      const pick1 = (l, how) => {
        if (l.length === 1) return [l[0], how];
        const eq = l.filter((i) => Number((values[i] || [])[2]) === r.qty);
        if (eq.length === 1) return [eq[0], 'close'];
        return null;
      };
      const exP = pool(ex).filter((i) => !line.dup || i !== idx(line.dup)), clP = pool(cl);
      let got = null;
      if (exP.length) got = pick1(exP, 'sure') || ['', 'unsure'];
      else if (clP.length) got = pick1(clP, 'close') || ['', 'unsure'];
      else if (pool(lo).length) got = ['', 'unsure'];
      if (got && got[0] !== '') { line.status = 'match'; line.row = got[0] + top; line.why = got[1]; }
      else if (got) { line.status = 'unsure'; line.why = 'unsure'; }
      else {
        line.status = 'new'; line.why = 'no match';
        // offered in the picker only: rows of the same side sharing 2+ words (a takeoff row the estimator folded into another row)
        const A2 = words(r.code).filter((t) => !isRate(t));
        line.cands = cand.filter((i) => ok(i) && !own.has(i)).map((i) => [i, words(A(i)).filter((t) => A2.includes(t)).length]).filter((x) => x[1] >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5).map((x) => x[0] + top);
      }
      if (line.dup && line.status === 'match') line.why = 'twin';
      if (line.dup && line.status !== 'match') { line.status = 'own'; line.row = line.dup; line.why = 'twin'; warnings.push(`Row ${line.dup} "${r.code}" was added by the app, but the sheet also has this code on row ${line.cands.filter((x) => x !== line.dup).join(', ')}. It may be counted twice: pick the right row in the preview.`); }
      out.push(line);
    }
    // quantities by sheet row
    for (const l of out) if (l.row != null) (rowsUsed[l.row] = rowsUsed[l.row] || []).push(l);
    const writes = [], clears = [], map = {};
    let updated = 0, same = 0, written = 0, skipped = 0;
    // a row an unsure item might belong to is not changed until that item is picked (else a hand-added part of its qty would be lost)
    const held = {};
    for (const l of out) if (l.status === 'unsure') l.cands.forEach((row) => { (held[row] = held[row] || []).push(l); });
    for (const [rowS, ls] of Object.entries(rowsUsed)) {
      const row = +rowS, i = idx(row), sum = ls.reduce((a, l) => a + l.qty, 0);
      const isOwn = ls.some((l) => l.status === 'own') && own.has(i);
      if (isOwn) {
        const l0 = ls[0], r0 = rows.find((x) => x.id === l0.id);
        const vals = [r0.code, r0.desc, sum, r0.unit], cur = values[i] || [];
        ls.forEach((l) => { map[l.id] = { row, code: r0.code, sec: secOf[i], own: true }; });
        if (vals.every((x, c) => str(x) === str(cur[c]))) { same++; continue; }
        writes.push({ row, values: vals, own: true });
        if (Number(cur[2]) === sum) same++; else updated++;
        continue;
      }
      if (/^=/.test(F(i))) {
        warnings.push(`Row ${row} "${A(i)}": the qty is a formula, so it was left alone (takeoff says ${sum}).`);
        ls.forEach((l) => { l.status = 'formula'; map[l.id] = { row, code: A(i), sec: secOf[i], own: false }; });
        skipped += ls.length; continue;
      }
      if (Number((values[i] || [])[2]) === sum) { same++; ls.forEach((l) => { map[l.id] = { row, code: A(i), sec: secOf[i], own: false }; }); continue; }
      if (held[row]) {
        warnings.push(`Row ${row} "${A(i)}" was not changed (now ${(values[i] || [])[2]}, takeoff ${sum}): pick where ${[...new Set(held[row].map((l) => '"' + l.code + '"'))].join(', ')} go${new Set(held[row].map((l) => l.code)).size === 1 ? 'es' : ''} first.`);
        ls.forEach((l) => { l.status = 'held'; }); skipped += ls.length; continue;
      }
      ls.forEach((l) => { map[l.id] = { row, code: A(i), sec: secOf[i], own: false }; });
      writes.push({ row, qty: sum }); updated++;
    }
    // new rows, in the item's section
    const usedRows = new Set([...Object.keys(rowsUsed).map((x) => idx(+x)), ...own]), newRow = {};
    for (const l of out) {
      if (l.status !== 'new') { if (l.status === 'unsure' || l.status === 'skip') skipped++; continue; }
      const r = rows.find((x) => x.id === l.id);
      let sec = l.sec;
      if (!secs[sec]) {
        if (sec === 'ALTERNATES') { warnings.push(`"${r.code}" is an alternate, but this bid sheet has no ALTERNATES section. Not written.`); l.status = 'skip'; skipped++; continue; }
        if (sec !== 'INTERIOR') { warnings.push(`No ${sec} section on this TAKEOFF tab, so "${r.code}" went into INTERIOR.`); sec = 'INTERIOR'; }
      }
      const key = sec + '|' + norm(r.code) + '|' + r.unit, w0 = newRow[key];
      if (w0) { w0.values[2] += r.qty; l.row = w0.row; map[r.id] = { row: w0.row, code: r.code, sec, own: true }; continue; } // same code sent twice: one row, qty added
      const i = secs[sec].find((k) => !usedRows.has(k) && blank(k));
      if (i == null) { warnings.push(`${sec} section is full: "${r.code}" (${r.qty} ${r.unit}) was not written. Make room in ${sec} and send again.`); l.status = 'full'; skipped++; continue; }
      usedRows.add(i); l.row = i + top; written++;
      newRow[key] = { row: i + top, values: [r.code, r.desc, r.qty, r.unit], own: true }; writes.push(newRow[key]);
      map[r.id] = { row: i + top, code: r.code, sec, own: true };
      if (sec === 'EXTERIOR' && secs.EXTERIOR.some((k) => k !== i && A(k) === r.code)) warnings.push(`"${r.code}" appears twice in EXTERIOR; the pricing looks it up by name, so make the codes different.`);
    }
    // rows the app wrote for items that are gone (or moved off them) are cleared
    const keep = new Set(writes.map((w) => w.row).concat(Object.keys(rowsUsed).map(Number)));
    for (const [id, p] of Object.entries(prev)) {
      const i = p.row - top;
      if (own.has(i) && !keep.has(p.row) && (!want.has(id) || (map[id] && map[id].row !== p.row) || (out.find((l) => l.id === id) || {}).status === 'skip')) { if (!clears.includes(p.row)) clears.push(p.row); }
    }
    // unsure / skipped items keep their old map entry so the next send still knows them
    for (const l of out) if (!map[l.id] && prev[l.id] && !clears.includes(prev[l.id].row) && l.status !== 'skip') map[l.id] = prev[l.id];
    const rowInfo = {};
    for (const l of out) { [...l.cands, l.row, l.dup].forEach((row) => { if (row != null && !rowInfo[row]) rowInfo[row] = info(idx(row)); }); }
    return { lines: out, rows: rowInfo, writes, clears, map, warnings, updated, same, written, skipped, cleared: clears.length };
  }
  const api = { plan, fit, words };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.TkMatch = api;
})();

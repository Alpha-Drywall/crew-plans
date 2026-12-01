// GENERATED from lib/matorder.js by .github/scripts/build-mcp-lib.js. Do not edit by hand: change lib/matorder.js, then run
//   node .github/scripts/build-mcp-lib.js
// The same material order rules as the app (window.MatOrder) and the tests, as an ES module for the edge function.
/* eslint-disable */
const __mo = { exports: {} };
(function (module) {
/* lib/matorder.js: material orders built from the takeoff. PURE LOGIC: no DOM, no database, no network, no clock, no randomness.
   Same input -> same output, byte for byte. Used by the app (window.MatOrder), the tests (require) and, later, the Claude connector.

   Loading
     app (classic <script src="lib/matorder.js">)  -> window.MatOrder
     Node / tests (require('../../lib/matorder.js')) -> module.exports
     Deno / ES module (import '.../lib/matorder.js')  -> globalThis.MatOrder (no `module` there, so the file attaches itself to globalThis)

   INTERFACE (version MO_VERSION = 1). Full write-up with examples: docs/MATERIAL-ORDERS.md. Do not change these shapes without bumping MO_VERSION.

   moBuild(rows, opts) -> lines[]
     rows: takeoff rows exactly as tkRows() / get_takeoff_rows / the bid sheet TAKEOFF tab give them:
       {id, sec:'INTERIOR'|'EXTERIOR'|'CEILINGS'|'HMDFS'|'ALTERNATES', code, desc?, qty, unit:'LF'|'SF'|'EA', h?, pcs?, marks?, note?}
       h = height in ft (tkRows evens it up); pcs = pieces a layout already counted (joists, CRC, ACT...); marks = wall runs (end studs).
     opts (all optional; the stored material_orders.settings):
       {sp:16, chSp:24, studWaste:0, trackWaste:0, boardWaste:5, boardStock:'4x12', mil:'33', flange:'162', trackLen:20, deflLen:10,
        hatLen:12, joistLen:20, crcLen:16, rcLen:12, beadLen:10, tapeLfPerSf:0.37, mudSfPerCtn:250, apSfPerBkt:1100, openLf:5.8,
        studsPerOpening:4, colPerim:10,
        scope:{insul:false, batts:false, act:false, wood:false, alt:false},   contract switches: true = in the contract (goes on the PO)
        codeMap:{<part or board key>: '<vendor item name>'},                  per-job vendor names (default = MASTER QUOTES names)
        lenOverride:{<line.lenKeys[i]>: <stick length ft>},                     per-line stick length typed by the office, kept per job
        prices:{<item>: <number> | {price, per:'LF'|'SF'|'EA'|'PC'}} | null,  optional quote prices, carried through only
        hang:true, laydownLen:12, hangOverride:{'HANG:<row id>': 'standup'|'laydown'},  How board is hung (gyp walls), see moHang below
        boardConsolidate:true, boardFoldPct:10, boardFoldMin:20, foldOverride:{'FOLD:<part>@<len>[|LAID DOWN]': false}}
                                                                        a small minority board length ordered at the dominant length (calc.folded)
     line: {id, grp, kind, part, item, desc, len, cut, qty, unit, cost_code, price, price_per, loc, alt, scope, off, src, calc:{basis, rule, waste},
            flags, co, lenKeys}
       id        stable key, unique in the result ('STUD|362S162-43|12|1|')
       grp       'FRAMING' | 'BOARD / SHEATHING' | 'INSULATION' | 'FINISHING' | 'FASTENERS'   (the vendor quote's sections)
       kind      STUD, CH STUD, JOIST, TRACK, DEFLECTION TRACK, J-TRACK, HAT, CRC, RC, FLAT STRAP, LAYOUT, BOARD, BATTS, SEALANT, ACT,
                 SCREWS, TAPE, MUD, CORNER BEAD, ITEM (passed through as typed)
       part      canonical code: '362S162-43', '362T125-43', 'GYP', 'DG', 'R13', 'SB'...   item: vendor item name (codeMap[part] or the default)
       desc      PO description text (item + kind, and "CUT n" for short pieces)      len: stick / board length ft or null    cut: pieces per stick
       qty/unit  (qty 0 only on the 'corner bead: no count in takeoff' CHECK line; moSplit leaves it off the PO)
                 PCS (sticks) | SHT | BX | ROLL | CTN | BKT | LF | SF | EA          cost_code: 111 framing, 121 board, 131 finishing, 141 misc, 161 insulation
       price     null unless opts.prices has the item; price_per 'LF' (metal) | 'SF' (board, batts) | 'EA'   (never multiplied: no dollars math here)
       alt       true for an add-alternate item (sound batts and sealant, ACT, wood, anything in the ALTERNATES section)
       scope     null, or the contract switch that controls the line: 'insul' (thermal) | 'batts' | 'act' | 'wood' | 'alt'
       off       true = kept OFF the PO (its switch is off). Alternates and thermal insulation are off by default.
       src       takeoff row ids it came from (sorted)    loc: takeoff tags for the PO location column
       flags     ['CHECK: ...'] for anything the rules can't be sure of (rules of thumb, assumed gauge or height, unknown codes...)
       co        null (PR 3 sets 'CO-03' for change-order lines)
       lenKeys   keys to put in opts.lenOverride when the office changes this line's stick length
   moSplit(lines, {start:1, max:35}) -> tabs[]  Ken's PO tab split, only lines with off=false:
       [{no:'001', cat:'studs'|'track'|'board'|'insul', title, lines:[...<=35], cont:false, flags:[]}]
       cat order studs (studs, CH studs, joists, headers, jambs) -> track (track, accessories, framing screws) -> board (board, finishing, board screws)
       -> insul. Empty categories are skipped; numbers run on from start. A category over 35 lines continues on the next tab (cont:true + CHECK flag).
   moToPoTabs(tabs, hdr) -> {startHere:{D4..D13}, tabs:[{sheet, po_no, cells:{B5,B6,B7,B8,C11,A13,C13,B50}, rows:[{r,A,B,G,H,I,J}], line_ids}]}
       cells of the ALPHA DRYWALL PO's 001-100 TEMPLATE (rows 15-49: A qty, B description, G length, H cost code, I price, J location).
       hdr: {job_no, job_name, addr1, addr2, pm, pm_title, requested_by, ordered_by, site_contact, site_phone,
             vendor:{name, addr1, city, phone}, vendor_contact, date_ordered, date_wanted, note}
   moParse(code, row, opts) -> what one takeoff code needs (see the function).    moStick(ft) -> {len, cut}: Ken's stick rule.
   moHang(wall, opts), moCourses(pieces), moHangRows(rows, opts), moHangKey(row): How board is hung (stand-up / laid down per gyp wall, see below).
*/
(function (root, factory) {
  const M = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = M;
  else root.MatOrder = M;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const MO_VERSION = 1;
  const MO_DEF = {
    sp: 16, chSp: 24, studWaste: 0, trackWaste: 0, boardWaste: 5, boardStock: '4x12', mil: '33', flange: '162', trackLen: 20, deflLen: 10,
    hatLen: 12, joistLen: 20, crcLen: 16, rcLen: 12, beadLen: 10, tapeLfPerSf: 0.37, mudSfPerCtn: 250, apSfPerBkt: 1100, openLf: 5.8,
    studsPerOpening: 4, colPerim: 10,
    scope: { insul: false, batts: false, act: false, wood: false, alt: false }, codeMap: {}, lenOverride: {}, prices: null,
    hang: true, laydownLen: 12, hangOverride: {},
    boardConsolidate: true, boardFoldPct: 10, boardFoldMin: 20, foldOverride: {}
  };
  const MO_GRP = ['FRAMING', 'BOARD / SHEATHING', 'INSULATION', 'FINISHING', 'FASTENERS'];
  const MO_KIND = ['STUD', 'CH STUD', 'JOIST', 'TRACK', 'DEFLECTION TRACK', 'J-TRACK', 'HAT', 'CRC', 'RC', 'FLAT STRAP', 'LAYOUT', 'ITEM',
    'BOARD', 'ACT', 'BATTS', 'SEALANT', 'TAPE', 'MUD', 'CORNER BEAD', 'SCREWS'];
  /* Board / sheathing: default vendor item names = the MASTER QUOTES / Material Quote Request names; w = board width ft; fin = taped and finished */
  const MO_BOARD = {
    GYP: { name: '5/8" DRYWALL', w: 4, fin: true }, DG: { name: '5/8" DENSGLASS SHEATHING', w: 4, fin: true }, SL: { name: '1" SHAFTLINER', w: 2, fin: false },
    TB: { name: '1/2" TILE BACKER', w: 4, fin: false }, MR: { name: '5/8" MR DRYWALL', w: 4, fin: true }, HI: { name: '5/8" HIGH IMPACT DRYWALL', w: 4, fin: true },
    CMNT: { name: '1/2" CEMENT BOARD', w: 4, fin: false }, OSB: { name: '7/16" OSB', w: 4, fin: false }, PLY: { name: '3/4PLY', w: 4, len: 8, fin: false }
  };
  const MO_ITEM = {
    HAT: '7/8 Hat-20G', CRC: '150U50-54', RC: 'RC-1 25GA', SB: 'SOUND BATTS', SEALANT: 'ACOUSTICAL SEALANT',
    S114: '#6x1-1/4" BUGLE DRILL PT (8M)', S158: '#6x1-5/8" BUGLE DRILL PT (5M)', PAN: '#7x7/16" PAN FRAMING DRILL PT (10M)', HWH: '#10x3/4" HWH DRILL PT (5M)',
    WING: '#12-24x2-1/2" WING TEK (1,500)', TAPE: 'PAPER TAPE 500\'', PLUS3: 'PLUS 3 JOINT COMPOUND', AP: 'ALL PURPOSE JOINT COMPOUND', BEAD: 'METAL CORNER BEAD'
  };
  /* what a takeoff never gives: shown as the "not in the takeoff" box on every order */
  const MO_MISSING = ['Headers and jambs (S-sheet header / jamb schedule)', 'Rim track', 'Angles', 'Simpson straps, hold-downs and anchors', 'TOW / top-of-wall track',
    'Firestop', 'Anything ordered by delivery (split the qty and order the rest later)'];
  const TAGS = 'HT|FF|FH|PH|BR|BP|SP|PP|PW|FA|EP|SW|SF|BH|DW|FU|KW|STC|CB|HDR|DRP';
  const EPS = 1e-9;
  const ceil = x => Math.ceil(x - EPS);
  const r2 = x => Math.round(x * 100) / 100;
  const isNum = x => typeof x === 'number' && isFinite(x);

  /* Ken's stick rule. 10' and over: round up to even feet (11 -> 12, 19.4 -> 20, 21 -> 22).
     Under 10': the shortest even stick of at least 10' that is a whole number of pieces, and the cut (4 -> 12 cut 3, 6 -> 12 cut 2, 7'-1" -> 16 cut 2, 3'-2" -> 10 cut 3). */
  function moStick(ft) {
    ft = +ft;
    if (!(ft > 0)) return { len: null, cut: 1 };
    if (ft >= 10 - EPS) { const L = ceil(ft); return { len: L % 2 ? L + 1 : L, cut: 1 }; }
    for (let k = 1; k <= 10; k++) { let L = ceil(ft * k); if (L % 2) L++; if (L >= 10 && L <= 20) return { len: L, cut: k }; }
    return { len: 10, cut: Math.max(1, Math.floor(10 / ft + EPS)) };
  }
  const moDepth = d => ({ '1.5': '150', '1.625': '162', '2.5': '250', '3.5': '362', '3.625': '362', '4': '400', '6': '600', '8': '800', '10': '1000' })[String(+d)] || null;
  /* track for a stud: 362S162-43 -> 362T125-43; Viper 250VS125-18 -> 250VT125-18 */
  const moTrackOf = p => { const m = /^(\d{3,4})(V?)S\d{3}-(\d{2,3})$/.exec(p || ''); return m ? m[1] + (m[2] ? 'VT' : 'T') + '125-' + m[3] : null; };
  /* deflection (deep leg / slotted) track for a stud: 362S162-43 -> 362CST250-43 */
  const moDeflOf = p => { const m = /^(\d{3,4})V?S\d{3}-(\d{2,3})$/.exec(p || ''); return m ? m[1] + 'CST250-' + m[2] : null; };

  /* One takeoff code -> what it needs. Ken's Tag Legend codes ("P1 362S162-43 HT11 GYP21 R13 FR8", "OPNG 362S162-43(36) HT11",
     "COLWRAP 250VS125-18 HT16 GYP32 HH32 FT16", "XS1 DG32 FT16 HT16", "JOIST 800S200-54", "BKG FS200-33", "DECK 3/4PLY1")
     and the older slash form ("W1 ...-3.5X12'/CMNTX1'/GX20'/SNDX10'/FRM 5.5"). Returns:
     {stud, each, ch, jtrack, track, defl, deflPart, slotted, h, hFrom:'code'|'row'|null, dbl, open, joist, hat, strap, crc, rc,
      boards:[{k,n}], ply:{n, wood}|null, batts:[{k,n,sound}], sealant, act, wood, colwrap, unknown:[...],
      flags:[] (whole row), studFlags:[] (stud / track lines only), plyFlags:[] (ply line only)} */
  function moParse(code, row, opts) {
    const o = Object.assign({}, MO_DEF, opts || {}); row = row || {};
    const raw = String(code || ''), t = ' ' + raw.toUpperCase().replace(/[–—]/g, '-') + ' ';
    const r = { boards: [], batts: [], flags: [], studFlags: [], plyFlags: [], boardFlags: [], hFlags: [], unknown: [], ply: null, h: null, hFrom: null };
    let m;
    if ((m = /[\s(](\d{3,4}V?S\d{3}-\d{2,3})(?:\((\d+)\))?/.exec(t))) { r.stud = m[1]; if (m[2]) r.each = +m[2]; }
    if ((m = /[\s(](\d{3,4}V?T\d{3}-\d{2,3})(?=[\s(])/.exec(t))) r.track = m[1];
    if ((m = /[\s(](\d{3,4}(?:CST|SLT)\d{3}-\d{2,3})(?=[\s(])/.exec(t))) { r.defl = true; r.deflPart = m[1]; }
    else if (/\s(CST|SLT|DLT)(?=\s)/.test(t)) { r.defl = true; if (/\sSLT\s/.test(t)) r.slotted = true; }
    if ((m = /[\s(](\d{3,4}CH\d{0,3}-\d{2,3})(?:\((\d+)\))?/.exec(t))) r.ch = m[1];
    if ((m = /[\s(](\d{3,4}J[RT]?\d{0,3}-\d{2,3})(?=[\s(])/.exec(t))) r.jtrack = m[1];
    /* height: HT<n> first, else a wall / height tag (DW14, BR12...). The first word is the row's own tag (P1, DW1), so it never counts as a height. */
    const rest = ' ' + t.trim().split(/\s+/).slice(1).join(' ') + ' ';
    if ((m = /\sHT(\d{1,3}(?:\.\d+)?)(?=\s)/.exec(rest)) || (m = new RegExp('\\s(?:' + TAGS + ')(\\d{1,3}(?:\\.\\d+)?)(?=\\s)').exec(rest))) { r.h = +m[1]; r.hFrom = 'code'; }
    /* GYP<n>; bare G<n> only in Ken's form (in the slash form "TYP G3" is a wall type, the board is /GX24') */
    const slash = /\/[A-Z]/.test(t) || /\sTYPE?\s/.test(t);
    if ((m = /\sGYP(\d{1,3})(?=\s)/.exec(t)) || (!slash && (m = /\sG(\d{1,3})(?=\s)/.exec(rest)))) r.boards.push({ k: 'GYP', n: +m[1] });
    [['DG', 'DG'], ['DNS', 'DG'], ['DENSGLASS', 'DG'], ['SL', 'SL'], ['LINER', 'SL'], ['LNR', 'SL'], ['TB', 'TB'], ['MR', 'MR'], ['HI', 'HI'], ['CMNT', 'CMNT'], ['OSB', 'OSB']].forEach(([c, k]) => {
      const x = new RegExp('\\s' + c + '(\\d{1,3})(?=\\s)').exec(t); if (x && !r.boards.some(b => b.k === k)) r.boards.push({ k, n: +x[1] }); });
    if ((m = /\s(?:\d\/\d)?FTP(\d{0,3})(?=\s)/.exec(t))) r.ply = { n: m[1] ? +m[1] : null, wood: true };
    else if ((m = /\s(?:\d\/\d)?PLY(\d{0,3})(?=\s)/.exec(t))) r.ply = { n: m[1] ? +m[1] : null, wood: false };
    if ((m = /\sSB(\d{1,3})(?=\s)/.exec(t))) r.batts.push({ k: 'SB', n: +m[1], sound: true });
    else if (/\sSAB(?=\s)|SOUND BATT/.test(t)) r.batts.push({ k: 'SB', n: null, sound: true });
    if ((m = /\sR-?(11|13|15|19|21|25|30|38|40|49)(?=\s)/.exec(t))) r.batts.push({ k: 'R' + m[1], n: null, sound: false });
    if (/SEALANT|\sCAULK|SOUND CAULK/.test(t)) r.sealant = true;
    if (/\sACT(?=[\s\d])|ACOUSTICAL CEIL|LAY-IN/.test(t)) r.act = true;
    if (/\sWOOD\s|\sBLOCKING\s|\sWD\s?BLK|\s2X\d+\s|\sNAILER/.test(t) || (r.ply && r.ply.wood)) r.wood = true;
    if ((m = /\sJOIST\s+(\d{3,4}S\d{3}-\d{2,3})/.exec(t))) { r.joist = m[1]; delete r.stud; delete r.each; }
    if (/HAT/.test(t)) r.hat = true;
    if ((m = /\s(FS\d{3}-\d{2,3})(?=\s)/.exec(t))) r.strap = m[1];
    if ((m = /\((\d)\)\s?CRC/.exec(t))) r.crc = +m[1];
    if ((m = /\((\d)\)\s?RC(?=\s)/.exec(t))) r.rc = +m[1];
    if (/^\sOPNG\s/.test(t)) r.open = true;
    if (/\sBOXED\s|\sDBL\s/.test(t)) r.dbl = true;
    if (/COLWRAP|COL WRAP/.test(t)) r.colwrap = true;
    /* older slash form: "-3.5X12'" = 3-5/8" studs 12' high (gauge not in the code), "X2" doubled, /GX20' board, /SNDX10' sound batts */
    if (!r.stud && !r.ch && (m = /-(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)'(X2)?/.exec(t))) {
      const d = moDepth(m[1]);
      if (d) { r.stud = d + 'S' + o.flange + '-' + o.mil; r.h = +m[2]; r.hFrom = 'code'; if (m[3]) r.dbl = true; r.studFlags.push('CHECK: gauge not in the code, assumed ' + o.mil + ' mil'); }
    }
    if ((m = /\/GX(\d+(?:\.\d+)?)'/.exec(t)) && !r.boards.some(b => b.k === 'GYP')) r.boards.push({ k: 'GYP', n: +m[1] });
    if ((m = /\/CMNTX(\d+(?:\.\d+)?)'/.exec(t))) r.boards.push({ k: 'CMNT', n: +m[1] });
    if ((m = /\/SNDX(\d+(?:\.\d+)?)'/.exec(t)) && !r.batts.some(b => b.sound)) r.batts.push({ k: 'SB', n: +m[1], sound: true });
    if ((m = /\/FRT PLYX(\d+(?:\.\d+)?)'/.exec(t)) && !r.ply) { r.ply = { n: +m[1], wood: false }; r.plyFlags.push('CHECK: FRT plywood: confirm it is base scope and not wood backing (an alternate)'); }
    t.replace(/\/([A-Z][A-Z .]*?)X\d+(?:\.\d+)?'/g, (all, w) => { if (!/^(G|CMNT|SND|FRT PLY)$/.test(w.trim())) r.unknown.push(w.trim()); return all; });
    /* gypsum on walls framed by others ("GYP ONLY 10' 5/8 2S (2X4 WOOD BY OTHERS)", "wood framing by others"): BOARD ONLY.
       Never studs, track or other framing, and never the wood alternate (the 2X4 / WOOD text is the framing someone else puts up). */
    const dsc = ' ' + String(row.desc || '').toUpperCase() + ' ';
    if (/\s(?:GYP|GYPSUM|BOARD|BD|GWB|DRYWALL) ONLY\s|(?:WOOD|FRAMING|FRAMED|FRAME|STUDS?|2X\d*)[^)]{0,30}\sBY OTHERS/.test(t) ||
      (!r.stud && !r.ch && /(?:WOOD|FRAMING|FRAMED|STUDS?)\s+(?:FRAMING\s+|FRAMED\s+|STUDS?\s+)?BY OTHERS/.test(dsc))) {
      r.boardOnly = true; r.wood = false;
      ['stud', 'each', 'track', 'defl', 'deflPart', 'slotted', 'ch', 'jtrack', 'joist', 'hat', 'strap', 'crc', 'rc', 'open', 'dbl'].forEach(k => delete r[k]);
      if (r.ply && r.ply.wood) r.ply = null;
    }
    /* long words, as the app's item codes are often typed ("600S162-43 28' EXT WALL - 7/16 OSB EXT / 5/8 GYP 1S TO 24'"):
       read the height in feet and each board named in words (sides x height per LF), flagged CHECK. Only boards the short codes did not give. */
    if (!slash) {
      const ft = s => { const x = /(\d{1,3}(?:\.\d+)?)'(?:\s?-?\s?(\d{1,2})")?/.exec(s); return x ? +x[1] + (x[2] ? +x[2] / 12 : 0) : null; };
      const lastFt = s => { let x, out = null; const re = /(\d{1,3}(?:\.\d+)?)'(?:\s?-?\s?(\d{1,2})")?/g; while ((x = re.exec(s))) out = +x[1] + (x[2] ? +x[2] / 12 : 0); return out; };
      const wh = ft(rest);
      if (!r.h && wh > 0) { r.h = r2(wh); r.hFrom = 'words'; if ((r.stud || r.ch) && !(+row.h > 0 && Math.abs(+row.h - wh) <= 2)) r.hFlags.push('CHECK: wall height read from the words in the code (the feet after the stud part): confirm'); }
      const WORDS = [['GYP', /\s(?:GYP|GYPSUM|GWB|DRYWALL|SHEETROCK)(?=[\s,)\/])/], ['DG', /\s(?:DG|DNS|DENS|DENSGLASS|DENS GLASS)(?=[\s,)\/])/],
        ['OSB', /\sOSB(?=[\s,)\/])/], ['CMNT', /\s(?:CMNT|CEMENT BOARD|CEMENT BD|DUROCK)(?=[\s,)\/])/], ['SL', /\s(?:SHAFTLINER|SHAFT LINER|LINER)(?=[\s,)\/])/],
        ['MR', /\sMR(?=[\s,)\/])/], ['HI', /\s(?:HIGH IMPACT|ABUSE|IMPACT)(?=[\s,)\/])/]];
      const segs = t.split(/\s[-\/]\s|\s\/|\/\s(?=[A-Z0-9])/).map(s => ' ' + s.trim() + ' ');
      const unitSF = String(row.unit || '').toUpperCase() === 'SF';
      for (const [k, re] of WORDS) {
        if (r.boards.some(b => b.k === k) || !re.test(t)) continue;
        let n = 0, how = [], parts = [];
        for (const sg of segs) {
          if (!re.test(sg)) continue;
          if (k === 'GYP' && (WORDS[5][1].test(sg) || WORDS[6][1].test(sg))) continue;  /* "5/8 MR GYP" is MR board, not plain gyp too */
          const sm = /\s([1-4])\s?S(?:IDES?)?(?=[\s,)\/])|\s(BOTH|EA|EACH) SIDES?(?=[\s,)\/])/.exec(sg), sides = sm ? (sm[1] ? +sm[1] : 2) : 1;
          const hh = unitSF ? 1 : (lastFt(sg) || r.h || +row.h || null);
          if (unitSF) { n += sides; how.push(sides + ' layer' + (sides > 1 ? 's' : '')); }
          else if (hh) { n += sides * hh; parts.push({ sides, h: hh }); how.push(sides + ' side' + (sides > 1 ? 's' : '') + ' x ' + r2(hh) + '\''); }
          else { n += sides * 10; parts.push({ sides, h: 10 }); how.push(sides + ' side' + (sides > 1 ? 's' : '') + ' x 10\' (no height found)'); }
        }
        if (!(n > 0)) continue;
        r.boards.push(unitSF ? { k, n: r2(n), words: how.join(' + ') } : { k, n: r2(n), words: how.join(' + '), parts });
      }
      /* still nothing read for something the code names: say so on the row, never drop it quietly */
      if (!r.boards.length && /\s(?:BOARD|BD|SHEATHING|SHTG)(?=[\s,)\/])/.test(t)) r.flags.push('CHECK: board named in the code but no board type or SF factor read: add it by hand');
      if (!r.stud && !r.ch && !r.boardOnly && /\s(?:STUDS?|MTL|METAL)(?=[\s,)\/])/.test(t)) r.flags.push('CHECK: studs named in the code but no stud part (like 362S162-43) read: add them by hand');
    }
    if (!r.h && +row.h > 0) { r.h = +row.h; r.hFrom = 'row'; }
    /* board direction stated in the code (else Ken's default rule in moHang decides, flagged CHECK) */
    if (/\s(?:LAID DOWN|LAY DOWN|LAYDOWN|LAID|HORIZ|HORIZONTAL)(?=[\s,)\/])/.test(t)) r.hang = 'laydown';
    else if (/\s(?:STAND[- ]?UP|STOOD UP|VERT|VERTICAL)(?=[\s,)\/])/.test(t)) r.hang = 'standup';
    return r;
  }

  /* ---------- How board is hung (Ken's rules, gypsum on walls) ----------
     moHang(wall, opts) -> {dir, auto, stated, parts:[{dir, len, raw, qty}], courses, flags, basis}
       wall = {lf, h (board height ft), sides (default 1; may be a fraction from a Tag Legend factor), openings:[{w, sill, head}] (optional),
               runs:[each wall's own length ft] (optional, from the marks),
               pieces:[strip heights] (optional: a partial-height wall cut from laid-down courses, e.g. [3, 1] = 3' pony + 1' header),
               dir:'standup'|'laydown' (stated or overridden; else the rule decides)}
       1. STAND-UP (hung vertically, 4' wide) when one 9', 10' or 12' sheet reaches: 8' < h <= 12'. Sheet = the shortest of 9', 10', 12' that is >= h.
       2. LAID DOWN (horizontal 4' courses of 12' sheets along the wall) when h > 12' (a stand-up would leave butt joints) or h <= 8'
          (8' walls are laid down with 12' sheets to keep butt joints down; also pony walls, partial-height walls, soffit faces).
          Courses per side = whole 4' courses + the leftover strip (rule 4).
          Small rooms: a wall (4' to 8' high) under 8' long can stand up (about 2 sheets, on the shortest sheet that reaches: 8' walls on 8' sheets);
          8' to 12' long takes one 12' sheet a course (no joint). That needs each wall's own length (wall.runs, from the marks); a takeoff row's
          qty is the TOTAL LF of a wall type, so without runs nothing is guessed: the line says 'CHECK: small rooms under 8 ft long may be stood up'.
       3. Openings on a stand-up wall: 4' wide or less = picture-framed (board runs through, routed out: nothing taken off). Wider than 4' =
          stand-ups stop at it; the sill strip below and the head strip above are laid down (rule 4) along the opening width.
          Doors: the takeoff already credits doors (wall height minus 4'), so nothing more is taken off here.
       4. Laid-down strips: only 4' courses. A strip over 2' takes a full course (its offcut makes no other piece); a strip of 2' or less is half a
          course (two per sheet); two strips of one opening that add up to 4' or less come out of ONE course (3' pony + 1' header = 1 sheet).
     raw = sheets before rounding (moBuild sums rows, adds board waste and rounds once per line); qty = this wall alone, rounded up. */
  const MO_STAND = [8, 9, 10, 12, 14];
  function moCourses(pieces) {
    const P = (pieces || []).map(Number).filter(x => x > EPS);
    const one = x => { const f = Math.floor(x / 4 + EPS), r = x - 4 * f; return f + (r > 2 + EPS ? 1 : r > EPS ? 0.5 : 0); };
    if (P.length === 2 && P[0] < 4 - EPS && P[1] < 4 - EPS && P[0] + P[1] <= 4 + EPS) return 1;
    return P.reduce((a, x) => a + one(x), 0);
  }
  function moHang(wall, opts) {
    const w = plainObj(wall), o = plainObj(opts), L = +o.laydownLen > 0 ? +o.laydownLen : 12;
    const lf = Math.max(0, +w.lf || 0), sides = +w.sides > 0 ? +w.sides : 1, h = +w.h > 0 ? +w.h : null, flags = [], basis = [], parts = [];
    const pieces = Array.isArray(w.pieces) && w.pieces.length ? w.pieces.map(Number).filter(x => x > 0) : null;
    const auto = pieces ? 'laydown' : !h ? 'standup' : (h > 12 + EPS || h <= 8 + EPS) ? 'laydown' : 'standup';
    const stated = w.dir === 'standup' || w.dir === 'laydown', dir = stated ? w.dir : auto;
    const lay = (raw, why) => { if (raw > EPS) { parts.push({ dir: 'laydown', len: L, raw, qty: ceil(raw) }); basis.push(why); } };
    let courses = null;
    if (dir === 'standup') {
      const H = h || 10, len = MO_STAND.find(x => x >= H - EPS) || 14;
      if (!h) flags.push('CHECK: no board height, assumed 10\'');
      if (H > 14 + EPS) flags.push('CHECK: stand-up board on a ' + r2(H) + '\' wall: no sheet reaches, butt joints');
      const ops = (Array.isArray(w.openings) ? w.openings : []).map(plainObj).filter(x => +x.w > 0);
      const wide = ops.filter(x => +x.w > 4 + EPS), wideLf = wide.reduce((a, x) => a + +x.w, 0);
      const standLf = Math.max(0, lf - wideLf), raw = standLf * sides / 4;
      if (raw > EPS) { parts.push({ dir: 'standup', len, raw, qty: ceil(raw) }); basis.push(r2(standLf) + ' LF x ' + r2(sides) + ' side(s) / 4\' = ' + r2(raw) + ' stand-up ' + len + '\' sheets'); }
      if (ops.length - wide.length) basis.push((ops.length - wide.length) + ' opening(s) 4\' wide or less picture-framed (board runs through)');
      let lr = 0; for (const x of wide) { const c = moCourses([+x.sill || 0, +x.head || 0]) * sides; lr += c * +x.w / L; basis.push(r2(+x.w) + '\' opening: sill ' + r2(+x.sill || 0) + '\' + head ' + r2(+x.head || 0) + '\' = ' + r2(c) + ' laid-down course(s) x ' + r2(+x.w) + '\''); }
      lay(lr, 'laid down under / over wide openings in ' + L + '\' sheets');
    } else {
      const c1 = pieces ? moCourses(pieces) : moCourses([h || 4]); courses = c1 * sides;
      const runs = Array.isArray(w.runs) ? w.runs.map(Number).filter(x => x > EPS) : null, wallH = !pieces && h > 4 + EPS && h <= 8 + EPS;
      if (wallH && !stated && runs && runs.length) {
        /* 8' and under walls with each wall's own length known (marks): a room wall under 8' long stands up (about 2 sheets);
           8' to 12' long = one 12' sheet per course (no joint); longer = laid down as usual */
        const small = runs.filter(x => x < 8 - EPS), mid = runs.filter(x => x >= 8 - EPS && x <= 12 + EPS), long = runs.filter(x => x > 12 + EPS);
        const sl = small.reduce((a, x) => a + x, 0), sraw = sl * sides / 4, len = MO_STAND.find(x => x >= h - EPS) || 8;
        if (sraw > EPS) { parts.push({ dir: 'standup', len, raw: sraw, qty: ceil(sraw) }); basis.push(small.length + ' wall(s) under 8\' long (' + r2(sl) + ' LF) stood up on ' + len + '\' sheets'); }
        const ll = long.reduce((a, x) => a + x, 0);
        lay(courses * mid.length + courses * ll / L, r2(courses) + ' course(s) of 4\': ' + mid.length + ' wall(s) 8\'-12\' long at one ' + L + '\' sheet a course' + (long.length ? ' + ' + r2(ll) + ' LF of longer walls / ' + L + '\' sheets' : '') + ' (' + r2(h) + '\' high)');
      } else {
        lay(courses * lf / L, r2(courses) + ' course(s) of 4\' x ' + r2(lf) + ' LF / ' + L + '\' sheets' + (pieces ? ' (strips ' + pieces.map(r2).join('\' + ') + '\')' : ' (' + r2(h || 4) + '\' high)'));
        if (wallH && !stated) flags.push('CHECK: small rooms under 8 ft long may be stood up: set those walls to stand-up (the row total does not give each wall\'s length)');
      }
    }
    if (!stated) flags.push('CHECK: board direction from the default rule (stand-up when one 9\', 10\' or 12\' sheet reaches, laid down over 12\' and on walls 8\' and under): set it per wall if it hangs the other way');
    return { dir, auto, stated, parts, courses, flags, basis };
  }

  const plainObj = x => (x && typeof x === 'object' ? x : {});
  function opt(opts) {
    const o = Object.assign({}, MO_DEF, plainObj(opts));
    o.scope = Object.assign({}, MO_DEF.scope, plainObj(o.scope));
    o.codeMap = plainObj(o.codeMap); o.lenOverride = plainObj(o.lenOverride); o.hangOverride = plainObj(o.hangOverride); o.foldOverride = plainObj(o.foldOverride);
    /* Ken's hanging rules for gyp walls, unless the office picked one stock for all board (boardStock given, or a BOARD:GYP length): then the flat SF / stock math */
    o.hangOn = o.hang !== false && plainObj(opts).boardStock == null && !(+o.lenOverride['BOARD:GYP'] > 0);
    const st = /^4x(8|9|10|12|14)$/.exec(String(o.boardStock)); o.boardLen = st ? +st[1] : 12; o.boardStock = '4x' + o.boardLen;
    return o;
  }
  /* the PO location tag: the code's first word (P1, DW1, OPNG), or the row id when the code is long words ("600S162-43 28' EXT WALL ...", "GYP ONLY 10' ...") */
  const tagOf = row => { const id = String(row.id == null ? '' : row.id), code = String(row.code || '').trim(); let c = code.split(/\s+/)[0] || id;
    if (id && !/:/.test(id) && (/^\d{3,4}V?S\d{3}-\d{2,3}$/i.test(c) || /^(GYP|GYPSUM|GWB|DRYWALL|SOFFIT|PONY|ALT|WALL|CEILING|EXT|INT)$/i.test(c) || (!/\/[A-Z]/i.test(code) && /\d'/.test(code)))) c = id; const h = /@(\d+(?:\.\d+)?)$/.exec(id); return h ? c + '@' + h[1] : c; };
  const natCmp = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true });

  /* the per-wall direction override key (opts.hangOverride), kept per job like lenOverride: one per takeoff row (wall / item, or item@height) */
  const moHangKey = row => 'HANG:' + String(row && row.id != null ? row.id : row && row.code || '');
  /* for the screens (PR 3): how each gyp wall row is hung, before rounding. [{key, row, tag, dir, auto, stated, override, parts:[{dir, len, raw, qty}], flags}] */
  function moHangRows(rows, opts) {
    const o = opt(opts), out = [];
    for (const row of rows || []) {
      if (!row || !(+row.qty > 0) || String(row.unit || 'LF').toUpperCase() !== 'LF' || row.pcs != null || /:/.test(String(row.id))) continue;
      const p = moParse(String(row.code || '').trim(), row, o), bd = p.boards.find(b => b.k === 'GYP'); if (!bd) continue;
      const H = p.h || 10, key = moHangKey(row), ov = o.hangOverride[key], dir = ov === 'standup' || ov === 'laydown' ? ov : (row.hang === 'standup' || row.hang === 'laydown') ? row.hang : p.hang || null;
      const R = (bd.parts || [{ sides: bd.n / H, h: H }]).map(pt => moHang({ lf: +row.qty, h: pt.h, sides: pt.sides, openings: row.openings, pieces: row.pieces, runs: row.runs, dir }, o));
      out.push({ key, row: row.id, tag: tagOf(row), dir: R.every(x => x.dir === R[0].dir) ? R[0].dir : 'mixed', auto: R[0].auto, stated: !!dir, override: ov || null,
        parts: R.flatMap(x => x.parts), flags: [...new Set(R.flatMap(x => x.flags))] });
    }
    return out;
  }

  function moBuild(rows, opts) {
    const o = opt(opts), B = new Map();
    /* bucket = one material from one family at one piece height / stock; quantities are summed raw and rounded once in finish() */
    const bucket = (k, init) => { let b = B.get(k); if (!b) { b = Object.assign({ k, src: new Set(), tags: new Set(), flags: new Set(), basis: [], raw: 0, alt: false, scope: null }, init); B.set(k, b); } return b; };
    const put = (row, ctx, k, init, raw, basis, flags) => {
      const sc = ctx.scope, b = bucket(k + '|' + (sc || ''), Object.assign({ alt: ctx.alt, scope: sc }, init));
      b.raw += raw; b.src.add(String(row.id == null ? row.code : row.id)); b.tags.add(tagOf(row)); if (basis) b.basis.push(tagOf(row) + ': ' + basis);
      (flags || []).forEach(f => b.flags.add(f)); return b;
    };
    /* sums for the rule-of-thumb lines (base scope only) */
    const S = { studPcs: 0, sf1: 0, sf2: 0, finSf: 0, joistPcs: 0, plySf: 0, beadLf: 0 };
    /* the alternate / scope of a row: ALTERNATES section, ACT, wood, sound batts; a layout row follows the other rows of its item */
    const actItems = new Set();
    (rows || []).forEach(row => { if (row && /:/.test(String(row.id)) && /\bACT\b/i.test(String(row.code || ''))) actItems.add(String(row.id).split(':')[0]); });
    const rowCtx = (row, p) => {
      const inAlt = String(row.sec || '').toUpperCase() === 'ALTERNATES', layAct = actItems.has(String(row.id).split(':')[0]);
      if (p.act || layAct) return { alt: true, scope: 'act' };
      if (p.wood) return { alt: true, scope: 'wood' };
      if (inAlt) { const snd = p.batts.some(b => b.sound) || p.sealant; return { alt: true, scope: snd ? 'batts' : 'alt' }; }
      return { alt: false, scope: null };
    };

    for (const row of rows || []) {
      if (!row) continue;
      const q = +row.qty; if (!(q > 0)) continue;
      const unit = String(row.unit || 'LF').toUpperCase(), code = String(row.code || '').trim();
      const p = moParse(code, row, o), ctx = rowCtx(row, p), base = !ctx.alt;
      const pf = p.flags.slice(), sf_ = pf.concat(p.studFlags), plf = pf.concat(p.plyFlags);
      const bf = bd => pf.concat(p.boardFlags, bd.words ? ['CHECK: ' + bd.k + ' read from the words in the code (sides x height): confirm'] : [], p.boardOnly ? ['board only: the framing is by others (no studs, no wood)'] : []);
      let used = false;
      /* layout rows (tkFrRows: joists, track, bridging, CRC, furring, ACT grid, hanger wire...): the layout already counted the pieces */
      if (unit !== 'SF' && (row.pcs != null || /:/.test(String(row.id)))) {  /* (the layout's SF area row is read like any SF row below) */
        const part = code, lm = /pcs\s*@\s?(\d+(?:\.\d+)?)'/.exec(String(row.desc || ''));  /* tkFrRows: "... – 12 pcs @16'" */
        if (unit === 'EA') { put(row, ctx, 'ITEM|' + part, { kind: 'ITEM', part, grp: 'FRAMING', cost: 111, unit: 'EA', lenKey: null }, q, q + ' EA from the layout'); continue; }
        else {
          const pcs = +row.pcs > 0 ? +row.pcs : null, isJ = /JOIST/i.test(String(row.desc || ''));
          let len, cut = 1, fl = [];
          if (lm) len = +lm[1];
          else if (pcs) { const s = moStick(q / pcs); len = s.len; cut = 1; fl.push('CHECK: stick length from the layout average (' + r2(q / pcs) + '\'): see the layout cut list'); }
          else len = isJ ? o.joistLen : o.trackLen;
          const n = pcs || ceil(q / len);
          const b = put(row, ctx, 'LAYOUT|' + part + '|' + len, { kind: isJ ? 'JOIST' : 'LAYOUT', part, grp: 'FRAMING', cost: 111, unit: 'PCS', fixedLen: len, cut, lenKey: 'LAYOUT:' + part }, n, n + ' pcs from the layout (' + q + ' LF)', fl);
          b.lf = (b.lf || 0) + q;
          if (base) { S.studPcs += isJ ? 0 : n; if (isJ) S.joistPcs += n; }
          continue;
        }
      }
      if (unit === 'EA') {
        if (p.open && (p.stud || p.ch)) {
          const part = p.stud || p.ch, h = p.h || 10, n = p.each || o.studsPerOpening * q;
          put(row, ctx, 'PIECE|STUD|' + part + '|' + h, { kind: 'STUD', part, grp: 'FRAMING', cost: 111, unit: 'PCS', pieceH: h, lenKey: 'STUD:' + part + '@' + h }, n,
            (p.each ? n + ' studs in the code' : q + ' openings x ' + o.studsPerOpening) + ' @ ' + h + '\'', p.h ? sf_ : sf_.concat('CHECK: no height on the opening row, assumed 10\''));
          const tr = p.track || moTrackOf(part);
          if (tr) put(row, ctx, 'TRACK|' + tr, { kind: 'TRACK', part: tr, grp: 'FRAMING', cost: 111, unit: 'PCS', stock: 'trackLen', lenKey: 'TRACK:' + tr }, q * o.openLf, q + ' openings x ' + o.openLf + ' LF header / sill track',
            ['CHECK: header / sill track at openings is ' + o.openLf + ' LF per opening (rough opening average)']);
          if (base) S.studPcs += n;
          continue;
        }
        put(row, ctx, 'ITEM|' + code, { kind: 'ITEM', part: code, grp: 'FRAMING', cost: 141, unit: 'EA' }, q, q + ' EA as typed', ['CHECK: passed through as typed in the takeoff']);
        continue;
      }
      if (unit === 'SF') {
        for (const bd of p.boards) {
          const sf = q * bd.n; put(row, ctx, 'BOARD|' + bd.k, { kind: 'BOARD', part: bd.k, grp: 'BOARD / SHEATHING', cost: 121, unit: 'SHT', lenKey: 'BOARD:' + bd.k }, sf, q + ' SF x ' + bd.n + (bd.words ? ' (' + bd.words + ')' : ''), bf(bd));
          if (base) boardSums(S, bd, sf, code); used = true;
        }
        if (p.ply) { const n = p.ply.n || 1, sf = q * n; put(row, ctx, 'BOARD|PLY', { kind: 'BOARD', part: 'PLY', grp: 'BOARD / SHEATHING', cost: 121, unit: 'SHT', lenKey: 'BOARD:PLY' }, sf, q + ' SF x ' + n, plf); if (base) S.plySf += sf; used = true; }
        for (const bt of p.batts) {
          const sc = bt.sound ? { alt: true, scope: ctx.scope || 'batts' } : (ctx.alt ? ctx : { alt: false, scope: 'insul' });
          put(row, sc, 'BATTS|' + bt.k + '|CEILINGS', { kind: 'BATTS', part: bt.k, grp: 'INSULATION', cost: 161, unit: 'SF', where: 'CEILINGS' }, q, q + ' SF', pf); used = true;
        }
        if (!used && (p.act || ctx.scope === 'act')) { put(row, ctx, 'ACT|' + code, { kind: 'ACT', part: code, grp: 'BOARD / SHEATHING', cost: 141, unit: 'SF' }, q, q + ' SF', ['CHECK: ACT tile qty in SF: order by the carton']); used = true; }
        if (!used) put(row, ctx, 'ITEM|' + code + '|SF', { kind: 'ITEM', part: code, grp: 'FRAMING', cost: 141, unit: 'SF' }, q, q + ' SF as typed', ['CHECK: code not recognized, passed through as typed'].concat(pf));
        continue;
      }
      /* LF rows */
      const mult = p.dbl ? 2 : 1, h = p.h, hFlags = h ? p.hFlags : ['CHECK: no height in the code or on the row, assumed 10\''], H = h || 10;
      const nm = /(\d+) marks? at/.exec(String(row.note || '')), runs = +row.marks > 0 ? +row.marks : nm ? +nm[1] : Math.max(1, ceil(q / 10));
      if (p.joist) {
        put(row, ctx, 'JOIST|' + p.joist, { kind: 'JOIST', part: p.joist, grp: 'FRAMING', cost: 111, unit: 'PCS', stock: 'joistLen', lenKey: 'JOIST:' + p.joist }, q, q + ' LF', pf);
        if (base) S.joistPcs += ceil(q / o.joistLen); used = true;
      } else if (p.stud) {
        const pcs = p.each || ceil((q * 12 / o.sp + runs) * mult * (1 + o.studWaste / 100));
        put(row, ctx, 'PIECE|STUD|' + p.stud + '|' + H, { kind: 'STUD', part: p.stud, grp: 'FRAMING', cost: 111, unit: 'PCS', pieceH: H, lenKey: 'STUD:' + p.stud + '@' + H }, pcs,
          p.each ? pcs + ' studs in the code' : q + ' LF x 12 / ' + o.sp + '" + ' + runs + ' ends' + (mult > 1 ? ' x 2' : '') + (o.studWaste ? ' + ' + o.studWaste + '%' : '') + ' = ' + pcs + ' @ ' + H + '\'',
          sf_.concat(hFlags, p.each ? ['CHECK: piece count taken from (n) in the code'] : []));
        if (base) S.studPcs += pcs;
        const tr = p.track || moTrackOf(p.stud), tlf = q * mult * (p.defl ? 1 : 2) * (1 + o.trackWaste / 100);
        if (tr) put(row, ctx, 'TRACK|' + tr, { kind: 'TRACK', part: tr, grp: 'FRAMING', cost: 111, unit: 'PCS', stock: 'trackLen', lenKey: 'TRACK:' + tr }, tlf, q + ' LF x ' + (p.defl ? 1 : 2) + (mult > 1 ? ' x 2' : ''), sf_);
        if (p.defl) {
          const d = p.deflPart || moDeflOf(p.stud);
          if (d) put(row, ctx, 'DEFL|' + d, { kind: 'DEFLECTION TRACK', part: d, grp: 'FRAMING', cost: 111, unit: 'PCS', stock: 'deflLen', lenKey: 'DEFLECTION TRACK:' + d }, q * mult, q + ' LF' + (mult > 1 ? ' x 2' : ''),
            p.slotted ? ['CHECK: slotted track (SLT): confirm the part name'] : []);
        }
        used = true;
      }
      if (p.ch) {
        const pcs = ceil(q * 12 / o.chSp + runs);
        put(row, ctx, 'PIECE|CH STUD|' + p.ch + '|' + H, { kind: 'CH STUD', part: p.ch, grp: 'FRAMING', cost: 111, unit: 'PCS', pieceH: H, lenKey: 'CH STUD:' + p.ch + '@' + H }, pcs,
          q + ' LF x 12 / ' + o.chSp + '" + ' + runs + ' ends = ' + pcs + ' @ ' + H + '\'', sf_.concat(hFlags, ['CHECK: shaft wall CH studs at ' + o.chSp + '" OC']));
        if (base) S.studPcs += pcs;
        const jt = p.jtrack || (/^(\d{3,4})CH\d{0,3}-(\d{2,3})$/.exec(p.ch) || []).slice(1).join('J-') || null;
        if (jt) put(row, ctx, 'JTRACK|' + jt, { kind: 'J-TRACK', part: jt, grp: 'FRAMING', cost: 111, unit: 'PCS', stock: 'trackLen', lenKey: 'J-TRACK:' + jt }, q * 2, q + ' LF x 2',
          p.jtrack ? [] : ['CHECK: J-track part made from the CH stud (' + jt + '): confirm']);
        used = true;
      }
      if (p.crc) { put(row, ctx, 'CRC|' + MO_ITEM.CRC, { kind: 'CRC', part: MO_ITEM.CRC, grp: 'FRAMING', cost: 111, unit: 'PCS', stock: 'crcLen', lenKey: 'CRC:' + MO_ITEM.CRC }, q * p.crc, q + ' LF x ' + p.crc + ' rows', ['CHECK: CRC bracing rows along the wall']); used = true; }
      if (p.rc) { put(row, ctx, 'RC|' + MO_ITEM.RC, { kind: 'RC', part: MO_ITEM.RC, grp: 'FRAMING', cost: 111, unit: 'PCS', stock: 'rcLen', lenKey: 'RC:' + MO_ITEM.RC }, q * p.rc, q + ' LF x ' + p.rc + ' rows', ['CHECK: resilient channel rows along the wall']); used = true; }
      if (p.hat && !p.stud && !p.ch) {
        if (p.h && p.hFrom === 'code') {
          const pcs = ceil(q * 12 / o.sp + runs);
          put(row, ctx, 'PIECE|HAT|' + MO_ITEM.HAT + '|' + H, { kind: 'HAT', part: MO_ITEM.HAT, grp: 'FRAMING', cost: 111, unit: 'PCS', pieceH: H, lenKey: 'HAT:' + MO_ITEM.HAT + '@' + H }, pcs,
            q + ' LF x 12 / ' + o.sp + '" + ' + runs + ' = ' + pcs + ' @ ' + H + '\'', ['CHECK: furring wall: hat channel run up the wall at ' + o.sp + '" OC']);
        } else put(row, ctx, 'HAT|' + MO_ITEM.HAT, { kind: 'HAT', part: MO_ITEM.HAT, grp: 'FRAMING', cost: 111, unit: 'PCS', stock: 'hatLen', lenKey: 'HAT:' + MO_ITEM.HAT }, q, q + ' LF');
        used = true;
      }
      if (p.strap) { put(row, ctx, 'STRAP|' + p.strap, { kind: 'FLAT STRAP', part: p.strap, grp: 'FRAMING', cost: 111, unit: 'LF' }, q, q + ' LF'); used = true; }
      for (const bd of p.boards) {
        const sf = q * bd.n;
        if (bd.k === 'GYP' && o.hangOn) { /* How board is hung: stand-up / laid down per wall (moHang), one line per direction and sheet length */
          const key = moHangKey(row), ov = o.hangOverride[key], dir = ov === 'standup' || ov === 'laydown' ? ov : (row.hang === 'standup' || row.hang === 'laydown') ? row.hang : p.hang || null;
          for (const pt of (bd.parts || [{ sides: bd.n / H, h: H }])) {
            const res = moHang({ lf: q, h: pt.h, sides: pt.sides, openings: row.openings, pieces: row.pieces, runs: row.runs, dir }, o);
            for (const rp of res.parts) {
              const b = put(row, ctx, 'HANG|GYP|' + rp.dir + '|' + rp.len, { kind: 'BOARD', part: 'GYP', grp: 'BOARD / SHEATHING', cost: 121, unit: 'SHT', hangLen: rp.len, hangDir: rp.dir, where: rp.dir === 'laydown' ? 'LAID DOWN' : '' },
                rp.raw, q + ' LF, ' + r2(pt.h) + '\' high: ' + res.basis.join('; ') + (ov ? ' (direction set by hand)' : ''), bf(bd).concat(res.flags));
              (b.hangKeys = b.hangKeys || new Set()).add(key);
            }
          }
        } else put(row, ctx, 'BOARD|' + bd.k, { kind: 'BOARD', part: bd.k, grp: 'BOARD / SHEATHING', cost: 121, unit: 'SHT', lenKey: 'BOARD:' + bd.k }, sf, q + ' LF x ' + bd.n + (bd.words ? ' (' + bd.words + ')' : ''), bf(bd));
        if (base) boardSums(S, bd, sf, code); used = true;
      }
      if (p.ply) {
        const n = p.ply.n, sf = q * (n || H);
        put(row, ctx, 'BOARD|PLY', { kind: 'BOARD', part: 'PLY', grp: 'BOARD / SHEATHING', cost: 121, unit: 'SHT', lenKey: 'BOARD:PLY' }, sf, q + ' LF x ' + (n || H), n ? plf : plf.concat('CHECK: plywood with no SF factor: used the wall height'));
        if (base) S.plySf += sf; used = true;
      }
      for (const bt of p.batts) {
        const n = bt.n || H, sc = bt.sound ? { alt: true, scope: ctx.alt ? ctx.scope : 'batts' } : (ctx.alt ? ctx : { alt: false, scope: 'insul' });
        put(row, sc, 'BATTS|' + bt.k + '|WALLS', { kind: 'BATTS', part: bt.k, grp: 'INSULATION', cost: 161, unit: 'SF', where: 'WALLS' }, q * n, q + ' LF x ' + n, (bt.n || h) ? [] : hFlags);
        if (bt.sound) put(row, sc, 'SEALANT', { kind: 'SEALANT', part: 'SEALANT', grp: 'INSULATION', cost: 161, unit: 'LF' }, q, q + ' LF of sound-rated wall', ['CHECK: acoustical sealant = LF of sound-rated walls; order in tubes']);
        used = true;
      }
      if (p.sealant && !p.batts.some(b => b.sound)) { put(row, ctx.alt ? ctx : { alt: true, scope: 'batts' }, 'SEALANT', { kind: 'SEALANT', part: 'SEALANT', grp: 'INSULATION', cost: 161, unit: 'LF' }, q, q + ' LF', ['CHECK: acoustical sealant: order in tubes']); used = true; }
      if (p.colwrap && base) S.beadLf += (q / o.colPerim) * 4 * H;
      if (p.unknown.length) { const b = [...B.values()].filter(x => x.src.has(String(row.id == null ? row.code : row.id))).slice(0, 1); b.forEach(x => x.flags.add('CHECK: ' + p.unknown.join(', ') + ' in ' + tagOf(row) + ' is not ordered by these rules')); if (!b.length) used = false; }
      if (!used) put(row, ctx, 'ITEM|' + code + '|LF', { kind: 'ITEM', part: code, grp: 'FRAMING', cost: 141, unit: 'LF' }, q, q + ' LF as typed', ['CHECK: code not recognized, passed through as typed'].concat(pf));
    }

    /* finish the buckets: stick lengths (Ken's rule or the office's override), whole sticks / sheets */
    const lines = new Map();
    const add = (b, len, cut, qty, extra) => {
      const kind = b.kind, part = b.part, where = b.where || '';
      const id = [kind, part, len == null ? '' : len, cut || '', where, b.scope || ''].join('|');
      let l = lines.get(id);
      if (!l) {
        l = { id, grp: b.grp, kind, part, item: '', desc: '', len: len == null ? null : len, cut: cut || null, qty: 0, unit: b.unit, cost_code: b.cost, price: null, price_per: null,
          loc: '', alt: !!b.alt, scope: b.scope || null, off: false, src: [], calc: { basis: '', rule: '', waste: 0 }, flags: [], co: null, lenKeys: [], _where: where, _src: new Set(), _tags: new Set(), _basis: [], _flags: new Set() };
        lines.set(id, l);
      }
      l.qty += qty; b.src.forEach(s => l._src.add(s)); b.tags.forEach(s => l._tags.add(s)); l._basis.push(...b.basis); b.flags.forEach(f => l._flags.add(f));
      if (b.lenKey && !l.lenKeys.includes(b.lenKey)) l.lenKeys.push(b.lenKey);
      Object.assign(l.calc, extra || {});
      return l;
    };
    const ovr = k => { const v = k == null ? undefined : o.lenOverride[k]; return isNum(+v) && +v > 0 && v !== '' && v !== null ? +v : null; };
    /* buckets in key order, so a line made from two piece heights gets the same rule text and lenKeys whatever order the rows came in */
    for (const b of [...B.values()].sort((x, y) => natCmp(x.k, y.k))) {
      if (b.pieceH != null) { /* cut pieces: studs, CH studs, opening studs, vertical hat */
        const L = ovr(b.lenKey), s = L ? { len: L, cut: L >= b.pieceH - EPS ? Math.max(1, Math.floor(L / b.pieceH + EPS)) : 1 } : moStick(b.pieceH);
        if (L && L < b.pieceH - EPS) b.flags.add('CHECK: stick length ' + L + '\' set by hand is shorter than the ' + b.pieceH + '\' piece');
        add(b, s.len, s.cut, ceil(b.raw / s.cut), { rule: L ? 'length set by hand: ' + L + '\'' : 'Ken\'s stick rule: ' + b.pieceH + '\' piece -> ' + s.len + '\'' + (s.cut > 1 ? ' cut ' + s.cut : ''), waste: b.kind === 'STUD' ? o.studWaste : 0 });
      } else if (b.fixedLen != null) { /* layout rows: pieces already counted */
        const L = ovr(b.lenKey) || b.fixedLen;
        add(b, L, b.cut || 1, L !== b.fixedLen && b.lf ? ceil(b.lf / L) : b.raw, { rule: 'layout pieces' });
      } else if (b.stock) { /* LF in stock lengths: track, deflection track, J-track, joists, hat, CRC, RC */
        const L = ovr(b.lenKey) || o[b.stock];
        add(b, L, 1, ceil(b.raw / L), { rule: r2(b.raw) + ' LF / ' + L + '\' sticks', waste: b.kind === 'TRACK' ? o.trackWaste : 0 });
      } else if (b.hangLen != null) { /* gyp walls by Ken's hanging rules: sheets summed over the walls, + waste, rounded once */
        const l = add(b, b.hangLen, 1, ceil(b.raw * (1 + o.boardWaste / 100)), { rule: r2(b.raw) + ' sheets ' + (b.hangDir === 'laydown' ? 'laid down' : 'stand-up') + ' + ' + o.boardWaste + '% (How board is hung)', waste: o.boardWaste });
        l._hang = l._hang || { dir: b.hangDir, keys: new Set() }; (b.hangKeys || []).forEach(k => l._hang.keys.add(k));
      } else if (b.kind === 'BOARD') {
        const d = MO_BOARD[b.part], w = d.w, L = ovr(b.lenKey) || d.len || o.boardLen, sf = b.raw * (1 + o.boardWaste / 100);
        if (b.part === 'SL') b.flags.add('CHECK: shaftliner sold 2\' wide: confirm length');
        add(b, L, 1, ceil(sf / (w * L)), { rule: r2(b.raw) + ' SF + ' + o.boardWaste + '% / ' + w + 'x' + L, waste: o.boardWaste });
      } else add(b, null, 1, ceil(b.raw), { rule: 'as measured' });
    }
    /* fasteners and finishing: Ken's rules of thumb (calibrated on Dalling Hangar and First Watch): every one is a CHECK line */
    const rule = (grp, kind, part, cost, unit, qty, basis, flag, len) => {
      if (!(qty > 0)) return;
      const b = { kind, part, grp, cost, unit, src: new Set(['rule']), tags: new Set(), basis: [basis], flags: new Set([flag]), alt: false, scope: null };
      add(b, len == null ? null : len, 1, qty, { rule: 'rule of thumb' });
    };
    if (S.sf1 > 0) rule('FASTENERS', 'SCREWS', MO_ITEM.S114, 121, 'BX', Math.max(1, ceil(S.sf1 / 8000)), r2(S.sf1) + ' SF first layer / 8,000', 'CHECK: board screws: 1 per SF of first-layer board');
    if (S.sf2 > 0) rule('FASTENERS', 'SCREWS', MO_ITEM.S158, 121, 'BX', Math.max(1, ceil(S.sf2 / 5000)), r2(S.sf2) + ' SF face layers / 5,000', 'CHECK: board screws for face layers');
    if (S.studPcs > 0) rule('FASTENERS', 'SCREWS', MO_ITEM.PAN, 111, 'BX', Math.max(1, ceil(S.studPcs * 4 / 10000)), S.studPcs + ' studs x 4 / 10,000', 'CHECK: framing screws: 4 per stud');
    if (S.joistPcs > 0) rule('FASTENERS', 'SCREWS', MO_ITEM.HWH, 111, 'BX', Math.max(1, ceil(S.joistPcs * 8 / 5000)), S.joistPcs + ' joists x 8 / 5,000', 'CHECK: HWH screws: 8 per joist');
    if (S.plySf > 0) rule('FASTENERS', 'SCREWS', MO_ITEM.WING, 121, 'BX', Math.max(1, ceil(S.plySf / 1000)), r2(S.plySf) + ' SF ply / 1,000', 'CHECK: wing tek: 1 box per 1,000 SF of ply');
    if (S.finSf > 0) {
      rule('FINISHING', 'TAPE', MO_ITEM.TAPE, 131, 'ROLL', ceil(S.finSf * o.tapeLfPerSf / 500), r2(S.finSf) + ' SF finished x ' + o.tapeLfPerSf + ' LF / 500', 'CHECK: tape ' + o.tapeLfPerSf + ' LF per SF finished');
      rule('FINISHING', 'MUD', MO_ITEM.PLUS3, 131, 'CTN', ceil(S.finSf / o.mudSfPerCtn), r2(S.finSf) + ' SF finished / ' + o.mudSfPerCtn, 'CHECK: mud: 1 carton per ' + o.mudSfPerCtn + ' SF finished');
      rule('FINISHING', 'MUD', MO_ITEM.AP, 131, 'BKT', ceil(S.finSf / o.apSfPerBkt), r2(S.finSf) + ' SF finished / ' + o.apSfPerBkt, 'CHECK: all purpose (taping) mud: 1 bucket per ' + o.apSfPerBkt + ' SF finished');
      if (S.beadLf > 0) rule('FINISHING', 'CORNER BEAD', MO_ITEM.BEAD, 131, 'PCS', ceil(S.beadLf * 1.1 / o.beadLen), r2(S.beadLf) + ' LF of column corners + 10% / ' + o.beadLen + '\'',
        'CHECK: corner bead: col wraps assumed ' + o.colPerim + '\' around each column, 4 corners; other outside corners are not in the takeoff', o.beadLen);
      /* no column wraps: the takeoff has no corner count at all. A qty-0 CHECK line, so the builder asks for it and moSplit leaves it off the PO until a qty is typed. */
      else add({ kind: 'CORNER BEAD', part: MO_ITEM.BEAD, grp: 'FINISHING', cost: 131, unit: 'PCS', src: new Set(['rule']), tags: new Set(), basis: ['no corner count in the takeoff'],
        flags: new Set(['CHECK: corner bead: no count in takeoff']), alt: false, scope: null }, o.beadLen, 1, 0, { rule: 'no count in the takeoff: type the qty' });
    }
    /* Ken: one board length per board type when it is clearly the main order. A shorter length is ordered at the dominant length (the line with
       the most sheets of that board) when the dominant line has boardFoldMin (20) sheets or more AND the shorter one is boardFoldPct (10) % of
       the dominant count or less (2 x 8' with 40 x 12' folds; 6 + 6 never; small orders never). Same number of sheets (each short piece comes out
       of one longer sheet). Never across board types, never into a shorter length; the target line notes what was folded and the extra SF.
       foldOverride[<key>] = false keeps a length on its own line. */
    if (o.boardConsolidate !== false) {
      const by = {};
      for (const l of lines.values()) if (l.kind === 'BOARD' && l.len && l.qty > 0) (by[l.part + '|' + (l.scope || '')] = by[l.part + '|' + (l.scope || '')] || []).push(l);
      for (const L of Object.values(by)) {
        if (L.length < 2) continue;
        const w = (MO_BOARD[L[0].part] || {}).w || 4;
        const tgt = L.slice().sort((a, b) => b.qty - a.qty || b.len - a.len || natCmp(a.id, b.id))[0];
        for (const l of L.slice().sort((a, b) => a.len - b.len || natCmp(a.id, b.id))) {
          if (l === tgt || l.len >= tgt.len - EPS) continue;
          const key = 'FOLD:' + l.part + '@' + l.len + (l._where ? '|' + l._where : ''), extra = l.qty * w * (tgt.len - l.len);
          if (o.foldOverride[key] === false) continue;
          if (!(tgt.qty >= o.boardFoldMin - EPS && l.qty <= tgt.qty * o.boardFoldPct / 100 + EPS)) continue;
          tgt.qty += l.qty; l._src.forEach(x => tgt._src.add(x)); l._tags.forEach(x => tgt._tags.add(x)); tgt._basis.push(...l._basis);
          l._flags.forEach(f => tgt._flags.add(f)); l.lenKeys.forEach(k => { if (!tgt.lenKeys.includes(k)) tgt.lenKeys.push(k); });
          if (l._hang && tgt._hang) l._hang.keys.forEach(k => tgt._hang.keys.add(k));
          tgt._flags.add(l.len + '\' x ' + l.qty + ' folded into ' + tgt.len + '\' (+' + r2(extra) + ' SF); to order them apart set foldOverride["' + key + '"] = false');
          (tgt._folded = tgt._folded || []).push({ key, len: l.len, qty: l.qty, extra_sf: r2(extra), dir: l._hang ? l._hang.dir : null });
          lines.delete(l.id);
        }
      }
    }
    /* names, descriptions, prices, the contract switches */
    const prices = o.prices && typeof o.prices === 'object' ? o.prices : null, pkeys = prices ? Object.keys(prices) : [];
    const out = [];
    for (const l of lines.values()) {
      if (!(l.qty > 0) && !(l.kind === 'CORNER BEAD' && l.qty === 0)) continue;
      const bd = l.kind === 'BOARD' ? MO_BOARD[l.part] : null;
      l.item = String(o.codeMap[l.part] || (bd ? bd.name : l.kind === 'BATTS' ? (l.part === 'SB' ? MO_ITEM.SB : l.part.replace(/^R/, 'R-')) : l.kind === 'SEALANT' ? MO_ITEM.SEALANT : l.part));
      const word = { STUD: 'STUD', 'CH STUD': 'CH STUD', JOIST: 'JOIST', TRACK: 'TRACK', 'DEFLECTION TRACK': 'DEFLECTION TRACK', 'J-TRACK': 'J-TRACK', HAT: 'HAT CHANNEL', CRC: 'CRC', RC: 'RC',
        'FLAT STRAP': 'FLAT STRAP', BATTS: 'BATT' }[l.kind] || '';
      l.desc = (l.item + (word && l.item.toUpperCase().indexOf(word) < 0 ? ' ' + word + (l.kind === 'BATTS' ? 'S' : '') : '') + (l._where ? ' (' + l._where + ')' : '') +
        (bd ? ' ' + bd.w + 'x' + l.len : '') + (l.cut > 1 ? ' CUT ' + l.cut : '')).trim();
      l.src = [...l._src].sort(natCmp); l.loc = [...l._tags].sort(natCmp).join(', ').slice(0, 60);
      l.calc.basis = l._basis.slice().sort(natCmp).join('; ');
      l.flags = [...l._flags].sort(); l.lenKeys.sort(natCmp);
      if (l.scope) {
        l.off = !o.scope[l.scope];
        if (l.off) l.flags.push(l.scope === 'insul' ? 'Thermal insulation: off the PO until the contract has it in base (switch "Insulation in contract")' : 'Add alternate: off the PO until the alternate is accepted');
      }
      if (prices) {
        const k = prices[l.item] != null ? l.item : pkeys.find(x => x.toUpperCase() === l.item.toUpperCase());
        const pv = k != null ? prices[k] : null, pr = pv != null && typeof pv === 'object' ? +pv.price : +pv;
        if (pv != null && isNum(pr)) { l.price = pr; l.price_per = (typeof pv === 'object' && pv.per) || (l.grp === 'FRAMING' && l.unit !== 'EA' ? 'LF' : l.grp === 'BOARD / SHEATHING' || l.grp === 'INSULATION' ? 'SF' : 'EA'); }
        else l.flags.push('CHECK: not on quote');
      }
      if (l._hang) l.calc.hang = { dir: l._hang.dir, keys: [...l._hang.keys].sort(natCmp) };
      if (l._folded) l.calc.folded = l._folded;
      delete l._src; delete l._tags; delete l._where; delete l._basis; delete l._flags; delete l._hang; delete l._folded;
      out.push(l);
    }
    out.sort((a, b) => MO_GRP.indexOf(a.grp) - MO_GRP.indexOf(b.grp) || (a.off - b.off) || MO_KIND.indexOf(a.kind) - MO_KIND.indexOf(b.kind) ||
      natCmp(a.part, b.part) || (b.len || 0) - (a.len || 0) || natCmp(a.id, b.id));
    return out;
  }
  function boardSums(S, bd, sf, code) {
    const d = MO_BOARD[bd.k];
    if (!d || !d.fin) { S.sf1 += sf; return; }
    S.finSf += sf;
    const lay = /\sHH\d|\sFT\d/i.test(' ' + code) || bd.n >= 30 ? 2 : 1;
    S.sf1 += sf / lay; S.sf2 += sf * (lay - 1) / lay;
  }

  /* Ken's PO tab split. Only lines that go on the PO (off = false). 35 lines a tab (template rows 15-49). */
  const MO_TABS = [['studs', 'Studs, headers, jambs'], ['track', 'Track and framing accessories'], ['board', 'Board and finishing'], ['insul', 'Insulation']];
  function moCat(l) {
    if (l.grp === 'FRAMING' && /^(STUD|CH STUD|JOIST|HEADER|JAMB)$/.test(l.kind)) return 'studs';
    if (l.grp === 'FRAMING' || (l.grp === 'FASTENERS' && l.cost_code === 111)) return 'track';
    if (l.grp === 'INSULATION') return 'insul';
    return 'board';
  }
  function moSplit(lines, o) {
    o = plainObj(o); const start = Math.max(1, Math.floor(+o.start || 1)), max = Math.max(1, Math.floor(+o.max || 35));
    const by = {}; (lines || []).filter(l => l && !l.off && l.qty > 0).forEach(l => (by[moCat(l)] = by[moCat(l)] || []).push(l));
    const tabs = []; let n = start;
    for (const [cat, title] of MO_TABS) {
      const L = by[cat]; if (!L) continue;
      for (let i = 0; i < L.length; i += max) {
        const cont = i > 0;
        tabs.push({ no: String(n++).padStart(3, '0'), cat, title: title + (cont ? ' (continued)' : ''), lines: L.slice(i, i + max), cont,
          flags: L.length > max ? ['CHECK: ' + title.toLowerCase() + ' has ' + L.length + ' lines, more than ' + max + ' fit on one PO tab: ' + (cont ? 'overflow from the tab before' : 'the rest go on the next tab')] : [] });
      }
    }
    return tabs;
  }
  /* cells of the PO template (Start Here + each 00x tab); PR 2 writes them into the .xlsx / PDF */
  function moToPoTabs(tabs, hdr) {
    const h = plainObj(hdr), v = plainObj(h.vendor), s = x => (x == null ? '' : String(x));
    const startHere = { D4: s(h.job_name), D5: s(h.job_no), D6: s(h.addr1), D7: s(h.addr2), D8: s(h.pm), D9: s(h.pm_title), D10: s(h.requested_by), D11: s(h.ordered_by), D12: s(h.site_contact), D13: s(h.site_phone) };
    return {
      startHere,
      tabs: (tabs || []).map(t => ({
        sheet: t.no, po_no: (s(h.job_no) ? s(h.job_no) + '-' : '') + t.no,
        cells: { B5: s(v.name), B6: s(v.addr1), B7: s(v.city), B8: s(v.phone), C11: s(h.vendor_contact), A13: s(h.date_ordered), C13: s(h.date_wanted), B50: s(h.note) },
        rows: t.lines.slice(0, 35).map((l, i) => ({ r: 15 + i, A: l.qty, B: l.desc || l.item, G: l.len ? l.len + '\'' : '', H: l.cost_code, I: isNum(l.price) ? l.price : null, J: l.loc || '' })),
        line_ids: t.lines.slice(0, 35).map(l => l.id)
      }))
    };
  }
  /* Vendors list (office_settings 'vendors' = [{name, addr1, city, phone, contact, email, area, note}]).
     area: 'main' (or empty) = Alpha's Salt Lake suppliers; 'ID' / 'NV' = a regional branch. note = shown on the Vendors page only.
     Where each one is used (Ken, Nov 30 2026):
       main  Utah, and Nevada out to Elko, Winnemucca and Wendover (the main suppliers deliver that far), and any job whose place the app can't read
       NV    the Reno branches: Nevada jobs past Elko / Winnemucca (Reno, Sparks, Carson City, Fallon, Fernley, Lovelock ...)
       ID    Idaho jobs: the branch in the job's town; no branch in that town -> the Idaho Falls branch; Twin Falls-area towns (Jerome, Filer,
             Burley, Buhl, Kimberly, Rupert, Wendell, Gooding) count as Twin Falls
     moVendorArea(v) -> 'main' | 'ID' | 'NV'     moVendorTown(v) -> 'Filer' from 'Filer, ID 83328'
     moJobPlace(job) -> {state, town, area}  from the job's address and name; area = which vendors serve it ('main' | 'ID' | 'NV')
     moVendor(sup, list, job) -> {v, sure, why, options}
       v       the vendor, or null when it can't tell (never a guess between two)
       sure    false = say so and let a person pick
       why     'exact' | 'only' (one vendor by that name) | 'main' | 'town' | 'idaho-falls' | 'other-area' | 'ambiguous' | 'none'
       options every vendor that fits the name (for the picker)
     An exact full regional name ('FBM (Reno)') always wins, and a name only one vendor has (LKL, Quality Truss) is that vendor anywhere.
     A supplier with no branch in the job's area falls back to its main (Salt Lake) store. */
  const MO_STATES = { UTAH: 'UT', IDAHO: 'ID', NEVADA: 'NV', WYOMING: 'WY', ARIZONA: 'AZ', COLORADO: 'CO', MONTANA: 'MT', OREGON: 'OR', CALIFORNIA: 'CA', 'NEW MEXICO': 'NM', WASHINGTON: 'WA' };
  const MO_ST = Object.keys(MO_STATES).map(k => MO_STATES[k]);
  /* towns the app knows by name (so "975 Terminal Way, Elko" or "TOWNEPLACE SUITES IDAHO FALLS" works without a state) */
  const MO_TOWNS = {
    'ELKO': 'NV', 'SPRING CREEK': 'NV', 'CARLIN': 'NV', 'WELLS': 'NV', 'WINNEMUCCA': 'NV', 'BATTLE MOUNTAIN': 'NV', 'WEST WENDOVER': 'NV', 'WENDOVER': 'UT', 'JACKPOT': 'NV', 'ELY': 'NV',
    'RENO': 'NV', 'SPARKS': 'NV', 'CARSON CITY': 'NV', 'FALLON': 'NV', 'FERNLEY': 'NV', 'LOVELOCK': 'NV', 'MINDEN': 'NV', 'GARDNERVILLE': 'NV', 'DAYTON': 'NV', 'YERINGTON': 'NV',
    'POCATELLO': 'ID', 'IDAHO FALLS': 'ID', 'TWIN FALLS': 'ID', 'BOISE': 'ID', 'MERIDIAN': 'ID', 'NAMPA': 'ID', 'REXBURG': 'ID', 'BLACKFOOT': 'ID', 'JEROME': 'ID', 'FILER': 'ID',
    'BURLEY': 'ID', 'BUHL': 'ID', 'KIMBERLY': 'ID', 'RUPERT': 'ID', 'WENDELL': 'ID', 'GOODING': 'ID', 'AMERICAN FALLS': 'ID', 'RIGBY': 'ID', 'CHUBBUCK': 'ID', 'PRESTON': 'ID' };
  /* Nevada towns the Salt Lake (main) suppliers deliver to; the rest of Nevada is Reno's */
  const MO_NV_MAIN = ['ELKO', 'SPRING CREEK', 'CARLIN', 'WELLS', 'WINNEMUCCA', 'BATTLE MOUNTAIN', 'WEST WENDOVER', 'WENDOVER', 'JACKPOT', 'ELY'];
  /* Idaho towns served from a nearby branch town */
  const MO_ID_NEAR = { 'JEROME': 'TWIN FALLS', 'FILER': 'TWIN FALLS', 'BURLEY': 'TWIN FALLS', 'BUHL': 'TWIN FALLS', 'KIMBERLY': 'TWIN FALLS', 'RUPERT': 'TWIN FALLS', 'WENDELL': 'TWIN FALLS', 'GOODING': 'TWIN FALLS',
    'CHUBBUCK': 'POCATELLO', 'AMERICAN FALLS': 'POCATELLO', 'BLACKFOOT': 'POCATELLO', 'REXBURG': 'IDAHO FALLS', 'RIGBY': 'IDAHO FALLS' };
  const moRe = x => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function moVendorArea(v) { const a = String((v && v.area) || '').trim().toUpperCase(); return a && a !== 'MAIN' ? a : 'main'; }
  function moVendorTown(v) { return String((v && (v.town || v.city)) || '').split(',')[0].replace(/\d+/g, '').trim(); }
  function moJobPlace(job) {
    const U = (String((job && job.addr) || '') + ' / ' + String((job && job.name) || '')).toUpperCase();
    let town = '';
    Object.keys(MO_TOWNS).sort((a, b) => b.length - a.length).some(t => new RegExp('\\b' + moRe(t) + '\\b').test(U) && (town = t));
    const m = U.match(new RegExp(',\\s*(' + MO_ST.join('|') + ')\\b')) || U.match(new RegExp('\\b(' + MO_ST.join('|') + ')\\s+\\d{5}\\b'));
    let state = m ? m[1] : '';
    if (!state) Object.keys(MO_STATES).some(k => new RegExp('\\b' + k + '\\b').test(U.replace(/IDAHO FALLS/g, '')) && (state = MO_STATES[k]));
    if (!state && town) state = MO_TOWNS[town];
    if (town && MO_TOWNS[town] !== state && state) town = '';
    const area = state === 'ID' ? 'ID' : state === 'NV' && !(town && MO_NV_MAIN.includes(town)) ? 'NV' : 'main';
    return { state, town, area };
  }
  function moVendor(sup, list, job) {
    const norm = x => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const base = x => norm(String(x || '').replace(/\([^)]*\)\s*$/, ''));
    const L = (Array.isArray(list) ? list : []).filter(v => v && v.name), k = norm(sup), kb = base(sup);
    if (!k) return { v: null, sure: false, why: 'none', options: [] };
    const ex = L.filter(v => norm(v.name) === k);
    if (ex.length === 1 && moVendorArea(ex[0]) !== 'main') return { v: ex[0], sure: true, why: 'exact', options: ex };
    const fit = L.filter(v => { const b = base(v.name); return b === kb || (kb.length >= 2 && (b.startsWith(kb) || kb.startsWith(b))); });
    if (!fit.length) return { v: null, sure: false, why: 'none', options: [] };
    if (fit.length === 1) return { v: fit[0], sure: true, why: 'only', options: fit };
    const P = moJobPlace(job), one = (C, why) => {
      if (C.length === 1) return { v: C[0], sure: true, why, options: fit };
      const same = C.filter(v => base(v.name) === kb); if (same.length === 1) return { v: same[0], sure: true, why, options: fit };
      return null;
    };
    const ambiguous = { v: null, sure: false, why: 'ambiguous', options: fit };
    if (P.area === 'main') {
      const main = fit.filter(v => moVendorArea(v) === 'main');
      if (main.length) return one(main, 'main') || ambiguous;
      return { v: null, sure: false, why: 'other-area', options: fit };
    }
    const reg = fit.filter(v => moVendorArea(v) === P.area);
    if (!reg.length) { const main = fit.filter(v => moVendorArea(v) === 'main'); return (main.length && one(main, 'main')) || { v: null, sure: false, why: 'other-area', options: fit }; }
    const inTown = t => reg.filter(v => moVendorTown(v).toUpperCase() === t);
    if (P.town) { const near = MO_ID_NEAR[P.town];
      const r = one(inTown(P.town), 'town') || (near && one(inTown(near), 'town')); if (r) return r; }
    if (P.area === 'ID') { const r = one(inTown('IDAHO FALLS'), 'idaho-falls'); if (r) return r; }
    return one(reg, 'only') || ambiguous;
  }
  return { MO_VERSION, MO_DEF, MO_GRP, MO_KIND, MO_BOARD, MO_ITEM, MO_MISSING, MO_TABS, moStick, moDepth, moTrackOf, moDeflOf, moParse, moBuild, moSplit, moCat, moToPoTabs,
    moHang, moCourses, moHangRows, moHangKey, moVendor, moVendorArea, moVendorTown, moJobPlace };
});
})(__mo);
export const MatOrder = __mo.exports;

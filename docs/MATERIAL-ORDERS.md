# Material orders from the takeoff

The office builds purchase orders (POs) for a won job from its takeoff instead of typing them. This is being built in 3 PRs:

1. **PR 1 (this one)**: the pure logic in `lib/matorder.js`, its tests (`.github/scripts/matorder-test.js`), and the proposed table (`docs/material-orders.sql`, not run yet). No screens and no connector changes.
2. **PR 2**: connector tools `get_material_orders` / `draft_material_order` and the PO `.xlsx` / PDF export. They use this module as it is.
3. **PR 3**: the screens in `index.html` (Materials tab: Orders list, order builder, review / export, Mark sent).

`lib/matorder.js` has no DOM, database, network, clock or randomness, so the same takeoff always gives the same order. It never does dollar math. It only carries quote prices through when they are given.

## Loading it

| Where | How | Name |
|---|---|---|
| App (PR 3) | `<script src="lib/matorder.js"></script>` (and add it to the `sw.js` cache) | `window.MatOrder` |
| Node, tests | `require('../../lib/matorder.js')` | `module.exports` |
| Deno / ES module (connector, PR 2) | `import '<path>/lib/matorder.js'` | `globalThis.MatOrder` (there is no `module` there, so the file attaches itself to `globalThis`) |

Interface version: `MO_VERSION = 1`. PRs 2 and 3 build on the shapes below. Any change to them must bump `MO_VERSION`.

## `moBuild(rows, opts)` → `lines[]`

**rows**: takeoff rows exactly as `tkRows()`, the connector's `get_takeoff_rows` or the bid sheet TAKEOFF tab give them:
`{id, sec, code, desc?, qty, unit: 'LF'|'SF'|'EA', h?, pcs?, marks?, note?}`.
`h` is the height in feet. A height in the code (`HT11`) wins over `h`, because `tkRows` evens `h` up. `pcs` is the piece count a layout already made (joists, CRC, ACT…), and it is used as is. `marks` (or the `note` "3 marks at 12'" of a height split) is the number of wall runs, which gives the end studs. Without it, the module assumes 1 run per 10 LF.

**opts** (all optional). This is what PR 3 stores in `material_orders.settings` per order and remembers per job:

| key | default | what |
|---|---|---|
| `sp`, `chSp` | 16, 24 | stud / CH stud spacing (in.) |
| `studWaste`, `trackWaste`, `boardWaste` | 0, 0, 5 | % |
| `boardStock` | `'4x12'` | `4x8`, `4x9`, `4x10`, `4x12` or `4x14` |
| `mil`, `flange` | `'33'`, `'162'` | used when a slash-form code has no gauge (flagged CHECK) |
| `trackLen`, `deflLen`, `hatLen`, `joistLen`, `crcLen`, `rcLen`, `beadLen` | 20, 10, 12, 20, 16, 12, 10 | stock lengths (ft). Rob-style orders use `trackLen: 10`. |
| `tapeLfPerSf`, `mudSfPerCtn`, `apSfPerBkt` | 0.37, 250, 1100 | finishing rules of thumb |
| `openLf`, `studsPerOpening`, `colPerim` | 5.8, 4, 10 | header / sill track LF per opening, studs per opening when the code has no `(n)`, feet around each column wrap |
| `scope` | `{insul:false, batts:false, act:false, wood:false, alt:false}` | contract switches. `true` means it is in the contract and goes on the PO. `insul` = thermal insulation in base. `batts` = sound batts and sealant alternate accepted. `act` = ACT alternate. `wood` = wood blocking / backing alternate. `alt` = any other row in the ALTERNATES section. |
| `codeMap` | `{}` | per-job vendor item names, keyed by `part` (`'DG'`, `'250VS125-18'`, `'R13'`, `'7/8 Hat-20G'`…). Without an entry, the name is the MASTER QUOTES / Material Quote Request name. |
| `lenOverride` | `{}` | stick lengths the office typed, keyed by a line's `lenKeys`. PR 3 keeps these per job. |
| `prices` | `null` | `{<item>: number | {price, per}}` from MASTER QUOTES column D. Carried through only. When given, a line with no price gets `CHECK: not on quote`. |

**line**: each line has exactly these fields:

| field | meaning |
|---|---|
| `id` | stable key, unique in the result, e.g. `STUD\|362S162-43\|12\|1\|\|`. The same takeoff and settings give the same ids. |
| `grp` | `FRAMING`, `BOARD / SHEATHING`, `INSULATION`, `FINISHING` or `FASTENERS` (the vendor quote's sections). There is no shaft section: CH studs and J-track are FRAMING, and shaftliner is BOARD. |
| `kind` | `STUD`, `CH STUD`, `JOIST`, `TRACK`, `DEFLECTION TRACK`, `J-TRACK`, `HAT`, `CRC`, `RC`, `FLAT STRAP`, `LAYOUT`, `ITEM` (passed through as typed), `BOARD`, `ACT`, `BATTS`, `SEALANT`, `TAPE`, `MUD`, `CORNER BEAD` or `SCREWS` |
| `part` | canonical code: `362S162-43`, `362T125-43`, `362CST250-43`, `GYP`, `DG`, `SL`, `PLY`, `R13`, `SB`… |
| `item` | vendor item name (`codeMap[part]`, otherwise the MASTER QUOTES name: the part code for metal, `5/8" DRYWALL`, `5/8" DENSGLASS SHEATHING`, `1" SHAFTLINER`, `3/4PLY`, `R-13`, `7/8 Hat-20G`…) |
| `desc` | the PO description, e.g. `362S162-43 STUD`, `362S162-43 STUD CUT 3`, `5/8" DRYWALL 4x12`, `R-19 BATTS (CEILINGS)` |
| `len` | stick or board length in feet, or `null` |
| `cut` | pieces per stick (1, or 2+ for short pieces) |
| `qty` | whole number |
| `unit` | `PCS` (sticks), `SHT`, `BX`, `ROLL`, `CTN`, `BKT`, `LF`, `SF` or `EA` |
| `cost_code` | 111 framing, 121 board, 131 finishing, 141 misc / passed through, 161 insulation |
| `price` | the quote price, or `null`. It is never multiplied. |
| `price_per` | `LF` (metal), `SF` (board, batts), `EA`, or `null` |
| `loc` | takeoff tags for the PO location column (`P1, P2`) |
| `alt` | `true` for an add-alternate item: sound batts and sealant, ACT, wood, or anything in the ALTERNATES section |
| `scope` | `null`, or the contract switch that controls the line: `insul`, `batts`, `act`, `wood` or `alt` |
| `off` | `true` = kept **off** the PO because its switch is off. The screens show it grey. Alternates and thermal insulation are off by default. |
| `src` | takeoff row ids it came from, sorted. `['rule']` for rule-of-thumb lines. |
| `calc` | `{basis, rule, waste}`: the arithmetic in words, for the builder's "how" popover |
| `flags` | `['CHECK: …']` = yellow in the builder. A line that is off also carries a plain note saying why. |
| `co` | `null`. PR 3 sets `'CO-03'` for change-order lines. |
| `lenKeys` | the `lenOverride` keys for this line. When the office edits the stick length, set `lenOverride[k] = len` for each key and build again. |

## `moSplit(lines, {start: 1, max: 35})` → `tabs[]`

Ken's PO tab split, using only lines with `off: false`:
`[{no: '001', cat, title, lines: [...max 35], cont, flags}]`.

| cat | what |
|---|---|
| `studs` | studs, CH studs, joists, headers, jambs |
| `track` | track, deflection / J-track, hat, CRC, strap, layout pieces, passed-through items, framing screws (cost 111) |
| `board` | board and sheathing, finishing, board screws |
| `insul` | insulation (only when thermal is in contract or the batts alternate was accepted) |

Empty categories are skipped. Numbers run on from `start` (the job's next free PO #). If a category has more than 35 lines, the rest go on the next tab (`cont: true`) and every tab of that category gets a `CHECK:` flag, so the office decides where the overflow goes.

## `moToPoTabs(tabs, hdr)` → template cells

The cells of `ALPHA DRYWALL PO's 001-100 TEMPLATE`, for PR 2's `.xlsx` / PDF writer:

```
hdr = {job_no, job_name, addr1, addr2, pm, pm_title, requested_by, ordered_by, site_contact, site_phone,
       vendor: {name, addr1, city, phone}, vendor_contact, date_ordered, date_wanted, note}
→ {startHere: {D4..D13},
   tabs: [{sheet: '001', po_no: '331-001',
           cells: {B5, B6, B7, B8 (vendor), C11 (vendor contact), A13 (order date), C13 (date wanted), B50 (note)},
           rows: [{r: 15..49, A: qty, B: description, G: "12'", H: cost code, I: price or null, J: location}],
           line_ids}]}
```

Dates are passed through as given (ISO strings). PR 2 formats them. The template cells for ship via and exact time needed were not confirmed from the `.xlsx` copy, so they are not mapped here.

## `moParse(code, row, opts)`, `moStick(ft)`

`moParse` reads one takeoff code. It understands Ken's Tag Legend form (`P1 362S162-43 HT11 GYP21 R13 FR8`, `OPNG 362S162-43(36) HT11`, `COLWRAP 250VS125-18 HT16 GYP32 HH32 FT16`, `XS1 DG32 FT16 HT16`, `JOIST 800S200-54`, `BKG FS200-33`, `DECK 3/4PLY1`, `SH1 250CH-25 HT12 SL12`, `(3)CRC`, `CST` / `SLT`) and the older slash form (`W1 …-3.5X12'/CMNTX1'/GX20'/SNDX10'/FRM 5.5`, `X2` = doubled). The first word is the row's own tag, so `DW1` is never read as a 1' height. In the slash form, `TYP G3` is a wall type, not board.

`moStick` is Ken's stick rule. At 10' and over, it rounds up to even feet (11' → 12', 19.4' → 20'). Under 10', it orders the shortest even stick of at least 10' that holds a whole number of pieces, and writes the cut (4' → 12' cut 3, 6' → 12' cut 2, 7'-1" → 16' cut 2, 3'-2" → 10' cut 3).

## Quantity rules

| Family | Rule |
|---|---|
| Studs | pcs = LF × 12 / spacing + 1 per run. Doubled (`X2`, `BOXED`, `DBL`) × 2, plus waste. Length by `moStick(height)`, or the office's override. A typed stick shorter than the piece is flagged CHECK. `(n)` in the code = n pieces (flagged). |
| Openings (`OPNG … (n)`) | the n studs at the row height (4 per opening without `(n)`), plus 5.8 LF of header / sill track per opening (CHECK) |
| Track | 2 × LF, or 1 × LF plus the deflection track (`CST`, `SLT`, or a `…CST…` part) in 10' sticks. Whole 20' sticks. A track part written in the code wins. Viper studs get Viper track. |
| Shaft | CH studs at 24" OC and J-track (2 × LF) with the metal. Shaftliner (`SL`, `LINER`, `LNR`) with the board, 2' wide. All flagged CHECK. |
| Joists / layout rows | `JOIST <part>` LF / 20'. Layout rows (`tkFrRows`) use their own `pcs`, at the stock length in the row text, else the layout's average length (CHECK). Layout EA rows (hanger wire, clips) pass through. |
| Hat | LF / 12'. With a height in the code (a furring wall), it runs up the wall like studs (CHECK). |
| CRC / RC in a wall code | `(n)CRC` = n × LF in 16' sticks, `(n)RC` = n × LF in 12' sticks (CHECK) |
| Flat strap | LF as measured |
| Board | SF = LF × n (or SF × n), + 5% waste, / stock SF. One line per board type: GYP / bare G, DG / DNS, SL, TB, MR, HI, CMNT, OSB. Ply: `PLY` (base, 4x8). `FTP` (fire-treated plywood backing) is the wood alternate. Slash-form `FRT PLY` is base but flagged CHECK. |
| Insulation | wall batts = LF × height (`WALLS`), SF rows = SF (`CEILINGS`), on separate lines. R-values are thermal: off until `scope.insul`. Sound batts (`SB<n>`, `SAB`, `SNDX`) and acoustical sealant (LF of the sound-rated walls) are the batts alternate. |
| ACT, wood | alternates (`act`: any ACT code and the rest of that ACT layout; `wood`: WOOD, BLOCKING, 2X, NAILER, FTP) |
| Fasteners | `#6x1-1/4"` boxes from first-layer SF / 8,000. `#6x1-5/8"` from face-layer SF / 5,000 (2 layers when `HH`/`FT` is in the code or n ≥ 30). Framing screws 4 per stud / 10,000. HWH 8 per joist / 5,000. Wing tek per 1,000 SF ply. All CHECK. |
| Finishing | tape 0.37 LF per finished SF / 500' rolls. Plus 3 1 carton per 250 SF. All purpose 1 bucket per 1,100 SF. Corner bead from column wraps (LF / 10' per column × 4 corners × height + 10%). All CHECK. DG is counted as finished, as on Dalling, where it was the interior type X face. |
| Anything else | passed through as typed, with `CHECK: code not recognized` or `CHECK: passed through as typed`. A slash part the rules don't order (`/SHT MTLX4'`) is named in a CHECK. |

`MO_MISSING` lists what a takeoff never gives (headers and jambs, rim track, angles, Simpson hardware, TOW, firestop). The builder shows it on every order.

## How close it gets (tests guard these numbers)

**328 Dalling Hangar** compared with the three real POs (328-001 / 002 / 003, read with the app's own `poParse`), with thermal insulation in contract as it was on that job:

- **16 of 32 lines within 10% (50%)**, 21 within 25% (66%).
- **On the 24 lines the takeoff can produce: 16 match (67%), 21 within 25% (88%).**
- The test fails if this drops below 15 of 32 matches, below 63% of the producible lines, or if any line the design counted as a match stops matching.
- The design counted 15. The extra match is tape (11 vs 10 rolls), which is exactly 10% over: the prototype's floating-point compare put it just outside 10%.
- Misses: 8 lines aren't in any takeoff row (2 headers, rim track, angle, CS16, RCKW3, Titen HD, TOW). Both board-screw lines are 2 boxes vs 1. Interior gyp is 68 vs 20 sheets: PO 002 looks like a partial first delivery.
- Close: 362S162-43 (1,508 vs 1,640 LF: 12' sticks for 11' walls where Ken ordered 10'; use `lenOverride`), col-wrap studs (76%), 250 track (4 vs 5), R-13 (124%), R-19 walls (118%).

**326 First Watch Remodel** (family totals from PO#2-#4; the PDF text is out of order):

- stud LF 3,196 vs 3,092 (103%)
- 10' track 930 vs 920 LF (101%)
- 5/8 X 83 vs 70 sheets (119%; the prototype gave 90)
- tape 3 vs 3, framing screws 1 vs 1, Plus 3 16 vs 16, all purpose 4 vs 4
- midwall posts 15 vs 15 (passed through)
- corner bead not produced (no corner count in the takeoff)
- sound batts and sealant are alternates and stay off

## Not verified here

- The live takeoff of either job. The fixtures are the rows sent to the bid sheets.
- That Supabase's function deploy bundles a file outside `supabase/functions/` when it is imported. If not, PR 2 copies the file in at build time, like `build-mcp-lib.js` does for `app_lib.js`.
- The PO template cells for ship via / time needed (not in the design's cell list).
- `docs/material-orders.sql` has not been run on any database, including a local one.

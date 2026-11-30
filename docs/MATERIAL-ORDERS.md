# Material orders from the takeoff

The office builds purchase orders (POs) for a won job from its takeoff instead of typing them. This is being built in 3 PRs:

1. **PR 1 (merged, #150)**: the pure logic in `lib/matorder.js`, its tests (`.github/scripts/matorder-test.js`), and the proposed table (`docs/material-orders.sql`, not run yet). No screens and no connector changes.
2. **PR 2**: fixes from the IFA Elko test (long-word codes, gyp on wood walls by others, corner bead), the PO `.xlsx` / PDF export in Alpha's real template (`lib/po-xlsx.js`), and the connector tools `get_material_orders` / `draft_material_order`. Same interface, `MO_VERSION` still 1.
3. **PR 3**: the screens in `index.html` (Materials tab: Orders list, order builder, review / export, Mark sent).

`lib/matorder.js` has no DOM, database, network, clock or randomness, so the same takeoff always gives the same order. It never does dollar math. It only carries quote prices through when they are given.

## Loading it

| Where | How | Name |
|---|---|---|
| App (PR 3) | `<script src="lib/matorder.js"></script>` (and add it to the `sw.js` cache) | `window.MatOrder` |
| Node, tests | `require('../../lib/matorder.js')` | `module.exports` |
| Deno / ES module | `import '<path>/lib/matorder.js'` | `globalThis.MatOrder` (there is no `module` there, so the file attaches itself to `globalThis`) |
| Connector (edge function `mcp`) | `import { MatOrder } from './matorder_lib.js'` | a generated copy made by `node .github/scripts/build-mcp-lib.js` (a deploy only bundles files under `supabase/functions/mcp/`). `mcp-test.js` fails when the copy differs from `lib/matorder.js`. |

Interface version: `MO_VERSION = 1`. PRs 2 and 3 build on the shapes below. Any change to them must bump `MO_VERSION`.

## `moBuild(rows, opts)` → `lines[]`

**rows**: takeoff rows exactly as `tkRows()`, the connector's `get_takeoff_rows` or the bid sheet TAKEOFF tab give them:
`{id, sec, code, desc?, qty, unit: 'LF'|'SF'|'EA', h?, pcs?, marks?, note?}`.
`h` is the height in feet. A height in the code (`HT11`) wins over `h`, because `tkRows` evens `h` up. `pcs` is the piece count a layout already made (joists, CRC, ACT…), and it is used as is. `marks` (or the `note` "3 marks at 12'" of a height split) is the number of wall runs, which gives the end studs. Without it, the module assumes 1 run per 10 LF. Optional, for How board is hung (not given by `tkRows` today): `runs` (each wall's own length, ft), `openings` (`[{w, sill, head}]`), `pieces` (strip heights of a partial wall) and `hang` (`'standup'` / `'laydown'`).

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
| `hang` | `true` | Ken's hanging rules for gyp walls (see "How board is hung"). They are also off when `boardStock` is given or `lenOverride['BOARD:GYP']` is set: the office picked one stock, so gyp uses the flat SF / stock math. |
| `laydownLen` | 12 | sheet length for laid-down courses |
| `boardConsolidate`, `boardFoldPct`, `boardFoldMin`, `foldOverride` | `true`, 10, 20, `{}` | one board length per board type (see "One board length per board type") |
| `hangOverride` | `{}` | per-wall board direction typed by the office, `{'HANG:<takeoff row id>': 'standup' \| 'laydown'}`. PR 3 keeps it per job, like `lenOverride`. |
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
| `qty` | whole number (0 only on the corner-bead CHECK line when the takeoff has no corner count) |
| `unit` | `PCS` (sticks), `SHT`, `BX`, `ROLL`, `CTN`, `BKT`, `LF`, `SF` or `EA` |
| `cost_code` | 111 framing, 121 board, 131 finishing, 141 misc / passed through, 161 insulation |
| `price` | the quote price, or `null`. It is never multiplied. |
| `price_per` | `LF` (metal), `SF` (board, batts), `EA`, or `null` |
| `loc` | takeoff tags for the PO location column (`P1, P2`) |
| `alt` | `true` for an add-alternate item: sound batts and sealant, ACT, wood, or anything in the ALTERNATES section |
| `scope` | `null`, or the contract switch that controls the line: `insul`, `batts`, `act`, `wood` or `alt` |
| `off` | `true` = kept **off** the PO because its switch is off. The screens show it grey. Alternates and thermal insulation are off by default. |
| `src` | takeoff row ids it came from, sorted. `['rule']` for rule-of-thumb lines. |
| `calc` | `{basis, rule, waste}`: the arithmetic in words, for the builder's "how" popover. Gyp lines hung by Ken's rules also carry `calc.hang = {dir: 'standup' \| 'laydown', keys: ['HANG:<row id>', ...]}` |
| `flags` | `['CHECK: …']` = yellow in the builder. A line that is off also carries a plain note saying why. |
| `co` | `null`. PR 3 sets `'CO-03'` for change-order lines. |
| `lenKeys` | the `lenOverride` keys for this line. When the office edits the stick length, set `lenOverride[k] = len` for each key and build again. |

## How board is hung (gyp walls)

Ken's rules, in `moHang(wall, opts)` (pure, one wall) and used by `moBuild` for every gyp LF row. `wall = {lf, h, sides, openings?: [{w, sill, head}], pieces?: [strip heights], dir?}`.

1. **Stand-up** when one sheet reaches the wall: over 8' and up to 12'. Board hangs vertically, 4' wide. The sheet is the shortest of 9', 10', 12' that reaches (11' wall: 12' sheets). Sheets = LF × sides / 4.
2. **Laid down** (horizontal 4' courses of 12' sheets along the wall) when the wall is **over 12'** (a stand-up would leave butt joints: 13', 14' walls) and when it is **8' or under**: 8' walls are laid down with 12' sheets to keep butt joints down, and so are pony walls, low walls and soffit faces. Courses per side = whole 4' courses plus the leftover strip by rule 4 (13' = 3.5 courses, 15' = 4). Sheets = courses × sides × LF / 12.
   **Small rooms:** a wall (over 4' and up to 8' high) **under 8' long** can stand up instead (about 2 sheets, on the shortest sheet that reaches: 8' walls on 8' sheets). A wall **8' to 12' long** takes one 12' sheet a course (no joint). Longer walls are laid down as above. This needs each wall's own length, which a takeoff row does not have: its `qty` is the TOTAL LF of that wall type. So it only applies when the row carries `runs: [each wall's length]` (PR 3 can pass the mark lengths). Without them nothing is guessed: the line carries `CHECK: small rooms under 8 ft long may be stood up`, and the per-wall override sets those walls to stand-up.
3. **Openings on a stand-up wall** (when the row lists them in `openings`): 4' wide or less is **picture-framed**: the board runs straight through at full height and is routed out, nothing comes off. Wider than 4': the stand-ups stop at it, and the sill strip below and the head strip above are **laid down** along the opening width. Doors: the takeoff already credits door openings (wall height minus 4'), so nothing more comes off here.
4. **Strips** (laid down): only 4' courses. A strip over 2' takes a full course (its offcut can't make another piece). A strip of 2' or less is half a course (two per sheet). Two strips of one opening that add up to 4' or less come out of **one** course (3' pony + 1' header = 1 sheet). 6' window, 3' sill, 2' head = 1.5 courses × 6' / 12' sheets.

**Direction is a per-wall field.** It comes from, in this order: the office's override `opts.hangOverride['HANG:<takeoff row id>']`, a `hang` field on the row, words in the code (`LAID DOWN`, `HORIZ` / `STAND UP`, `VERT`), else the rule above. A line with any wall decided by the rule carries `CHECK: board direction from the default rule ...`; a stated or overridden direction has no such flag.

**Wiring for the screens (PR 3).** `moHangRows(rows, opts)` gives one entry per gyp wall row: `{key: 'HANG:<row id>', row, tag, dir, auto, stated, override, parts: [{dir, len, raw, qty}], flags}`, so the builder can show "stand-up" / "laid down" per wall with a toggle. The toggle sets `settings.hangOverride[key] = 'standup' | 'laydown'` (remembered per job like `lenOverride`) and builds again. On the order, each gyp line's `calc.hang = {dir, keys}` names the walls in it; laid-down lines read `5/8" DRYWALL (LAID DOWN) 4x12` (id `BOARD|GYP|12|1|LAID DOWN|`), stand-up line ids are as before. `moCourses(pieces)` is rule 4 on its own. The connector's `draft_material_order` takes `settings.hangOverride` too.

## One board length per board type (consolidating)

Ken: when one length is clearly the main order, order the few odd sheets at that length too (a few feet of waste beats an extra line). After the lines are built, for each board type (same `part` and scope): the **dominant** line is the one with the most sheets. A **shorter** line of the same board is folded into it when the dominant line has **`boardFoldMin` (20) sheets or more** and the shorter one is **`boardFoldPct` (10) % of the dominant count or less**. The sheet count stays the same (each short piece comes out of one longer sheet).

| case | result |
| - | - |
| 40 × 12' + 2 × 8' | 42 × 12' |
| 112 × 12' + 6 × 8' | 118 × 12' |
| 80 × 12' + 8 × 8' | 88 × 12' (exactly 10%) |
| 6 × 12' + 6 × 8' | stays apart (small order) |
| 20 × 12' + 15 × 8' | stays apart (75%) |

It never folds across board types or into a shorter length, and studs are never folded (their lengths follow the stick rule). It is never silent: the target line gets a plain note (not a CHECK) `8' x 2 folded into 12' (+32 SF); to order them apart set foldOverride["FOLD:GYP@8"] = false` and `calc.folded = [{key, len, qty, extra_sf, dir}]`, so the screens can show the extra SF and an un-fold toggle. Settings: `boardConsolidate` (true), `boardFoldPct` (10), `boardFoldMin` (20), `foldOverride` (`{'FOLD:<board>@<len>[|LAID DOWN]': false}` keeps that length on its own line, remembered per job).

Ceilings (SF rows) keep the SF / stock math. Tape, mud and screws still come from the board SF, so the hanging rules don't change them. Tests: `matorder-test.js` (12' wall on 12' sheets, 13' and 14' laid down, override wins, window 3' through, window 6' with 3' sill and 2' head, pony 3' + header 1' = one sheet, 2.5' strip = a full course, two 2' strips = one sheet). On Dalling the interior gyp is now 78 sheets (it was 68; the real PO 002 had 20, a partial delivery: still a miss, the match count is unchanged at 16). On First Watch 5/8 X is 88 sheets (was 83; the guard is 70 to 90).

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
| Board (gyp walls) | Ken's hanging rules, below. One line per direction and sheet length. |
| Board | SF = LF × n (or SF × n), + 5% waste, / stock SF. One line per board type (gyp: ceilings, and walls when the office picked one stock): GYP / bare G, DG / DNS, SL, TB, MR, HI, CMNT, OSB. Ply: `PLY` (base, 4x8). `FTP` (fire-treated plywood backing) is the wood alternate. Slash-form `FRT PLY` is base but flagged CHECK. |
| Insulation | wall batts = LF × height (`WALLS`), SF rows = SF (`CEILINGS`), on separate lines. R-values are thermal: off until `scope.insul`. Sound batts (`SB<n>`, `SAB`, `SNDX`) and acoustical sealant (LF of the sound-rated walls) are the batts alternate. |
| ACT, wood | alternates (`act`: any ACT code and the rest of that ACT layout; `wood`: WOOD, BLOCKING, 2X, NAILER, FTP) |
| Fasteners | `#6x1-1/4"` boxes from first-layer SF / 8,000. `#6x1-5/8"` from face-layer SF / 5,000 (2 layers when `HH`/`FT` is in the code or n ≥ 30). Framing screws 4 per stud / 10,000. HWH 8 per joist / 5,000. Wing tek per 1,000 SF ply. All CHECK. |
| Finishing | tape 0.37 LF per finished SF / 500' rolls. Plus 3 1 carton per 250 SF. All purpose 1 bucket per 1,100 SF. Corner bead from column wraps (LF / 10' per column × 4 corners × height + 10%). All CHECK. DG is counted as finished, as on Dalling, where it was the interior type X face. |
| Long-word codes (app items typed as words, e.g. `600S162-43 28' EXT WALL - 7/16 OSB EXT / 5/8 GYP 1S TO 24'`) | The stud part is read as usual. The wall height is the first feet (`28'`) after the row's first word, flagged CHECK when the row has no height of its own or a different one. Each board named in words (GYP, GYPSUM, GWB, DRYWALL; OSB; DG / DENS; CMNT; LINER; MR; HI) is ordered per `-`/`/` part of the code: sides (`1S`, `2S`, `2 SIDES`, `BOTH SIDES`) x the last feet in that part (`TO 24'`), else the wall height. SF rows: sides = layers. Every board read this way carries `CHECK: <board> read from the words in the code (sides x height): confirm`. The board line's `calc.basis` shows each row's sides x height. |
| Gyp on walls framed by others (`GYP ONLY`, `BOARD ONLY`, `(2X4 WOOD BY OTHERS)`, `STUDS BY OTHERS`, or "wood framing by others" in the description of a row with no stud part) | **Board only.** No studs, track or other framing, and never the wood alternate: the `2X4` / `WOOD` text is the framing someone else builds. The board line gets the note `board only: the framing is by others (no studs, no wood)`. The real wood alternate (`WOOD BLOCKING`, `2X6 NAILER`, `FTP`) is unchanged. |
| Corner bead with no count | When there is finished board but no column wrap, the order has a `CORNER BEAD` line with `qty` 0 and `CHECK: corner bead: no count in takeoff`. It is the only line that can have qty 0. `moSplit` leaves qty-0 lines off the PO, so it shows in the builder until the office types a count. |
| Anything else | passed through as typed, with `CHECK: code not recognized` or `CHECK: passed through as typed`. A code that names studs (`STUD`, `MTL`) or board (`BOARD`, `SHEATHING`) the rules could not read also gets a CHECK that says so. A slash part the rules don't order (`/SHT MTLX4'`) is named in a CHECK. Nothing is dropped silently. |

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

**IFA Elko** (`.github/scripts/fixtures/matorder-elko-rows.json`: the app item codes of the blind test takeoff, written as long words, with the takeoff quantities). Before PR 2 the module ordered studs and track but **no board** from these rows, and put the five `GYP ONLY ... (2X4 WOOD BY OTHERS)` rows off the PO as the wood alternate. Now (flat SF math, `hang: false`): 5/8" gyp 706 sheets (32,257 SF) and 7/16" OSB 476 sheets (21,733 SF), both CHECK lines. With Ken's hanging rules (default) the 24' walls, the soffits over 12' and the 3' pony wall are laid down and the 10' wood walls stand up on 10' sheets; the wood-wall rows are board only and on the PO; the ACT alternate stays off. Tests guard all of this.

## PO export (`lib/po-xlsx.js`)

`poXlsx(templateBuf, moToPoTabs(...))` fills a **copy** of Alpha's real PO workbook and returns the `.xlsx` bytes. Node only, no packages.

- **The template is not in this repo** (the repo is public). The real one stays in SharePoint, `X START UP FOLDER/MATERIAL/ALPHA DRYWALL PO's 001-100 TEMPLATE.xls`, and in the office's synced copy of that folder. Save it once as `.xlsx` (Excel Save As, or `soffice --headless --convert-to xlsx`) and give its path: `--template <path>` or the `PO_TEMPLATE` environment variable. Without it the exporter stops with a plain error that says where the template is; an `.xls` is refused with how to convert it. `.gitignore` keeps the template's names out of git. Later the connector and the screens will read it from SharePoint or private storage (not built yet). The real template's layout was checked against the module's cell map when this PR was built: Start Here C4-C13 labels, `QUANTITY` / `DESCRIPTION` / `Length` / `COST CODE` / `PRICE` / `LOCATION REQUIRED` in row 14, `Notes:` A50, print area `A1:M61`, every tab kept (Start Here, Index, Vendors, 001-100).
- **What it writes**: Start Here D4-D13 (D5 as a number), and per PO tab B5-B8, C11, A13, C13 (ISO dates become Excel dates, which the template shows as mm/dd/yy; words like `asap` stay text), rows 15-49 A / B / G / H / I / J, and B50 only when there is a note (a blank note keeps that tab's template text, which differs between tabs). Unused tabs stay byte for byte as in the template.
- **Formulas** (PO header from Start Here, Index vendor and date per tab, ship via = vendor) are kept. Their cached values are filled in, so viewers that don't recalculate show the order, and Excel recalculates on open. The `.xls` calc chain is dropped (Excel would "repair" otherwise).
- **PDF**: `poPdf(xlsxPath, '001', outDir)` prints one PO tab through LibreOffice (`soffice`), from a one-tab copy with the formulas turned into their values. One page per tab. Returns `null` when LibreOffice isn't installed, so it is for an office computer or a helper, not the edge function. PR 3 does the in-app PDF.
- **CLI**: `node lib/po-xlsx.js --template <PO template .xlsx> order.json out.xlsx [--pdf <dir>]` (or `PO_TEMPLATE=<path>`), where `order.json` is `moToPoTabs` output.
- The template's price cells format to 2 decimals (`$ 1.68`). Ken's real Dalling POs show 3 (`$1.675`); the value written is the full quote price.
- Tests: `.github/scripts/po-xlsx-test.js` (Dalling rows) on a tiny synthetic workbook with the same cell layout and made-up values (`.github/scripts/po-template-synth.js`), so no real names or contacts. It also opens the file with openpyxl and makes the PDFs when those are installed (not on the CI runner).

## Connector tools (edge function `mcp`)

- `get_material_orders` (read, office only): orders for a job or all jobs, filter by status or PO #, with every line and quote price on request. Says so plainly when the table isn't set up yet.
- `draft_material_order` (write, preview unless `confirm=true`): builds the order from the job's takeoff (else the bid linked to the job, or `takeoff_from`) with this module, splits it into PO tabs numbered from the job's next free PO # (skipping saved orders and POs loaded on the Materials tab), and with `confirm=true` inserts one `draft` row per tab into `material_orders`, with `source.by` = "<Name> (Claude)". It never sends, emails, marks sent, edits or deletes an order. A vendor email from the app's vendors list (`office_settings` key `vendors`) is only returned as text. Settings are checked key by key.
- `docs/connector-guard.sql` lists `material_orders` in its write tables and re-makes the draft-only policies of `docs/material-orders.sql`, so either file can be run again first.

## Not verified here

- The live takeoff of either job. The fixtures are the rows sent to the bid sheets.
- The connector copy: PR 2 copies `lib/matorder.js` into `supabase/functions/mcp/matorder_lib.js` at build time (like `app_lib.js`), so nothing outside the function folder is imported. Not deployed yet.
- The PO export was opened with openpyxl and printed with LibreOffice here, not in Excel. The real template was converted with LibreOffice's `.xls` to `.xlsx` conversion.
- `docs/connector-guard.sql` and `supabase/tests/connector-guard-test.sql` were changed for `material_orders` but not run (no database was used for PR 2).
- The PO template cells for ship via / time needed (not in the design's cell list).
- `docs/material-orders.sql` has not been run on any database, including a local one.

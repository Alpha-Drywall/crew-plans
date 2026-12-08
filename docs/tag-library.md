# Plan tag library

How 20 architecture firms draw plan tags (doors, windows, wall types, keynotes, detail/section bubbles, elevation markers), and how the app's current readers did on one sample sheet per firm. Data: `docs/tag-library.json`. Descriptions and counts only, no drawings.

Updated Dec 8, 2026. Readers as of PRs 263-268 and 273.

## Reader misses, by number of firms

| Miss | Firms |
|---|---|
| Window/storefront type sheet not read (titles like W-1, S1, GLAZING TYPES, letter-spaced WINDOW SCHEDULE) | 8 (architects-plus, firm-b, ajc, nelsen, babcock, line29, lda, wpa) |
| Elevation marker is a circle holding only the sheet number + pointer, view number outside | 5 (maverik, hoefer-welker, babcock, lda, vcbo) |
| Wall tag is a composite code (type + stud size + rating + suffix, e.g. A1, 9D6, P3-1w, K6) explained by a rule, so tags never match a list | 4 (hoefer-welker, babcock, interior-architects, gsbs) |
| Wall/partition type sheet titles are bare codes with no WALL TYPE word (9A, M6, detail letter + PARTITION TYPE - 2 HR) | 3 (ajc, line29, lda) |
| Door tags with short or zero-padded numbers (9, 01..28) dropped by the 1-99 rule | 2 (maverik, mint) |
| Wrong table read as the door schedule (room finish numbers, hardware model numbers) | 2 (firm-b, corestates) |
| Some callouts on the plan not found (6 of 12 tokens) | 1 (firm-a) |
| Elevation markers as separate split circles with two side triangles not found | 1 (artifex) |
| Text layer has one glyph per item (hand-lettering font), codes never form | 1 (wpa) |
| Keynote hexagons with 4-digit codes not read from the plan legend | 1 (lda) |
| KEY NOTES list with decimal codes (504.0) not recognized | 1 (vcbo) |
| Keynote tags keyed to a list on another sheet (spec-code pills) | 1 (hoefer-welker) |
| Text drawn as outlines, almost no text layer | 1 (pgaw) |
| Picture-only (scanned) sheets, no text layer | 1 (lino-picinic) |
| Triangle wall tags (a shape the readers do not look for) | 1 (kma) |
| Door tags show the door TYPE MARK, schedule keyed by type mark | 1 (firm-b) |
| Wall code with a modifier suffix (A6A) not reduced to its type | 1 (nelsen) |
| Wall types given as a caption list (WALL TYPE(S): 9A4a, 9A4) | 1 (mint) |
| Wall type legend is a type/subtype matrix | 1 (corestates) |
| Wall type list in small tables with a two-line WALL / TYPE header | 1 (nelsen) |
| Window tag (W101 diamond) also taken as a keynote | 1 (mint) |

## Firms

| Firm | Door | Window | Wall type | Reader result |
|---|---|---|---|---|
| architects+ LLC | split hexagon | oval | diamond | callouts 12/12; walls 53/53 diamonds; doors 14/14 split tags; windows: type sheet read only C1, C2 |
| Unnamed firm A (name not in text layer) | pill; specialty door = diamond | hexagon | small diamond | doors 10/10; walls 26/26 diamonds (A1.1); windows 8 linked; callouts A1.0 6 of 12 sheet tokens |
| Maverik Group LLC | pill (plan uses plain 9, 10, 16) | diamond | small box | walls 41/41 boxes; callouts 13 found, 9 elevation markers missed; doors 2 of ~14 (short numbers dropped); windows 3 |
| Unnamed firm B (SLC) | pill | hexagon | diamond on leader | doors 0 (read room-finish numbers as door codes); walls 23 diamonds found, nothing to link; windows not read |
| AJC Architects | pill | hexagon | small box with leader | callouts 32/32 (9 elevation boxes); doors 25/25; walls 0 of 113 (bare-code titles); windows not read |
| Hoefer Welker | plain text along door leaf | hexagon | composite code | doors 3 linked; callouts 4 (27 to sheets outside the split folder); walls 0 (rule code); keynotes 0 of 24 pills |
| Nelsen Partners | pill | small box | hexagon with leader | callouts 42/42; doors 10/10; walls 0 of ~8 (kept only A, B); windows 0 of ~29 |
| MINT Architecture | circle or pill | diamond | caption under section | callouts 21/22; doors 2/23 (zero-padded numbers dropped); windows 8 W101 linked but also taken as keynotes; walls 0 |
| Babcock Design | pill | diamond | box | callouts 23/30 (7 exterior elevation markers missed); doors 11/11; windows 0 of 15; walls 1 label |
| Corestates Inc | circle | hexagon | diamond | callouts 1/1; doors 0 (hardware model numbers read as a door schedule); walls 0 (type/subtype matrix) |
| Lino Picinic, architect | circle | not on set | diamond (on A-410 detail titles) | 0 of everything: no text layer |
| Line 29 Architecture | pill | letter (guestroom); storefront = diamond | small square box with leader | callouts 10/10; doors 43/43; windows not read (S-diamonds found, nothing to link); walls 0 of ~40 boxes |
| LDA (SLC) | pill / circle | letter | 3-cell box with leader | callouts 5/9 (4 elevation markers missed); doors 10/10; keynotes 0 of 30 (4-digit codes); walls 0; windows not read |
| Interior Architects, Inc. | rectangle | circle | rectangle with leader | callouts 39; doors 25/25; windows 17/17; walls 7 of 21 (composite codes not reduced to the type letter) |
| WPA Architecture | circle | hexagon | diamond | callouts 12/12; doors 0 of 13; walls 0; windows not read (codes split into single glyphs) |
| Artifex Design Studio | plain number | not on set | single partition type detail, no plan tags | callouts 0 of 6 (split-circle elevation markers with side triangles not found); doors 0 of 2 |
| KMA Architects | long hexagon (pointed ends) | hexagon | triangle with leader | callouts 8 (+9 to sheets outside the test list); doors/walls not run (types sheets not fetched); triangle wall tags are a new shape |
| PGA&W Architects | circle | not on set | not on set | 0 of everything; sheet number not read |
| GSBS Architects | 4-digit room based | glazing type legend | rectangle on a leader with dot end | walls 0 of ~60 boxes (composite rule codes); callouts 1 + 3 outside test list |
| VCBO Architecture | pill with leader + dot | pointed hexagon with leader + dot | separate wall type plan (not fetched) | callouts 19 real refs; A203 elevation markers 1 of 4, A201/A202 missed; doors 4/4; keynotes not recognized; 2 false refs from grid bubbles |

## What the survey shows

- Shapes repeat across firms but never mean the same thing everywhere: a diamond is a wall tag at 6 firms, a window or storefront tag at 4, a keynote at 1. Reading codes against the target sheet (not the shape) stays the right rule.
- Grouped, wall types are the biggest gap: the wall type list was not read at 10 of 20 firms (composite rule codes 4, bare-code titles 3, table header / suffix / caption / matrix 1 each). Window type sheets come next at 8 firms.
- The gaps are on the target side: wall type and window type sheets whose labels the readers don't recognize, and composite wall codes that are explained by a rule instead of a list.
- Elevation markers that hold only the sheet number (view number outside the circle) are missed at 5 firms.
- 3 of 20 sets have little or no usable text (picture-only, outlined text, one glyph per item). Those need the hand-link path.

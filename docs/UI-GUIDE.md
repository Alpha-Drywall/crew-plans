# Alpha Operations UI guide (screen headers)

How the top of every office screen is built, so new screens look and sit the same as the ones we have. Computer view first (1100 px and up), then half a screen (about 960 px), iPad (820) and phone (390).

`.github/scripts/pagerow-test.js` reads the **Sizes** table below and checks every value against the CSS variables in `index.html`, so this page and the app can't drift apart. Change a size in both places, or the check fails.

## Header zones

| Zone | What it is | Where |
|---|---|---|
| 1. Top bar | Dark bar: logo, ESTIMATING / OPERATIONS, the section tabs (Operations: Jobs, Time cards, Expenses, Crew lookahead; and Continue takeoff), ☰ at the right. One per app, never per page. | `.hhead` (built by `homeMount()` / `homeBarHtml()`) |
| 2. Page row | White row right under the top bar: page title and the page's own switches on the left, page actions on the right, Form \| App (or App \| Board on Jobs) right-most. On item pages ‹ Back comes first, before the title. | `.pgrow` (built by `pageRow()`) |
| 3. Tabs | Only on item pages (a job or a bid): Plans, Progress, Daily Report, Takeoff, Materials, Money. Right under the page row. | `.jhead .tabs` (job page header, not changed by the page row) |

Zones 1 and 2 use the same frame: `--w-hdr` wide, centered, `--pr-in` in from each side. The page title starts at the same x as the logo, on every screen, whatever the page column under it is doing (a 760 px receipt form, a full-width lookahead board or a 1240 px job list).

## Sizes

| Variable | Value | Used for |
|---|---|---|
| `--w-hdr` | 1360px | Frame width of the top bar and the page row (computers) |
| `--pr-h` | 56px | Page row height from 700 px up (phones: grows to fit) |
| `--pr-in` | 24px | Space from the frame edge to the title / last action (700 px and up) |
| `--pr-in-phone` | 14px | Same on phones (under 700 px), matches the page padding |
| `--pr-title` | 19px | Page title size (weight 800) |
| `--pr-gap` | 12px | Gap between the title and the switches, and between switch groups |
| `--pr-ctl` | 34px | Height of chips, buttons, menus and Form \| App inside the row |
| `--pr-bg` | #fff | Page row background (a 1 px `--line` border under it) |
| `--w-list` | 1100px | Page column for lists (jobs App view, bids, summary); 1240px from 1400 px wide |
| `--w-grid` | 1400px | Page column for grids and two-pane pages (and the Jobs Board view) |
| `--w-med` | 1080px | Every page column in Page width Medium |

The top bar is 60 px tall on computers. On computers the page row is sticky right under it (`top: var(--z1h)`, the measured top bar height), so both stay put while the page scrolls. Panels that stick beside the content (Jobs Needs attention, the time card side panel) stick under the page row.

## Title

- One title per screen, in the page row, plain words, no emoji: Jobs, Bids, Summary, Takeoff, My time card – Ken, Expenses, Crew lookahead. On a job or bid page the title is the job / bid name (a long name ends in …; the address, PM and BID date follow in small grey text on computers).
- `--pr-title`, weight 800, one line; a long title ends in … instead of pushing the actions off the row.
- New words go through `vl('English','Español')` so the Spanish setting works.

## Switches (left, after the title)

Things that change **what this page shows**: My / All, Active / Needs attention (n) / Done, Turn in / My receipts / All receipts, By person / By job, the week arrows (‹ This week ›), Year.

- Pill chips (`.chips .chip`) for 2 or 3 choices; the chosen one is dark. A Year or Sort menu is a plain `<select>` with a short label.
- Keep their ids and `data-` attributes: handlers, tips and tests find them by those.

## Actions (right)

Things that **do something**: + New job / + New bid (the one orange button), Hide summary, Compact, Select, ⤓ Tracker .xlsx, ⤓ Excel, 🖨 print, ↻ refresh, 📺 TV mode.

- ↻ refresh is on Expenses, Jobs and the Bid list (Jobs and Bids: reloads the jobs and bids, their notes and the Follow up reminders, no page reload; Jobs also reloads the job numbers and the board).

- Order: view options (Compact, Select), then the main action (+ New), then ↻ refresh, then exports / TV mode.
- **Form | App is always the right-most item** when the page has one (`pageRow({formApp})` puts it last). Moving it is only a placement change: the choice is still saved per device (`acv.tcView`, `acv.drView`, `acv.billView`) and the form under it is the same.
- **App | Board** on Jobs uses the same slot and the same rule: right-most (`pageRow({formApp})`), saved per device (`acv.jobsView`), App by default. Board-only actions (⤓ Excel, 🖨 print) sit before it; Hide summary shows only in App view. Below 1100 px the Needs attention chip shows ⚠ n, Hide summary and ⤓ Excel show their icon only, and 🖨 print hides (the browser's own print still works).
- Tools that work on the board itself (lookahead Select several, Copy last week, Same as time card, Show Saturdays) stay on a slim tools card at the top of the page, not in the page row.

## Jobs home (Operations › Jobs)

The Dashboard is part of Jobs now (folded into Jobs): there is no Dashboard tab. An old link or a remembered Dashboard section opens Jobs.

- Page row: Jobs, My jobs / All jobs, Active / Needs attention (n, red when above 0) / Done; Hide summary (App view, saved per device: `acv.jobsSummary`), + New job, ↻, then App \| Board right-most.
- App view: the Dashboard's four tiles (Jobs, Contract, Billed to date, Done from hours), the job table (Job with PM and flags, Done, Billed, Man days used, Contract, Last report) with flagged rows tinted, and Needs attention beside it on computers (under it on iPads and phones; the table scrolls in its box). A row or a Needs attention item opens the job on the tab its flag points to.
- Board view: the jobs laid out like `AA-JOB BOARD/JOB BOARD.xlsx` (PROJECT, JOB #, GC, START DATE, SUPPLIER, FOREMAN, PM, EQUIPMENT, LOCATION, NOTES) with the Retention table (PROJECT, JOB #, LAST LABOR DATE) beside it. Cells the app knows are filled in; office can click a cell and type over it (saved in `job_budget.labor.board`, only that key, with an `updated_at` check); clearing it goes back to the app's value. It prints landscape and ⤓ Excel saves it in the same column order.
- Done = jobs moved to Retention (⋯ job menu: Move to retention / Back to active, office only).

## Tab behaviour

- Switching a section in the top bar, or a switch in the page row, never moves the top bar or the page row: same height, same title x, same Form | App x. Only the page under it changes.
- The logo, ESTIMATING / OPERATIONS and ☰ sit at exactly the same x and y on every section, short page or long: while the top bar shows, the page always keeps the scrollbar's room (`scrollbar-gutter: stable`), so a scrollbar coming and going never shifts the centered frame. The bids-due / in-review counts sit on the Estimating button's top-right corner, so the switch is the same width whatever the counts are. Only the section tabs after the switch may change. `pinbar-test.js` checks this with real 15 px scrollbars.
- The row is rendered with the title even while a page is still loading, so it does not pop in later.
- Lookahead TV mode hides the top bar and the page row (TV mode itself is unchanged).

## Breakpoints

| Width | Top bar | Page row |
|---|---|---|
| under 700 px (phones) | stacked dark header (logo, divisions, section icons) | title on its own line, then switches left and actions right; wraps, scrolls with the page |
| 700 to 1099 px (iPads, half a computer screen in Auto) | stacked dark header | one `--pr-h` row, scrolls with the page |
| 1100 px and up, or Page width Wide on any window | one slim 60 px bar | one `--pr-h` row, sticky under the bar |

Page width (☰ → Display, saved per device): Auto, Narrow, Medium and Wide change the page column under the rows. They never change the frame of the top bar or the page row.

## Back button rule (from the takeoff viewer, PR #146)

- List screens (everything in the top bar's section tabs) have **no back button**: the section tabs are the way around.
- Item screens (a job, a bid, the takeoff viewer, a plan sheet) put **‹ Back left-most**, and it **says where it goes**: ‹ Jobs, ‹ Bids, ‹ Job, ‹ Bid, ‹ Takeoff list, ‹ Sheets. Browser Back does the same thing. Home still goes home.
- Job and bid pages (office): ‹ Back is the first item in the page row (`pageRow({back})`, id `back`), and it names the list it goes back to: ‹ Jobs, ‹ Bids (or ‹ Summary). It does what the old ‹ in the dark bar did. The dark bar above it keeps the logo, Home and ⋯ (job menu) and no longer repeats the name.
- The takeoff viewer and the plan sheet viewer keep their own bars and their own ‹ Back (‹ Job, ‹ Bid, ‹ Takeoff list, ‹ Sheets).

## Who gets the page row

Office logins (`homeTabs()`):

- List screens: Jobs (App and Board views), Bids (Bid list), Summary, Takeoff list, Time cards, Expenses (all three tabs), Crew lookahead. The row sits right under the top bar (`pageRowMount()`).
- Item pages: the job page (every tab: Plans, Progress, Daily Report, Takeoff, Materials, Money, with Billing and Labor under Money) and the bid page. The row sits inside the job page's header, between the dark bar and the job tabs, so it stays with the tabs while the page scrolls (it does not stick on its own). Daily Report and Billing build their Form | App switch as before and `jobRowFa()` moves that same switch to the row's right-most slot while the tab is open: same saved choice (`acv.drView`, `acv.billView`), same forms.

Foremen and view-only crew keep their own screens (their home is the plain job list, never the Jobs home); the page row is never built for them (their job page keeps ‹ and the job name in the dark bar).

Not in the row (they keep their own bars): plan sheets (the plan sheet viewer) and the takeoff viewer.

## Do / don't

- Do build a new list screen's header with `pageRow({id, title, switches, actions, formApp})` as the first thing in its `main`. `pageRowMount()` lifts it under the top bar.
- Do give an item page's row a `back` button (first) and, when a tab has Form | App, a `faSlot` for it (last).
- Do keep ids and handlers when moving a control into the row; tips and tests rely on them.
- Don't put a page title inside a card, or a second title in the page body.
- Don't put Form | App (or App | Board) anywhere but the right end of the row.
- Don't add a back button to a list screen, or a section tab to the page row.
- Don't change the takeoff viewer, plan sheet viewer or TV mode to fit the row: they have their own bars.

## DO NOT CHANGE WITHOUT ASKING

These work the way Ken wants. A change to any of them needs Ken's OK first. `.github/scripts/keep-test.js` has a smoke check for each one, and it must pass before a PR goes out.

1. **Forms:** Form view | App view for the time card, Daily Report and the Billing / pay app form; Expenses Turn in, including Turn in for (a crew member) and the cost code. Same fields, same tap-a-line sheets, same save paths, same per-device choice and defaults.
2. **Takeoff tool:** everything inside the takeoff viewer (drawing, tools, shortcuts, menus, item list, scale, save, undo, selection, pan / zoom, markup PDF, send to bid sheet, the Takeoff menu) and its ‹ Back button.
3. **Plan sheet viewer:** sheets, markups, Copy to Progress, progress layers.
4. **Crew lookahead and TV mode.**
5. **Page width** Auto / Narrow / Medium / Wide, saved per device.
6. **Field side:** what foremen (iPad / phone) and view-only crew can reach and do, with no office-only features or dollars shown to them.
7. **Saving and sending:** offline save queue and its flush, the clearer failure message and Recent save problems list, time card PDF, Daily Report email / PDF, receipt photos, Teams delivery.
8. **Help guide and Spanish:** every `vl()` label, the Help topics, `docs/HELP-GUIDE.md`.

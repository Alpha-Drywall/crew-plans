# Alpha Operations connector for Claude (Phase 1: read, Phase 2: writes with a confirm step)

This lets office users (Josh, Rob, Tony, Ken) ask Claude about Alpha Operations data: jobs, bids, takeoff quantities, plan sheets, daily reports, time card hours and the awarded jobs scoreboard. Each person connects with **their own app login**. Foremen and crew can't use it. Phase 1 tools only read. Phase 2 tools can add things, but each one only shows a preview unless it's called with `confirm=true`. Nothing is ever deleted, emailed or sent to a GC.

## How it works

```
Claude (claude.ai, desktop, mobile, Cowork)
   │  1. POST https://<project>.supabase.co/functions/v1/mcp   (no token)
   │  ◄─ 401 + WWW-Authenticate: Bearer resource_metadata=".../mcp/.well-known/oauth-protected-resource"
   │  2. reads that metadata: authorization server = https://<project>.supabase.co/auth/v1
   │  3. reads Supabase Auth's OAuth metadata, registers itself (DCR) or uses the client ID Josh entered,
   │     and opens the sign-in page with PKCE (S256)
   ▼
Supabase Auth (OAuth 2.1 server, built in)  ──redirect──►  oauth-consent.html (GitHub Pages, next to the app)
                                                            • sign in with the app's email + password (or reuse the app's sign-in on that browser)
                                                            • refuses crew invite links and anyone not on the office list
                                                            • refuses any app whose return address isn't Claude
                                                            • Allow / Deny
   ◄── authorization code ── Claude exchanges it at Supabase Auth for that person's access + refresh token
   │
   │  4. every MCP call: Authorization: Bearer <that person's token>
   ▼
Edge function "mcp" (supabase/functions/mcp)
   • checks the token with Supabase Auth (GET /auth/v1/user); expired / forged → 401 (Claude refreshes or reconnects)
   • crew (anonymous) login → 403; login with no row in admins → 403   ← on EVERY request
   • reads with a Supabase client that carries the person's own token, so RLS still applies
   • read tools only SELECT (and call the read-only office_names RPC); write tools preview unless confirm=true, never delete
   • logs who called which tool, and whether it was a confirmed write
```

Files:

| File | What |
| - | - |
| `supabase/functions/mcp/index.ts` | Deno entry: reads env, starts the server |
| `supabase/functions/mcp/handler.js` | MCP over streamable HTTP (JSON responses, no event stream), OAuth discovery, token + office check |
| `supabase/functions/mcp/tools.js` | the 11 read tools and the argument checks |
| `supabase/functions/mcp/writes.js` | the Phase 2 tools (preview by default, `confirm=true` to write) |
| `supabase/functions/mcp/app_lib.js` | **generated** copy of the app's own math from `index.html` (takeoff rows, bid status, awarded scoreboard, time card hours) so numbers match the app. Rebuild with `node .github/scripts/build-mcp-lib.js` |
| `supabase/functions/mcp/matorder_lib.js` | **generated** copy of `lib/matorder.js` (material orders from the takeoff) as an ES module. Rebuilt by the same `node .github/scripts/build-mcp-lib.js`; `mcp-test.js` fails if it differs from `lib/matorder.js` |
| `oauth-consent.html` | sign-in / consent page Supabase Auth sends people to (served by GitHub Pages) |
| `.github/scripts/mcp-test.js` | tests (run in CI) |

Read tools: `list_jobs`, `get_job`, `list_bids`, `get_bid`, `get_takeoff_rows`, `list_sheets`, `get_daily_reports`, `time_card_summary`, `awarded_jobs_scoreboard`, `get_material_orders` (purchase orders built from the takeoff, with quote prices; see `docs/MATERIAL-ORDERS.md`), `list_rfis` (the job's RFI log from the app's Draft RFI: numbers, status, question, sheet, who it was emailed to, the GC's answer). Jobs and bids can be named by id, job number ("330") or part of the name. Time card summaries give hours only, never pay rates.

Phase 2 tools (see "Phase 2" below): `create_bid`, `add_sheets`, `set_takeoff`, `draft_rfi_from_pin` (text only, saves nothing), `draft_rfi`, `add_daily_report`, `add_change_order_note`, `add_expense`, `draft_material_order`.

Delivery tickets and receipts (see "Delivery tickets and receipts" below): `get_po_tickets` and `get_receipts_to_fill` (read), `check_in_po_ticket` and `fill_receipt` (preview unless `confirm=true`).

## One-time setup (Ken or whoever has the Supabase dashboard)

Nothing here is done yet. These change the live project, so do them on purpose.

1. **Turn on Supabase Auth's OAuth 2.1 server.** Dashboard → Authentication → OAuth Server:
   - Enable the OAuth server.
   - **Authorization path**: the path of `oauth-consent.html` under the **Site URL** (Authentication → URL Configuration). If the Site URL is `https://alpha-drywall.github.io/crew-plans`, the path is `/oauth-consent.html`, so people land on `https://alpha-drywall.github.io/crew-plans/oauth-consent.html`. Open that page once after this PR is merged to be sure it loads ("This page opens from Claude…" means it's right).
   - **Dynamic client registration**: see step 3 for which option to pick.
   - Don't change the Site URL itself; the app's email links use it.
2. **Deploy the function** (needs the Supabase CLI and an access token for the project; nobody has done this from this repo yet):
   ```sh
   # once per computer
   npm i -g supabase            # or: brew install supabase/tap/supabase
   supabase login               # opens the browser; no password typed into any file
   # from the repo folder
   node .github/scripts/build-mcp-lib.js          # refresh the app math copy from index.html and the material order rules from lib/matorder.js
   supabase functions deploy mcp --project-ref fgdjqhkrpbxjsuobyhwl --no-verify-jwt
   ```
   `--no-verify-jwt` is required: the function must answer Claude's first, token-less request with the 401 that starts sign-in, and it checks every token itself. **Use it on every redeploy** (without it Supabase's gateway answers with its own 401 and Claude can't find the sign-in).
   No secrets to set: Supabase gives every function `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Optional env (`supabase secrets set NAME=value --project-ref fgdjqhkrpbxjsuobyhwl`):
   | Variable | Default | When to set |
   | - | - | - |
   | `MCP_PUBLIC_URL` | `https://fgdjqhkrpbxjsuobyhwl.supabase.co/functions/v1/mcp` | only if the connector is reached through a custom domain |
   | `MCP_TIME_ZONE` | `America/Denver` | if "today" should be another zone |
   | `MCP_ANON_KEY` | `SUPABASE_ANON_KEY` | only if the project moves to the new publishable keys and the legacy anon key goes away |
   The function never uses the service role key.
   Check it's up: `curl -i -X POST https://fgdjqhkrpbxjsuobyhwl.supabase.co/functions/v1/mcp` must say `401` with a `www-authenticate: Bearer resource_metadata="…"` header, and `curl https://fgdjqhkrpbxjsuobyhwl.supabase.co/functions/v1/mcp/.well-known/oauth-protected-resource` must show `"authorization_servers":["https://fgdjqhkrpbxjsuobyhwl.supabase.co/auth/v1"]`.
3. **Pick how Claude registers** (Supabase dashboard → Authentication → OAuth Server / OAuth Apps):
   - **Tighter (recommended): one client made by hand, dynamic registration off.** Authentication → OAuth Apps → Add client: name `Claude`, type **public**, redirect URI exactly `https://claude.ai/api/mcp/auth_callback`. Copy the client ID (not secret) for Josh. Claude Code (the CLI) can't connect this way; claude.ai, desktop, mobile and Cowork can.
   - **Simplest: dynamic registration on.** Claude registers itself; nothing to copy. Any app could register, but the consent page only lets a sign-in go back to Claude (claude.ai or Claude Code on the same computer) and only for office users.

## How Josh adds it (once, for the organization)

Claude → Organization settings → Connectors → Add → Custom → Web:
- **Name**: Alpha Operations
- **Remote MCP server URL**: `https://fgdjqhkrpbxjsuobyhwl.supabase.co/functions/v1/mcp` (exactly; no trailing slash)
- **Advanced settings → OAuth Client ID**: the client ID from step 3 if the hand-made client was chosen; leave empty with dynamic registration. Leave the client secret empty (public client).

## How each office user connects

Claude → Settings → Connectors → Alpha Operations → **Connect**. A page "Connect Claude to Alpha Operations" opens: sign in with your Alpha Operations office email and password (if you're already signed in to the app in that browser it skips that), check it says Claude and `claude.ai`, tap **Allow**. Then ask things like "what's on the TownePlace takeoff?", "time card hours on 330 this pay period", "who's ahead on the awarded scoreboard this year?".

Disconnect any time in Claude's Connectors settings. Removing someone from ☰ → Office users in the app shuts them out of the connector on their next request.

## Testing

- **In CI / locally (no Supabase needed):** `node .github/scripts/mcp-test.js` runs the handler against a mocked Supabase with RLS-like rules: discovery metadata, 401 without / with a bad token, 403 for crew and foremen, office user succeeding, `tools/list`, every tool's output, argument checks, no writes, and the consent page.
- **Paging (in CI too):** `node .github/scripts/mcp-paging-test.js` runs the tools against a fake that, like Supabase, sends at most 1000 rows per request and returns rows that tie on the sort in a new order each time. Every multi-page read in the connector goes through `allRows` in `tools.js`, which always adds `.order('id')` after the caller's order (a unique tie-break: about 1,400 imported jobs share a `created_at`) and drops any id it already read; plan sheets are read that way ordered by `sort, id`, and `add_sheets` lists storage 1000 files at a time by offset until a short page.
- **The real function on this computer** (Deno, no deploy):
  ```sh
  cd supabase/functions/mcp
  SUPABASE_URL=https://fgdjqhkrpbxjsuobyhwl.supabase.co SUPABASE_ANON_KEY=<the anon key from index.html> \
  MCP_PUBLIC_URL=http://localhost:8000/mcp deno run --allow-env --allow-net index.ts
  curl -i -X POST http://localhost:8000/mcp                      # 401 + www-authenticate
  # an office user's token: in the app (signed in), browser console:
  #   JSON.parse(localStorage['crewplans-auth']).access_token
  curl -s -X POST http://localhost:8000/mcp -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
    -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_jobs","arguments":{"limit":5}}}'
  ```
  The app's own session token works here because it's the same kind of Supabase user token Claude will get. Keep it out of files and chat; it is that person's login for about an hour.
- **MCP Inspector:** `npx @modelcontextprotocol/inspector`, transport "Streamable HTTP", URL of the deployed function; it walks the OAuth flow the same way Claude does.
- **First real try after deploy:** connect as an office user (should work), then as a foreman login (consent page should refuse).

## Security notes

- **Office-only, twice:** the consent page refuses crew links and anyone with no row in `admins` linked to their login, and the function checks the same thing on every request (not cached). The function reads with the caller's own token, so RLS decides what each person sees, exactly as in the app.
- **Limits are in code, not yet in the database.** The Claude token is a normal Supabase session for that person, with a `client_id` claim. The function only does the writes above, but the token itself could write wherever that person's RLS allows if it ever leaked (Anthropic holds it). `docs/connector-guard.sql` enforces it in the database once Ken runs it: no deletes, and only the Phase 2 writes, for Claude tokens.
- **No secrets in the repo.** Only the public anon key (already in `index.html`). No service role key anywhere.
- **Tokens:** access tokens are short-lived; Supabase rotates refresh tokens. Sign-in codes expire in 10 minutes. Removing the office row or disconnecting in Claude stops access; to cut off a token right away, sign that user out of all sessions in Supabase (Authentication → Users).
- **What Claude sees:** job and bid details, notes, GC emails, daily report text, pin text, crew names and hours. Not pay rates, signatures, photos or plan images.
- **Consent page:** shows the app's name and where the sign-in goes back to, only sends it back to `https://claude.ai/api/mcp/auth_callback` or a `localhost` / `127.0.0.1` `/callback` (Claude Code), refuses to run inside a frame, and shows untrusted names as text only. "Use a different login" signs that browser out of the app too.
- **Logs:** each call logs the user id, office name, tool name and time (no data) in the function logs.
- **Supabase's OAuth 2.1 server is new (beta)**; check its status page / changelog before relying on it.

## Phase 2: write tools with a confirm step

Every write tool takes `confirm` (default `false`):
- **`confirm=false`**: reads only and returns `{preview: true, nothing_changed: true, would: "…", …the exact row / note / ops…}`.
- **`confirm=true`** writes exactly that. The preview and the write come from the same code. The tests check that the inserted row equals the previewed row.

The server tells Claude to show the preview and get the user's OK first. The tools are marked `readOnlyHint: false`, so Claude asks before running them. `set_takeoff` is also marked `destructiveHint: true` because it can change an existing item or mark. All of them are office only and run with the user's own token, so RLS applies, the same as in the app. Each confirmed write is logged with who made it.

| Tool | What it does | What it never does |
| - | - | - |
| `create_bid` | Adds a bid like the New bid button: name, GCs (`gc_name`; `gc_email` for one GC, `bid_gcs` for several with emails), bid date, BID TRANSFER folder name (defaults to the name), estimator (defaults to the caller), optional logged note. Warns about the same name and refuses it unless `allow_duplicate`. | Email the GC, or start Send to Claude. |
| `add_sheets` | Two steps. `step:"upload"` with `confirm=true` returns a signed upload URL per page image and per thumbnail: `files/<job>/sheets/<id>.jpg` and `_t.jpg`, valid about 2 hours. Claude renders each PDF page to a JPEG itself and PUTs it. `step:"register"` checks every image arrived as a JPEG under 25 MB, then inserts the `sheets` rows (`rev 1`, current, at the end of the list, `group_id = id`). | Make sheet rows before the images exist, replace or supersede a sheet, or put a PDF through the function. |
| `set_takeoff` | `item` / `shape` / `scale` ops in the same format as `alphaTakeoff.apply`, tidied by the app's own `tkApply`. Marks are saved with `by: 'Claude'`. Ops are checked: sections, units, colors, points 0 to 1, current sheets only, items must exist. The preview shows the bid sheet rows that change. The save is the app's `tkFlush`: re-read, apply, write only if `rev` hasn't moved, and retry. | `del_item`, `del_shape`, removing a scale, `sent` (Send to bid sheet stays Ken's button). |
| `draft_rfi_from_pin` | Returns RFI text built from a pin: project, GC, sheet, where on the sheet, question, who raised it and when. | Save or send anything. |
| `draft_rfi` | Adds a **draft** RFI to a numbered job's RFI log (the same log as Draft RFI in the app, `job_budget.labor.rfis`): the next number (RFI 001, 002…), title, question, optional suggested answer, sheet (number or name, current sheets only), location and needed-by date, `by` = "Ken (Claude)". The preview shows the number it would get. The save re-reads the row, changes only `labor.rfis` and writes only if `updated_at` hasn't moved (else reads again, up to 3 times); a job with no budget row gets one holding only the RFI. | Email it, mark it sent or answered, change or remove another RFI, or touch the rest of `job_budget` (budget, billing, lookahead, materials). The office or foreman emails it from the app (Plans → RFIs → Email RFI). |
| `add_daily_report` | Inserts a `logs` row for the caller on a day they have no report: supervisor, weather, work, problems, subs, damage, workforce, equipment, materials. `send_gc: false`. | Replace a report, email the GC, sign it, or make the PDF. Open it in the app and Save to make the PDF. |
| `add_change_order_note` | Appends one note to the job's notes, e.g. `Change order #3 (submitted) $1,250.50: …` by "Ken (Claude)". This works the same way as Add note in the app. | Change the contract amount, the pay app or billing. |
| `draft_material_order` | Builds a material order for a numbered job from its takeoff (else the bid linked to the job, or `takeoff_from`) with `lib/matorder.js`, split into Ken's PO tabs numbered from the job's next free PO #. The preview shows every tab, line, CHECK flag, what stays off the PO and why, and what no takeoff gives. `confirm=true` inserts one `material_orders` row per tab with `status: 'draft'` and `source.by` = "Ken (Claude)". Refuses a PO # already used. | Send, email, mark sent, edit or delete an order. A vendor email (from `office_settings` `vendors`) is only returned as text. Needs `docs/material-orders.sql` run first; until then it previews and refuses to save. |
| `add_expense` | Turns in an expense for the caller in the app's Expenses (`public.expenses`, from `docs/expenses.sql`): date, amount (0 to 50,000), vendor, category (Gas / Materials / Meals / Lodging / Tools / Other), `paid_with` `card` or `own`, job (`job_id` + `job_name`), note, and `user_name` = the office user. The database sets `user_id` and the times. The caller can change it in the app for 7 days. | Attach a receipt photo (add it in the app), turn one in for someone else, or edit or delete one. |

Not included on purpose: Send to bid sheet (Ken presses it), any delete, and anything that emails or sends.

### Delivery tickets and receipts

What a fresh Claude chat does with "check off the 328 ticket": `get_po_tickets` → opens each ticket image → `check_in_po_ticket` preview → shows you → `confirm=true`. With "fill in the receipts": `get_receipts_to_fill` → reads each photo → `fill_receipt` preview → `confirm=true`, and tells you any flags.

| Tool | What it does | What it never does |
| - | - | - |
| `get_po_tickets` (read) | The ticket photos saved on a job's POs (the app's Save ticket only, or a photo saved with Save delivery) that still need checking, each with a 1-hour signed image link, and each PO's open lines: `line_id`, item, ordered, unit, received, still owed, short note. `all=true` lists checked ones too. | Show prices (PO lines carry none). |
| `check_in_po_ticket` | Writes what the ticket shows as received **the same way the app's Save delivery does**: `logs.materials` rows `{text, qty, unit, po, line, short?, note?, photo: <ticket>, at}` on **your own** daily report for `delivered_on` (added at the end of that report's materials when you have one that day, else a new report with `send_gc: false`). Then marks the ticket checked in `job_budget.labor.materials.pos[<po key>].tickets` (`status: 'checked'`, `checked_at`, `checked_by: "<Name> (Claude)"`) with a re-read right before the write, changing nothing else. Returns what is still owed. | Change order lines, use the "delivered before the app" (`pre`) mark, delete, or email. |
| `get_receipts_to_fill` (read) | Receipts with a photo but no amount (or no store / vendor), not deleted, with a 1-hour photo link and whether your login can change it. | |
| `fill_receipt` | Fills **only empty** fields: amount (blank), store / vendor (blank), category (only when it was left blank, which the app saves as Other, and the amount is blank too). The note gets `Filled by Claude – check` in front. A typed amount, store, date or category that differs from the photo comes back as a flag and is not changed. | Change the job, cost code, date, who paid, the photo, or delete. |

**Why the logs path and not the `pre` mark:** received totals, Partly delivered, short flags and the "still owed" math all come from `logs.materials` rows linked to a line (`matCalc`). `pre` counts the whole line as delivered, so it cannot record a partial or a short. Writing a report for a past date as yourself is allowed (it is your own report, not sent to the GC); when you already have one that day, the rows are appended, which the updated guard allows (append only).

**Who can fill a receipt:** the app lets a person change their own receipt for 7 days (`docs/expenses.sql`). For an office login to fill blanks on someone else's receipt, run `docs/expenses-office-fill.sql` (one extra update rule for office logins, limited by a trigger to a blank amount, a blank store, a category left as Other with no amount, and the note). Until then `fill_receipt` says so and changes nothing.

**Data:** ticket photos are files at `<job>/po/tickets/<id>.jpg`; the office's are listed on the PO (`pos[key].tickets = [{path, at, by, name, status: 'needs check' | 'checked', checked_at, checked_by}]`), a foreman's are rows `{ticket: true, po, photo, at}` on his own daily report (foremen can't write `job_budget`). A ticket reads "needs checking" until it is marked checked or lines on that PO are checked in after it was saved.

### Phase 2: what Ken / Supabase must allow

- **RLS for office users** must already allow these, the same as in the app: insert into `jobs`, `sheets`, `logs` (with `user_id` = the caller), `expenses`; update `takeoffs`, `jobs.bid_notes` and `job_budget` (insert it when a job has no row yet), the same as the app's office saves; insert into storage bucket `files` under `<job id>/sheets/` (signed upload URLs need storage insert permission for the caller).
- **Database guard: `docs/connector-guard.sql` (run it before Josh adds the connector).** It adds rules that apply only to Claude connector tokens, which carry an OAuth `client_id` claim:
  - They can never DELETE, in any public table or in file storage.
  - They can only make the Phase 2 writes:
    - `jobs`: insert with stage `bid` only; update only `bid_notes`, and only by adding notes at the end.
    - `sheets`: insert current sheets only.
    - `takeoffs`: insert, or update `data`, `rev`, `updated_at` and `updated_by`. Never fewer items, marks or scales, and never Send to bid sheet.
    - `logs`: insert your own report only, with `send_gc` off.
    - `expenses`: insert; an update may only fill a blank amount, a blank store / vendor, a category left as Other with no amount, and put `Filled by Claude – check` in front of the note (trigger `connector_guard_expenses_update`). No app-style "Delete" (`deleted_at`), never the job or cost code.
    - `logs` update: only your own report, never `send_gc`, and only adding rows at the end of `materials` (trigger `connector_guard_logs_update`).
    - `job_budget` (one trigger, `connector_guard_job_budget_update`, on insert and update): only two changes are allowed. (1) `check_in_po_ticket`: `labor.materials.pos` and `labor.materials.updated_at` / `by` (the ticket checked mark). (2) `draft_rfi`: new RFIs with `status = 'draft'` added at the end of `labor.rfis`. Every other column and `labor` key (budget, billing, lookahead, the PO lines, amounts) stays as it was; a new row (a job with no budget row yet) may hold nothing else. Never deleted.
    - `material_orders` (once `docs/material-orders.sql` is run): insert or edit only while `status = 'draft'`. Never sent, never deleted.
    - Storage bucket `files`: upload `<job>/sheets/<id>.jpg` or `_t.jpg`. Never overwrite or delete.
  - Every other public table refuses inserts and updates from these tokens.
  - Normal app sign-ins are not affected. Every rule reads "allowed unless it's a Claude token".
  - It only adds `AS RESTRICTIVE` policies (ANDed with the existing ones), five column-guard triggers and one helper function. It changes no existing policy, is safe to run again, and has a rollback section.

  **Steps for Ken (Supabase dashboard → SQL Editor):**
  1. Paste all of `docs/connector-guard.sql` and Run. It runs in one transaction, so if anything doesn't match the real tables nothing changes and you see the error. Send that error to the developer.
  2. Run the CHECK queries at the bottom of the file:
     - the `connector_guard%` policies are listed;
     - `table_without_rls` should be empty (on a table with RLS off, the guard does nothing there);
     - `select public.is_connector_session();` run in the SQL editor gives `false`.
  3. Use the app normally for a minute (open a job, save a takeoff mark, add a note). Nothing should change.
  4. After connecting Claude, ask it to preview and then confirm one small thing, e.g. a change order note on a test bid. Then ask it to try something it shouldn't (it has no tool for that, so a refusal is expected).
  5. Re-run the file after adding new tables, so they get the no-delete and no-write rules too.
  6. To undo: run the ROLLBACK section at the bottom of the file.

  Tested on a local Postgres 16 with stand-ins for `auth.jwt()`, `auth.uid()`, the roles and `storage.objects`, and simple office policies: `supabase/tests/connector-guard-test.sql`, 78 checks, including 13 field RFI checks for `docs/rfis.sql` (run again after merging Draft RFI with the PO ticket / receipt tools on a local Postgres 16, all passing, including the ticket / receipt rules, `docs/expenses-office-fill.sql` and the combined `job_budget` rule), originally 62 checks (with the real `docs/expenses.sql` loaded; the 8 `material_orders` checks added with `draft_material_order` have not been run yet) covering app login unchanged, Claude allowed writes, Claude deletes and other writes blocked, rerun and rollback.
  **Not verified against the live project:**
  - the real existing policies, triggers and column types (assumed: `bid_notes` and `takeoffs.data` are jsonb; `logs` has `user_id` and `send_gc`);
  - that Supabase OAuth tokens carry `client_id` and normal sessions don't;
  - that signed upload URLs are checked against `storage.objects` insert policies;
  - that the SQL editor role may add policies on `storage.objects`.

### Phase 2: not tested yet (needs a deploy)

- Real RLS and storage policies for each write.
- `createSignedUploadUrl` and a real PUT from Claude. Claude on claude.ai can't PUT files from a chat. Claude Code, Cowork or Claude with a code sandbox can.
- Whether crew-sync's report filing is happy with a report that has no `pdf_path` and no signature. The connector leaves those empty and `send_gc` false, so the office opens and saves it in the app to make the PDF.
- Whether the `bid_gcs` column exists. If the insert fails on it, `create_bid` retries without it.
- The open takeoff in someone's browser picks up Claude's save on their next save or reload. The connector doesn't send the app's live "saved" broadcast.

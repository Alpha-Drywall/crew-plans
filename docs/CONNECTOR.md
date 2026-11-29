# Alpha Operations connector for Claude (Phase 1: read-only)

This lets office users (Josh, Rob, Tony, Ken) ask Claude about Alpha Operations data: jobs, bids, takeoff quantities, plan sheets, daily reports, time card hours and the awarded jobs scoreboard. Each person connects with **their own app login**. Foremen and crew can't use it. **Phase 1 never writes anything**: there are no tools that add, change or delete.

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
   • only SELECTs (and the read-only office_names RPC); logs who called which tool
```

Files:

| File | What |
| - | - |
| `supabase/functions/mcp/index.ts` | Deno entry: reads env, starts the server |
| `supabase/functions/mcp/handler.js` | MCP over streamable HTTP (JSON responses, no event stream), OAuth discovery, token + office check |
| `supabase/functions/mcp/tools.js` | the 9 read-only tools |
| `supabase/functions/mcp/app_lib.js` | **generated** copy of the app's own math from `index.html` (takeoff rows, bid status, awarded scoreboard, time card hours) so numbers match the app. Rebuild with `node .github/scripts/build-mcp-lib.js` |
| `oauth-consent.html` | sign-in / consent page Supabase Auth sends people to (served by GitHub Pages) |
| `.github/scripts/mcp-test.js` | tests (run in CI) |

Tools: `list_jobs`, `get_job`, `list_bids`, `get_bid`, `get_takeoff_rows`, `list_sheets`, `get_daily_reports`, `time_card_summary`, `awarded_jobs_scoreboard`. Jobs and bids can be named by id, job number ("330") or part of the name. Time card summaries give hours only, never pay rates.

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
   node .github/scripts/build-mcp-lib.js          # refresh the app math copy from index.html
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
- **Read-only in code, not yet in the database.** The Claude token is a normal Supabase session for that person, with a `client_id` claim. The function only selects, but the token itself could write wherever that person's RLS allows if it ever leaked (Anthropic holds it). To make Claude tokens read-only in the database too, add to each write policy (insert / update / delete) a condition like `and (auth.jwt() ->> 'client_id') is null`. Recommended before Phase 2; not done here.
- **No secrets in the repo.** Only the public anon key (already in `index.html`). No service role key anywhere.
- **Tokens:** access tokens are short-lived; Supabase rotates refresh tokens. Sign-in codes expire in 10 minutes. Removing the office row or disconnecting in Claude stops access; to cut off a token right away, sign that user out of all sessions in Supabase (Authentication → Users).
- **What Claude sees:** job and bid details, notes, GC emails, daily report text, crew names and hours. Not pay rates, signatures, photos or files.
- **Consent page:** shows the app's name and where the sign-in goes back to, only sends it back to `https://claude.ai/api/mcp/auth_callback` or a `localhost` / `127.0.0.1` `/callback` (Claude Code), refuses to run inside a frame, and shows untrusted names as text only. "Use a different login" signs that browser out of the app too.
- **Logs:** each call logs the user id, office name, tool name and time (no data) in the function logs.
- **Supabase's OAuth 2.1 server is new (beta)**; check its status page / changelog before relying on it.

## Phase 2 outline (writes, with a confirm step)

1. Database first: the `client_id` read-only rule above, then open only the writes Phase 2 needs (e.g. `bid_notes` entries) to Claude tokens.
2. Every write tool is two calls: `prepare_*` returns a summary of exactly what will change plus a one-time confirm code (stored server-side, tied to the user, the arguments and a 10-minute expiry); `confirm_*` applies it only with that code. Claude shows the summary and must get the user's "yes" before calling confirm. Mark write tools `destructiveHint` / `readOnlyHint: false` so Claude asks before running them.
3. Start with the app's existing Claude actions (all already reversible in the app): Send to Claude status (`alphaBids.claudeStatus`), estimator credit (`setCredit`), link / unlink a bid, delete / restore a bid. Then takeoff edits using the same op format as `alphaTakeoff.apply`, with Undo in the app.
4. Every write recorded with who, when, what (like `bid_notes` entries already are), and tested like Phase 1.

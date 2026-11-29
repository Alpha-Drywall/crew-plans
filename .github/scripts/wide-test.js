// Layout tests for big screens: phone (<700) unchanged, iPad (700-1099) medium, computer / TV (1100+) wide.
// Part 1 pulls pure helpers out of index.html. Part 2 opens the app in headless Chrome (browser.js, fake backend in fixtures/) at
// 360 / 390 / 820 / 1180 / 1440 px and checks: no sideways scrolling, the layout used at each width, and the lookahead TV mode
// (enter, view only, rows fit the screen, refresh through the board's own loader, exit with the button or Esc).
// WIDE_SHOTS=<dir> also saves a screenshot of each page at each width.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT, OVERFLOW_JS } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

/* ---- part 1: pure helpers ---- */
{
  const names = ['lookTvFit', 'lookTvRefreshOk', 'LK_TV_MS'];
  const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { Math });
  const f = T.lookTvFit(1000, 20);
  assert.strictEqual(f.row, 50); assert.strictEqual(f.font, 20); assert.strictEqual(f.pill, 18);
  assert.strictEqual(T.lookTvFit(300, 40).row, 34, 'rows never shorter than 34 px (the board scrolls instead)');
  assert.strictEqual(T.lookTvFit(4000, 5).row, 96, 'rows never taller than 96 px');
  assert.ok(T.lookTvFit(4000, 5).font <= 34 && T.lookTvFit(100, 50).font >= 14);
  assert.strictEqual(T.lookTvFit(500, 0).row, 96, 'no rows does not divide by zero');
  ok('TV rows and type are sized to fit the screen height, within limits');
  assert.strictEqual(T.lookTvRefreshOk(true, 'look', 'visible', false, false), true);
  assert.strictEqual(T.lookTvRefreshOk(false, 'look', 'visible', false, false), false, 'not outside TV mode');
  assert.strictEqual(T.lookTvRefreshOk(true, 'jobs', 'visible', false, false), false, 'not off the board');
  assert.strictEqual(T.lookTvRefreshOk(true, 'look', 'hidden', false, false), false, 'not while the screen is hidden');
  assert.strictEqual(T.lookTvRefreshOk(true, 'look', 'visible', true, false), false, 'not while already loading');
  assert.strictEqual(T.lookTvRefreshOk(true, 'look', 'visible', false, true), false, 'not with a dialog open');
  assert.strictEqual(T.LK_TV_MS, 300000, 'refreshes every 5 minutes');
  ok('TV refresh only runs on the board in TV mode, showing, idle, no dialog');
}
{
  // the lookahead refresh reuses the board's loader: no new tables or calls in TV mode
  const tv = ['lookTvOn', 'lookTvOff', 'lookTvTick'].map(grab).join('\n');
  assert.ok(!/sb\.(from|rpc|functions|storage)/.test(tv), 'TV mode makes no backend calls of its own');
  assert.ok(/loadLook\(\)/.test(grab('lookTvTick')), 'TV refresh goes through loadLook');
  ok('TV mode refreshes through loadLook only (no new backend calls)');
}

/* ---- part 2: headless Chrome ---- */
const FIX = path.join(__dirname, 'fixtures');
const APP = html;
const MOCK = fs.readFileSync(path.join(FIX, 'mock-supabase.js'), 'utf8');
const SEED = fs.readFileSync(path.join(FIX, 'seed-office.js'), 'utf8');
const SHOTS = process.env.WIDE_SHOTS || '';
const WIDTHS = [360, 390, 820, 1180, 1440];
const height = w => w < 700 ? 800 : w === 820 ? 1180 : w === 1180 ? 820 : 900;

async function withPage(B, w, fn, extraInit) {
  const pg = await openApp(B, { width: w, height: height(w), app: APP, mock: MOCK, init: BASE_INIT + SEED + (extraInit || '') });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
    await pg.eval("document.querySelectorAll('.mwrap,.splash,#splash').forEach(e=>e.remove())");
    await fn(pg);
    assert.deepStrictEqual(pg.errors, [], 'no page errors at ' + w);
  } finally { await pg.close(); }
}
async function noOverflow(pg, label) {
  const o = await pg.eval(OVERFLOW_JS);
  assert.ok(o.sw <= o.cw, label + ': page scrolls sideways (' + o.sw + ' > ' + o.cw + ') ' + o.wide.join(', '));
}
const shot = (pg, name, w) => SHOTS ? pg.shot(path.join(SHOTS, name + '-' + w + '.png')) : null;

async function lookahead(B) {
  for (const w of WIDTHS) {
    await withPage(B, w, async pg => {
      await pg.eval('openLook()');
      await pg.wait("!!document.querySelector('#lkGrid table')&&!LK.loading");
      await noOverflow(pg, 'lookahead ' + w);
      const m = await pg.eval(`(()=>{const mn=document.querySelector('main.lkm'),g=document.querySelector('#lkGrid'),t=g.querySelector('table'),tv=document.querySelector('#lkTv');
        return {main:mn.getBoundingClientRect().width,grid:g.clientWidth,table:t.getBoundingClientRect().width,scroll:g.scrollWidth>g.clientWidth+1,tv:!!tv&&getComputedStyle(tv).display!=='none',
          hd:getComputedStyle(document.querySelector('.lkhd')).display,pill:parseFloat(getComputedStyle(document.querySelector('.lkc b')).fontSize)}})()`);
      if (w < 700) {
        assert.strictEqual(m.tv, false, 'no TV button on phones');
        assert.strictEqual(m.hd, 'block', 'phone header unchanged');
        assert.ok(m.pill <= 11.5, 'phone pill type unchanged');
      } else {
        assert.strictEqual(m.tv, true, 'TV button from iPad width up');
        assert.ok(!m.scroll, 'the board fits without scrolling sideways at ' + w);
      }
      if (w >= 1100) {
        assert.ok(m.main >= w - 2, 'board uses the whole window at ' + w + ' (main ' + m.main + ')');
        assert.strictEqual(m.hd, 'flex', 'one header row on computers');
        assert.ok(m.pill >= 13, 'bigger pill type on computers');
        assert.ok(m.table >= m.grid - 2, 'table fills the board');
      }
      await shot(pg, 'lookahead', w);
      if (w >= 1100) {
        // normal mode still edits: a click on a cell opens the job picker
        await pg.eval("document.querySelector('#lkGrid td[data-c]').click()");
        assert.ok(await pg.eval("!!document.querySelector('.mwrap')"), 'cell click opens the picker outside TV mode');
        await pg.eval("document.querySelector('.mwrap [data-x]').click()");
        await pg.wait("!document.querySelector('.mwrap')");
        // TV mode
        await pg.eval("document.querySelector('#lkTv').click()");
        await pg.wait("document.documentElement.classList.contains('lktv')&&!!document.querySelector('.lktvbar')");
        await pg.sleep(150);
        const t = await pg.eval(`(()=>{const vis=s=>{const e=document.querySelector(s);return !!e&&e.getClientRects().length>0};const g=document.querySelector('#lkGrid');const t=g.querySelector('table');
          return {head:vis('.hhead'),top:vis('#app .top'),tools:vis('.lkhd'),warn:vis('.lkwarn'),bar:vis('.lktvbar'),exit:vis('#lkTvX'),rh:parseFloat(g.style.getPropertyValue('--lkrh')),
            bottom:t.getBoundingClientRect().bottom,ih:innerHeight,pill:parseFloat(getComputedStyle(document.querySelector('.lkc b')).fontSize),at:(document.querySelector('.lktvat')||{}).textContent||''}})()`);
        assert.ok(!t.head && !t.top && !t.tools && !t.warn, 'TV mode hides the app header, section bar, tools and warnings');
        assert.ok(t.bar && t.exit, 'TV bar with Exit shows');
        assert.ok(t.rh >= 34, 'TV row height set');
        assert.ok(t.bottom <= t.ih + 1, 'every row fits on the screen (' + t.bottom + ' > ' + t.ih + ')');
        assert.ok(t.pill >= 13, 'TV pill type');
        assert.ok(/Updated/.test(t.at), 'shows when the board was last loaded');
        await noOverflow(pg, 'lookahead TV ' + w);
        await shot(pg, 'lookahead-tv', w);
        // view only
        await pg.eval("document.querySelector('#lkGrid td[data-c]').click()");
        await pg.sleep(100);
        assert.ok(!(await pg.eval("!!document.querySelector('.mwrap')")), 'cells do not open the picker in TV mode');
        // refresh through loadLook (same reads), skipped with a dialog open
        const reads = "window.__calls.filter(c=>c==='job_budget:select').length";
        const r0 = await pg.eval(reads);
        await pg.eval('lookTvTick()'); await pg.wait('!LK.loading');
        assert.strictEqual(await pg.eval(reads), r0 + 1, 'tick re-reads the board');
        await pg.eval("const d=document.createElement('div');d.className='mwrap';d.id='fakeDlg';document.body.appendChild(d)");
        await pg.eval('lookTvTick()'); await pg.sleep(50);
        assert.strictEqual(await pg.eval(reads), r0 + 1, 'no refresh with a dialog open');
        await pg.eval("document.querySelector('#fakeDlg').remove()");
        assert.ok(await pg.eval('!!LK.tvT'), 'refresh timer running');
        // exit with the button
        await pg.eval("document.querySelector('#lkTvX').click()");
        await pg.wait("!document.documentElement.classList.contains('lktv')");
        assert.deepStrictEqual(await pg.eval("[!LK.tvT,!!document.querySelector('.hhead'),!document.querySelector('.lktvbar')]"), [true, true, true], 'Exit TV brings the normal board back and stops the timer');
        // exit with Esc (no full screen in headless, so the fallback)
        await pg.eval("document.querySelector('#lkTv').click()");
        await pg.wait("document.documentElement.classList.contains('lktv')");
        await pg.eval("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
        await pg.wait("!document.documentElement.classList.contains('lktv')");
        // By job in TV mode
        await pg.eval("LK.mode='jobs';render();document.querySelector('#lkTv').click()");
        await pg.wait("!!document.querySelector('.lktvbar')");
        await noOverflow(pg, 'lookahead TV by job ' + w);
        assert.ok(await pg.eval("[...document.querySelectorAll('.lkx')].every(x=>getComputedStyle(x).display==='none')"), 'no remove buttons in TV mode');
        // leaving the board ends TV mode
        await pg.eval("homeGo('jobs')");
        assert.ok(await pg.eval("!LK.tv&&!LK.tvT&&!document.documentElement.classList.contains('lktv')"), 'leaving the board ends TV mode');
      }
    });
    ok('lookahead at ' + w + ' px');
  }
}

(async () => {
  const B = await launch();
  if (!B) {
    if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)');
    console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return;
  }
  try {
    await lookahead(B);
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

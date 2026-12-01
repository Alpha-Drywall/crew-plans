// Layout tests for big screens: phone (<700) unchanged, iPad (700-1099) medium, computer / TV (1100+) wide.
// Part 1 pulls pure helpers out of index.html. Part 2 opens the app in headless Chrome (browser.js, fake backend in fixtures/) at
// 360 / 390 / 820 / 1180 / 1440 px and checks: no sideways scrolling, the layout used at each width, and the lookahead TV mode
// (enter, view only, rows fit the screen, refresh through the board's own loader, exit with the button or Esc), the office list pages
// (jobs, bids, receipts, time cards, job Plans and Daily Report tabs) and the ☰ Display → Page width choice (Auto / Narrow / Medium / Wide).
// List pages (jobs, bids, summary; the Dashboard is the Jobs home's App view now) sit in a centered column on computers with rows that fill it; the office top bar is one slim bar that is
// identical on every section (logo, Estimating | Operations and ☰ never move, Expenses and Lookahead included, every Page width); the Summary's $ won by year chart (8 years of won bids from the seed) always fits its card, even after the Page width changes.
// Also the time card page on computers (900 / 1100 / 1200 / 1440 / 1920): name and crew controls on one row, the card high on the page, side panel level with it.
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


{
  const names = ['pwOn', 'pwClasses'];
  const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', {});
  const on = (w, p) => Object.entries(T.pwClasses(w, p)).filter(e => e[1] && e[0].startsWith('t-')).map(e => e[0]).join(' ');
  assert.strictEqual(on(390, 'auto'), '', 'phone: phone layout');
  assert.strictEqual(on(390, 'wide'), '', 'phones ignore Wide');
  assert.strictEqual(on(820, 'auto'), 't-md', 'iPad upright: medium');
  assert.strictEqual(on(960, 'auto'), 't-md t-tc', 'half of a 1920 screen: medium (time card keeps its 900+ layout)');
  assert.strictEqual(on(1180, 'auto'), 't-md t-tc t-wd', 'iPad sideways / laptop: wide');
  assert.strictEqual(on(1440, 'narrow'), '', 'Narrow: one column on any window');
  assert.strictEqual(on(960, 'wide'), 't-md t-tc t-wd', 'Wide: computer layout on a smaller window');
  assert.strictEqual(on(700, 'wide'), 't-md t-tc t-wd');
  assert.strictEqual(on(1440, 'medium'), 't-md t-tc t-wd', 'Medium: the computer layout, capped');
  assert.strictEqual(on(960, 'medium'), 't-md t-tc', 'Medium follows the window below 1100 like Auto');
  assert.strictEqual(on(390, 'medium'), '', 'phones ignore Medium');
  assert.strictEqual(T.pwClasses(1440, 'medium')['pw-medium'], true);
  assert.strictEqual(T.pwClasses(1440, 'auto')['pw-medium'], false);
  assert.strictEqual(T.pwClasses(1440, 'narrow')['pw-narrow'], true);
  assert.strictEqual(T.pwClasses(1440, 'wide')['pw-wide'], true);
  ok('page width tiers from the window width and the Auto / Narrow / Wide choice');
}

/* ---- part 2: headless Chrome ---- */
const FIX = path.join(__dirname, 'fixtures');
const APP = html;
const MOCK = fs.readFileSync(path.join(FIX, 'mock-supabase.js'), 'utf8');
const SEED = fs.readFileSync(path.join(FIX, 'seed-office.js'), 'utf8');
const SHOTS = process.env.WIDE_SHOTS || '';
const WIDTHS = [360, 390, 820, 960, 1180, 1440, 1920];
const height = w => w < 700 ? 800 : w === 820 ? 1180 : w === 1180 ? 820 : 900;

async function withPage(B, w, fn, extraInit) {
  const pg = await openApp(B, { width: w, height: height(w), app: APP, mock: MOCK, init: 'window.__wantWon=1;' + BASE_INIT + "if(!sessionStorage.getItem('__wt')){sessionStorage.setItem('__wt','1');localStorage.removeItem('acv.pageWidth');" + (extraInit || '') + "}" + SEED });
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

const TC_JS = `(()=>{const r=s=>{const e=document.querySelector(s);if(!e||!e.getClientRects().length)return null;const b=e.getBoundingClientRect();return {t:b.top+scrollY,b:b.bottom+scrollY,l:b.left,r:b.right}};
  const inTop=s=>!!document.querySelector('.tctop '+s);
  return {top:r('.tctop'),name:r('.tctop .tchead'),ctl:r('.tctopc'),bar:r('.tcbar'),side:r('.tcside'),card:r('.tcmainc>.tcw,.tcmainc>.tcfw'),
    roster:inTop('#tcRosterBtn'),addw:inTop('#tcAddW'),crew:inTop('#tcCrewTog'),fw:inTop('#tcFW'),copy:inTop('[data-copyall]'),
    ids:['tcRosterBtn','tcAddW','tcCrewTog','tcFW','tcForeman'].map(i=>document.querySelectorAll('#'+i).length)}})()`;
async function timecards(B) {
  for (const w of [390, 900, 1100, 1200, 1440, 1920]) for (const view of ['app', 'form']) for (const who of ['own', 'crew']) {
    await withPage(B, w, async pg => {
      await pg.eval('openTimecards()');
      await pg.wait("!!TC.card&&!TC.loading&&!!document.querySelector('#tcRosterBtn')");
      if (who === 'crew') { // office opens a foreman's card with a crew
        await pg.eval("document.querySelector('[data-tc]').click()");
        await pg.wait("!!document.querySelector('#tcMine')&&!TC.loading&&!!document.querySelector('#tcRosterBtn')");
      }
      await pg.sleep(100);
      const label = 'time card ' + view + ' ' + who + ' ' + w;
      await noOverflow(pg, label);
      const m = await pg.eval(TC_JS);
      if (w < 900) {
        assert.ok(!m.top, label + ': phones keep the one-column screen (no name row)');
        assert.ok(await pg.eval("!!document.querySelector('.tccrew #tcCrewTog')"), label + ': phone My crew toggle stays on its section');
        return;
      }
      assert.ok(m.top && m.name && m.ctl, label + ': name row with controls');
      assert.ok(m.roster && m.addw && m.crew, label + ': Crew list & rates, + Add worker and My crew sit on the name row');
      if (view === 'form') {
        assert.ok(m.copy, label + ': Copy these days to whole crew sits on the name row');
        assert.strictEqual(m.fw, who === 'crew', label + ': worker picker on the name row when there is more than one worker');
      }
      assert.ok(m.ids.every(n => n <= 1), label + ': no duplicate controls ' + m.ids);
      assert.ok(m.ctl.l >= m.name.r - 1, label + ': controls right of the name');
      assert.ok(m.ctl.t < m.name.b && m.ctl.b > m.name.t, label + ': controls on the same row as the name');
      assert.ok(m.top.b - m.top.t <= 100, label + ': name row is compact (' + Math.round(m.top.b - m.top.t) + ' px)');
      assert.ok(m.top.t - m.bar.b <= 70, label + ': no big gap under the pay period bar');
      assert.ok(m.card.t - m.top.b <= 16, label + ': the card starts right under the name row');
      assert.ok(Math.abs(m.side.t - m.card.t) <= 2, label + ': side panel starts level with the card');
      if ((w === 1200 || w === 1440) && who === 'own') assert.ok(m.card.t <= 380, label + ': card top ' + Math.round(m.card.t) + ' px from the page top');
      if (who === 'crew') {
        // My crew fold from the name row: closes and opens, the crew list under the card follows
        const open0 = await pg.eval("document.querySelector('#tcCrewTog').getAttribute('aria-expanded')==='true'");
        await pg.eval("document.querySelector('#tcCrewTog').click()");
        await pg.wait("document.querySelector('#tcCrewTog').getAttribute('aria-expanded')==='" + !open0 + "'");
        assert.strictEqual(await pg.eval("!!document.querySelector('.tccrewb')"), !open0, label + ': My crew toggles the crew list');
        assert.ok(await pg.eval("!!document.querySelector('.tctop #tcCrewTog')"), label + ': toggle stays on the name row');
        await pg.eval("document.querySelector('#tcCrewTog').click()");
        await pg.wait("document.querySelector('#tcCrewTog').getAttribute('aria-expanded')==='" + open0 + "'");
        if (view === 'form') {
          await pg.eval("const s=document.querySelector('#tcFW');s.value='1';s.dispatchEvent(new Event('change'))");
          await pg.wait("TC.fw===1&&document.querySelector('#tcPaper').dataset.i==='1'");
          assert.strictEqual(await pg.eval("document.querySelector('.tctop [data-copyall]').dataset.copyall"), '1', label + ': Copy follows the picked worker');
        }
        await noOverflow(pg, label + ' after toggles');
      }
      await shot(pg, 'timecard-' + view + '-' + who, w);
    }, "try{localStorage.setItem('acv.tcView','" + view + "')}catch(e){}\n");
    ok('time card ' + view + ' ' + who + ' at ' + w + ' px');
  }
}

const J0 = '11111111-1111-4111-8111-111111111111';
const PAGES = [
  ['jobs', "lsSet('acv.jobsView','app');lsSet('crewplans.jobView','all');homeGo('jobs')", "!!document.querySelector('main.hm tr.drow')&&!!S.dash"],
  ['jobs-board', "lsSet('acv.jobsView','board');homeGo('jobs')", "!!document.querySelector('main.hm .jboard')&&!!S.jh"],
  ['bids', "lsSet('crewplans.bidView','all');lsSet('crewplans.bidPane','list');homeGo('bids')", "!!document.querySelector('main.hm .bidc')"],
  ['timecards', "homeGo('tc')", "!!document.querySelector('main.tcm .tcrows')"],
  ['receipts-all', "openExp('all')", "!!document.querySelector('#expView .expt .exprow')"],
  ['receipts-mine', "openExp('mine')", "!!document.querySelector('#expView .expt .exprow')"],
  ['plans', "openJob('" + J0 + "')", "!!document.querySelector('#tabBody .grid .sheet')"],
  ['daily-reports', "S.tab='log';render()", "!!document.querySelector('#logList .logd .card')&&!!document.querySelector('#logForm form,#logForm .card,#logForm *')"],
  ['summary', "closeJob();lsSet('crewplans.pipeYear','all');lsSet('crewplans.bidPane','pipe');homeGo('bids')", "!!document.querySelector('#pipeMon svg')"],
];
/** Rows fill their column: every card in a list (not in a multi-column grid) is at least 60% as wide as its container; no card pokes out of main;
 *  main is centered in the window. Also the summary chart fits its card and the office header spans the window. */
const FILL_JS = `(()=>{const m=document.querySelector('#app main'),mr=m.getBoundingClientRect(),cs=getComputedStyle(m),cw=mr.width-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
  const bad=[];document.querySelectorAll('#app main .card').forEach(c=>{if(!c.getClientRects().length||c.closest('.mwrap,details,aside,.kpis,.pgrid,#pipe>#pipeCard,#pipe>#gcCard,.tcside,.tcrows,#logList,#logForm'))return;const p=c.parentElement,ps=getComputedStyle(p);
    const multi=ps.display==='grid'&&ps.gridTemplateColumns.split(' ').filter(Boolean).length>1||ps.display==='flex'&&ps.flexDirection==='row'&&ps.flexWrap!=='nowrap';
    const r=c.getBoundingClientRect();if(r.right>mr.right+1||r.left<mr.left-1)bad.push('out:'+(c.id||c.className));
    if(!multi&&r.width<cw*0.6)bad.push('narrow:'+(c.id||c.className)+':'+Math.round(r.width)+'/'+Math.round(cw))});
  const svg=document.querySelector('#pipeMon svg'),pc=document.querySelector('#pipeCard');const h=document.querySelector('.hhead');
  return {bad,left:Math.round(mr.left),right:Math.round(innerWidth-mr.right),w:Math.round(mr.width),cw:Math.round(cw),
    chart:svg?{r:svg.getBoundingClientRect().right,cr:pc.getBoundingClientRect().right-parseFloat(getComputedStyle(pc).paddingRight)+1}:null,
    head:h?{w:Math.round(h.getBoundingClientRect().width),h:Math.round(h.getBoundingClientRect().height)}:null,sw:document.documentElement.scrollWidth,iw:innerWidth}})()`;
async function fills(pg, label) {
  const f = await pg.eval(FILL_JS);
  assert.deepStrictEqual(f.bad, [], label + ': cards fill their column and stay inside it');
  assert.ok(Math.abs(f.left - f.right) <= 2, label + ': content column centered (' + f.left + ' / ' + f.right + ')');
  assert.ok(f.sw <= f.iw, label + ': no sideways scroll (' + f.sw + ' > ' + f.iw + ')');
  if (f.chart) assert.ok(f.chart.r <= f.chart.cr, label + ': the $ won by year chart stays inside its card (' + f.chart.r + ' > ' + f.chart.cr + ')');
  if (f.head) assert.strictEqual(f.head.w, f.iw, label + ': the header spans the window');
  return f;
}
/** The office top bar on computers: one slim bar (logo + title, Estimating | Operations, section tabs, ↻ / ☰). Returns the x of each fixed part
 *  (logo, the two switch buttons, ☰) so sections can be compared, and whether the tabs fit (no tab overlaps the next, no label cut off, nothing past the bar). */
const HEAD_JS = `(()=>{const h=document.querySelector('.hhead');if(!h||!h.getClientRects().length)return null;const b=e=>e?e.getBoundingClientRect():null;const t=b(h.querySelector('h1 .ttl')),d=b(h.querySelector('.hdiv')),s=b(h.querySelector('.hsec')),
  mb=h.querySelector('#acct'),l=b(mb)||{left:1e9,right:1e9},hb=b(h),R=x=>Math.round(x);
  const tabs=[...h.querySelectorAll('.hsec button')].filter(x=>x.getClientRects().length).map(x=>({r:x.getBoundingClientRect(),cut:x.scrollWidth>x.clientWidth+1}));
  const sec=h.querySelector('.hsec');
  return {h:R(hb.height),row:[t,d,s,l].every(r=>r&&r.top<hb.top+hb.height&&r.bottom>hb.top)&&t.right<=d.left&&d.right<=s.left+1&&s.right<=l.left+1,
    logo:R(t.left),sw:[...h.querySelectorAll('.hdiv button')].map(x=>R(x.getBoundingClientRect().left)).join(','),menu:mb?R(l.left)+'-'+R(l.right):'none',menus:h.querySelectorAll('#acct').length,
    fit:tabs.every((x,i)=>!x.cut&&(i===0||x.r.left>=tabs[i-1].r.right-1))&&sec.scrollWidth<=sec.clientWidth+1&&(!tabs.length||tabs[tabs.length-1].r.right<=l.left+1)}})()`;
/** How the page is laid out right now: main width and class, card grid columns, receipt table heads, report list beside the form. */
const LAYOUT_JS = `(()=>{const m=document.querySelector('#app main'),r=m.getBoundingClientRect(),cols=e=>e?getComputedStyle(e).gridTemplateColumns.split(' ').filter(Boolean).length:0;
  const g=document.querySelector('#app .cgrid'),gd=g&&getComputedStyle(g).display==='grid';const hd=document.querySelector('.exphd');const lf=document.querySelector('#logForm'),ll=document.querySelector('#logList');
  const pg=document.querySelector('#tabBody .grid');
  return {w:Math.round(r.width),cls:m.className,grid:gd?cols(g):1,head:!!hd&&getComputedStyle(hd).display!=='none',beside:!!(lf&&ll&&ll.getBoundingClientRect().left>=lf.getBoundingClientRect().right-1),
    sheets:pg?cols(pg):0,tcwide:!!document.querySelector('main.tcm.wide'),root:document.documentElement.className}})()`;

async function pages(B) {
  for (const w of WIDTHS) {
    await withPage(B, w, async pg => {
      const bars = {};
      for (const [name, go, ready] of PAGES) {
        await pg.eval(go); await pg.wait(ready, 10000); await pg.sleep(120);
        await noOverflow(pg, name + ' ' + w);
        const L = await pg.eval(LAYOUT_JS);
        const wide = w >= 1100, mid = w >= 700 && w < 1100;
        const list = wide ? (w >= 1400 ? 1240 : 1100) : 900; // phones / iPads: the 900 px home column
        if (name === 'jobs') {
          assert.strictEqual(L.w, Math.min(w, wide ? list : 1100), 'jobs column at ' + w);
          const J = await pg.eval("(()=>{const t=document.querySelector('main .jhtbl'),a=document.querySelector('main .dside'),k=document.querySelector('#jhKpis');const r=e=>e.getBoundingClientRect();return {tblR:Math.round(r(t).right),tblB:Math.round(r(t).bottom),tblT:Math.round(r(t).top),sideL:Math.round(r(a).left),sideT:Math.round(r(a).top),kpis:!!k&&k.getClientRects().length>0,scrolls:getComputedStyle(t).overflowX}})()");
          assert.ok(J.kpis, 'KPI tiles on the Jobs home at ' + w);
          if (wide) assert.ok(J.sideL >= J.tblR - 1 && Math.abs(J.sideT - J.tblT) < 4, 'Needs attention beside the table on computers at ' + w + ' ' + JSON.stringify(J));
          else assert.ok(J.sideT >= J.tblB - 1, 'Needs attention under the table below 1100 at ' + w + ' ' + JSON.stringify(J));
          assert.strictEqual(J.scrolls, 'auto', 'the job table scrolls in its box at ' + w);
          if (wide) assert.ok(await pg.eval("(()=>{const s=document.querySelector('#jobQ'),o=document.querySelector('#dSort');return !!s&&s.getClientRects().length>0&&Math.abs(s.getBoundingClientRect().top-o.getBoundingClientRect().top)<12})()"), 'jobs search and sort on one row at ' + w);
          else assert.ok(await pg.eval("!document.querySelector('#jobQ').getClientRects().length"), 'no jobs search box below 1100 (' + w + ')');
        }
        if (name === 'jobs-board') {
          assert.strictEqual(L.w, Math.min(w, wide ? 1400 : 1100), 'board column at ' + w);
          const J = await pg.eval("(()=>{const a=document.querySelector('.jbmain').getBoundingClientRect(),b=document.querySelector('.jbret').getBoundingClientRect();return {beside:b.left>=a.right-1,under:b.top>=a.bottom-1}})()");
          assert.ok(wide ? J.beside : J.under, 'Retention ' + (wide ? 'beside' : 'under') + ' the board at ' + w);
        }
        if (name === 'bids') {
          assert.strictEqual(L.grid, 1, 'one bid per row at ' + w);
          assert.strictEqual(L.w, Math.min(w, list), 'bids column at ' + w);
          const b = await pg.eval("(()=>{const c=[...document.querySelectorAll('.bidc')].slice(0,6);const x=s=>c.map(e=>{const q=e.querySelector(s);return q&&q.getClientRects().length?Math.round(q.getBoundingClientRect().left):null});const hd=document.querySelector('.bxh');return {e:x('.bxe'),a:x('.amt'),l2:c.every(e=>!!e.querySelector('.bl2').getClientRects().length),hd:!!hd&&hd.getClientRects().length>0,he:hd&&Math.round(hd.querySelector('.bxe').getBoundingClientRect().left)}})()");
          if (wide) {
            assert.ok(b.e.every(v => v !== null && v === b.e[0]) && b.a.every(v => v === b.a[0]), 'bid columns line up row to row at ' + w);
            assert.ok(b.hd && Math.abs(b.he - b.e[0]) <= 2, 'column head over the estimator column at ' + w + ' (' + b.he + ' vs ' + b.e[0] + ')');
            assert.ok(!b.l2, 'the second line moves into columns on computers');
          } else assert.ok(b.l2 && !b.hd && b.e.every(v => v === null), 'phones / iPads keep the two-line bid card (' + w + ')');
        }
        if (name === 'summary') assert.strictEqual(L.w, Math.min(w, wide ? list : 900), name + ' column at ' + w);
        if (wide && ['jobs', 'jobs-board', 'bids', 'summary', 'timecards'].includes(name)) {
          const H = await pg.eval(HEAD_JS);
          assert.ok(H && H.row, name + ' ' + w + ': header is one bar (title, divisions, tabs, menu)');
          assert.ok(H.h <= 72, name + ' ' + w + ': header is slim (' + H.h + ' px)');
          bars[name] = H;
          assert.ok(H.fit, name + ' ' + w + ': the section tabs fit the bar (no overlap, no cut-off labels)');
        }
        if (!['receipts-all', 'receipts-mine', 'timecards'].includes(name) || wide) await fills(pg, name + ' ' + w);
        if (name.startsWith('receipts')) {
          assert.strictEqual(L.head, wide, 'receipt table heads only on computers (' + w + ')');
          if (wide) assert.ok(L.w >= w - 2, 'receipts use the window'); else assert.ok(L.w <= 760, 'receipts keep their column below 1100');
          if (wide) assert.ok(await pg.eval("(()=>{const r=[...document.querySelectorAll('.expt .exprow')].slice(0,6).map(x=>Math.round(x.querySelector('.exj').getBoundingClientRect().left));return r.every(v=>v===r[0])})()"), 'receipt columns line up row to row');
        }
        if (name === 'timecards') { assert.strictEqual(L.tcwide, w >= 900, 'time card desktop layout from 900 (Auto)'); }
        if (name === 'plans') {
          assert.ok(wide ? L.w === Math.min(w, 1400) && L.sheets >= 4 : L.w <= 860, 'plans grid at ' + w + ' (' + L.sheets + ' columns, main ' + L.w + ')');
          if (wide) assert.ok(await pg.eval("(()=>{const s=[...document.querySelectorAll('#tabBody .grid .sheet')].slice(0,4).map(x=>x.getBoundingClientRect());return s.every(r=>r.width>=236)&&s[0].top===s[1].top})()"), 'plan thumbnails 240 px or more at ' + w);
        }
        if (name === 'daily-reports') assert.strictEqual(L.beside, wide, 'saved reports beside the form only on computers (' + w + ')');
        if (w === 360 || w === 390) assert.ok(!/t-md|t-wd/.test(L.root), 'phones never get the tier classes');
        if (w !== 360) await shot(pg, name, w);
        if (name === 'receipts-mine') { await pg.eval("lsSet('acv.jobsView','app');homeGo('jobs')"); }
      }
      const keys = Object.keys(bars), same = k => keys.every(x => bars[x][k] === bars[keys[0]][k]);
      if (keys.length) assert.ok(same('logo') && same('sw') && same('menu') && same('h'), w + ': top bar identical on every section (' + JSON.stringify(bars) + ')');
    });
    ok('office pages at ' + w + ' px');
  }
}

/** ☰ Display → Page width: Auto / Narrow / Medium / Wide at 960, 1440 and 1920, saved on the device, no sideways scroll in any mode,
 *  Narrow caps every page (the Jobs home and lookahead too) to the 860 column, Medium caps every page to 1080. */
async function pageWidth(B) {
  const modes = ['auto', 'narrow', 'medium', 'wide'];
  for (const w of [960, 1440, 1920]) for (const mode of modes) {
    await withPage(B, w, async pg => {
      const R = await pg.eval('document.documentElement.className');
      const exp = { auto: w >= 1100 ? ['t-md', 't-wd'] : ['t-md'], medium: w >= 1100 ? ['t-md', 't-wd'] : ['t-md'], narrow: [], wide: ['t-md', 't-wd'] }[mode];
      const cap = mode === 'narrow' ? 900 : mode === 'medium' && w >= 1100 ? 1080 : 1e9; // Narrow: the phone / iPad column (860, 900 on the home lists)
      for (const c of ['t-md', 't-wd']) assert.strictEqual(R.split(' ').includes(c), exp.includes(c), mode + ' at ' + w + ': ' + c + ' (' + R + ')');
      for (const [name, go, ready] of PAGES.concat([['lookahead', 'openLook()', "!!document.querySelector('#lkGrid table')&&!LK.loading"]])) {
        await pg.eval(go); await pg.wait(ready, 10000); await pg.sleep(100);
        await noOverflow(pg, name + ' ' + mode + ' ' + w);
        const L = await pg.eval(LAYOUT_JS);
        const isWide = exp.includes('t-wd');
        const lbl = name + ' ' + mode + ' ' + w;
        assert.ok(L.w <= cap, lbl + ': page within the ' + mode + ' column (' + L.w + ' > ' + cap + ')');
        if (name !== 'lookahead') await fills(pg, lbl);
        if (name === 'jobs') {
          const lw = mode === 'narrow' ? 860 : !isWide ? 1100 : mode === 'medium' ? 1080 : mode === 'wide' ? 1400 : w >= 1400 ? 1240 : 1100;
          assert.strictEqual(L.w, Math.min(w, lw), lbl + ' column width');
        }
        if (name === 'jobs-board') {
          const lw = mode === 'narrow' ? 860 : !isWide ? 1100 : mode === 'medium' ? 1080 : mode === 'wide' ? 1680 : 1400;
          assert.strictEqual(L.w, Math.min(w, lw), lbl + ' board column width');
        }
        if (name === 'receipts-all') assert.strictEqual(L.head, isWide, 'receipt table ' + mode + ' ' + w);
        if (name === 'timecards') {
          assert.strictEqual(L.tcwide, mode !== 'narrow', 'time card desktop layout ' + mode + ' ' + w);
          const t = await pg.eval("(()=>{const e=document.querySelector('.tctop');return {row:!!e&&e.getClientRects().length>0,side:!!document.querySelector('.tcside')}})()");
          assert.strictEqual(t.row, mode !== 'narrow', 'time card name row ' + mode + ' ' + w);
          assert.strictEqual(t.side, mode !== 'narrow', 'time card side panel ' + mode + ' ' + w);
        }
        if (name === 'daily-reports') assert.strictEqual(L.beside, isWide, 'reports beside the form ' + mode + ' ' + w);
        if (name === 'lookahead') {
          const tv = await pg.eval("getComputedStyle(document.querySelector('#lkTv')).display!=='none'");
          assert.strictEqual(tv, mode !== 'narrow', 'lookahead TV button ' + mode + ' ' + w);
          const lw = await pg.eval("document.querySelector('main.lkm').getBoundingClientRect().width");
          if (cap < 1e9) assert.ok(lw <= cap + 1, 'lookahead within the ' + mode + ' column at ' + w + ' (' + lw + ')');
          else assert.ok(lw >= w - 2, 'lookahead uses the window ' + mode + ' ' + w);
        }
        if (SHOTS && (w === 1440 || (mode === 'auto' && w === 960) || (mode === 'wide' && w === 960))) await shot(pg, name + '-' + mode, w);
        if (name === 'receipts-mine') await pg.eval("lsSet('acv.jobsView','app');homeGo('jobs')");
      }
    }, "localStorage.setItem('acv.pageWidth'," + JSON.stringify(mode) + ");");
    ok('page width ' + mode + ' at ' + w + ' px');
  }
  // the Summary chart follows the Page width live (it used to keep its old width and push the page sideways)
  for (const w of [1440, 1920]) await withPage(B, w, async pg => {
    await pg.eval(PAGES.find(p => p[0] === 'summary')[1]); await pg.wait("!!document.querySelector('#pipeMon svg')");
    assert.ok(await pg.eval("document.querySelectorAll('#pipeMon svg text.ax').length>=8"), '7+ years on the chart');
    for (const m of ['wide', 'narrow', 'medium', 'auto', 'narrow', 'wide']) {
      await pg.eval("pwSet('" + m + "')"); await pg.sleep(300);
      await fills(pg, 'summary after switching to ' + m + ' at ' + w);
      const cw = await pg.eval("(()=>{const e=document.querySelector('#pipeMon');return Math.abs(+e.dataset.w-Math.floor(e.clientWidth))})()");
      assert.ok(cw <= 1, 'chart redrawn for its new width (' + m + ' ' + w + ')');
    }
    await pg.eval("pwSet('auto')");
  });
  ok('Summary chart fits its card after every Page width change (1440 / 1920)');
  // the choice in ☰ Display, saved per device, applied right away and after a reload
  await withPage(B, 1440, async pg => {
    await pg.sleep(1200); await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove())");
    await pg.eval('displayBox()'); await pg.wait("!!document.querySelector('#pwRow')");
    assert.ok(await pg.eval("!!document.querySelector('#pwRow [data-pw=\"auto\"].on')"), 'Display shows Page width with Auto picked');
    assert.ok(/Ancho de página|Page width/.test(await pg.eval("document.querySelector('#pwRow').textContent")));
    await pg.eval("document.querySelector('#pwRow [data-pw=\"narrow\"]').click()");
    assert.strictEqual(await pg.eval("localStorage.getItem('acv.pageWidth')"), 'narrow', 'saved on this device');
    assert.ok(await pg.eval("document.documentElement.classList.contains('pw-narrow')&&!document.documentElement.classList.contains('t-wd')"), 'applied right away');
    assert.ok(await pg.eval("!!document.querySelector('#pwRow [data-pw=\"narrow\"].on')"));
    await pg.eval('location.reload()'); await pg.sleep(300);
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
    assert.ok(await pg.eval("document.documentElement.classList.contains('pw-narrow')"), 'still Narrow after a reload');
    await pg.sleep(1200); await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove());displayBox()"); await pg.wait("!!document.querySelector('#pwRow')");
    assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('#pwRow [data-pw]')].map(b=>b.dataset.pw)"), ['auto', 'narrow', 'medium', 'wide'], 'Auto | Narrow | Medium | Wide');
    await pg.eval("document.querySelector('#pwRow [data-pw=\"medium\"]').click()");
    assert.strictEqual(await pg.eval("localStorage.getItem('acv.pageWidth')"), 'medium', 'Medium saved on this device');
    assert.ok(await pg.eval("document.documentElement.classList.contains('pw-medium')&&document.documentElement.classList.contains('t-wd')&&!document.documentElement.classList.contains('pw-narrow')"), 'Medium applied right away');
    await pg.eval('location.reload()'); await pg.sleep(300);
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
    assert.ok(await pg.eval("document.documentElement.classList.contains('pw-medium')"), 'still Medium after a reload');
    assert.ok(await pg.eval("document.querySelector('#app main').getBoundingClientRect().width<=1080"), 'Medium column after a reload');
    await pg.sleep(1200); await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove());displayBox()"); await pg.wait("!!document.querySelector('#pwRow')");
    assert.ok(/Mediano|Medium/.test(await pg.eval("document.querySelector('#pwRow [data-pw=\"medium\"]').textContent")));
    await pg.eval("document.querySelector('#pwRow [data-pw=\"auto\"]').click()");
    assert.strictEqual(await pg.eval("localStorage.getItem('acv.pageWidth')"), null, 'Auto clears the saved choice');
    assert.ok(await pg.eval("document.documentElement.classList.contains('t-wd')"));
  });
  await withPage(B, 390, async pg => {
    await pg.eval('displayBox()'); await pg.wait("!!document.querySelector('#dispRows .vprow')");
    assert.ok(!(await pg.eval("!!document.querySelector('#pwRow')")), 'no Page width choice on phones');
  });
  ok('Page width choice in Display: saved per device, applied right away and after reload, hidden on phones');
}

/** The top bar is the same on every office section: the logo, Estimating | Operations and ☰ sit at the same x on Jobs, Time cards, Expenses (Turn in and
 *  All receipts), Jobs Board view, Lookahead, Bids and Summary, in Auto / Medium / Wide / Narrow at 1200 and 1440 (and Wide in a 960 half-screen window).
 *  Every section has ☰; the tabs always fit (no overlap, no cut-off labels). Expenses used to shrink the bar to its 760 px form and pile the tabs up. */
const BAR_PAGES = [
  ['jobs', "lsSet('acv.jobsView','app');homeGo('jobs')", "!!document.querySelector('main.hm')"],
  ['timecards', "homeGo('tc')", "!!document.querySelector('main.tcm')&&!TC.loading"],
  ['expenses-turn-in', "openExp('new')", "!!document.querySelector('#expView')"],
  ['expenses-all', "openExp('all')", "!!document.querySelector('#expView .expt')"],
  ['jobs-board', "lsSet('acv.jobsView','board');homeGo('jobs')", "!!document.querySelector('main.hm .jboard')"],
  ['old-dashboard-link', "lsSet('acv.jobsView','app');homeGo('dash')", "S.view==='jobs'&&!!document.querySelector('main.hm tr.drow')"],
  ['lookahead', "openLook()", "!!document.querySelector('#lkGrid table')&&!LK.loading"],
  ['bids', "lsSet('crewplans.bidPane','list');homeGo('bids')", "!!document.querySelector('main.hm .bidc')"],
  ['summary', "lsSet('crewplans.bidPane','pipe');homeGo('bids')", "!!document.querySelector('#pipe')"],
];
async function topBar(B) {
  for (const [w, modes] of [[1200, ['auto', 'medium', 'wide', 'narrow']], [1440, ['auto', 'medium', 'wide', 'narrow']], [960, ['wide']]]) for (const mode of modes) {
    await withPage(B, w, async pg => {
      const bars = {};
      for (const [name, go, ready] of BAR_PAGES) {
        await pg.eval(go); await pg.wait(ready, 10000); await pg.sleep(100);
        const H = await pg.eval(HEAD_JS), lbl = name + ' ' + mode + ' ' + w;
        assert.ok(H, lbl + ': the one-bar header shows');
        assert.ok(H.row && H.h <= 72, lbl + ': one slim bar (' + JSON.stringify(H) + ')');
        assert.strictEqual(H.menus, 1, lbl + ': ☰ on every section, once');
        assert.ok(H.fit, lbl + ': the section tabs fit the bar (no overlap, no cut-off labels)');
        await noOverflow(pg, lbl);
        bars[name] = H;
        if (name === 'expenses-all') await pg.eval("homeGo('jobs')");
      }
      for (const k of ['logo', 'sw', 'menu', 'h']) {
        const v = Object.values(bars).map(b => b[k]);
        assert.ok(v.every(x => x === v[0]), mode + ' ' + w + ': top bar ' + k + ' identical on every section ' + JSON.stringify(Object.fromEntries(Object.entries(bars).map(e => [e[0], e[1][k]]))));
      }
    }, "localStorage.setItem('acv.pageWidth'," + JSON.stringify(mode) + ");");
    ok('top bar identical on every section (logo, Estimating | Operations, ☰) ' + mode + ' at ' + w + ' px');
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
    await timecards(B);
    await pages(B);
    await pageWidth(B);
    await topBar(B);
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

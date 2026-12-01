// The top bar's left group never moves: the ALPHA OPERATIONS logo, the Estimating | Operations switch and ☰ sit at exactly the same x / y (0.5 px)
// on every Estimating and Operations section, whether the page is short (no scrollbar) or long (a real scrollbar), with or without the Continue chip,
// with no / small / two-digit Estimating counts, and while switching Estimating <-> Operations back and forth with real clicks.
// Only the section tabs after the switch may change.
// Runs headless Chrome WITH classic 15 px scrollbars (like Windows) at 1200 / 1280 / 1440 / 1920 (Auto, Narrow, Medium, Wide) and half-screen 960,
// plus 17 px scrollbars and overlay (Mac) scrollbars at 1440 and 1200.
// Part 1 (source): while the office top bar shows, the page always keeps room for the scrollbar where scrollbars take room (html.sbw + scrollbar-gutter:
// stable, not in TV mode)
// and the logo / switch never shrink.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

/* ---- part 1: source ---- */
{
  const css = (html.match(/<style[^>]*>([\s\S]*?)<\/style>/) || [])[1];
  assert.ok(/\nhtml\.sbw:not\(\.lktv\):has\(#app>\.hhead\)\{scrollbar-gutter:stable\}/.test(css) && /classList\.toggle\('sbw',sw>0\)/.test(html), 'html keeps room for the scrollbar under the office top bar wherever scrollbars take room (scrollbar-gutter:stable)');
  assert.ok(/html\.hd-wd \.hhead \.top>h1\{[^}]*flex:none/.test(css) && /html\.hd-wd \.hhead \.hdiv\{[^}]*flex:none/.test(css), 'logo and switch never shrink');
  assert.ok(/html\.hd-wd \.hhead \.hdiv \.hdb\{[^}]*position:absolute/.test(css) && /\+l\+\(x\?'<span class="hdb">'\+x\+'<\/span>':''\)\+'<\/button>'/.test(html), 'the bids-due / in-review counts sit on the corner of the Estimating button (no width change)');
  ok('source: the scrollbar gutter is always kept, the logo / switch never shrink and the switch counts never change its width');
}

/* ---- part 2: browser, real scrollbars ---- */
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const SECTIONS = [
  ['Jobs', "lsSet('acv.jobsView','app');lsSet('crewplans.jobView','all');homeGo('jobs')", "!!document.querySelector('main.hm tr.drow')"],
  ['Jobs Board', "lsSet('acv.jobsView','board');homeGo('jobs')", "!!document.querySelector('main.hm .jboard')"],
  ['Time cards', "lsSet('acv.tcView','app');homeGo('tc')", "!!document.querySelector('main.tcm')&&!TC.loading"],
  ['Expenses', "homeGo('exp')", "!!document.querySelector('#expView')"],
  ['Lookahead', "homeGo('look')", "!!document.querySelector('#lkGrid table')&&!LK.loading"],
  ['Old Dashboard link', "lsSet('acv.jobsView','app');homeGo('dash')", "S.view==='jobs'&&!!document.querySelector('main.hm tr.drow')"],
  ['Bid list', "lsSet('crewplans.bidPane','list');homeGo('bids')", "!!document.querySelector('main.hm .bidc')"],
  ['Summary', "lsSet('crewplans.bidPane','pipe');homeGo('bids')", "!!document.querySelector('#pipe')"],
  ['Takeoff list', "document.querySelector('.hsec [data-bpane=tk]').click()", "!!document.querySelector('#tkPick')"],
];
/** logo (brand mark and words), the two switch buttons and ☰: left / top / width / height; plus the scrollbar and the page height */
const BAR_JS = `(()=>{const hh=document.querySelector('#app>.hhead');if(!hh)return null;const R=e=>{if(!e)return null;const b=e.getBoundingClientRect();return [b.left,b.top,b.width,b.height].map(v=>Math.round(v*100)/100).join(',')};
  return {brand:R(hh.querySelector('h1 .brand')),ttl:R(hh.querySelector('h1 .ttl')),est:R(hh.querySelector('.hdiv [data-div=est]')),ops:R(hh.querySelector('.hdiv [data-div=ops]')),menu:R(document.querySelector('#acct')),prx:(e=>e?String(Math.round(e.getBoundingClientRect().left*100)/100):'none')(document.querySelector('.pgrow .prt')),wd:document.documentElement.classList.contains('hd-wd'),
    sbw:document.documentElement.classList.contains('sbw'),hf:(hh.className.match(/hf\\d/)||['hf0'])[0],sb:innerWidth-document.documentElement.clientWidth,scrolls:document.documentElement.scrollHeight>innerHeight+1,cont:!!hh.querySelector('[data-tkcont]'),
    div:(hh.querySelector('.hdiv .on')||{}).dataset.div}})()`;
const KEYS = ['brand', 'ttl', 'est', 'ops', 'menu', 'prx'];/* prx = the page row title's x (zone 2 keeps the same frame and gutter) */
const CONFIGS = [];
for (const w of [1200, 1280, 1440, 1920, 960]) for (const pw of ['', 'narrow', 'medium', 'wide']) CONFIGS.push([w, pw, 0]);
CONFIGS.push([1440, '', 17], [1200, '', 17]);/* a wider (17 px) scrollbar, as on some Windows setups */
CONFIGS.push([1440, '', 'overlay'], [1200, '', 'overlay']);/* overlay scrollbars, as on a Mac */
const SHOTS = process.env.PINBAR_SHOTS || '';

async function withApp(B, w, pw, long, sbw, fn) {
  const init = (sbw ? "document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='::-webkit-scrollbar{width:" + sbw + "px;height:" + sbw + "px}::-webkit-scrollbar-thumb{background:#999}';document.head.appendChild(s)});" : '') + (long ? 'window.__wantBig=1;' : '') + BASE_INIT + "if(!sessionStorage.getItem('__pbt')){sessionStorage.setItem('__pbt','1');localStorage.removeItem('acv.pageWidth');" + (pw ? "localStorage.setItem('acv.pageWidth','" + pw + "');" : '') +
    (long ? "localStorage.setItem('acv.tkLast',JSON.stringify({job:'" + BID + "',sheet:'s1',name:'A1.01 - FLOOR PLAN'}));" : "localStorage.removeItem('acv.tkLast');") + "}" + SEED;
  // short pages on a tall window (nothing scrolls), long pages (bigger office) on a normal one (most screens scroll)
  const pg = await openApp(B, { width: w, height: long ? 800 : 2600, app: html, mock: MOCK, init });
  try { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval('document.fonts.ready.then(()=>1)'); await pg.eval(CLEAN); await fn(pg); assert.deepStrictEqual(pg.errors, [], 'no page errors'); }
  finally { await pg.close(); }
}

(async () => {
  const B = await launch({ scrollbars: true }), B2 = B && await launch({ scrollbars: 'overlay' });
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  const fails = [];
  try {
    for (const [w, pw, sbw] of CONFIGS) {
      const ov = sbw === 'overlay', label = w + ' px ' + (pw || 'Auto') + (ov ? ', overlay scrollbars' : sbw ? ', ' + sbw + ' px scrollbar' : ''), all = [], Bx = ov ? B2 : B;
      for (const long of [false, true]) {
        await withApp(Bx, w, pw, long, ov ? 0 : sbw, async pg => {
          const take = async st => { await pg.sleep(120); await pg.eval(CLEAN); const m = await pg.eval(BAR_JS); assert.ok(m, label + ' ' + st + ': top bar'); all.push([st + (long ? ' (long)' : ' (short)'), m]); return m };
          for (const [name, go, ready] of SECTIONS) {
            await pg.eval(go); await pg.wait(ready, 10000); await take(name);
            if (SHOTS && (w === 1440 || w === 1200) && !pw) await pg.shotV(path.join(SHOTS, w + '-' + (long ? 'long' : 'short') + '-' + name.replace(/\s+/g, '_') + '.png'));
          }
          // real clicks on the switch, back and forth
          for (let i = 0; i < 4; i++) {
            const d = i % 2 ? 'ops' : 'est';
            const r = await pg.eval("(()=>{const b=document.querySelector('.hdiv [data-div=" + d + "]').getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()");
            await pg.click(r[0], r[1]); await pg.wait("(document.querySelector('.hdiv .on')||{dataset:{}}).dataset.div==='" + d + "'&&!!document.querySelector('#app main')", 10000);
            await pg.sleep(250); await take('switch to ' + d + ' #' + (i + 1));
          }
          // the Estimating counts: 12 of my bids due today (two digits, red), then none at all
          await pg.eval("(()=>{const td=today();S.bids=(S.bids||[]).concat(Array.from({length:12},(_,i)=>({id:'pbx'+i,name:'PB '+i,stage:'bid',pm:S.myOfficeId,bid_date:td,created_at:td})));render()})()");
          await pg.wait("!!document.querySelector('.hdiv .hdb i.tdy')", 5000); await take('12 bids due today');
          await pg.eval("document.querySelector('.hdiv [data-div=est]').click()"); await pg.wait("(document.querySelector('.hdiv .on')||{dataset:{}}).dataset.div==='est'"); await take('12 bids due today, Estimating');
          await pg.eval("S.bids=[];render()"); await pg.wait("!document.querySelector('.hdiv .hdb')", 5000); await take('no bids');
        });
      }
      const ref = all[0][1], bad = [];
      for (const [st, m] of all) for (const k of KEYS) {
        const a = ref[k].split(',').map(Number), b = m[k].split(',').map(Number);
        if (a.some((v, i) => Math.abs(v - b[i]) > 0.5)) bad.push(k + ' ' + all[0][0] + ' ' + ref[k] + ' vs ' + st + ' ' + m[k] + ' [sb ' + ref.sb + '/' + m.sb + ', ' + ref.hf + '/' + m.hf + ']');
      }
      const scrolled = all.filter(x => x[1].scrolls).length, still = all.length - scrolled;
      console.log('# ' + label + ': ' + all.length + ' states, ' + scrolled + ' with a scrollbar (' + (all.find(x => x[1].scrolls) || [0, { sb: 0 }])[1].sb + ' px), ' + still + ' without; Continue chip ' + all.some(x => x[1].cont) + '; logo ' + ref.ttl + ', switch ' + ref.est + ' | ' + ref.ops + ', menu ' + ref.menu);
      if (bad.length) { fails.push(label + ':\n    ' + bad.slice(0, 6).join('\n    ') + (bad.length > 6 ? '\n    ... ' + (bad.length - 6) + ' more' : '')); console.log('not ok - ' + label + ': ' + bad.length + ' moves'); continue; }
      assert.ok(scrolled > 0 && still > 0, label + ': both short and long pages were checked (' + scrolled + ' / ' + still + ')');
      all.forEach(([st, m]) => { if (m.wd && m.prx !== 'none') assert.ok(Math.abs(Number(m.prx) - Number(m.ttl.split(',')[0])) <= 0.5, label + ' ' + st + ': page row title starts where the logo does (' + m.prx + ' vs ' + m.ttl + ')') });
      if (ov && all.some(x => x[1].sbw)) console.log('# ' + label + ': this Chrome ignores the overlay scrollbar switch (classic scrollbars used); the overlay no-gutter check is skipped');
      else if (ov) assert.ok(all.every(x => x[1].sb === 0 && !x[1].sbw), label + ': overlay scrollbars take no room (no gutter kept)');
      if (!ov) assert.ok(all.every(x => x[1].sbw), label + ': classic scrollbars measured (html.sbw)');
      if (sbw && !ov) assert.ok(all.some(x => x[1].sb === sbw), label + ': the ' + sbw + ' px scrollbar showed');
      ok('top bar pinned at ' + label + ': logo, Estimating | Operations and ☰ identical on all ' + all.length + ' states (9 sections and views short and long, scrollbar on / off, Continue chip, 4 switch clicks, Estimating counts none / 1 digit / 2 digits)');
    }
    // the gutter is only kept while the office top bar shows: never in Lookahead TV mode or on a job (plans, takeoff viewer, forms on a job)
    await withApp(B, 1440, '', true, 0, async pg => {
      const g = () => pg.eval("getComputedStyle(document.documentElement).scrollbarGutter");
      await pg.eval("lsSet('acv.jobsView','app');homeGo('jobs')"); await pg.wait("!!document.querySelector('main.hm tr.drow')"); assert.strictEqual(await g(), 'stable', 'office list: gutter kept');
      await pg.eval('openLook()'); await pg.wait("!!document.querySelector('#lkGrid table')&&!LK.loading"); await pg.eval('lookTvOn()');
      await pg.wait("document.documentElement.classList.contains('lktv')"); assert.strictEqual(await g(), 'auto', 'TV mode: no gutter');
      await pg.eval("lookTvOff(true);homeGo('jobs')"); await pg.wait("!document.documentElement.classList.contains('lktv')&&!!document.querySelector('main.hm tr.drow')");
      await pg.eval("openJob('11111111-1111-4111-8111-111111111111')"); await pg.wait("!!document.querySelector('#tabBody')&&!document.querySelector('#app>.hhead')");
      assert.strictEqual(await g(), 'auto', 'job screen: no gutter');
    });
    ok('the scrollbar room is kept only under the office top bar (not in Lookahead TV mode, not on a job / takeoff viewer)');
  } finally { await B.close(); await B2.close(); }
  if (fails.length) { console.error('The top bar moved:\n  ' + fails.join('\n  ')); process.exit(1); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

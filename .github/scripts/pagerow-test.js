// The page row (zone 2) on the office list screens: Jobs (App and Board views; the old Dashboard is part of it), Bids, Summary, Takeoff list, Time cards, Expenses (all three tabs), Crew lookahead.
// Part 1 (source): one shared pageRow() helper used by every list screen; docs/UI-GUIDE.md's Sizes table matches the CSS variables.
// Part 2 (headless Chrome on the fake back end): at 1440 / 1200 (Auto, Medium, Wide, Narrow), 960 (Auto, Wide), 820 and 390:
// every list screen has exactly one page row right under the top bar; same height, same title x and title font on every screen; on computers the title starts
// where the logo does; Form | App is the right-most item; nothing in the row overlaps or runs past the frame; no sideways scroll; switching a page's own
// switches never moves the row; the row sticks under the top bar on computers; Form | App in the row still switches and is remembered after a reload;
// foremen and view-only crew never get a page row.
// Item pages (step 3): the job page (Plans, Progress, Daily Report, Materials, Billing) and the bid page get one row between the dark bar and the job tabs, ‹ Back left-most
// saying where it goes (and going there), the name as the title, Form | App right-most on Daily Report and Billing (moved there, same switch).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

/* ---- part 1: source ---- */
{
  assert.strictEqual((html.match(/\nfunction pageRow\(o\)\{/g) || []).length, 1, 'one shared pageRow() helper');
  assert.ok(/function pageRowMount\(\)/.test(html) && /hdrFit\(w\);pageRowMount\(\);/.test(html), 'homeMount lifts the row under the top bar');
  const body = name => { const i = html.indexOf('function ' + name + '('); assert.ok(i >= 0, name); return html.slice(i, html.indexOf('\nfunction ', i + 10)); };
  [['renderJobsSec', "id:'jobs'"], ['bidScopeBar', "id:min?'tk':'list'"], ['renderBidsSec', "'pipe'"], ['tcBody', "id:'tc'"], ['renderExp', "id:'exp'"], ['renderLook', "id:'look'"]]
    .forEach(([f, id]) => assert.ok(body(f).includes('pageRow({') && body(f).includes(id), f + ' builds its header with pageRow'));
  assert.ok(/\(o\.formApp\|\|o\.faSlot\?'<span class="prfa">'\+\(o\.formApp\|\|''\)\+'<\/span>':''\)\+'<\/div><\/div><\/div>'/.test(html), 'Form | App goes last in the row');
  assert.ok(/<div class="prl">'\+\(o\.back\|\|''\)\+'<h2 class="prt">'/.test(html), '‹ Back goes first in the row, before the title');
  ok('every list screen builds its header with the one pageRow() helper; ‹ Back is put first and Form | App last');

  // item pages (job / bid): the same helper, office only, between the dark bar and the job tabs; Daily Report and Billing move their own Form | App into it
  const r = body('render');
  assert.ok(/const pr=homeTabs\(\);/.test(r) && r.includes("pageRow({id:'job',cls:'prjob',back:'<button type=\"button\" class=\"btn sm prback\" id=\"back\"></button>',title:'',faSlot:true})"), 'job / bid page builds its row with pageRow (office only)');
  assert.ok(r.includes("(pr?'':'<button id=\"back\" aria-label=\"Back\">‹</button><div class=\"jl\" id=\"jt2\"></div>')") && r.includes("(pr?'':'<div class=\"jn\" id=\"jt\"></div>')"), 'office: no second ‹ or title in the dark bar; foremen keep theirs');
  assert.ok(r.includes('jobRowFa();') && body('renderLogForm').includes('jobRowFa();'), 'Form | App moved into the row after Daily Report / Billing render');
  assert.ok(/function jobRowFa\(\)\{const slot=\$\('\.pgrow\[data-pgrow=job\] \.prfa'\)/.test(html), 'jobRowFa fills the row\'s right-most slot');
  assert.ok(body('renderJobsSec').includes("id=\"newJob\">'+vl('+ New job','+ Nuevo trabajo')+'</button>'+listRefHtml()") && body('bidScopeBar').includes("id=\"newBid\">+ New bid</button>'+listRefHtml())+trkBtnHtml()"), '↻ after + New, before the tracker export, on Jobs and Bids');
  ok('↻ refresh on the Jobs and Bid list rows, after + New and before exports');
  ok('job and bid pages build their page row with pageRow() (office only): ‹ Back first, Form | App last, no second title in the dark bar');

  // docs/UI-GUIDE.md Sizes table == the CSS variables
  const guide = fs.readFileSync('docs/UI-GUIDE.md', 'utf8');
  const sec = guide.slice(guide.indexOf('## Sizes'), guide.indexOf('\n## ', guide.indexOf('## Sizes') + 5));
  const rows = [...sec.matchAll(/^\| `(--[a-z-]+)` \| ([^|]+?) \|/gm)].map(m => [m[1], m[2].trim()]);
  assert.ok(rows.length >= 8, 'sizes table found (' + rows.length + ' rows)');
  const css = (html.match(/<style[^>]*>([\s\S]*?)<\/style>/) || [])[1];
  rows.forEach(([v, val]) => assert.ok(new RegExp(v.replace(/-/g, '\\-') + ':' + val.replace(/[.#]/g, '\\$&') + '[;}]').test(css), 'docs/UI-GUIDE.md says ' + v + ' = ' + val + ' but index.html does not'));
  ['--pr-h', '--pr-in', '--pr-title', '--pr-ctl', '--w-hdr'].forEach(v => assert.ok(rows.some(r => r[0] === v), 'guide lists ' + v));
  assert.ok(/DO NOT CHANGE WITHOUT ASKING/.test(guide) && /Form \| App is always the right-most item/.test(guide) && /Back button rule/.test(guide), 'guide sections');
  ok('docs/UI-GUIDE.md sizes match the CSS variables (' + rows.length + ' checked)');
}

/* ---- part 2: browser ---- */
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
function mockFor(role) {
  if (role === 'office') return MOCK0;
  let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
  m = m.replace('is_anonymous:false}', role === 'viewer' ? 'is_anonymous:true,user_metadata:{pw_set:true}}' : 'is_anonymous:false,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0, 'mock patched for ' + role); return m;
}
const memSeed = role => "window.__seedMembers=['" + J0 + "','j331','j318'].map(j=>({job_id:j,user_id:'u-office',role:'" + (role === 'viewer' ? 'viewer' : 'editor') + "',name:'Ken'}));\n";
const CLEAN = "document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const SCREENS = [
  ['Jobs', "lsSet('acv.jobsView','app');lsSet('crewplans.jobView','all');homeGo('jobs')", "!!document.querySelector('main.hm tr.drow')", "document.querySelector('.pgrow [data-view=mine]').click();document.querySelector('.pgrow [data-jf=att]').click()"],
  ['Jobs Board', "S.jobsF='active';lsSet('crewplans.jobView','all');lsSet('acv.jobsView','board');homeGo('jobs')", "!!document.querySelector('main.hm .jboard')", "document.querySelector('.pgrow [data-jf=done]').click();document.querySelector('.pgrow [data-jhv=app]').click()"],
  ['Bids', "lsSet('crewplans.bidView','all');lsSet('crewplans.bidPane','list');homeGo('bids')", "!!document.querySelector('main.hm .bidc')", "document.querySelector('.pgrow [data-bview=mine]').click()"],
  ['Summary', "lsSet('crewplans.pipeYear','all');lsSet('crewplans.bidPane','pipe');homeGo('bids')", "!!document.querySelector('#pipe')", "(()=>{const s=document.querySelector('#pipeYear');s.value=s.options[0].value;s.dispatchEvent(new Event('change'))})()"],
  ['Takeoff list', "document.querySelector('.hsec [data-bpane=tk]').click()", "!!document.querySelector('#tkPick')", "document.querySelector('.pgrow [data-bview=mine]').click()"],
  ['Old Dashboard link (opens Jobs)', "S.jobsF='active';lsSet('acv.jobsView','app');lsSet('crewplans.bidPane','list');lsSet('crewplans.jobView','all');homeGo('dash')", "S.view==='jobs'&&!!document.querySelector('main.hm tr.drow')&&document.querySelector('.hsec .on').dataset.sec==='jobs'", "document.querySelector('.pgrow [data-jf=active]').click()"],
  ['Time cards', "lsSet('acv.tcView','app');homeGo('tc')", "!!document.querySelector('main.tcm')&&!TC.loading&&!!document.querySelector('.pgrow [data-tcv]')", "document.querySelector('.pgrow [data-tcv=form]').click()"],
  ['Expenses Turn in', "openExp('new')", "!!document.querySelector('#expView')", "document.querySelector('.pgrow [data-expp=mine]').click()"],
  ['Expenses My receipts', "openExp('mine')", "!!document.querySelector('#expView')", "document.querySelector('.pgrow [data-expp=all]').click()"],
  ['Expenses All receipts', "openExp('all')", "!!document.querySelector('#expView')", "document.querySelector('.pgrow [data-expp=new]').click()"],
  ['Crew lookahead', "openLook()", "!!document.querySelector('#lkGrid table')&&!LK.loading", "document.querySelector('.pgrow [data-lkm=jobs]').click();document.querySelector('#lkNext').click()"],
];
/** the row: count, place, size, title, each item's box (left to right), Form | App last, frame, sideways scroll */
const ROW_JS = `(()=>{const rows=[...document.querySelectorAll('.pgrow')],R=e=>{const b=e.getBoundingClientRect();return {l:b.left,r:b.right,t:b.top,b:b.bottom,w:b.width,h:b.height}};
  const p=rows[0];if(!p)return {count:0,sw:document.documentElement.scrollWidth,iw:innerWidth};const hh=document.querySelector('#app>.hhead'),t=p.querySelector('.prt'),f=p.querySelector('.prf'),cs=getComputedStyle(t);
  const vis=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
  const items=[t].concat([...p.querySelectorAll('.prl>*:not(.prt),.prr>*')]).filter(vis);
  const fa=p.querySelector('.prfa');const lv=[...p.querySelectorAll('.prr>*')].filter(vis);
  const logo=hh&&hh.querySelector('h1 .ttl');
  return {count:rows.length,under:!!hh&&p.previousElementSibling===hh&&p.parentElement.id==='app',inMain:!!p.closest('main'),row:R(p),title:R(t),tf:cs.fontSize+'/'+cs.fontWeight,titleCut:t.scrollWidth>t.clientWidth+1,
    text:t.textContent,frame:R(f),items:items.map(R),fa:fa?R(fa):null,faLast:!fa||lv[lv.length-1]===fa,hh:hh?R(hh):null,logo:logo&&document.documentElement.classList.contains('hd-wd')?R(logo).l:null,
    sw:document.documentElement.scrollWidth,iw:innerWidth,pin:parseFloat(getComputedStyle(f).paddingLeft)}})()`;
const CONFIGS = [[1440, ''], [1200, ''], [1440, 'medium'], [1440, 'wide'], [1440, 'narrow'], [1200, 'medium'], [1200, 'narrow'], [960, ''], [960, 'wide'], [820, ''], [390, '']];

async function withApp(B, w, role, pw, fn) {
  const init = (role !== 'office' ? memSeed(role) : '') + BASE_INIT + "if(!sessionStorage.getItem('__prt')){sessionStorage.setItem('__prt','1');localStorage.removeItem('acv.pageWidth');" + (pw ? "localStorage.setItem('acv.pageWidth','" + pw + "');" : '') + "}" + SEED;
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: mockFor(role), init });
  try { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); await fn(pg); assert.deepStrictEqual(pg.errors, [], 'no page errors'); }
  finally { await pg.close(); }
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol == null ? 1 : tol);
/** a real mouse click on the middle of the first element matching sel (scrolled into view first) */
async function clickEl(pg, sel) {
  const r = await pg.eval("(()=>{const e=document.querySelector(" + JSON.stringify(sel) + ");if(!e)return null;e.scrollIntoView({block:'nearest'});const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()");
  assert.ok(r, 'nothing to click: ' + sel); await pg.click(r[0], r[1]);
}

(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  try {
    const fonts = new Set();
    for (const [w, pw] of CONFIGS) {
      const label = w + ' px ' + (pw || 'Auto');
      await withApp(B, w, 'office', pw, async pg => {
        const seen = [];
        for (const [name, go, ready, sw] of SCREENS) {
          await pg.eval(go); await pg.wait(ready, 10000); await pg.sleep(150); await pg.eval(CLEAN);
          const m = await pg.eval(ROW_JS), at = name + ' at ' + label;
          assert.strictEqual(m.count, 1, at + ': exactly one page row');
          assert.ok(m.under && !m.inMain, at + ': the row sits right under the top bar, outside the page column');
          assert.ok(m.sw <= m.iw, at + ': no sideways scroll (' + m.sw + ' > ' + m.iw + ')');
          assert.ok(m.text.trim().length > 0 && !m.titleCut, at + ': title shows in full (' + m.text + ')');
          if (w >= 700) {
            assert.ok(near(m.row.h, 57), at + ': row is 56 px + its 1 px line (' + m.row.h + ')');
            assert.ok(near(m.row.t, m.hh.b), at + ': row starts where the top bar ends');
            for (let i = 1; i < m.items.length; i++) assert.ok(m.items[i].l >= m.items[i - 1].r - 0.5, at + ': items ' + (i - 1) + ' and ' + i + ' overlap');
            m.items.forEach((x, i) => assert.ok(x.t >= m.row.t - 0.5 && x.b <= m.row.b + 0.5 && x.r <= m.frame.r - m.pin + 0.5 && x.l >= m.frame.l + m.pin - 0.5, at + ': item ' + i + ' inside the row frame'));
          } else assert.ok(m.items.every(x => x.r <= m.iw + 0.5), at + ': phone row fits the screen');
          if (m.logo != null) assert.ok(near(m.title.l, m.logo), at + ': title starts where the logo does (' + m.title.l + ' vs ' + m.logo + ')');
          if (m.fa) { assert.ok(m.faLast, at + ': Form | App is the right-most item'); if (w >= 700) assert.ok(m.items.every(x => x.r <= m.fa.r + 0.5), at + ': nothing right of Form | App'); }
          fonts.add(m.tf); seen.push([name, m]);
          // the page's own switch: nothing moves
          if (sw) {
            await pg.eval(sw); await pg.sleep(350); await pg.eval(CLEAN);
            const a = await pg.eval(ROW_JS);
            assert.strictEqual(a.count, 1, at + ': still one row after switching');
            assert.ok(near(a.row.t, m.row.t) && near(a.row.h, m.row.h) && near(a.title.l, m.title.l) && near(a.hh.h, m.hh.h), at + ': switching moves nothing (row ' + m.row.t + '/' + m.row.h + ' -> ' + a.row.t + '/' + a.row.h + ')');
            if (m.fa && a.fa) assert.ok(near(a.fa.r, m.fa.r), at + ': Form | App stays put');
          }
        }
        const [n0, m0] = seen[0];
        seen.forEach(([nm, m]) => {
          assert.ok(near(m.title.l, m0.title.l), label + ': ' + nm + ' title x ' + m.title.l + ' = ' + n0 + ' ' + m0.title.l);
          assert.ok(near(m.row.h, m0.row.h) || w < 700, label + ': ' + nm + ' row height ' + m.row.h + ' = ' + m0.row.h);
          assert.strictEqual(m.tf, m0.tf, label + ': ' + nm + ' title font');
        });
        if (w >= 1100 || pw === 'wide') {
          await pg.eval("S.jobsF='active';lsSet('acv.jobsView','app');homeGo('jobs')"); await pg.wait("!!document.querySelector('main.hm tr.drow')"); await pg.eval('window.scrollTo(0,600)'); await pg.sleep(150);
          const s = await pg.eval(ROW_JS);
          assert.ok(near(s.row.t, s.hh.b) && near(s.hh.t, 0), label + ': the row sticks under the top bar when the page scrolls (' + s.row.t + ')');
          await pg.eval('window.scrollTo(0,0)');
        }
      });
      ok('page row at ' + label + ': one per screen, same place, height and title on all ' + SCREENS.length + ' screens, Form | App right-most, no overlap, no sideways scroll, switches move nothing');
    }
    assert.strictEqual(fonts.size, 1, 'one title font everywhere: ' + [...fonts].join(', '));
    ok('one title font on every screen and width: ' + [...fonts][0]);

    // Form | App in the row (time cards): a real click switches it, the choice is saved per device and comes back after a reload
    for (const w of [1440, 960]) {
      const st = {};
      await withApp(B, w, 'office', '', async pg => {
        await pg.eval("lsSet('acv.tcView','app');homeGo('tc')"); await pg.wait("!TC.loading&&!!document.querySelector('.pgrow .prfa [data-tcv=form]')");
        const r = await pg.eval("(()=>{const b=document.querySelector('.pgrow [data-tcv=form]').getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()");
        await pg.click(r[0], r[1]); await pg.wait("lsGet('acv.tcView')==='form'&&!!document.querySelector('.pgrow [data-tcv=form].on')&&!!document.querySelector('[data-fday]')");
        st.form = await pg.eval("document.querySelectorAll('[data-fday]').length");
        await pg.eval('location.reload()'); await pg.sleep(300);
        await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
        await pg.eval("homeGo('tc')"); await pg.wait("!TC.loading&&!!document.querySelector('.pgrow [data-tcv]')");
        st.after = await pg.eval("({on:document.querySelector('.pgrow [data-tcv].on').dataset.tcv,form:document.querySelectorAll('[data-fday]').length,last:(()=>{const l=[...document.querySelectorAll('.pgrow .prr>*')];return l[l.length-1].className})()})");
        assert.deepStrictEqual(st.after, { on: 'form', form: st.form, last: 'prfa' }, w + ' px: Form view remembered after a reload, still right-most');
        const r2 = await pg.eval("(()=>{const b=document.querySelector('.pgrow [data-tcv=app]').getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()");
        await pg.click(r2[0], r2[1]); await pg.wait("lsGet('acv.tcView')==='app'&&!document.querySelector('[data-fday]')");
        await pg.eval("lsSet('acv.tcView','app')");
      });
    }
    ok('time card Form | App in the page row: a click switches, the choice is saved per device and kept after a reload (1440, 960)');

    // item pages: the job page (every tab) and the bid page, office only
    const ITEM_JS = `(()=>{const rows=[...document.querySelectorAll('.pgrow')],p=rows[0];if(!p)return {count:0};const R=e=>{const b=e.getBoundingClientRect();return {l:b.left,r:b.right,t:b.top,b:b.bottom,h:b.height}};
      const vis=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden',jh=p.parentElement,f=p.querySelector('.prf'),items=[...p.querySelectorAll('.prl>*,.prr>*')].filter(vis),lv=[...p.querySelectorAll('.prr>*')].filter(vis),fa=p.querySelector('.prfa');
      const tabs=jh.querySelector(':scope>.tabs'),top=jh.querySelector(':scope>.top');
      return {count:rows.length,inHead:jh.classList.contains('jhead')&&p.previousElementSibling===top&&p.nextElementSibling===tabs,first:items[0]&&items[0].id,back:(document.querySelector('.pgrow #back')||{}).textContent,
        backs:document.querySelectorAll('#back').length,darkTitle:!!document.querySelector('.jhead .top #jt,.jhead .top #jt2'),title:p.querySelector('.prt').textContent,row:R(p),top:R(top),tabs:R(tabs),frame:R(f),pin:parseFloat(getComputedStyle(f).paddingLeft),
        items:items.map(R),fa:fa&&vis(fa)?{last:lv[lv.length-1]===fa,v:[...fa.querySelectorAll('[data-drv],[data-blv]')].map(b=>(b.dataset.drv||b.dataset.blv)+(b.classList.contains('on')?'*':''))}:null,
        inBody:!!document.querySelector('#tabBody [data-drv],#tabBody [data-blv]'),sw:document.documentElement.scrollWidth,iw:innerWidth}})()`;
    const BID = '22222222-2222-4222-8222-222222222222';
    for (const w of [1440, 1200, 960, 820, 390]) {
      await withApp(B, w, 'office', '', async pg => {
        const check = (m, at, o) => {
          assert.strictEqual(m.count, 1, at + ': exactly one page row');
          assert.ok(m.inHead, at + ': the row sits between the dark bar and the job tabs');
          assert.strictEqual(m.first, 'back', at + ': ‹ Back is the left-most item');
          assert.strictEqual(m.back, '‹ ' + o.back, at + ': ‹ Back says where it goes');
          assert.strictEqual(m.backs, 1, at + ': one ‹ Back on the screen'); assert.ok(!m.darkTitle, at + ': no second title in the dark bar');
          assert.strictEqual(m.title, o.title, at + ': the job / bid name is the page title');
          assert.ok(m.sw <= m.iw, at + ': no sideways scroll (' + m.sw + ' > ' + m.iw + ')');
          assert.ok(near(m.row.t, m.top.b) && near(m.tabs.t, m.row.b), at + ': row right under the dark bar, tabs right under the row');
          if (w >= 700) {
            assert.ok(near(m.row.h, 57), at + ': row is 56 px + its 1 px line (' + m.row.h + ')');
            for (let i = 1; i < m.items.length; i++) assert.ok(m.items[i].l >= m.items[i - 1].r - 0.5, at + ': items ' + (i - 1) + ' and ' + i + ' overlap');
            m.items.forEach((x, i) => assert.ok(x.t >= m.row.t - 0.5 && x.b <= m.row.b + 0.5 && x.r <= m.frame.r - m.pin + 0.5 && x.l >= m.frame.l + m.pin - 0.5, at + ': item ' + i + ' inside the row frame'));
          } else assert.ok(m.items.every(x => x.r <= m.iw + 0.5), at + ': phone row fits the screen');
          if (o.fa) { assert.ok(m.fa && m.fa.last, at + ': Form | App is the right-most item'); assert.deepStrictEqual(m.fa.v, o.fa, at + ': Form | App choices'); assert.ok(!m.inBody, at + ': Form | App only in the row'); if (w >= 700) assert.ok(m.items.every(x => x.r <= m.items[m.items.length - 1].r + 0.5), at + ': nothing right of Form | App'); }
          else assert.strictEqual(m.fa, null, at + ': no Form | App on this tab');
        };
        const NAME = '330 - U OF U OR5 HYBRID ROOM UPGRADE';
        await pg.eval("lsSet('acv.drView','app');lsSet('acv.billView','app');lsSet('crewplans.jobView','all');lsSet('acv.jobsView','app');homeGo('jobs')"); await pg.wait("!!document.querySelector('main.hm tr.drow')");
        await clickEl(pg, 'tr.drow[data-dj="' + J0 + '"]'); await pg.wait("S.view==='job'&&!!document.querySelector('.pgrow #back')"); await pg.sleep(200); await pg.eval(CLEAN);
        for (const tab of ['plans', 'progress', 'log', 'mat', 'billing']) {
          if (tab === 'billing') { await clickEl(pg, '.tabs [data-tab=money]'); await pg.wait('S.loaded.billing', 8000); await pg.eval("if(!(S.billing&&S.billing.lines&&S.billing.lines.length)){S.billing={lines:[{n:'Mobilization',v:1000},{n:'Metal framing',v:20000}],history:[]}};render()"); await pg.wait("S.tab==='billing'&&!!document.querySelector('[data-blv]')"); }
          else { await clickEl(pg, '.tabs [data-tab=' + tab + ']'); await pg.wait("S.tab==='" + tab + "'" + (tab === 'log' ? "&&!!document.querySelector('[data-drv]')" : '')); }
          await pg.sleep(250); await pg.eval(CLEAN);
          check(await pg.eval(ITEM_JS), 'job ' + tab + ' at ' + w, { back: 'Jobs', title: NAME, fa: tab === 'log' || tab === 'billing' ? ['form', 'app*'] : null });
        }
        // Form | App in the row still switches (same saved choice, same form), stays right-most and where it was
        for (const [tab, attr, lsk, form] of [['log', 'drv', 'acv.drView', '#logForm .drp'], ['billing', 'blv', 'acv.billView', '#payForm']]) {
          if (tab === 'log') { await clickEl(pg, '.tabs [data-tab=log]'); await pg.wait("S.tab==='log'&&!!document.querySelector('.pgrow [data-drv]')"); }
          else { await clickEl(pg, '.tabs [data-tab=money]'); await pg.wait("S.tab==='billing'&&!!document.querySelector('.pgrow [data-blv]')"); }
          await pg.sleep(200); await pg.eval(CLEAN); const a = await pg.eval(ITEM_JS);
          await clickEl(pg, '.pgrow [data-' + attr + '=form]'); await pg.wait("lsGet('" + lsk + "')==='form'&&!!document.querySelector('" + form + "')"); await pg.sleep(200); await pg.eval(CLEAN);
          const b = await pg.eval(ITEM_JS);
          check(b, tab + ' Form view at ' + w, { back: 'Jobs', title: NAME, fa: ['form*', 'app'] });
          assert.ok(near(a.row.t, b.row.t) && near(a.row.h, b.row.h) && near(a.items[a.items.length - 1].r, b.items[b.items.length - 1].r), tab + ' at ' + w + ': switching moves nothing');
          await clickEl(pg, '.pgrow [data-' + attr + '=app]'); await pg.wait("lsGet('" + lsk + "')==='app'&&!document.querySelector('" + form + "')");
        }
        // ‹ Back goes where it says
        await clickEl(pg, '.pgrow #back'); await pg.wait("S.view==='jobs'&&!S.job&&!!document.querySelector('main.hm tr.drow')");
        // the bid page (Plans tab under the bid): ‹ Bids
        await pg.eval("lsSet('crewplans.bidView','all');lsSet('crewplans.bidPane','list');homeGo('bids')"); await pg.wait("!!document.querySelector('main.hm .bidc')");
        await pg.eval("S.tab='plans';openJob('" + BID + "')"); await pg.wait("S.view==='job'&&!!document.querySelector('.pgrow #back')");
        await pg.wait("S.loaded.sheets&&!!TKV&&!!document.querySelector('#tkv')", 10000); await pg.sleep(300);
        await pg.eval("tkClose(true);if(location.hash==='#takeoff')history.replaceState(null,'',location.pathname+location.search)"); await pg.wait("!document.querySelector('#tkv')");
        await pg.eval("S.tab='plans';render()"); await pg.sleep(250); await pg.eval(CLEAN);
        check(await pg.eval(ITEM_JS), 'bid at ' + w, { back: 'Bids', title: 'POSTINOS', fa: null });
        await clickEl(pg, '.pgrow #back'); await pg.wait("S.view==='jobs'&&!S.job&&!!document.querySelector('main.hm .bidc')");
        // ↻ on the Jobs and Bid list rows reloads the list (jobs, bids, their notes and Follow up reminders) without reloading the page
        if (w === 1440) for (const sec of ['jobs', 'bids']) {
          await pg.eval("lsSet('crewplans.bidPane','list');homeGo('" + sec + "')"); await pg.wait("!!document.querySelector('.pgrow #listRef')");
          const ord = await pg.eval("[...document.querySelectorAll('.pgrow .prr>*')].map(e=>e.id).filter(Boolean).join(',')");
          assert.ok(sec === 'jobs' ? /jhSum,newJob,listRef$/.test(ord) : /newBid,listRef,trkDl/.test(ord), sec + ': ↻ after + New, before exports (' + ord + ')');
          await pg.eval("window.__pgr=1;window.__lj=0;if(!window.__lj0)window.__lj0=loadJobs;window.loadJobs=async()=>{__lj++;return __lj0()}");
          await clickEl(pg, '.pgrow #listRef'); await pg.wait("__lj===1&&!S.listLoading&&!!document.querySelector('.pgrow #listRef:not([disabled])')");
          assert.strictEqual(await pg.eval('window.__pgr'), 1, sec + ': no full page reload');
          await pg.eval('window.loadJobs=__lj0');
        }
        // an old Dashboard link opens the Jobs home; a job opened from there says ‹ Jobs and goes back to Jobs
        if (w === 1440) {
          await pg.eval("lsSet('crewplans.jobView','all');homeGo('dash')"); await pg.wait("S.view==='jobs'&&!!document.querySelector('tr.drow[data-dj=\"" + J0 + "\"]')");
          await clickEl(pg, 'tr.drow[data-dj="' + J0 + '"]'); await pg.wait("S.view==='job'&&!!document.querySelector('.pgrow #back')"); await pg.sleep(200);
          assert.strictEqual(await pg.eval("document.querySelector('.pgrow #back').textContent"), '‹ Jobs', 'from the Jobs home: ‹ Jobs');
          await clickEl(pg, '.pgrow #back'); await pg.wait("S.view==='jobs'&&!S.job&&!!document.querySelector('main.hm tr.drow')");
        }
      });
    }
    ok('↻ on Jobs and Bids reloads the list without a page reload; job and bid pages: one page row between the dark bar and the job tabs, ‹ Back left-most saying where it goes (Jobs, Bids) and going there, the name as the title, Form | App right-most on Daily Report and Billing and still switching (1440 / 1200 / 960 / 820 / 390)');

    // foremen and view-only crew: never a page row
    for (const role of ['foreman', 'viewer']) for (const w of [390, 820, 1440]) {
      await withApp(B, w, role, '', async pg => {
        const none = async where => assert.strictEqual(await pg.eval("document.querySelectorAll('.pgrow').length"), 0, role + ' ' + where + ' at ' + w + ': no page row');
        await pg.eval('render()'); await pg.sleep(200); await none('home');
        await pg.eval("openJob('" + J0 + "')"); await pg.wait("!!document.querySelector('#tabBody')"); await none('job');
        assert.ok(await pg.eval("!!document.querySelector('.jhead .top>#back')&&!!document.querySelector('.jhead .top #jt')"), role + ' at ' + w + ': ‹ and the job name stay in the dark bar');
        if (role === 'foreman') {
          await pg.eval('closeJob()'); await pg.eval('openTimecards()'); await pg.wait('!TC.loading'); await pg.sleep(200); await none('time card');
          assert.ok(await pg.eval("!!document.querySelector('main .tchd [data-tcv]')||!TC.card"), 'foreman keeps Form | App on the card title row');
          await pg.eval("expAccess(S).mine&&openExp()"); await pg.sleep(300); await none('expenses');
        }
      });
    }
    ok('foremen and view-only crew get no page row (home, job, time card, expenses at 390 / 820 / 1440)');
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

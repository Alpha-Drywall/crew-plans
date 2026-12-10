// Field screens redesign, PR 1 (layout): the foreman / view-only crew rail (iPad and wider) and bottom tab bar (phones).
// Everything is measured in a real headless Chrome at 390, 820, 1024 and 1366 px with real mouse clicks on bounding boxes (CI fonts are wider than local ones):
//  - who gets it: foremen Plans, Progress, Daily report, Time card, Receipts (rail) / More (Receipts under More on phones); view-only crew Plans, Progress, More;
//    office never (no #fnav, no html.fn-on), office Field / View-only previews get it; never the office header or page row
//  - placement: rail flush left full height, tab bar flush bottom; every target 44 px or more and inside the screen, no two overlap, labels not cut off,
//    page content and the plan viewer never under the rail / bar, no sideways scroll
//  - every current screen is still one or two taps away: job Plans / Progress / Daily report, Materials and Labor (More), time card, receipts, Switch job, Help, ☰ menu
//  - a job opens on the last sheet viewed on it (per job, this device), on a reload too; no sheet remembered or the sheet is gone: the sheet list
//  - glove-size plan tools: every viewer button 44 px+, Move / Pin / Highlight 56 px+; nothing over the drawing's title block (bottom-right)
//  - view-only crew: read-only (pins as today, no time card, no receipts, no daily report), Expenses still unreachable (PR #152)
//  - Spanish labels through vl()
// SHOTS=<dir> also saves screenshots at 390 / 820 / 1024 for the PR.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT, OVERFLOW_JS } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
const SHOTS = process.env.SHOTS || '';
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

/* ---- source checks ---- */
{
  const src = html.slice(html.indexOf('const FN_ICO='), html.indexOf('/* labor (office edits budget'));
  assert.ok(src.length > 1000, 'field shell code found');
  const ownerOnly = new RegExp(String.fromCharCode(98, 97, 110, 107), 'i'); // the owner-only time card extra (keep-test item 9), not named here
  assert.ok(!ownerOnly.test(src), 'nothing from the owner-only time card extra in the field shell');
  const fnItems = src.slice(src.indexOf('function fnItems('), src.indexOf('function fnCur('));
  assert.ok((fnItems.match(/\['(plans|progress|log|tc|exp|more)',(rail\?)?vl\('/g) || []).length === 6 && !/\['[a-z]+','[A-Z]/.test(fnItems), 'every rail / tab label goes through vl()');
  assert.ok(!/functions\.invoke|storage\.from|sb\.from\(/.test(src), 'the field shell reads and writes nothing on the server');
  ok('source: rail labels in English and Spanish, no server calls, nothing from the owner-only time card extra');
}

function mockFor(role) {
  if (role === 'office') return MOCK0;
  let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
  m = m.replace('is_anonymous:false}', role === 'viewer' ? 'is_anonymous:true,user_metadata:{pw_set:true}}' : 'is_anonymous:false,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
const memSeed = role => "window.__seedMembers=['" + J0 + "','j331','j318'].map(j=>({job_id:j,user_id:'u-office',role:'" + (role === 'viewer' ? 'viewer' : 'editor') + "',name:'Ken'}));\n";
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const H = { 390: 844, 820: 1180, 1024: 768, 1366: 1024 };
async function withApp(B, w, role, fn, ls) {
  const init = (role === 'foreman' || role === 'viewer' ? memSeed(role) : '') + BASE_INIT +
    "if(!sessionStorage.getItem('__fn')){sessionStorage.setItem('__fn','1');Object.keys(localStorage).filter(k=>/^(crewplans\\.lastJob|acv\\.lastSheet\\.|acv\\.lang|acv\\.viewAs|acv\\.pageWidth|crewplans\\.homeSec)/.test(k)).forEach(k=>localStorage.removeItem(k));" + (ls || '') + "}" + SEED;
  const pg = await openApp(B, { width: w, height: H[w] || 900, app: html, mock: mockFor(role), init });
  const boot = async () => { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); await pg.sleep(300); };
  pg.reload = async () => { await pg.eval('location.reload()'); await pg.sleep(400); await boot(); };
  try { await boot(); return await fn(pg); }
  catch (e) { try { e.message += ' | state ' + JSON.stringify(await pg.eval("({view:S.view,tab:S.tab,job:S.job&&S.job.id,V:V&&V.id,layer:V&&V.layer,fnJob:S.fnJob,fnSheet:S.fnSheet,last:lsGet('acv.lastSheet." + J0 + "'),errors:0})")) + ' ' + pg.errors.slice(0, 2).join(' / '); } catch (x) { } throw e; }
  finally { await pg.close(); }
}
const rect = (pg, sel) => pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e||!e.getClientRects().length)return null;const b=e.getBoundingClientRect();return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height}})()`);
async function clickSel(pg, sel) {
  const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;if(!e.closest('#fnav,#viewer'))e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`);
  assert.ok(r, 'on screen: ' + sel);
  const hit = await pg.eval(`(()=>{const e=document.elementFromPoint(${r[0]},${r[1]});const t=document.querySelector(${JSON.stringify(sel)});return !!e&&(e===t||t.contains(e))})()`);
  assert.ok(hit, 'nothing covers ' + sel + ' where it is clicked');
  await pg.click(r[0], r[1]); await pg.sleep(350);
}
const fn = k => '#fnav [data-fn="' + k + '"]';
const more = async (pg, k) => { await clickSel(pg, fn('more')); await pg.wait("!!document.querySelector('.mwrap [data-fm]')"); if (k) { await clickSel(pg, '.mwrap [data-fm="' + k + '"]'); await pg.sleep(300); } };
const NAV = `(()=>{const n=document.querySelector('#fnav'),h=document.documentElement;if(!n)return {on:h.classList.contains('fn-on'),nav:false};const b=n.getBoundingClientRect();
  const it=[...n.querySelectorAll('[data-fn]')].map(e=>{const r=e.getBoundingClientRect(),s=e.querySelector('span');return {k:e.dataset.fn,l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height,label:s.textContent,cut:s.scrollWidth>s.clientWidth+1,on:e.classList.contains('on')}});
  return {on:h.classList.contains('fn-on'),rail:h.classList.contains('fn-rail'),tab:h.classList.contains('fn-tab'),nav:true,vw:innerWidth,vh:innerHeight,l:b.left,t:b.top,r:b.right,b:b.bottom,items:it,cur:(it.find(x=>x.on)||{}).k||''}})()`;
const OFFICE = "!!document.querySelector('.hhead,.pgrow,#newJob,#jmenu,[data-sec=dash]')";

function checkNav(nv, w, role, tag) {
  const rail = w >= 768, vo = role === 'viewer';
  assert.ok(nv.on && nv.nav, tag + ': field shell on');
  assert.strictEqual(nv.rail, rail, tag + ': rail from 768 px'); assert.strictEqual(nv.tab, !rail, tag + ': tab bar under 768 px');
  const want = vo ? ['plans', 'progress', 'more'] : rail ? ['plans', 'progress', 'log', 'tc', 'exp', 'more'] : ['plans', 'progress', 'log', 'tc', 'more'];
  assert.deepStrictEqual(nv.items.map(x => x.k), want, tag + ': items');
  if (rail) assert.ok(nv.l === 0 && nv.t === 0 && Math.round(nv.b) === nv.vh && nv.r >= 90 && nv.r <= 110, tag + ': rail flush left, full height ' + JSON.stringify([nv.l, nv.t, nv.r, nv.b]));
  else assert.ok(Math.round(nv.b) === nv.vh && nv.l === 0 && Math.round(nv.r) === nv.vw && nv.b - nv.t >= 56, tag + ': tab bar flush bottom, full width');
  nv.items.forEach((x, i) => {
    assert.ok(x.w >= 44 && x.h >= 44, tag + ': ' + x.k + ' is ' + Math.round(x.w) + 'x' + Math.round(x.h) + ' (44 px or more)');
    if (rail) assert.ok(x.h >= 72, tag + ': rail item ' + x.k + ' glove size');
    assert.ok(x.l >= nv.l - 0.5 && x.r <= nv.r + 0.5 && x.t >= nv.t - 0.5 && x.b <= nv.b + 0.5 && x.r <= nv.vw + 0.5 && x.b <= nv.vh + 0.5, tag + ': ' + x.k + ' inside the bar and the screen');
    assert.ok(!x.cut, tag + ': label not cut off: ' + x.label);
    nv.items.slice(i + 1).forEach(y => assert.ok(x.r <= y.l + 0.5 || y.r <= x.l + 0.5 || x.b <= y.t + 0.5 || y.b <= x.t + 0.5, tag + ': ' + x.k + ' and ' + y.k + ' overlap'));
  });
}
async function noSideways(pg, tag) { const o = await pg.eval(OVERFLOW_JS); assert.ok(o.sw <= o.cw, tag + ': sideways scroll ' + JSON.stringify(o)); }
async function contentClear(pg, nv, tag) {
  const r = await pg.eval(`(()=>{const m=document.querySelector('#app main')||document.querySelector('#app');const b=m.getBoundingClientRect();const cs=getComputedStyle(document.body);return {l:b.left,pb:parseFloat(cs.paddingBottom)}})()`);
  if (nv.rail) assert.ok(r.l >= nv.r - 0.5, tag + ': page starts right of the rail (' + r.l + ' vs ' + nv.r + ')');
  else assert.ok(r.pb >= nv.b - nv.t - 0.5, tag + ': page bottom padding leaves room for the tab bar');
}

async function fieldRun(B, role, w) {
  const tag = role + ' ' + w + ' px', vo = role === 'viewer', rail = w >= 768, shot = async name => { if (SHOTS && [390, 820, 1024].includes(w)) { await pg0.eval("document.querySelectorAll('.toasts>*').forEach(e=>e.remove())"); await pg0.shotV(path.join(SHOTS, 'after-' + role + '-' + w + '-' + name + '.png')); } };
  let pg0;
  await withApp(B, w, role, async pg => {
    pg0 = pg;
    // home (job list): rail / bar, no office header, nothing current
    let nv = await pg.eval(NAV); checkNav(nv, w, role, tag + ' home'); assert.strictEqual(nv.cur, '', tag + ': nothing lit on the job list');
    assert.ok(!(await pg.eval(OFFICE)), tag + ': no office header, page row, + New job, job menu or Dashboard');
    assert.ok(await pg.eval("document.querySelectorAll('.job').length>0"), tag + ': job list'); await contentClear(pg, nv, tag + ' home'); await noSideways(pg, tag + ' home');
    await shot('1-job-list');
    // Plans with no job yet: stays on the list
    await clickSel(pg, fn('plans')); assert.strictEqual(await pg.eval('S.view'), 'jobs', tag + ': Plans with no job picked stays on the list');
    // open the job with a real click: no sheet remembered, so the sheet list
    await clickSel(pg, '.job[data-id="' + J0 + '"]'); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#tabBody .sheet[data-id]')"); await pg.sleep(400);
    nv = await pg.eval(NAV); checkNav(nv, w, role, tag + ' job'); assert.ok(await pg.eval('!V'), tag + ': first time on a job: the sheet list');
    assert.strictEqual(nv.cur, 'plans', tag + ': Plans lit'); assert.ok(!(await pg.eval(OFFICE)), tag + ': no office header on the job');
    assert.ok(!(await pg.eval("[...document.querySelectorAll('.jhead .tabs')].some(e=>e.getClientRects().length)")), tag + ': the rail replaces the job tabs');
    await contentClear(pg, nv, tag + ' job'); await noSideways(pg, tag + ' job'); await shot('2-sheet-list');
    // open a sheet with a real click
    await clickSel(pg, '#tabBody .sheet[data-id="js2"]'); await pg.wait("!!V&&V.id==='js2'&&V.W>0", 10000); await pg.sleep(500);
    nv = await pg.eval(NAV); checkNav(nv, w, role, tag + ' viewer'); assert.strictEqual(nv.cur, 'plans', tag + ': Plans lit in the viewer');
    const vw = await rect(pg, '#viewer'), st = await rect(pg, '#stage');
    if (rail) assert.ok(vw.l >= nv.r - 0.5 && Math.round(vw.r) === nv.vw, tag + ': viewer right of the rail ' + JSON.stringify(vw));
    else assert.ok(vw.b <= nv.t + 0.5 && vw.l === 0, tag + ': viewer above the tab bar ' + JSON.stringify(vw));
    const tools = await pg.eval(`[...document.querySelectorAll('#viewer button')].filter(b=>b.getClientRects().length&&getComputedStyle(b).display!=='none').map(b=>{const r=b.getBoundingClientRect();return {id:b.id||b.dataset.mode||b.dataset.ph||b.className,w:r.width,h:r.height,l:r.left,t:r.top,r:r.right,b:r.bottom,snav:b.classList.contains('snav'),mode:b.dataset.mode||''}})`);
    tools.forEach(t => assert.ok(t.w >= 44 && t.h >= 44, tag + ': plan tool ' + t.id + ' is ' + Math.round(t.w) + 'x' + Math.round(t.h)));
    const big = tools.filter(t => ['pan', 'pin', 'line'].includes(t.mode));
    // Plans sheets are view, links and pins only for everyone (Ken + Josh, Dec 10); the drawing tools live on Progress
    assert.deepStrictEqual(big.map(t => t.mode).sort(), ['pan', 'pin'], tag + ': Move, Pin (no marking on Plans)');
    big.forEach(t => assert.ok(t.h >= 56 && t.w >= 56, tag + ': ' + t.mode + ' glove size ' + Math.round(t.w) + 'x' + Math.round(t.h)));
    // the title block sits at the sheet's bottom-right: no button over that corner of the drawing
    const tb = { l: st.l + st.w * 0.7, t: st.t + st.h * 0.75, r: st.r, b: st.b };
    tools.forEach(t => assert.ok(t.r <= tb.l || t.l >= tb.r || t.b <= tb.t || t.t >= tb.b, tag + ': ' + t.id + ' covers the title block corner'));
    assert.ok(await pg.eval("!document.querySelector('#modeRow [data-mode=erase],#modeRow [data-mode=line],#phaseRow,#undoBtn')"), tag + ': no marking tools on Plans');
    await noSideways(pg, tag + ' viewer'); await shot('3-viewer');
    // Progress, then Plans again: back on the same sheet
    await clickSel(pg, fn('progress')); await pg.wait("S.tab==='progress'"); assert.ok(await pg.eval('!V'), tag + ': Progress (sheet not on Progress): progress list');
    assert.strictEqual((await pg.eval(NAV)).cur, 'progress', tag + ': Progress lit'); await shot('4-progress');
    await clickSel(pg, fn('plans')); await pg.wait("!!V&&V.id==='js2'", 8000); assert.strictEqual(await pg.eval('S.tab'), 'plans', tag + ': Plans reopens the last sheet');
    // Plans again in the viewer: the sheet list
    await clickSel(pg, fn('plans')); await pg.wait('!V'); assert.ok(await pg.eval("!!document.querySelector('#tabBody .sheet[data-id]')"), tag + ': Plans in the viewer goes to the sheet list');
    if (!vo) {
      await clickSel(pg, fn('log')); await pg.wait("S.tab==='log'&&!!document.querySelector('#logForm [data-drv]')"); assert.strictEqual((await pg.eval(NAV)).cur, 'log', tag + ': Daily report lit');
      await noSideways(pg, tag + ' daily report'); await shot('5-daily-report');
      await more(pg, 'mat'); await pg.wait("S.tab==='mat'"); assert.strictEqual((await pg.eval(NAV)).cur, 'more', tag + ': Materials under More');
      await more(pg, 'labor'); await pg.wait("S.tab==='labor'");
      await clickSel(pg, fn('tc')); await pg.wait("S.view==='tc'&&!TC.loading&&!!document.querySelector('[data-tcv]')"); await pg.sleep(300);
      nv = await pg.eval(NAV); checkNav(nv, w, role, tag + ' time card'); assert.strictEqual(nv.cur, 'tc', tag + ': Time card lit');
      assert.ok(await pg.eval("!!document.querySelector('main .tchd [data-tcv]')&&!document.querySelector('.pgrow,.hhead')"), tag + ': time card keeps Form | App on its title row, no office header');
      await contentClear(pg, nv, tag + ' time card'); await noSideways(pg, tag + ' time card'); await shot('6-time-card');
      if (rail) await clickSel(pg, fn('exp')); else await more(pg, 'exp');
      await pg.wait("S.view==='exp'&&!!document.querySelector('#expForm')"); assert.strictEqual((await pg.eval(NAV)).cur, rail ? 'exp' : 'more', tag + ': Receipts');
      assert.ok(await pg.eval("!document.querySelector('[data-expp=all]')"), tag + ': no All receipts'); await noSideways(pg, tag + ' receipts'); await shot('7-receipts');
      await clickSel(pg, fn('plans')); await pg.wait("S.view==='job'&&!!V&&V.id==='js2'", 8000);
      assert.strictEqual(await pg.eval('S.job.id'), J0, tag + ': Plans from Receipts: back to the job, on the last sheet');
      await clickSel(pg, fn('log')); await pg.wait("S.tab==='log'");
    } else {
      assert.ok(await pg.eval("!canSeeTc()&&!expAccess(S).mine&&!canLog()"), tag + ': view-only: no time card, receipts or daily report');
      await pg.eval("openExp()"); await pg.sleep(200); assert.notStrictEqual(await pg.eval('S.view'), 'exp', tag + ': Expenses still unreachable (PR #152)');
    }
    // More: what it holds
    await more(pg);
    const items = await pg.eval("[...document.querySelectorAll('.mwrap [data-fm]')].map(b=>b.dataset.fm).join()");
    assert.strictEqual(items, vo ? 'jobs,help,menu' : rail ? 'jobs,mat,labor,help,menu' : 'jobs,mat,labor,exp,help,menu', tag + ': More');
    const mi = await pg.eval("[...document.querySelectorAll('.mwrap [data-fm]')].map(b=>{const r=b.getBoundingClientRect();return Math.min(r.width,r.height)})");
    assert.ok(mi.every(x => x >= 44), tag + ': More items 44 px or more');
    await shot('8-more');
    await clickSel(pg, '.mwrap [data-fm="help"]'); await pg.wait("!!document.querySelector('.helpw')"); await pg.eval("document.querySelectorAll('.helpw').forEach(e=>e.remove());HELP_OPEN=false");
    await more(pg, 'menu'); await pg.wait("!!document.querySelector('.mwrap [data-help]')"); await pg.eval(CLEAN);
    await more(pg, 'jobs'); await pg.wait("S.view==='jobs'&&!!document.querySelector('.job')");
    // a job opens on its last sheet, on a reload too; gone or never seen: the sheet list
    await clickSel(pg, '.job[data-id="' + J0 + '"]'); await pg.wait("!!V&&V.id==='js2'", 8000);
    await pg.reload(); await pg.wait("S.view==='job'&&!!V&&V.id==='js2'", 10000);
    assert.strictEqual((await pg.eval(NAV)).cur, 'plans', tag + ': after a reload: same job, same sheet');
    await pg.eval("lsSet('acv.lastSheet." + J0 + "','gone')"); await pg.reload(); await pg.wait("S.view==='job'&&S.loaded.sheets"); await pg.sleep(500);
    assert.ok(await pg.eval("!V&&S.tab==='plans'"), tag + ': remembered sheet gone: the sheet list');
    // Spanish
    await pg.eval("lsSet('acv.lang','es');render()"); await pg.sleep(200);
    nv = await pg.eval(NAV); checkNav(nv, w, role, tag + ' Spanish');
    assert.deepStrictEqual(nv.items.slice(0, 2).map(x => x.label).concat(nv.items[nv.items.length - 1].label), ['Planos', 'Avance', 'Más'], tag + ': Spanish labels');
    if (SHOTS && [390, 820].includes(w)) await pg.shotV(path.join(SHOTS, 'after-' + role + '-' + w + '-9-spanish.png'));
    await pg.eval("lsSet('acv.lang',null)");
  });
  ok(tag + ': rail / bar placement and sizes, every screen reachable with real clicks, last sheet remembered, glove-size tools clear of the title block' + (vo ? ', read-only' : ''));
}

(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  try {
    for (const role of ['foreman', 'viewer']) for (const w of [390, 820, 1024, 1366]) await fieldRun(B, role, w);
    // the office never gets it; its Field / View-only previews do
    for (const w of [820, 1366]) await withApp(B, w, 'office', async pg => {
      const nv = await pg.eval(NAV); assert.ok(!nv.on && !nv.nav, 'office ' + w + ': no field rail');
      await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets"); await pg.eval("openSheet('js1')"); await pg.wait('!!V'); await pg.sleep(300);
      const v = await rect(pg, '#viewer'); assert.ok(v.l === 0 && !(await pg.eval("!!document.querySelector('#fnav')")), 'office ' + w + ': viewer full width, no rail');
      assert.ok(await pg.eval("[...document.querySelectorAll('.jhead .tabs')].some(e=>e.getClientRects().length)"), 'office ' + w + ': job tabs as before');
    });
    for (const [va, want] of [['viewer', 'plans,progress,more'], ['field', 'plans,progress,log,tc,exp,more']]) await withApp(B, 1024, 'office', async pg => {
      const nv = await pg.eval(NAV); assert.ok(nv.on && nv.rail, 'office preview ' + va + ': rail');
      assert.strictEqual(nv.items.map(x => x.k).join(), want, 'office preview ' + va + ': items');
    }, "localStorage.setItem('acv.viewAs','" + va + "');");
    await withApp(B, 1024, 'office', async pg => { await pg.eval("lsSet('acv.viewAs',null)"); });
    ok('office (820 / 1366): no rail, viewer full width, job tabs as before; Field and View-only previews get the field rail');
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

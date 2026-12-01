// Tests for the Takeoff viewer's ‹ Back button: it is the left-most control, says where it goes, and goes back to the page the takeoff was opened from
// (the job tab, the bid, the Bid list or the Estimating Takeoff list). Home still goes home; the browser Back button does the same as ‹ Back; foremen and view-only crew see nothing new.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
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
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

const J = { id: 'j', name: '330 - U OF U OR5', stage: 'job' }, B = { id: 'b', name: 'POSTINOS', stage: 'bid' };
function world(over) {
  const log = [], ls = { 'crewplans.homeSec': 'jobs' };
  const ctx = Object.assign({
    log, ls, S: { view: 'job', tab: 'takeoff', job: J, role: 'admin', fromDash: false, chan: {}, bids: [B] }, V: null, TK: null, TKV: { mode: 'pan', draft: [] },
    sb: { removeChannel: () => log.push('removeChannel') }, homeTabs: () => true, dashOk: () => true, toast: m => log.push('toast:' + m),
    lsGet: k => ls[k] == null ? null : ls[k], lsSet: (k, v) => { ls[k] = v; }, render: () => log.push('render'), closeSheet: () => log.push('closeSheet'),
    bidPanel: j => log.push('bidPanel:' + j.id), window: { scrollTo() {}, addEventListener() {} }, location: { hash: '' }, history: { back: () => log.push('history.back') },
    setTimeout, clearTimeout, Promise,
    tkvFinish: async () => { log.push('finish'); ctx.TKV.draft = []; },
    tkClose: x => { log.push('tkClose:' + x); ctx.TKV = null; if (ctx.S.view === 'job' && ctx.S.tab === 'takeoff') { const r = ctx.tkRetOf(); ctx.S.tab = r.k === 'job' ? r.tab : 'plans'; } },
    tkFlush: async T => { log.push('flush'); T.ops.splice(0); },
  }, over);
  const names = ['homeLand', 'closeJob', 'goHome', 'tkLeave', 'tkRetFrom', 'TK_RET_TABS', 'tkRetOf', 'JOB_TAB_NAMES', 'tkBackBtn', 'tkBackGo'];
  vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.__f={' + names.join(',') + '}', Object.assign(ctx, { globalThis: ctx }));
  ctx.f = ctx.__f; ctx.tkRetOf = ctx.f.tkRetOf; return ctx;
}
const shell = c => c.log.filter(x => !/^ls:/.test(x));

(async () => {
  await t('‹ Back is the left-most control of the Takeoff viewer bar, before Home and ☰ Takeoff menu, wired to tkBackBtn', () => {
    const i = html.indexOf('<div class="vbar"><button id="tkBackJ"');
    assert(i > 0, 'back button first in the viewer bar');
    const bar = html.slice(i, i + 3000);
    assert(bar.indexOf('id="tkBackJ"') < bar.indexOf('id="tkHomeB"') && bar.indexOf('id="tkHomeB"') < bar.indexOf('id="tkBack"'), 'order: Back, Home, Takeoff menu');
    assert(html.includes("$('#tkBackJ').onclick=tkBackBtn;$('#tkHomeB').onclick=goHome;$('#tkBack').onclick=()=>tkMenu();"), 'wiring (Home and Takeoff menu unchanged)');
    assert(/aria-label="'\+esc\(rt\.t\)\+'">‹ '/.test(html), 'labelled ‹ <where it goes>, aria-label says where');
    assert(html.includes('<button id="vBack">‹ '), 'the plan sheet viewer keeps its ‹ Sheets button first');
  });
  await t('tkRetFrom: where a job / bid was opened from', () => {
    const c = world();
    assert.strictEqual(c.f.tkRetFrom('pick', 'jobs', 'bids'), 'pick');
    assert.strictEqual(c.f.tkRetFrom('bid', 'jobs', 'bids'), 'bid');
    assert.strictEqual(c.f.tkRetFrom(null, 'jobs', 'bids'), 'bids', 'Bid list (arrow, search)');
    assert.strictEqual(c.f.tkRetFrom(null, 'dash', 'dash'), 'dash');
    assert.strictEqual(c.f.tkRetFrom(null, 'jobs', 'jobs'), 'jobs');
    assert.strictEqual(c.f.tkRetFrom('junk', 'job', null), 'jobs');
  });
  await t('entry points mark where they open from: Takeoff list, bid panel, Continue takeoff; openJob keeps it per job; Takeoff tab remembers the tab it came from', () => {
    assert(html.includes("const go=()=>{S.openFrom='pick';S.tkPick=false;openJob(el.dataset.tkp)};"), 'Takeoff list pick');
    assert(html.includes("{S.openFrom='bid';openJob(j.id)}"), 'bid panel Open plans & takeoff');
    assert(html.includes("S.openFrom=S.tkPick?'pick':'bids';S.tkPick=false;window.scrollTo(0,0);openJob(c.job)}"), 'Continue takeoff');
    assert(html.includes("if(!(S.view==='job'&&S.job&&S.job.id===id)){S.tkRet={id,k:tkRetFrom(S.openFrom,S.view,lsGet('crewplans.homeSec'))};S.tkFromTab=null}S.openFrom=null;"), 'openJob records it only when coming from outside the job');
    assert(html.includes("if(b.dataset.tab==='takeoff'&&S.tab!=='takeoff')S.tkFromTab=S.tab;"), 'job tab bar');
  });
  await t('labels: ‹ Job for a job (any tab), ‹ Bid / ‹ Bids / ‹ Takeoff list (List on phones) for a bid; a stale target from another bid falls back to ‹ Bids', () => {
    const c = world();
    c.S.tkFromTab = 'progress'; let r = c.f.tkRetOf(); assert.deepStrictEqual([r.k, r.tab, r.lbl], ['job', 'progress', 'Job']); assert(/Progress/.test(r.t));
    c.S.tkFromTab = null; r = c.f.tkRetOf(); assert.deepStrictEqual([r.k, r.tab], ['job', 'plans'], 'opened straight on Takeoff: back to Plans');
    c.S.tkFromTab = 'takeoff'; assert.strictEqual(c.f.tkRetOf().tab, 'plans', 'never back to Takeoff itself');
    c.S.job = B;
    c.S.tkRet = { id: 'b', k: 'pick' }; r = c.f.tkRetOf(); assert.deepStrictEqual([r.k, r.lbl, r.sh], ['pick', 'Takeoff list', 'List']);
    c.S.tkRet = { id: 'b', k: 'bid' }; assert.deepStrictEqual([c.f.tkRetOf().k, c.f.tkRetOf().lbl], ['bid', 'Bid']);
    c.S.tkRet = { id: 'b', k: 'bids' }; assert.strictEqual(c.f.tkRetOf().lbl, 'Bids');
    c.S.tkRet = { id: 'other', k: 'pick' }; assert.strictEqual(c.f.tkRetOf().k, 'bids');
    c.S.tkRet = null; assert.strictEqual(c.f.tkRetOf().k, 'bids');
    assert(['Job', 'Bid', 'Bids', 'List'].every(x => x.length <= 4), 'short enough for a 390 px phone bar');
  });
  await t('job → Takeoff tab → ‹ Job: finishes the drawing, closes the viewer and goes back to the tab it came from, staying in the job', async () => {
    const c = world({ TKV: { mode: 'draw', draft: [{}, {}] } }); c.S.tkFromTab = 'log';
    await c.f.tkBackGo();
    assert.deepStrictEqual(shell(c), ['finish', 'tkClose:true', 'render']);
    assert.strictEqual(c.S.view, 'job'); assert.strictEqual(c.S.tab, 'log'); assert.strictEqual(c.S.job, J);
  });
  await t('Dashboard → job → Takeoff → ‹ Job keeps the job’s own ‹ going back to the Dashboard', async () => {
    const c = world(); c.S.fromDash = true; c.S.tkFromTab = 'progress';
    await c.f.tkBackGo();
    assert.strictEqual(c.S.tab, 'progress'); assert.strictEqual(c.S.fromDash, true);
  });
  await t('Bids → bid → Open plans & takeoff → ‹ Bid: saves, leaves the bid for the Bid list and reopens the bid', async () => {
    const T = { ops: [1, 2], saving: false, fail: 0, t: 0 };
    const c = world({ TK: T }); c.S.job = B; c.S.tkRet = { id: 'b', k: 'bid' };
    await c.f.tkBackGo();
    assert.deepStrictEqual(shell(c), ['tkClose:true', 'flush', 'removeChannel', 'render', 'bidPanel:b']);
    assert.strictEqual(T.ops.length, 0); assert.strictEqual(c.S.view, 'jobs'); assert.strictEqual(c.S.job, null); assert.strictEqual(c.ls['crewplans.homeSec'], 'bids');
  });
  await t('Bid list arrow → ‹ Bids: Bid list, no panel', async () => {
    const c = world(); c.S.job = B; c.S.tkRet = { id: 'b', k: 'bids' }; c.ls['crewplans.homeSec'] = 'jobs';
    await c.f.tkBackGo();
    assert.strictEqual(c.S.view, 'jobs'); assert.strictEqual(c.ls['crewplans.homeSec'], 'bids'); assert(!c.log.some(x => /^bidPanel/.test(x))); assert(!c.S.tkPick);
  });
  await t('Takeoff list → pick a bid → ‹ Takeoff list: back on the Takeoff list (not Summary)', async () => {
    const c = world(); c.S.job = B; c.S.tkRet = { id: 'b', k: 'pick' };
    await c.f.tkBackGo();
    assert.strictEqual(c.S.view, 'jobs'); assert.strictEqual(c.S.tkPick, true); assert.strictEqual(c.ls['crewplans.homeSec'], 'bids');
  });
  await t('Home still goes home (Jobs / Bids), and from a takeoff opened from the Takeoff list it lands on that list instead of Summary', async () => {
    const c = world({ TK: { ops: [1], saving: false, fail: 0, t: 0 } }); c.S.tkFromTab = 'progress';
    await c.f.goHome();
    assert.strictEqual(c.S.view, 'jobs'); assert.strictEqual(c.S.job, null); assert(!c.S.tkPick);
    const c2 = world(); c2.S.job = B; c2.S.tkRet = { id: 'b', k: 'pick' }; c2.ls['crewplans.homeSec'] = 'bids';
    await c2.f.goHome();
    assert.strictEqual(c2.S.view, 'jobs'); assert.strictEqual(c2.S.tkPick, true);
    const c3 = world(); c3.S.job = B; c3.S.tkRet = { id: 'b', k: 'bid' }; c3.ls['crewplans.homeSec'] = 'bids';
    await c3.f.goHome(); assert(!c3.S.tkPick); assert(!c3.log.some(x => /^bidPanel/.test(x)), 'Home never reopens the bid');
  });
  await t('Back does not double-run with Home, and the network-down note is kept', async () => {
    const T = { ops: [1], saving: false, fail: 0, t: 0 };
    const c = world({ TK: T, tkFlush: async T => { T.fail = 1 } }); c.S.job = B; c.S.tkRet = { id: 'b', k: 'bids' };
    const a = c.f.tkBackGo(), b = c.f.goHome(); await Promise.all([a, b]);
    assert.strictEqual(c.log.filter(x => x === 'render').length, 1); assert(c.log.some(x => x.startsWith('toast:Takeoff not saved yet')));
  });
  await t('browser / mouse Back: the viewer adds one #takeoff entry (sheet switches keep it); Back over it runs ‹ Back; closing drops it; reload strips it', () => {
    assert(html.includes("try{if(location.hash!=='#takeoff'){location.hash='takeoff';tkHashPushed=true}}catch(e){}"), 'pushed once');
    assert(html.includes("window.addEventListener('hashchange',()=>{if(!tkHashPushed||location.hash==='#takeoff')return;tkHashPushed=false;if(!TKV||!$('#tkv'))return;$$('.mwrap').forEach(m=>m.close());tkMenuClose();tkBackGo()});"), 'hashchange runs Back');
    assert(/function tkClose\(noRender\)\{[\s\S]{0,400}if\(location\.hash==='#takeoff'\)try\{history\.replaceState/.test(html), 'tkClose drops it');
    assert(html.includes("if(location.hash==='#sheet'||location.hash==='#takeoff'){try{history.replaceState"), 'stripped on load');
  });
  await t('tkBackBtn steps back over the #takeoff entry when it added one, else goes straight back', async () => {
    const c = world(); c.location.hash = '#takeoff';
    vm.runInContext('tkHashPushed=true', c);
    c.f.tkBackBtn(); assert(c.log.includes('history.back'));
    const c2 = world(); c2.S.tkFromTab = 'mat';
    vm.runInContext('var tkHashPushed=false', c2);
    c2.f.tkBackBtn(); await new Promise(r => setTimeout(r, 20)); assert(!c2.log.includes('history.back')); assert.strictEqual(c2.S.tab, 'mat');
  });
  await t('closing the viewer (last tab ×, menu) lands on the tab Takeoff came from; ☰ menu Back follows ‹ Back; Plans (scan & fix) still opens Plans', () => {
    assert(html.includes("S.tab=r.k==='job'?r.tab:'plans'"), 'tkClose landing');
    assert(html.includes("$('#tkExit',m).onclick=()=>{tkMenuClose();tkBackBtn()};") && html.includes("esc(tkRetOf().m||'Back')"), 'menu Back');
    assert(html.includes("$('#tkPlans').onclick=()=>{tkMenuClose();tkClose(true);if(S.view==='job'&&S.job){S.tab='plans';"), 'Plans button');
  });
  await t('foremen and view-only crew see nothing new: the viewer and Takeoff tab stay office-only (tkOk)', () => {
    assert(html.includes("const tkOk=()=>!!(isAdminRole()&&S.isAdmin&&!S.asUser&&!S.viewAs&&!isPractice());"), 'tkOk unchanged');
    assert(html.includes("['plans','progress'].concat(tkOk()?['takeoff']:[]"), 'Takeoff tab only with tkOk');
    assert(html.includes("if(S.tab==='takeoff'&&!tkOk())S.tab='plans';"), 'no takeoff for others');
  });
  await t('tip and Help mention the button (English and Spanish), with no banked hours text', () => {
    assert(html.includes("['#tkBackJ',\"Back: save and go back"), 'tip');
    assert(/‹ at the top left of the takeoff goes back to where you opened it[^']*','‹ arriba a la izquierda/.test(html), 'Help topic');
    const i = html.indexOf('function tkRetFrom'), seg = html.slice(i, i + 3000);
    assert(!/bank/i.test(seg), 'no banked hours');
  });
  await browser();
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

// in a real (headless) browser on the fake back end: each entry path, at a computer width and a phone width
async function browser() {
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const Br = await launch();
  if (!Br) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); return; }
  const MOCK = fs.readFileSync('.github/scripts/fixtures/mock-supabase.js', 'utf8'), SEED = fs.readFileSync('.github/scripts/fixtures/seed-office.js', 'utf8');
  const J0 = '11111111-1111-4111-8111-111111111111', BID = '22222222-2222-4222-8222-222222222222';
  const click = sel => `document.querySelector(${JSON.stringify(sel)}).click()`;
  const inTk = "!!document.querySelector('#tkv')&&TKV&&TKV.W>0", outTk = "!document.querySelector('#tkv')&&!S.goingHome";
  const ST = "({view:S.view,tab:S.tab,pick:!!S.tkPick,sec:localStorage.getItem('crewplans.homeSec'),panel:!!document.querySelector('.mwrap .bp'),hash:location.hash,first:(()=>{const b=document.querySelector('#tkv .vbar');return b?b.firstElementChild.id+':'+b.firstElementChild.innerText.trim():null})(),ovf:(()=>{const b=document.querySelector('#tkv .vbar');return b?b.scrollWidth>b.clientWidth+1:false})(),sw:document.documentElement.scrollWidth,iw:innerWidth})";
  const flows = [
    ['job Progress → Takeoff tab → ‹ Job', [["homeGo('jobs')"], [click('tr.drow[data-dj="' + J0 + '"]'), "S.view==='job'"], [click('.tabs [data-tab=progress]')], [click('.tabs [data-tab=takeoff]'), inTk, s => assert.strictEqual(s.first, 'tkBackJ:‹ Job')], [click('#tkBackJ'), outTk, s => { assert.deepStrictEqual([s.view, s.tab, s.hash], ['job', 'progress', '']); }]]],
    ['job Plans → sheet → ‹ Sheets → Takeoff tab → ‹ Job', [["homeGo('jobs')"], [click('tr.drow[data-dj="' + J0 + '"]'), "S.view==='job'&&S.loaded.sheets"], [click('.tabs [data-tab=plans]'), "S.tab==='plans'"], ["openSheet('js1')", "!!document.querySelector('#vBack')"], [click('#vBack'), "!V"], [click('.tabs [data-tab=takeoff]'), inTk], [click('#tkBackJ'), outTk, s => assert.deepStrictEqual([s.view, s.tab], ['job', 'plans'])]]],
    ['Bids → bid → Open plans & takeoff → ‹ Bid', [["lsSet('crewplans.bidView','all');lsSet('crewplans.bidPane','list');homeGo('bids')"], [click('.bidc[data-bid="' + BID + '"]'), "!!document.querySelector('.mwrap .bp [data-open]')"], [click('.mwrap .bp [data-open]'), inTk, s => assert.strictEqual(s.first, 'tkBackJ:‹ Bid')], [click('#tkBackJ'), outTk, s => assert.deepStrictEqual([s.view, s.sec, s.panel], ['jobs', 'bids', true])]]],
    ['Takeoff list → pick a bid → ‹ Takeoff list; Home lands on the list too', [["lsSet('crewplans.bidView','all');lsSet('crewplans.bidPane','pipe');homeGo('bids')"], [click('.hsec [data-bpane=tk]'), "!!document.querySelector('[data-tkp]')"], [click('[data-tkp="' + BID + '"]'), inTk, s => assert(/^tkBackJ:‹ (Takeoff list|List)$/.test(s.first), s.first)], [click('#tkBackJ'), outTk, s => assert.deepStrictEqual([s.view, s.pick], ['jobs', true])],
      [click('[data-tkp="' + BID + '"]'), inTk], [click('#tkHomeB'), outTk, s => assert.deepStrictEqual([s.view, s.pick], ['jobs', true])]]],
    ['old Dashboard link → Jobs → job → Takeoff → ‹ Job, then the job ‹ goes to Jobs', [["lsSet('crewplans.jobView','all');homeGo('dash')", "S.view==='jobs'"], [click('tr.drow[data-dj="' + J0 + '"]'), "S.view==='job'"], [click('.tabs [data-tab=takeoff]'), inTk], [click('#tkBackJ'), outTk, s => assert.strictEqual(s.view, 'job')], [click('#back'), "S.view==='jobs'&&!S.job"]]],
    ['Home from a job takeoff still goes to Jobs', [["homeGo('jobs')"], [click('tr.drow[data-dj="' + J0 + '"]'), "S.view==='job'"], [click('.tabs [data-tab=takeoff]'), inTk], [click('#tkHomeB'), outTk, s => assert.deepStrictEqual([s.view, s.sec], ['jobs', 'jobs'])]]],
    ['browser Back from the takeoff (after a sheet switch) = ‹ Back, and stays in the app', [["homeGo('jobs')"], [click('tr.drow[data-dj="' + J0 + '"]'), "S.view==='job'"], [click('.tabs [data-tab=log]')], [click('.tabs [data-tab=takeoff]'), inTk], [click('#tkNext'), inTk], ['history.back()', outTk, s => assert.deepStrictEqual([s.view, s.tab], ['job', 'log'])]]],
  ];
  try {
    for (const w of [1200, 390]) for (const [name, steps] of flows) {
      const pg = await openApp(Br, { width: w, height: w < 700 ? 844 : 800, app: html, mock: MOCK, init: BASE_INIT + SEED });
      try {
        await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
        await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove())");
        for (const [js, ready, check] of steps) {
          await pg.eval(js); if (ready) await pg.wait(ready, 10000); await pg.sleep(250);
          const s = await pg.eval(ST); assert(!s.ovf, 'viewer bar fits at ' + w); assert(s.sw <= s.iw, 'no sideways scroll at ' + w);
          if (check) check(s);
        }
        assert.deepStrictEqual(pg.errors, [], 'no page errors');
      } catch (e) { e.message = name + ' at ' + w + ' px: ' + e.message; throw e; } finally { await pg.close(); }
      n++; console.log('ok - ' + name + ' (' + w + ' px)');
    }
  } finally { await Br.close(); }
}

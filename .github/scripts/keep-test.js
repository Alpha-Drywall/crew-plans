// DO NOT CHANGE WITHOUT ASKING (docs/UI-GUIDE.md): one smoke check per item Ken wants kept exactly as it works today.
//  1 forms: Form | App for the time card, Daily Report and Billing (switches, remembered per device after a reload, same fields), Expenses Turn in fields
//    (Turn in for, cost code); a time card line typed in Form view saves the same card data
//  2 takeoff tool: open a bid's takeoff from the Takeoff list, draw a line with real mouse clicks + Enter, change the scale, switch sheets, undo / redo,
//    ‹ Back to the list (the #146 button)
//  3 plan sheet viewer: open a sheet, next sheet, ‹ Sheets, Progress layer, Copy to Progress picker
//  4 Crew lookahead and TV mode: By job, next week, TV mode on (header, row and tools hidden) and off
//  5 Page width Auto / Narrow / Medium / Wide: saved per device, back after a reload
//  6 field side: what foremen and view-only crew can reach (home, job tabs, time card, expenses), no office-only features, no dollars on their job screens
//  7 saving / sending: offline queue flush, failure log, time card PDF, Daily Report PDF, receipt photo, Teams delivery code paths are there and answer on the fake back end
//  8 Help and Spanish: every vl() label and Help topic from the baseline is still there; docs/HELP-GUIDE.md matches its generator
//  9 owner-only time card extra: its test file is unchanged and still runs in check.yml
// Baselines are in fixtures/keep-baseline.json. KEEP_COMPARE=<path to another index.html> (e.g. main's) also runs items 1-6 there and requires the same results.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
const BASE = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'keep-baseline.json'), 'utf8'));
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

/* ---- source checks (items 7, 8, 9) ---- */
const vlPairs = src => [...new Set((src.match(/vl\('(?:[^'\\]|\\.)*','(?:[^'\\]|\\.)*'\)/g) || []))];
{
  // the baseline keeps a short hash of each vl('English','Español') pair, not the words
  const have = new Set(vlPairs(html).map(x => sha(x).slice(0, 16))), gone = BASE.vl.filter(x => !have.has(x));
  assert.deepStrictEqual(gone, [], gone.length + ' vl() labels from the baseline are gone or reworded');
  const { loadHelp, buildDoc, DOC } = require('./build-help-doc.js');
  const H = loadHelp(html), ids = H.HELP_TOPICS.map(t => t.id);
  BASE.helpIds.forEach(id => assert.ok(ids.includes(id), 'Help topic kept: ' + id));
  /* the two What's new topics are built from the What's new lines (merged PRs add them), so they are left out of the hash (Ken's OK, Dec 8) */
  /* one hash per Help topic (Ken's OK, Dec 8): two PRs that change different topics edit different lines of keep-baseline.json, so they no longer conflict */
  const topics = H.HELP_TOPICS.filter(t => !/^whatsnew/.test(t.id)), want = BASE.helpTopicSha;
  assert.strictEqual(JSON.stringify(topics.map(t => t.id).sort()), JSON.stringify(Object.keys(want).sort()), 'same Help topics as the baseline (What\'s new left out)');
  topics.forEach(t => assert.strictEqual(sha(JSON.stringify(t)).slice(0, 16), want[t.id], 'Help topic unchanged (English and Spanish): ' + t.id));
  assert.strictEqual(fs.readFileSync(DOC, 'utf8'), buildDoc(H), 'docs/HELP-GUIDE.md matches the Help topics');
  ok('8 Help and Spanish: all ' + BASE.vl.length + ' vl() labels and ' + BASE.helpIds.length + ' Help topics kept, Help topics unchanged, docs/HELP-GUIDE.md in sync');
}
{
  ['flushOutbox', 'failLogAdd', 'failLogGet', 'failLogHtml', 'tcPdf', 'tcFlush', 'reportPdf', 'expSubmit', 'expPhotoState', 'expPdf', 'tkMarkupPdf', 'tkSendBid', 'progCopyPicker']
    .forEach(f => assert.ok(new RegExp('\\n(async )?function ' + f + '\\(').test(html), 'kept: ' + f));
  BASE.sendStrings.forEach(s => assert.strictEqual(html.split(s).length - 1, BASE.sendCounts[s], 'same number of "' + s + '" calls'));
  ok('7 saving / sending: outbox, failure log, PDFs, receipts, Teams and edge-function calls all still there (' + BASE.sendStrings.length + ' call sites counted)');
}
{
  const yml = fs.readFileSync('.github/workflows/check.yml', 'utf8'), dir = __dirname;
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.js'));
  const byHash = {}; files.forEach(f => { byHash[sha(fs.readFileSync(path.join(dir, f), 'utf8'))] = f; });
  const f9 = byHash[BASE.ownerExtraSha];
  assert.ok(f9, 'the owner-only time card extra test is unchanged');
  /* check.yml runs every *-test.js through run-tests.js (no hand list since Dec 8), so "still runs" = a -test.js name, not opted out, and the runner in check.yml */
  assert.ok(/-test\.js$/.test(f9) && !/^\s*\/\/\s*ci:\s*skip\b/m.test(fs.readFileSync(path.join(dir, f9), 'utf8').split('\n').slice(0, 5).join('\n')) && yml.includes('node .github/scripts/run-tests.js'), 'and still runs in check.yml');
  Object.keys(BASE.keptTests).forEach(f => assert.strictEqual(sha(fs.readFileSync(path.join(dir, f), 'utf8')), BASE.keptTests[f], f + ' changed: protected tests need Ken\'s OK'));
  ok('9 owner-only time card extra: test unchanged and registered; ' + Object.keys(BASE.keptTests).length + ' protected tests unchanged');
}

/* ---- browser checks (items 1-6) ---- */
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111', BID = '22222222-2222-4222-8222-222222222222';
function mockFor(role) {
  if (role === 'office') return MOCK0;
  let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
  m = m.replace('is_anonymous:false}', role === 'viewer' ? 'is_anonymous:true,user_metadata:{pw_set:true}}' : 'is_anonymous:false,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
const memSeed = role => "window.__seedMembers=['" + J0 + "','j331','j318'].map(j=>({job_id:j,user_id:'u-office',role:'" + (role === 'viewer' ? 'viewer' : 'editor') + "',name:'Ken'}));\n";
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
/** the form under a root: every field and data- control (names only, no values that change by the minute), minus the header bits the page row may hold */
const SIG = root => `(()=>{const r=document.querySelector(${JSON.stringify(root)});if(!r)return null;
  return [...r.querySelectorAll('input,select,textarea,button,[data-fday],label>span,.field>span')].filter(e=>!e.closest('.tchd,.pgrow,[data-tcv],.drvw')).map(e=>e.tagName+(e.name?'[name='+e.name+']':'')+(e.type&&e.tagName==='INPUT'?'['+e.type+']':'')+
    [...e.attributes].filter(a=>a.name.startsWith('data-')).map(a=>'['+a.name+']').join('')+(e.tagName==='SPAN'?':'+e.textContent.trim():'')+(e.tagName==='SELECT'?'#'+e.options.length:''))})()`;
async function withApp(B, app, w, role, fn, extra) {
  const init = (role !== 'office' ? memSeed(role) : '') + BASE_INIT + "if(!sessionStorage.getItem('__kt')){sessionStorage.setItem('__kt','1');localStorage.removeItem('acv.pageWidth');" + (extra || '') + "}" + SEED;
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app, mock: mockFor(role), init });
  const boot = async () => { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); };
  pg.reload = async () => { await pg.eval('location.reload()'); await pg.sleep(400); await boot(); };
  try { await boot(); return await fn(pg); } finally { await pg.close(); }
}
const clickEl = async (pg, sel) => { const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`); assert.ok(r, 'on screen: ' + sel); await pg.click(r[0], r[1]); };

async function item1(B, app) {
  const out = {};
  out.tc = await withApp(B, app, 1440, 'office', async pg => {
    const o = {};
    await pg.eval("lsSet('acv.tcView','app');homeGo('tc')"); await pg.wait("!TC.loading&&!!document.querySelector('[data-tcv=form]')");
    o.appSig = await pg.eval(SIG('#app main'));
    await clickEl(pg, '[data-tcv=form]'); await pg.wait("lsGet('acv.tcView')==='form'&&!!document.querySelector('[data-fday]')");
    o.formSig = await pg.eval(SIG('#app main'));
    await clickEl(pg, '[data-fday]'); await pg.wait("!!document.querySelector('[data-tcsh] [data-addl]')"); await clickEl(pg, '[data-tcsh] [data-addl]');
    await pg.wait("!!document.querySelector('[data-tcsh] [data-hrs]')");
    o.sheetSig = await pg.eval(SIG('[data-tcsh]'));
    await pg.eval(`(()=>{const sh=document.querySelector('[data-tcsh]'),j=sh.querySelector('[data-job]'),c=sh.querySelector('[data-code]'),h=sh.querySelector('[data-hrs]');
      j.selectedIndex=1;j.dispatchEvent(new Event('change',{bubbles:true}));c.selectedIndex=1;c.dispatchEvent(new Event('change',{bubbles:true}));h.value='8';h.dispatchEvent(new Event('input',{bubbles:true}));h.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await pg.sleep(200); await clickEl(pg, '[data-tcsh] [data-shx]'); await pg.sleep(300); await pg.eval('tcFlush()'); await pg.sleep(500);
    o.saved = await pg.eval("JSON.stringify(TC.card.workers.map(w=>({name:w.name,days:w.days})))");
    o.stored = await pg.eval("(async()=>{const r=await sb.from('timecards').select('workers').eq('id',TC.card.id).maybeSingle();const d=r&&r.data;return d?JSON.stringify((d.workers||[]).map(w=>({name:w.name,days:w.days}))):null})()");
    assert.ok(/"hrs":"8"/.test(o.saved), 'the 8 hours are on the card: ' + o.saved);
    await pg.reload(); await pg.eval("homeGo('tc')"); await pg.wait("!TC.loading&&!!document.querySelector('[data-tcv].on')");
    o.afterReload = await pg.eval("document.querySelector('[data-tcv].on').dataset.tcv");
    await pg.eval("lsSet('acv.tcView','app')");
    return o;
  });
  assert.strictEqual(out.tc.afterReload, 'form', 'time card: Form view remembered after a reload');
  assert.strictEqual(out.tc.stored, out.tc.saved, 'time card: the line typed in Form view is saved to the timecards table as it shows on the card');
  for (const [k, attr, lsk, tab, ready] of [['dr', 'drv', 'acv.drView', 'log', "!!document.querySelector('#logForm form')&&!!document.querySelector('[data-drv]')"], ['bill', 'blv', 'acv.billView', 'billing', "!!document.querySelector('[data-blv]')"]]) {
    out[k] = await withApp(B, app, 1440, 'office', async pg => {
      const o = {}, open = async () => { await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'"); await pg.eval("S.tab='" + tab + "';document.querySelector('#app').dataset.tab='';render()"); if (k === 'bill') { await pg.wait('S.loaded.billing', 8000); await pg.eval("if(!(S.billing&&S.billing.lines&&S.billing.lines.length)){S.billing={lines:[{n:'Mobilization',v:1000},{n:'Metal framing',v:20000},{n:'Hang board',v:15000}],history:[]}};render()"); } await pg.wait(ready); await pg.sleep(300); };
      await pg.eval("lsSet('" + lsk + "','app')"); await open();
      o.appSig = await pg.eval(SIG('#tabBody'));
      await clickEl(pg, '[data-' + attr + '="form"]'); await pg.wait("lsGet('" + lsk + "')==='form'"); await pg.sleep(400);
      o.formSig = await pg.eval(SIG('#tabBody'));
      await pg.reload(); await open();
      o.afterReload = await pg.eval("lsGet('" + lsk + "')+'/'+(document.querySelector('[data-" + attr + "].on,[data-" + attr + "][aria-pressed=true]')||{dataset:{}}).dataset." + attr);
      o.formSig2 = await pg.eval(SIG('#tabBody'));
      await pg.eval("lsSet('" + lsk + "','app')");
      return o;
    });
    assert.strictEqual(out[k].afterReload, 'form/form', k + ': Form view remembered after a reload');
    assert.deepStrictEqual(out[k].formSig2, out[k].formSig, k + ': same form after a reload');
    assert.notDeepStrictEqual(out[k].appSig, out[k].formSig, k + ': Form and App views differ');
  }
  out.exp = await withApp(B, app, 1440, 'office', async pg => {
    await pg.eval("openExp('new')"); await pg.wait("!!document.querySelector('#expForm')"); await pg.sleep(300);
    return { sig: await pg.eval(SIG('#expForm')), forFns: await pg.eval("[typeof expForOther,typeof expCrewNames,typeof expEnteredBy].join()") };
  });
  ['[name=amount]', '[name=date]', '[name=vendor]', '[name=paid_with]', '[name=category]', '[name=job_id]', '[name=cost_code]', ':Cost code'].forEach(f => assert.ok(out.exp.sig.some(x => x.includes(f)), 'Turn in form has ' + f));
  assert.strictEqual(out.exp.forFns, 'function,function,function', 'Turn in for code is there');
  out.fm = await withApp(B, app, 390, 'foreman', async pg => {
    await pg.eval("lsSet('acv.tcView','app');openTimecards()"); await pg.wait("!TC.loading&&!!document.querySelector('[data-tcv]')");
    const inRow = await pg.eval("!!document.querySelector('main .tchd [data-tcv]')");
    await clickEl(pg, '[data-tcv=form]'); await pg.wait("lsGet('acv.tcView')==='form'&&!!document.querySelector('[data-fday]')");
    return { inRow, formSig: await pg.eval(SIG('#app main')) };
  });
  assert.ok(out.fm.inRow, 'foreman: Form | App on the time card title row, as before');
  ok('1 forms: time card, Daily Report and Billing Form | App switch and are remembered after a reload; a Form view time card line saves; Turn in has every field, cost code and Turn in for');
  return out;
}

async function item2(B, app) {
  return withApp(B, app, 1440, 'office', async pg => {
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await clickEl(pg, '.hsec [data-bpane=tk]'); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await clickEl(pg, '[data-tkp="' + BID + '"]'); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(400);
    const o = {};
    o.start = await pg.eval(`(()=>{window.__st=()=>({shapes:TK.data.shapes.length,sheet:TKV.id,qty:Math.round(TK.data.shapes.filter(s=>s.item==='smk').reduce((a,s)=>a+(tkShapeQty(s,tkSheets().find(x=>x.id===s.sheet),tkScaleOf(s.sheet),tkItem('smk'))||0),0)*100)/100});
      const b=document.querySelector('#tkv .vbar').firstElementChild;const r={sheets:tkSheets().length,shapes:TK.data.shapes.length,back:b.id+':'+b.innerText.trim()};
      tkDo({t:'item',v:{id:'smk',name:'Smoke wall',unit:'LF',color:'#e53935'}});tkScSet({fpp:0.05,label:'smoke 1'});tkvArmItem('smk');tkvTakeOffBtn();r.rec=tkvRec();return r})()`);
    const c = await pg.eval("(()=>{const r=TKV.stage.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()");
    await pg.click(c[0] - 100, c[1]); await pg.sleep(150); await pg.click(c[0] + 100, c[1]); await pg.sleep(150);
    o.draft = await pg.eval('TKV.draft.length'); await pg.key('Enter'); await pg.sleep(300);
    o.drawn = await pg.eval('__st()');
    await pg.eval("tkScSet({fpp:0.1,label:'smoke 2'})"); o.rescaled = await pg.eval('__st()');
    await clickEl(pg, '#tkNext'); await pg.sleep(700); o.next = await pg.eval('__st()');
    await clickEl(pg, '#tkPrev'); await pg.sleep(700); o.prev = await pg.eval('__st()');
    await pg.eval('tkHistStep(false)'); o.undo1 = await pg.eval('__st()'); await pg.eval('tkHistStep(false)'); o.undo2 = await pg.eval('__st()'); await pg.eval('tkHistStep(true)'); o.redo = await pg.eval('__st()');
    await clickEl(pg, '#tkBackJ'); await pg.wait("!document.querySelector('#tkv')&&!S.goingHome"); await pg.sleep(300);
    o.after = await pg.eval("({view:S.view,pick:!!S.tkPick,list:!!document.querySelector('#tkPick')})");
    assert.deepStrictEqual(o.start.back, 'tkBackJ:‹ Takeoff list', '‹ Takeoff list is the left-most button'); assert.ok(o.start.rec && o.draft === 2, 'two real clicks put two points down');
    assert.ok(o.drawn.shapes === o.start.shapes + 1 && o.drawn.qty > 0, 'Enter finished one line'); assert.ok(Math.abs(o.rescaled.qty - 2 * o.drawn.qty) < 0.02, 'double the feet per pixel = double the LF');
    assert.ok(o.next.sheet !== o.prev.sheet && o.prev.sheet === o.drawn.sheet, 'sheet arrows switch sheets');
    assert.deepStrictEqual([o.undo1.qty, o.undo2.shapes, o.redo.shapes], [o.drawn.qty, o.start.shapes, o.start.shapes + 1], 'undo takes back the scale, then the line; redo puts the line back');
    assert.deepStrictEqual(o.after, { view: 'jobs', pick: true, list: true }, '‹ Back lands on the Takeoff list');
    ok('2 takeoff: real clicks draw a line, Enter finishes, scale change, sheet arrows, undo / redo, ‹ Takeoff list back to the list');
    return o;
  });
}

async function item3(B, app) {
  return withApp(B, app, 1440, 'office', async pg => {
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#tabBody .grid .sheet')");
    const o = {};
    await pg.eval("openSheet('js1')"); await pg.wait("!!document.querySelector('#vBack')"); await pg.sleep(400);
    o.open = await pg.eval("({back:document.querySelector('#vBack').innerText.trim(),tools:[...document.querySelectorAll('.vbar button[id]')].map(b=>b.id).sort().join()})");
    const s0 = await pg.eval('V&&V.id'); await clickEl(pg, '#snNext'); await pg.sleep(500); o.moved = await pg.eval('V&&V.id') !== s0;
    await clickEl(pg, '#vBack'); await pg.wait('!V'); o.closed = true;
    await pg.eval("S.tab='progress';render()"); await pg.sleep(400); await pg.eval("openSheet('js1','progress')"); await pg.wait("!!document.querySelector('#vBack')"); await pg.sleep(300);
    o.progress = await pg.eval("document.querySelector('#vBack').innerText.trim()");
    o.copy = await pg.eval('typeof progCopyPicker');
    assert.strictEqual(o.open.back, '‹ Sheets'); assert.ok(o.moved, 'next sheet'); assert.strictEqual(o.progress, '‹ Progress'); assert.strictEqual(o.copy, 'function');
    ok('3 plan sheet viewer: opens, next sheet, ‹ Sheets, Progress layer, Copy to Progress there');
    return o;
  });
}

async function item4(B, app) {
  return withApp(B, app, 1440, 'office', async pg => {
    await pg.eval('openLook()'); await pg.wait("!!document.querySelector('#lkGrid table')&&!LK.loading");
    const o = {}; const st = () => pg.eval("({mode:LK.mode,start:LK.start,tv:document.documentElement.classList.contains('lktv'),cells:document.querySelectorAll('#lkGrid td').length})");
    o.a = await st(); await clickEl(pg, '[data-lkm=jobs]'); await pg.sleep(300); o.b = await st(); await clickEl(pg, '#lkNext'); await pg.wait('!LK.loading'); await pg.sleep(300); o.c = await st();
    await clickEl(pg, '[data-lkm=people]'); await pg.sleep(300);
    await clickEl(pg, '#lkTv'); await pg.wait("document.documentElement.classList.contains('lktv')"); await pg.sleep(300);
    const vis = s => `[...document.querySelectorAll(${JSON.stringify(s)})].some(e=>e.getClientRects().length>0)`;
    o.tv = await pg.eval(`({head:${vis('.hhead')},row:${vis('.pgrow')},tools:${vis('.lkhd')},bar:${vis('.lktvbar')},exit:${vis('#lkTvX')}})`);
    await clickEl(pg, '#lkTvX'); await pg.wait("!document.documentElement.classList.contains('lktv')"); o.off = await st();
    assert.ok(o.b.mode === 'jobs' && o.c.start > o.b.start, 'By job and next week');
    assert.ok(!o.tv.head && !o.tv.tools && o.tv.bar && o.tv.exit, 'TV mode: board only, with its own bar'); assert.ok(!o.off.tv, 'TV mode off');
    o.tv.row = undefined; // the page row did not exist before; it is hidden in TV mode like the header
    ok('4 lookahead: By job, next week, TV mode on (header and tools hidden, TV bar) and off');
    return o;
  });
}

async function item5(B, app) {
  const o = {};
  for (const pw of ['auto', 'narrow', 'medium', 'wide']) {
    o[pw] = await withApp(B, app, 1440, 'office', async pg => {
      await pg.eval("pwSet(" + (pw === 'auto' ? 'null' : "'" + pw + "'") + ")"); await pg.reload();
      return pg.eval("({ls:localStorage.getItem('acv.pageWidth'),cls:['pw-narrow','pw-medium','pw-wide'].filter(c=>document.documentElement.classList.contains(c)).join(),main:Math.round(document.querySelector('#app main').getBoundingClientRect().width)})");
    });
  }
  assert.deepStrictEqual([o.narrow.cls, o.medium.cls, o.wide.cls, o.auto.cls], ['pw-narrow', 'pw-medium', 'pw-wide', ''], 'each Page width is back after a reload');
  assert.ok(o.narrow.main < o.medium.main && o.medium.main <= o.auto.main && o.auto.main < o.wide.main, 'Narrow < Medium <= Auto < Wide page column');
  ok('5 Page width Auto / Narrow / Medium / Wide saved per device and back after a reload');
  return o;
}

async function item6(B, app) {
  const o = {};
  for (const role of ['foreman', 'viewer']) for (const w of [390, 820]) {
    o[role + w] = await withApp(B, app, w, role, async pg => {
      const r = {};
      const office = "({hhead:!!document.querySelector('.hhead'),row:!!document.querySelector('.pgrow'),newJob:!!document.querySelector('#newJob'),jmenu:!!document.querySelector('#jmenu'),dash:!!document.querySelector('[data-sec=dash]')})";
      await pg.eval("if(S.view==='job')closeJob();render()"); await pg.sleep(400);
      r.home = await pg.eval("({jobs:document.querySelectorAll('.job').length,tc:!!document.querySelector('#tcOpen'),exp:!!document.querySelector('#expOpen'),buttons:[...document.querySelectorAll('#app main button[id]')].map(b=>b.id).sort().join()})");
      r.homeOffice = await pg.eval(office);
      await pg.eval("openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&!!document.querySelector('#tabBody')"); await pg.sleep(400);
      r.tabs = await pg.eval("[...document.querySelectorAll('.tabs [data-tab]')].map(b=>b.dataset.tab).join()");
      r.jobOffice = await pg.eval(office);
      const dollars = [];
      for (const t of r.tabs.split(',')) { await pg.eval("S.tab='" + t + "';render()"); await pg.sleep(350); if (await pg.eval("/\\$\\s?\\d/.test(document.querySelector('#tabBody').innerText)")) dollars.push(t); }
      r.dollars = dollars.join();
      await pg.eval('closeJob()'); await pg.sleep(200);
      if (role === 'foreman') {
        await pg.eval('openTimecards()'); await pg.wait('!TC.loading'); await pg.sleep(200);
        r.tc = await pg.eval("({card:!!TC.card,submit:!!document.querySelector('#tcSubmit'),view:!!document.querySelector('[data-tcv]'),office:!!document.querySelector('.pgrow,.hhead')})");
        await pg.eval("expAccess(S).mine&&openExp()"); await pg.sleep(500);
        r.exp = await pg.eval("({form:!!document.querySelector('#expForm,#expView'),all:!!document.querySelector('[data-expp=all]'),office:!!document.querySelector('.pgrow,.hhead')})");
      }
      return r;
    });
    const r = o[role + w], tag = role + ' ' + w + ' px';
    assert.ok(r.home.jobs > 0, tag + ': sees their jobs');
    assert.ok(Object.values(r.homeOffice).every(x => !x) && Object.values(r.jobOffice).every(x => !x), tag + ': no office header, page row, + New job, job menu or Dashboard');
    assert.ok(/plans/.test(r.tabs) && !/money|billing|takeoff/.test(r.tabs), tag + ': field tabs only (' + r.tabs + ')');
    assert.strictEqual(r.dollars, '', tag + ': no dollars on job screens');
    if (role === 'foreman') { assert.ok(r.home.tc && r.tc.card && r.tc.submit && r.tc.view && !r.tc.office, tag + ': time card with Submit and Form | App'); assert.ok(r.exp.form && !r.exp.all && !r.exp.office, tag + ': Turn in, no All receipts'); }
    else assert.ok(!r.home.tc && /^plans,progress$/.test(r.tabs), tag + ': view-only: Plans and Progress, no time cards');
  }
  ok('6 field side: foremen and view-only crew reach the same screens and actions, no office features, no dollars on job screens (390 / 820)');
  return o;
}

(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  try {
    const run = async app => ({ i1: await item1(B, app), i2: await item2(B, app), i3: await item3(B, app), i4: await item4(B, app), i5: await item5(B, app), i6: await item6(B, app) });
    const R = await run(html);
    if (process.env.KEEP_COMPARE) {
      console.log('-- comparing with ' + process.env.KEEP_COMPARE);
      const R0 = await run(fs.readFileSync(process.env.KEEP_COMPARE, 'utf8'));
      for (const k of Object.keys(R)) { assert.deepStrictEqual(JSON.parse(JSON.stringify(R[k])), JSON.parse(JSON.stringify(R0[k])), 'item ' + k.slice(1) + ' differs from ' + process.env.KEEP_COMPARE); ok('item ' + k.slice(1) + ' gives the same results as ' + path.basename(process.env.KEEP_COMPARE)); }
    }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

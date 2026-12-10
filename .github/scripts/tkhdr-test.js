// Tests for the takeoff page's new header and toolbar (Ken approved the mock-up, Nov 30): one dark bar with ‹ sheet › together, Plans | Estimate,
// Items, View and the Takeoff menu last; the bottom tools in working order (Scale, Take off + Linear/Segments/Area/Count, Finish, Undo point,
// Snap/Ortho, Select/Move/Measure, then Undo/Redo and More with Line width, Copy to sheet and Fit); phones put Plans | Estimate on a second line.
// On a computer those tools are worked from the one-row ribbon across the top (Ken picked mock-up B, Dec 5) and the bottom toolbar is hidden.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111', BID = '22222222-2222-4222-8222-222222222222';
function mockFor(role) {
  if (role === 'office') return MOCK0;
  let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
  m = m.replace('is_anonymous:false}', role === 'viewer' ? 'is_anonymous:true,user_metadata:{pw_set:true}}' : 'is_anonymous:false,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
const memSeed = role => "window.__seedMembers=['" + J0 + "','j331','j318'].map(j=>({job_id:j,user_id:'u-office',role:'" + (role === 'viewer' ? 'viewer' : 'editor') + "',name:'Ken'}));\n";
/* each page starts on Home: pages share one browser's localStorage, and the app reopens crewplans.lastJob (the bid an earlier page opened) at start-up.
   On a busy CI runner that reopen finished after the test had clicked the Takeoff pane, and the takeoff viewer covered the click (Dec 10). */
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
/** the form under a root: every field and data- control (names only, no values that change by the minute), minus the header bits the page row may hold */
const SIG = root => `(()=>{const r=document.querySelector(${JSON.stringify(root)});if(!r)return null;
  return [...r.querySelectorAll('input,select,textarea,button,[data-fday],label>span,.field>span')].filter(e=>!e.closest('.tchd,.pgrow,[data-tcv],.drvw')).map(e=>e.tagName+(e.name?'[name='+e.name+']':'')+(e.type&&e.tagName==='INPUT'?'['+e.type+']':'')+
    [...e.attributes].filter(a=>a.name.startsWith('data-')).map(a=>'['+a.name+']').join('')+(e.tagName==='SPAN'?':'+e.textContent.trim():'')+(e.tagName==='SELECT'?'#'+e.options.length:''))})()`;
async function withApp(B, app, w, role, fn, extra) {
  const init = (role !== 'office' ? memSeed(role) : '') + BASE_INIT + "if(!sessionStorage.getItem('__kt')){sessionStorage.setItem('__kt','1');localStorage.removeItem('acv.pageWidth');localStorage.removeItem('crewplans.lastJob');" + (extra || '') + "}" + SEED;
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app, mock: mockFor(role), init });
  const boot = async () => { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); };
  pg.reload = async () => { await pg.eval('location.reload()'); await pg.sleep(400); await boot(); };
  try { await boot(); return await fn(pg); } finally { await pg.close(); }
}
const clickEl = async (pg, sel) => { const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`); assert.ok(r, 'on screen: ' + sel); await pg.click(r[0], r[1]); };


async function openEst(B, w, fn, keepW) {
  return withApp(B, html, w, 'office', async pg => {
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await clickEl(pg, '.hsec [data-bpane=tk]'); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await clickEl(pg, '[data-tkp="' + BID + '"]'); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    if (!keepW) await pg.eval("localStorage.removeItem('acv.tkEstW');TKE.html='';tkEstRender&&TKE.on&&tkEstRender()");
    await pg.eval("['a','b'].forEach((id,i)=>tkDo({t:'item',v:{id:'w'+id,name:'Wall '+id,code:'S'+i,desc:'3-5/8 20ga w/ 5/8 X both sides',unit:'LF',sec:'INTERIOR',color:'#e53935'}}))");
    await pg.sleep(600); await pg.eval('tkEstSet(false)'); await pg.sleep(200); await clickEl(pg, '#tkv [data-tkv="est"]');
    await pg.wait("TKE.on&&!document.querySelector('#tkEst').hidden&&!!document.querySelector('#tkEsT th.c-name')"); await pg.sleep(300);
    await pg.eval("document.querySelectorAll('.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    return fn(pg);
  });
}
const W = sel => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});return e?Math.round(e.getBoundingClientRect().width):0})()`;

(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); return; }
  try {
    const d = await openEst(B, 1440, async pg => {
      await pg.eval('tkEstSet(false)'); await pg.sleep(500);
      const r = await pg.eval(`(()=>{const ids=[...document.querySelectorAll('#tkv .vbar > *')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.id||e.className);
        const tw=document.querySelector('#tkv .tkvtw');const tools=[...document.querySelectorAll('#tkv .vtools .trow [data-tm],#tkv .vtools .trow [data-lm],#tkv .vtools .trow > .tb,#tkv .vtools .trow .undobar .tb,#tkv .vtools .trow .tkmorew > .tb')].map(b=>b.dataset.tm||b.dataset.lm||b.id);
        const top=Math.round(document.querySelector('#tkViews').getBoundingClientRect().top),bar=Math.round(document.querySelector('#tkv .vbar').getBoundingClientRect().top);
        return {ids,tw:[...tw.children].map(e=>e.id||e.className),tools,sameRow:Math.abs(top-bar)<12,moreHidden:document.querySelector('#tkMoreP').hidden}})()`);
      r.rb = await pg.eval(`(()=>{const rb=document.querySelector('#tkRb'),vt=document.querySelector('#tkv .vtools');
        return {shown:!!rb&&rb.getBoundingClientRect().height>40,bottomHidden:getComputedStyle(vt).display==='none',groups:[...rb.querySelectorAll('.rbGn')].map(e=>e.textContent),
          over:rb.scrollWidth-rb.clientWidth,above:rb.getBoundingClientRect().bottom<=document.querySelector('#tkStage').getBoundingClientRect().top+1}})()`);
      await pg.eval("document.querySelector('#tkRb [data-rp=\"[data-tm=select]\"]').click()"); await pg.sleep(100);
      r.rbSel = await pg.eval("TKV.mode==='select'&&document.querySelector('#tkRb [data-rp=\"[data-tm=select]\"]').classList.contains('on')");
      return r;
    });
    assert.deepStrictEqual(d.ids, ['tkBackJ', 'tkHomeB', 'tkvtw', 'tkViews', 'tkPanT', 'tkViewB'], 'bar order (no ☰ Takeoff menu on a computer: the ribbon File group has it, Dec 5): ' + d.ids);
    assert.deepStrictEqual(d.tw, ['tkPrev', 'vt', 'tkNext'], 'the sheet arrows sit beside the sheet name');
    assert.ok(d.sameRow, 'Plans | Estimate is in the top bar on a computer');
    ok('computer: one bar - ‹ Takeoff list, Home, ‹ sheet ›, Plans | Estimate, Items, View (☰ Takeoff menu only on phones)');
    const want = ['scale', 'draw', 'run', 'seg', 'area', 'count', 'tkDone', 'tkUndo', 'tkSnap', 'tkOrtho', 'select', 'pan', 'measure', 'tkHU', 'tkHR', 'tkMore'];
    assert.deepStrictEqual(d.tools.filter(x => want.includes(x)), want, 'tools in working order: ' + d.tools);
    assert.ok(d.moreHidden, 'More starts closed');
    assert.ok(d.rb.shown && d.rb.bottomHidden && d.rb.above, 'computer: the ribbon is across the top, the bottom toolbar is hidden: ' + JSON.stringify(d.rb));
    assert.deepStrictEqual(d.rb.groups, ['File', 'Navigate', 'Take off', 'Tools', 'Edit', 'Scale', 'Layout', 'Zoom / Pan', 'Sheets'], 'ribbon groups (Ken picked mock-up B, Dec 5; Sheets added Dec 5; File + Navigate like PlanSwift, View renamed Zoom / Pan with Move in it)');
    assert.ok(d.rb.over <= 1, 'the ribbon fits on one row at 1440 (' + d.rb.over + 'px over)');
    assert.ok(d.rbSel, 'a ribbon button works its tool and lights up');
    ok('computer: tools in working order (same controls); one-row ribbon on top with Take off, Tools, Edit, Scale, Layout, View, Output; bottom toolbar hidden');
    const p = await openEst(B, 390, async pg => {
      await pg.eval('tkEstSet(false)'); await pg.sleep(800);
      return pg.eval(`(()=>{const R=s=>document.querySelector(s).getBoundingClientRect();const v=R('#tkViews'),b=R('#tkBackJ'),it=R('#tkPanT'),m=R('#tkBack'),t=R('#tkv .tkvtw');
        const seg=R('#tkv .vtools .tkseg'),draw=R('#tkv .vtools [data-tm=draw]'),more=R('#tkMore');const P=document.querySelector('#tkMoreP');
        const inMore=['[data-tm=scale]','#tkUndo','#tkSnap','#tkOrtho','#tkLay','[data-tm=measure]','#tkHR','#tkWm','#tkCopy','#tkFit'].every(s=>P.contains(document.querySelector(s)));
        const row=document.querySelector('#tkv .vtools .trow');
        return {line2:v.top>b.bottom-2&&Math.abs(it.top-v.top)<8,line1:Math.abs(m.top-b.top)<4&&Math.abs(t.top-b.top)<8&&t.width>150,
          home:getComputedStyle(document.querySelector('#tkHomeB')).display,dots:document.querySelector('#tkBack .tkdots').offsetWidth>0,
          seg:seg.width>330&&seg.bottom<=draw.top+2,big:draw.height>=48&&Math.abs(more.top-draw.top)<4,inMore,noScroll:row.scrollWidth<=row.clientWidth+1}})()`);
    });
    const pm = await openEst(B, 390, async pg => {
      await pg.eval('tkEstSet(false)'); await pg.sleep(500); const r = {};
      await pg.eval("document.querySelector('#tkMore').click()"); await pg.sleep(150);
      r.open = await pg.eval("(()=>{const p=document.querySelector('#tkMoreP');return !p.hidden&&!!p.querySelector('#tkFit')&&!!p.querySelector('#tkCopy')&&!!p.querySelector('#tkWm')&&p.getBoundingClientRect().height>40})()");
      await pg.eval("document.querySelector('#tkFit').click()"); await pg.sleep(150);
      r.closedAfterPick = await pg.eval("document.querySelector('#tkMoreP').hidden");
      await pg.eval("document.querySelector('#tkMore').click()"); await pg.sleep(100);
      await pg.eval("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await pg.sleep(100);
      r.closedEsc = await pg.eval("document.querySelector('#tkMoreP').hidden");
      r.noRibbon = await pg.eval("getComputedStyle(document.querySelector('#tkRb')).display==='none'");
      return r;
    });
    assert.deepStrictEqual(pm, { open: true, closedAfterPick: true, closedEsc: true, noRibbon: true }, JSON.stringify(pm));
    ok('phone: no ribbon; More opens with Line width, Copy to sheet and Fit; closes after a pick and on Esc');
    assert.deepStrictEqual(p, { line2: true, line1: true, home: 'none', dots: true, seg: true, big: true, inMore: true, noScroll: true }, JSON.stringify(p));
    ok('phone (the approved mock-up): ‹ List, ‹ sheet ›, ⋯ on top; Plans | Estimate with Items and ⚙ under it; Linear/Segments/Area/Count row; big Take off, Select, Move, Undo, More; the rest in More; no sideways scrolling');

  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

// Daily report needs that day's time card first (Josh, Dec 10). A foreman (field user) can't save the report until his time card
// for that job and day is saved (a draft counts); the box offers "Open time card" and the typed report is still there when he comes back.
// Office users get "Save anyway". "No crew today" (nobody worked) needs no card and shows on the report list and PDF. Made-up data only.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
let n = 0; const ok = s => { n++; console.log('ok - ' + s); };

/* ---- source checks ---- */
{
  const sub = html.slice(html.indexOf('function renderLogForm('), html.indexOf('let pdfP=null;'));
  const gate = sub.indexOf('drTcGate('), up = sub.indexOf("sb.from('logs').upsert(o");
  assert.ok(gate > 0 && gate < up, 'the time card check runs before the report is saved');
  assert.ok(/if\(S\.isAdmin\)\{if\(!await confirmBox\(/.test(sub), 'office: Save anyway');
  assert.ok(/toCard\(d\);return\}/.test(sub), 'field: never saves, offers the time card');
  ok('save path: time card check before the upsert, office override, field blocked');
}

(async () => {
  const B = await launch();
  if (!B) { console.log('ok - skipped (no Chrome)'); return; }
  try {
    const pg = await openApp(B, { width: 390, height: 844, app: html, mock: MOCK, init: BASE_INIT + SEED });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      // the gate itself
      const G = await pg.eval(`(()=>{const d=today(),sun=(()=>{let x=d;for(let i=0;i<7;i++){if(tcDayIdx(tcPeriodOf(x),x)<0)return x;x=isoAddD(x,1)}})();
        return [drTcGate({d,card:null,r:null},false),drTcGate({d,card:null,r:null},true),drTcGate({d,card:undefined},false),drTcGate({d:sun,card:null,r:null},false),
          drTcGate({d,card:{},r:{filled:true,hours:0}},false),drTcGate({d,card:{},r:{filled:true,hours:8}},false),drTcGate({d,card:{},r:{filled:false,hours:0}},false),drTcGate(null,false)]})()`);
      assert.deepStrictEqual(G, ['nocard', 'ok', 'unknown', 'ok', 'nohours', 'ok', 'nocard', 'unknown']);
      ok('gate: no card / day not filled blocks, no hours on this job blocks, No crew today and Sundays pass, can\'t check (offline) lets it save');

      // a field user (foreman): no time card for today on this job
      await pg.eval("S.isAdmin=false;S.tab='log';openJob('" + J0 + "')");
      await pg.wait("S.view==='job'&&S.role==='editor'&&!!document.querySelector('#logForm form')", 10000);
      await pg.eval("window._tcNone=true;window._tcReal=tcCardFor;tcCardFor=async(o,d)=>window._tcNone?null:window._tcReal(o,d)");
      await pg.eval("(()=>{const f=document.querySelector('#logForm form');f.date.value=today();f.date.onchange();f.work.value='Hung lids 201-204';f.who.value='Test Foreman';f.dispatchEvent(new Event('input'))})()");
      await pg.wait("/Fill out/.test(document.querySelector('#logForm [data-tch]').textContent)", 5000);
      const before = await pg.eval("S.logs.filter(l=>l.date===today()&&l.user_id===S.me.id).length");
      await pg.eval("document.querySelector('#logForm button[type=submit]').click()");
      await pg.wait("!!document.querySelector('.mwrap [data-ok]')", 5000);
      const msg = await pg.eval("document.querySelector('.mwrap').textContent");
      assert.ok(/Fill out today’s time card first/.test(msg) && /Open time card/.test(msg) && /No crew today/.test(msg) && !/Save anyway/.test(msg), msg);
      await pg.eval("document.querySelector('.mwrap [data-x]').click()"); await pg.sleep(400);
      assert.strictEqual(await pg.eval("S.logs.filter(l=>l.date===today()&&l.user_id===S.me.id).length"), before, 'not saved');
      ok('foreman, no time card: Save shows "Fill out today\'s time card first" + Open time card, report not saved');

      // Open time card from the box: the typed report comes back after the time card
      await pg.eval("document.querySelector('#logForm button[type=submit]').click()");
      await pg.wait("!!document.querySelector('.mwrap [data-ok]')", 5000);
      await pg.eval("document.querySelector('.mwrap [data-ok]').click()");
      await pg.wait("S.view==='tc'&&TC.backJob", 10000);
      await pg.eval("closeTimecards()");
      await pg.wait("S.view==='job'&&!!document.querySelector('#logForm form')", 10000);
      assert.strictEqual(await pg.eval("document.querySelector('#logForm form').work.value"), 'Hung lids 201-204', 'typed report kept');
      ok('Open time card, then back: what he typed is still on the report');

      // a saved draft card with hours on this job today: Save goes through
      await pg.eval("window._tcNone=false;window._tcCard={owner:S.me.id,period_start:tcPeriodOf(today()),foreman:'Test Foreman',status:'draft',workers:[{name:'Test Foreman',days:{[tcDayIdx(tcPeriodOf(today()),today())]:[{kind:'job',job:'330',name:'U OF U',code:'122',hrs:'8'}]}}]};tcCardFor=async()=>window._tcCard");
      const isSun = await pg.eval("tcDayIdx(tcPeriodOf(today()),today())<0");
      await pg.eval("document.querySelector('#logForm form').date.onchange()");
      await pg.wait("/From time cards: 8/.test(document.querySelector('#logForm [data-tch]').textContent)||" + isSun, 5000);
      await pg.eval("(()=>{const f=document.querySelector('#logForm form');f.work.value='Hung lids 201-204';f.who.value='Test Foreman'})()");
      await pg.eval("confirmBox=async()=>true"); // the "No signature" question
      await pg.eval("document.querySelector('#logForm button[type=submit]').click()");
      await pg.wait("S.logs.some(l=>l.date===today()&&l.user_id===S.me.id&&l.work==='Hung lids 201-204')", 10000);
      ok('foreman with a saved draft time card (8 hrs on this job): report saves');

      // No crew today: no card needed, saved as workforce {none:true}, crew 0, list says so
      await pg.eval("tcCardFor=async()=>null");
      await pg.eval("(()=>{const f=document.querySelector('#logForm form');f.date.value=isoAddD(today(),-1);if(tcDayIdx(tcPeriodOf(f.date.value),f.date.value)<0)f.date.value=isoAddD(today(),-2);f.date.onchange();f.work.value='Inspection only';f.who.value='Test Foreman';const c=f.querySelector('[name=nocrew]');c.checked=true;c.onchange()})()");
      const dis = await pg.eval("[...document.querySelectorAll('#logForm [data-wf]')].every(i=>i.disabled&&!i.value)");
      assert.ok(dis, 'workforce boxes cleared and off');
      await pg.wait("/No crew today/.test(document.querySelector('#logForm [data-tch]').textContent)", 5000);
      await pg.eval("document.querySelector('#logForm button[type=submit]').click()");
      await pg.wait("S.logs.some(l=>l.work==='Inspection only')", 10000);
      const L = await pg.eval("S.logs.find(l=>l.work==='Inspection only')");
      assert.deepStrictEqual(L.workforce, { none: true }); assert.strictEqual(L.crew, 0);
      await pg.wait("/No crew today/.test(document.querySelector('#logList').textContent)", 5000);
      // re-open that day: the box is checked again
      await pg.eval("document.querySelector('#logForm form').date.onchange()");
      assert.ok(await pg.eval("document.querySelector('#logForm [name=nocrew]').checked"), 'checked again for that day');
      ok('No crew today: saves with no time card, workforce boxes off, saved as {none:true} / 0 crew, report list says "No crew today"');

      // office: same missing card asks "Save anyway" and saves
      await pg.eval("S.isAdmin=true;S.tab='log';openJob('" + J0 + "')");
      await pg.wait("S.view==='job'&&S.role==='admin'&&!!document.querySelector('#logForm form')", 10000);
      let asked = '';
      await pg.eval("window._asked='';confirmBox=async m=>{window._asked+=m+'|';return true}");
      await pg.eval("(()=>{const f=document.querySelector('#logForm form');f.date.value=isoAddD(today(),-3);f.date.onchange();f.work.value='Office fix';f.who.value='Office'})()");
      await pg.sleep(300);
      await pg.eval("document.querySelector('#logForm button[type=submit]').click()");
      await pg.wait("S.logs.some(l=>l.work==='Office fix')", 10000);
      asked = await pg.eval('window._asked');
      assert.ok(/Save the report anyway \(office\)/.test(asked) || /Sundays/.test(await pg.eval("document.querySelector('#logForm [data-tch]').textContent")), asked);
      ok('office: missing time card asks "Save anyway" and saves');
      assert.deepStrictEqual(pg.errors, [], 'no page errors');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

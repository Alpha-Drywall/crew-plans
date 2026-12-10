// Tests for retiring the long ☰ Takeoff menu page (Ken, Dec 5, fix list #13, picked mock-up C): on a computer the ribbon's File group has
// Send to bid sheet, Markup PDF and Versions & job file, Sheets has Manage sheets (the Plans page), Quantities has Bid rows (.xlsx), and there is
// no ☰ button (File moved to the far left like PlanSwift's Job group, with Open job / Save job); on a phone ☰ opens a short File list (no items / sheets lists: those are in the Items panel). SHOTS=<dir> saves screenshots.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222', SHOTS = process.env.SHOTS;
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
async function open(B, w) {
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
  await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
  await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
  await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
  await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000);
  await pg.sleep(800); await pg.eval(CLEAN); return pg;
}
const vis = sel => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});return !!(e&&e.getBoundingClientRect().width>0)})()`;
(async () => {
  const B = await launch();
  try {
    let pg = await open(B, 1440);
    try {
      const d = await pg.eval(`(()=>{const g=[...document.querySelectorAll('#tkRb .rbG')],f=g.find(x=>x.querySelector('.rbGn').textContent==='File'),sh=g.find(x=>x.querySelector('.rbGn').textContent==='Sheets');
        return {first:g[0]===f,file:[...f.querySelectorAll('[data-rb]')].map(b=>b.dataset.rb),mng:!!sh.querySelector('[data-rb=mng]'),est:!!document.querySelector('#tkRb [data-rb=est]')}})()`);
      assert.deepStrictEqual(d, { first: true, file: ['open', 'save', 'bsh', 'ver', 'send', 'pdf'], mng: true, est: false }, 'ribbon: File group first (like PlanSwift Job) with Open job, Save job, Bid sheet, Versions, Send, PDF; Manage sheets in Sheets; no second Quantities');
      assert.ok(!(await pg.eval(vis('#tkBack'))), 'no ☰ Takeoff menu button on a computer');
      if (SHOTS) await pg.shotV(path.join(SHOTS, 'file-computer.png'));
      await pg.eval("document.querySelector('#tkRb [data-rb=ver]').click()"); await pg.wait("!!document.querySelector('.mwrap')", 5000);
      await pg.eval("document.querySelectorAll('.mwrap').forEach(m=>m.close?m.close():m.remove())");
      await pg.eval("window.__pick=null;HTMLInputElement.prototype.click=function(){if(this.type==='file')window.__pick=this.accept}");await pg.eval("document.querySelector('#tkRb [data-rb=open]').click()");
      assert.strictEqual(await pg.eval('window.__pick'), '.json,application/json,.SwiftJob,.swiftjob,.zip', 'Open job picks a .json job file or a PlanSwift job');
      ok('computer: File group starts the ribbon (Open job, Save job, Versions, Send to bid sheet, Markup PDF), Versions opens, Open job picks a job file, no ☰ button');
      await pg.eval("tkEstSet(true)"); await pg.wait("!!document.querySelector('#tkEst [data-eb=rows]')");
      ok('computer: Quantities has Bid rows (.xlsx) next to Export To Excel');
      await pg.eval("tkEstSet(false)"); await pg.sleep(200);
      await pg.eval("document.querySelector('#tkRb [data-rb=mng]').click()"); await pg.wait("!document.querySelector('#tkv')&&S.tab==='plans'", 5000);
      ok('computer: Manage sheets leaves the takeoff for the Plans page');
    } finally { await pg.close(); }
    pg = await open(B, 390);
    try {
      assert.ok(await pg.eval(vis('#tkBack')), 'phone keeps the ☰ / ⋯ button');
      await pg.eval("document.querySelector('#tkBack').click()"); await pg.wait("!!document.querySelector('#tkMenu .tkml')");
      const m = await pg.eval("({ids:[...document.querySelectorAll('#tkMenu .tkml')].map(b=>b.id),lists:!!document.querySelector('#tkMenu [data-tki],#tkMenu [data-tks]'),foot:['tkRen','tkExit','tkHome'].every(i=>!!document.querySelector('#tkMenu #'+i))})");
      assert.deepStrictEqual(m, { ids: ['tkSend', 'tkBsh', 'tkFold', 'tkPdf', 'tkVer', 'tkXls', 'tkPlans'], lists: false, foot: true }, 'phone menu: a short File list, no item / sheet lists');
      if (SHOTS) { await pg.sleep(700); await pg.shotV(path.join(SHOTS, 'file-phone.png')); }
      await pg.eval("document.querySelector('#tkMenu #tkVer').click()"); await pg.wait("!document.querySelector('#tkMenu')&&!!document.querySelector('.mwrap')", 5000);
      ok('phone: ☰ opens a short File list (Send, Markup PDF, Versions, Bid rows, Manage sheets + Rename / Back / Home); a pick closes it and runs');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

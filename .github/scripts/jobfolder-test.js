// Tests for "📁 Job folder" (Ken, Dec 10): office only, opens the job's SharePoint folder in a new tab (the folder Open bid sheet uses).
//  1 takeoff: Bid sheet ▾ menu has Open job folder; phone ☰ menu has Job folder
//  2 Estimating bid box: 📁 Job folder button; Operations job ⋯ menu: 📁 Job folder
//  3 folder link comes with the sheet or with the no_sheet error; no link = the blank tab closes and a message shows
const fs = require('fs');
const path = require('path');
const assert = require('assert');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
(async () => {
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const html = fs.readFileSync('index.html', 'utf8');
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const BID = '22222222-2222-4222-8222-222222222222', FU = 'https://t.sharepoint.com/sites/a/Shared%20Documents/BID%20TRANSFER/POSTINOS';
  const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
  const STUB = `(mode)=>{window.__fn=[];window.__tabs=[];
    window.open=(u,t,f)=>{const w={closed:false,opener:1,document:{title:'',body:{innerHTML:''}},location:{replace:x=>{w.url=x}},close(){w.closed=true}};w.u0=u;w.url=u||'';window.__tabs.push(w);return w};
    sb.functions.invoke=async(n,o)=>{window.__fn.push(n+':'+o.body.action);
      if(mode==='ok')return {data:{file:'POSTINOS BID SHEET.xlsx',url:'https://sp/doc',folder:'X',folder_url:'${FU}'},error:null};
      if(mode==='none')return {data:null,error:{message:'x',context:{json:async()=>({error:'No BID SHEET .xlsx in X.',code:'no_sheet',folder_url:'${FU}'})}}};
      if(mode==='nofolder')return {data:null,error:{message:'x',context:{json:async()=>({error:'No folder for this job.',code:'folder_not_found'})}}};
      return {data:{},error:null}}}`;
  const got = "({fn:__fn,n:__tabs.length,url:__tabs[0]&&__tabs[0].url,op:__tabs[0]&&__tabs[0].opener,closed:__tabs[0]&&__tabs[0].closed})";
  async function open(B, w) {
    const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000);
    await pg.sleep(600); await pg.eval(CLEAN); return pg;
  }
  const B = await launch();
  try {
    let pg = await open(B, 1440);
    try {
      await pg.eval("document.querySelector('#tkRb [data-bsdd]').click()"); await pg.wait("!!document.querySelector('#bsMenu [data-fold]')", 3000);
      await pg.eval('(' + STUB + ")('ok')"); await pg.eval("document.querySelector('#bsMenu [data-fold]').click()"); await pg.wait("window.__tabs[0]&&window.__tabs[0].url", 5000);
      assert.deepStrictEqual(await pg.eval(got), { fn: ['crew-sync:bid_sheet'], n: 1, url: FU, op: null, closed: false });
      assert.strictEqual(await pg.eval("!!document.querySelector('#bsMenu')"), false);
      ok('1 takeoff: Bid sheet ▾ › Open job folder opens the folder in a new tab (no opener)');
      await pg.eval('(' + STUB + ")('none')"); await pg.eval("jobFolderOpen(S.job)"); await pg.wait("window.__tabs[0]&&window.__tabs[0].url", 5000);
      assert.strictEqual(await pg.eval('__tabs[0].url'), FU); ok('3 a folder with no bid sheet still opens');
      await pg.eval('(' + STUB + ")('nofolder')"); await pg.eval("jobFolderOpen(S.job)"); await pg.wait("window.__tabs[0]&&window.__tabs[0].closed", 5000);
      ok('3 no folder found: the blank tab closes (and the message shows)');
      await pg.eval("S.asUser={id:'x',name:'Crew'}"); await pg.eval('(' + STUB + ")('ok')"); await pg.eval("jobFolderOpen(S.job)"); await pg.sleep(300);
      assert.deepStrictEqual(await pg.eval("({fn:__fn,n:__tabs.length})"), { fn: [], n: 0 }); await pg.eval("S.asUser=null");
      ok('office only: viewing as a crew member does nothing');
    } finally { await pg.close(); }
    pg = await open(B, 1440);
    try {
      await pg.eval("tkClose&&tkClose(true)").catch(() => {}); await pg.eval(CLEAN);
      await pg.eval("lsSet('crewplans.bidView','all');lsSet('crewplans.bidPane','list');lsSet('crewplans.bidFilt','all');homeGo('bids')"); await pg.wait("!!document.querySelector('.bidc[data-bid=\"" + BID + "\"]')", 8000);
      await pg.eval("document.querySelector('.bidc[data-bid=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('.mwrap .bp [data-jfold]')", 5000);
      await pg.eval('(' + STUB + ")('ok')"); await pg.eval("document.querySelector('.mwrap .bp [data-jfold]').click()"); await pg.wait("window.__tabs[0]&&window.__tabs[0].url", 5000);
      assert.strictEqual(await pg.eval('__tabs[0].url'), FU); ok('2 Estimating bid box: 📁 Job folder opens the folder');
      await pg.eval(CLEAN); await pg.eval("openJob('" + BID + "')"); await pg.wait("S.view==='job'&&!!document.querySelector('#jmenu')", 8000); await pg.eval(CLEAN);
      await pg.eval("document.querySelector('#jmenu').click()"); await pg.wait("!!document.querySelector('.mwrap [data-a=fold]')", 5000);
      await pg.eval('(' + STUB + ")('ok')"); await pg.eval("document.querySelector('.mwrap [data-a=fold]').click()"); await pg.wait("window.__tabs[0]&&window.__tabs[0].url", 5000);
      assert.deepStrictEqual(await pg.eval("({u:__tabs[0].url,menu:!!document.querySelector('.mwrap [data-a=fold]')})"), { u: FU, menu: false });
      ok('2 job ⋯ menu: 📁 Job folder closes the menu and opens the folder');
    } finally { await pg.close(); }
    pg = await open(B, 390);
    try {
      await pg.eval("document.querySelector('#tkBack').click()"); await pg.wait("!!document.querySelector('#tkMenu #tkFold')");
      await pg.eval('(' + STUB + ")('ok')"); await pg.eval("document.querySelector('#tkMenu #tkFold').click()"); await pg.wait("window.__tabs[0]&&window.__tabs[0].url", 5000);
      assert.strictEqual(await pg.eval('__tabs[0].url'), FU); ok('1 phone: ☰ menu Job folder opens the folder');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

// Tests for "Open bid sheet" in takeoff (Ken, Dec 9): File group / ☰ menu button opens the bid's BID SHEET in Excel Online in a new tab.
//  1 crew-sync/bidsheet.js finds the newest BID SHEET in the job folder (skips templates / ORIGINAL BID, looks in a BID folder next), no sheet = no_sheet + folder link
//  2 index.ts wires action bid_sheet (office only like the other actions, read only, bid name used when no folder is set)
//  3 app: ribbon File button and phone menu item; click opens a tab right away (pop-up blockers) and points it at the sheet; no sheet = a box with the folder link;
//    an old server (no bid_sheet) falls back to the link saved by the last Send to bid sheet
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const BS = require('../../supabase/functions/crew-sync/bidsheet.js');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

/* ---- 1 bidsheet.js with a fake Graph ---- */
function fakeGraph(tree) {
  return { drive: async () => 'D', req: async (m, url) => { const id = url.match(/items\/([^/]+)\/children/)[1]; return { value: tree[id] || [] }; } };
}
const fail = (code, msg, st) => Object.assign(new Error(msg), { code, status: st });
const F = (name, t, extra) => Object.assign({ id: name, name, file: {}, webUrl: 'https://sp/' + encodeURIComponent(name), lastModifiedDateTime: t }, extra || {});
const D = (name) => ({ id: name, name, folder: {} });
(async () => {
  const folder = { id: 'root', path: 'ESTIMATING-SUBMITTAL INFO/BID TRANSFER/POSTINO\'S', webUrl: 'https://sp/folder' };
  let r = await BS.find(fakeGraph({ root: [F('POSTINOS BID SHEET.xlsx', '2026-11-01'), F('POSTINOS BID SHEET rev2.xlsm', '2026-12-01'), F('BID SHEET TEMPLATE.xlsx', '2026-12-05'), F('ORIGINAL BID SHEET.xlsx', '2026-12-06'), F('Quote.pdf', '2026-12-07'), D('Plans')] }), folder, fail);
  assert.strictEqual(r.file, 'POSTINOS BID SHEET rev2.xlsm'); assert.strictEqual(r.url, 'https://sp/POSTINOS%20BID%20SHEET%20rev2.xlsm'); assert.strictEqual(r.folder_url, 'https://sp/folder');
  ok('1 newest BID SHEET in the folder; templates, ORIGINAL BID copies and other files skipped');
  r = await BS.find(fakeGraph({ root: [F('Plans.pdf', '2026-11-01'), D('Plans'), D('BID DOCS')], 'BID DOCS': [F('Job Bid Sheet.xlsx', '2026-11-02')], Plans: [F('X BID SHEET.xlsx', '2026-12-01')] }), folder, fail);
  assert.strictEqual(r.file, 'Job Bid Sheet.xlsx'); assert.strictEqual(r.sub, 'BID DOCS');
  ok('1 no sheet at the top: looks in a folder with BID in its name (not Plans)');
  await assert.rejects(BS.find(fakeGraph({ root: [F('Plans.pdf', '2026-11-01')] }), folder, fail), (e) => e.code === 'no_sheet' && e.folder_url === 'https://sp/folder' && /No BID SHEET/.test(e.message));
  ok('1 no sheet: error no_sheet with the folder link');
  r = await BS.find(fakeGraph({ root: [F('ROB NEW BID SHEET 2026.xlsx', '2026-12-02T23:00'), F('BANK OF AMERICA-RIVERDALE,UT BID SHEET.xlsx', '2026-12-02T14:00')] }), { id: 'root', path: 'ESTIMATING-SUBMITTAL INFO/BID TRANSFER/Bank of America Riverdale, UT', webUrl: 'x' }, fail);
  assert.strictEqual(r.file, 'BANK OF AMERICA-RIVERDALE,UT BID SHEET.xlsx');
  r = await BS.find(fakeGraph({ root: [D('BID DOCS')], 'BID DOCS': [F('NORDIC VALLEY WWTP BID SHEET.xlsx', '2026-10-29'), F('OLD BID SHEET.xlsx', '2026-11-01')] }), { id: 'root', path: '331-NORDIC VALLEY WWTP', webUrl: 'x' }, fail);
  assert.strictEqual(r.file, 'NORDIC VALLEY WWTP BID SHEET.xlsx');
  ok('1 real folders (Bank of America Riverdale, 331-NORDIC VALLEY WWTP/BID DOCS): the sheet named after the job wins over a newer copy');

  /* ---- 2 index.ts wiring ---- */
  const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
  assert.ok(ts.includes("import './bidsheet.js';") && ts.includes('const BidSheet = (globalThis as any).BidSheet;'));
  const blk = ts.slice(ts.indexOf("if (action === 'bid_sheet')"), ts.indexOf("if (action === 'takeoff_file_save'"));
  assert.ok(blk.length > 100 && /resolvePlanFolder\(g, job\)/.test(blk) && /BidSheet\.find\(/.test(blk) && /job\.stage === 'bid'/.test(blk) && /folder_url/.test(blk) && /bid_folder: null/.test(blk));
  assert.ok(!/PATCH|POST|PUT|createSession/.test(blk + fs.readFileSync('supabase/functions/crew-sync/bidsheet.js', 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, '')), 'read only');
  const gate = ts.indexOf("if (action === 'reports' || action === 'timecards' || action === 'receipts')");
  assert.ok(gate > 0 && ts.indexOf("u.rpc('is_admin')") > gate, 'bid_sheet goes through the office (is_admin) check');
  ok('2 index.ts: bid_sheet action, office only, read only, bid name used when no folder is set');

  /* ---- 3 app ---- */
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const html = fs.readFileSync('index.html', 'utf8');
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const BID = '22222222-2222-4222-8222-222222222222';
  const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
  const STUB = `(mode)=>{window.__fn=[];window.__tabs=[];
    window.open=(u,t,f)=>{const w={closed:false,opener:1,document:{title:'',body:{innerHTML:''}},location:{replace:x=>{w.url=x}},close(){w.closed=true}};w.u0=u;w.f=f||'';window.__tabs.push(w);return w};
    sb.functions.invoke=async(n,o)=>{window.__fn.push(n+':'+o.body.action);
      if(mode==='ok')return {data:{file:'POSTINOS BID SHEET.xlsx',url:'https://sp/bs.xlsx',folder:'X',folder_url:'https://sp/folder'},error:null};
      if(mode==='none')return {data:null,error:{message:'Edge Function returned a non-2xx status code',context:{json:async()=>({error:'No BID SHEET .xlsx in X.',code:'no_sheet',folder_url:'https://sp/folder'})}}};
      return {data:{},error:null}}}`;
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
      const vis = await pg.eval("(()=>{const b=document.querySelector('#tkRb [data-rb=bsh]');const r=b&&b.getBoundingClientRect();return !!(r&&r.width>0)&&b.closest('.rbG').querySelector('.rbGn').textContent})()");
      assert.strictEqual(vis, 'File', 'Bid sheet button shows in the File group');
      if (process.env.SHOTS) await pg.shotV(path.join(process.env.SHOTS, 'ribbon-1440.png'));
      await pg.eval('(' + STUB + ")('ok')"); await pg.eval("document.querySelector('#tkRb [data-rb=bsh]').click()"); await pg.wait("window.__tabs[0]&&window.__tabs[0].url", 5000);
      const t = await pg.eval("({fn:window.__fn,n:__tabs.length,u0:__tabs[0].u0,url:__tabs[0].url,op:__tabs[0].opener,closed:__tabs[0].closed})");
      assert.deepStrictEqual(t, { fn: ['crew-sync:bid_sheet'], n: 1, u0: '', url: 'https://sp/bs.xlsx', op: null, closed: false });
      ok('3 computer: File > Bid sheet opens a blank tab on the click, then the BID SHEET link (no opener)');
      await pg.eval('(' + STUB + ")('none')"); await pg.eval("document.querySelector('#tkRb [data-rb=bsh]').click()"); await pg.wait("!!document.querySelector('.mwrap h2')", 5000);
      const m = await pg.eval("({h:document.querySelector('.mwrap h2').textContent,a:(document.querySelector('.mwrap a.btn')||{}).href,closed:__tabs[0].closed})");
      assert.deepStrictEqual(m, { h: 'No bid sheet found', a: 'https://sp/folder', closed: true });
      await pg.eval(CLEAN);
      ok('3 no sheet in the folder: the blank tab closes, a box says so with an Open the job folder link');
      await pg.eval('(' + STUB + ")('old')"); await pg.eval("TK.data.sent={at:new Date().toISOString(),file:'A.xlsx',url:'https://sp/last.xlsx',rows:{}}");
      await pg.eval("document.querySelector('#tkRb [data-rb=bsh]').click()"); await pg.wait("window.__tabs[0]&&window.__tabs[0].url", 5000);
      assert.strictEqual(await pg.eval('__tabs[0].url'), 'https://sp/last.xlsx');
      await pg.eval("TK.data.sent={}"); await pg.eval('(' + STUB + ")('old')"); await pg.eval("document.querySelector('#tkRb [data-rb=bsh]').click()"); await pg.wait("window.__tabs[0]&&window.__tabs[0].closed", 5000);
      ok('3 server not updated yet: uses the link from the last Send to bid sheet, else closes the tab and says so');
      assert.ok(/url:data\.url\|\|''/.test(html.slice(html.indexOf('async function tkSendBid('))), 'Send to bid sheet keeps the sheet link');
      ok('3 Send to bid sheet saves the sheet link with the takeoff');
    } finally { await pg.close(); }
    pg = await open(B, 390);
    try {
      await pg.eval("document.querySelector('#tkBack').click()"); await pg.wait("!!document.querySelector('#tkMenu #tkBsh')");
      await pg.eval('(' + STUB + ")('ok')"); await pg.eval("document.querySelector('#tkMenu #tkBsh').click()"); await pg.wait("window.__tabs[0]&&window.__tabs[0].url", 5000);
      assert.strictEqual(await pg.eval('__tabs[0].url'), 'https://sp/bs.xlsx');
      ok('3 phone: ☰ menu has Open bid sheet and it opens the sheet');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

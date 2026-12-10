// Tests for "Open in Excel" on Open bid sheet (Ken, Dec 10): the bid sheet opens in the browser (default) or in the Excel app on this computer.
//  0 Dec 10 (Josh): with no pick yet, computers open the Excel app; phones the browser
//  1 the ▾ next to Open bid sheet (takeoff File group, bid box) picks browser / Excel app; the pick is remembered and the button uses it after that
//  2 Excel app: ms-excel:ofe|u|<folder link>/<sub folder>/<file>, no blank tab; if the click no longer counts, a box with an Open in Excel button
//  3 no folder link from the server: opens in the browser instead; phones: no ▾ and always the browser
const fs = require('fs');
const path = require('path');
const assert = require('assert');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
(async () => {
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const html = fs.readFileSync('index.html', 'utf8');
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const BID = '22222222-2222-4222-8222-222222222222';
  const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
  const STUB = `(mode,act)=>{window.__fn=[];window.__tabs=[];window.__bsXl=null;
    Object.defineProperty(navigator,'userActivation',{configurable:true,value:{isActive:act}});
    window.open=(u,t,f)=>{const w={closed:false,opener:1,document:{title:'',body:{innerHTML:''}},location:{replace:x=>{w.url=x}},close(){w.closed=true}};w.u0=u;w.url=u||w.url;w.f=f||'';window.__tabs.push(w);return w};
    sb.functions.invoke=async(n,o)=>{window.__fn.push(n+':'+o.body.action);
      if(mode==='ok')return {data:{file:'SHANE CO - MIDVALE BID SHEET.xlsx',url:'https://sp/_layouts/15/Doc.aspx?x=1',folder:'X',sub:'BID DOCS',folder_url:'https://t.sharepoint.com/sites/a/Shared%20Documents/BID%20TRANSFER/SHANE%20CO%20-%20MIDVALE/'},error:null};
      if(mode==='nofolder')return {data:{file:'A BID SHEET.xlsx',url:'https://sp/doc'},error:null};
      return {data:{},error:null}}}`;
  const XL = 'https://t.sharepoint.com/sites/a/Shared%20Documents/BID%20TRANSFER/SHANE%20CO%20-%20MIDVALE/BID%20DOCS/SHANE%20CO%20-%20MIDVALE%20BID%20SHEET.xlsx';
  async function open(B, w) {
    const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bsHow',null);lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000);
    await pg.sleep(600); await pg.eval(CLEAN); return pg;
  }
  const B = await launch();
  try {
    let pg = await open(B, 1440);
    try {
      assert.ok(await pg.eval("(()=>{const d=document.querySelector('#tkRb [data-bsdd]');return !!d&&d.previousElementSibling.matches('[data-rb=bsh]')&&d.getBoundingClientRect().width>0})()"), '▾ sits right after Bid sheet');
      await pg.eval('(' + STUB + ")('ok',true)"); await pg.eval("document.querySelector('#tkRb [data-rb=bsh]').click()"); await pg.wait("!!window.__bsXl", 5000);
      assert.strictEqual(await pg.eval('__tabs.length'), 0); ok('1 default on a computer (no pick yet) is the Excel app, no blank tab (Josh, Dec 10)');
      await pg.eval("document.querySelector('#tkRb [data-bsdd]').click()"); await pg.wait("!!document.querySelector('#bsMenu [data-h=xl]')", 3000);
      assert.strictEqual(await pg.eval("document.querySelector('#bsMenu .on').dataset.h"), 'xl');
      if (process.env.SHOTS) await pg.shotV(path.join(process.env.SHOTS, 'bsxl-menu-1440.png'));
      await pg.eval('(' + STUB + ")('ok',true)"); await pg.eval("document.querySelector('#bsMenu [data-h=xl]').click()"); await pg.wait("!!window.__bsXl", 5000);
      assert.deepStrictEqual(await pg.eval("({u:__bsXl,tabs:__tabs.length,pref:lsGet('crewplans.bsHow'),menu:!!document.querySelector('#bsMenu'),tip:document.querySelector('#tkRb [data-rb=bsh]').title})"),
        { u: XL, tabs: 0, pref: 'xl', menu: false, tip: "Open this bid's BID SHEET in the Excel app (▾ to change)" });
      ok('2 ▾ › Open in Excel app: ms-excel link to the file in its folder (sub folder too), no blank tab, remembered');
      await pg.eval('(' + STUB + ")('ok',true)"); await pg.eval("document.querySelector('#tkRb [data-rb=bsh]').click()"); await pg.wait("!!window.__bsXl", 5000);
      assert.strictEqual(await pg.eval('__tabs.length'), 0); ok('1 after the pick, Bid sheet opens in Excel');
      await pg.eval('(' + STUB + ")('ok',false)"); await pg.eval("document.querySelector('#tkRb [data-rb=bsh]').click()"); await pg.wait("!!document.querySelector('.mwrap [data-xl]')", 5000);
      assert.strictEqual(await pg.eval('__bsXl'), null); await pg.eval("document.querySelector('.mwrap [data-xl]').click()");
      assert.deepStrictEqual(await pg.eval("({u:__bsXl,box:!!document.querySelector('.mwrap [data-xl]')})"), { u: XL, box: false });
      ok('2 click no longer counts (slow server): a box with an Open in Excel button opens it');
      await pg.eval('(' + STUB + ")('nofolder',true)"); await pg.eval("document.querySelector('#tkRb [data-rb=bsh]').click()"); await pg.wait("window.__tabs[0]", 5000);
      assert.deepStrictEqual(await pg.eval("({u:__tabs[0].url,xl:__bsXl})"), { u: 'https://sp/doc', xl: null });
      ok('3 no folder link: opens in the browser instead');
      await pg.eval("document.querySelector('#tkRb [data-bsdd]').click()"); await pg.wait("!!document.querySelector('#bsMenu [data-h=web]')", 3000);
      await pg.eval('(' + STUB + ")('ok',true)"); await pg.eval("document.querySelector('#bsMenu [data-h=web]').click()"); await pg.wait("window.__tabs[0]&&window.__tabs[0].url", 5000);
      assert.deepStrictEqual(await pg.eval("({pref:lsGet('crewplans.bsHow'),xl:__bsXl,u:__tabs[0].url})"), { pref: 'web', xl: null, u: 'https://sp/_layouts/15/Doc.aspx?x=1' });
      ok('1 ▾ › Open in browser switches back');
    } finally { await pg.close(); }
    pg = await open(B, 1440);
    try {
      await pg.eval("tkClose&&tkClose(true)").catch(() => {}); await pg.eval(CLEAN);
      await pg.eval("lsSet('crewplans.bidView','all');lsSet('crewplans.bidPane','list');lsSet('crewplans.bidFilt','all');homeGo('bids')"); await pg.wait("!!document.querySelector('.bidc[data-bid=\"" + BID + "\"]')", 8000);
      await pg.eval("document.querySelector('.bidc[data-bid=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('.mwrap .bp [data-bsdd]')", 5000);
      assert.ok(await pg.eval("document.querySelector('.mwrap .bp [data-bsheet]').nextElementSibling.matches('[data-bsdd]')"));
      await pg.eval("document.querySelector('.mwrap .bp [data-bsdd]').click()"); await pg.wait("!!document.querySelector('#bsMenu [data-h=xl]')", 3000);
      if (process.env.SHOTS) await pg.shotV(path.join(process.env.SHOTS, 'bsxl-bidbox-1440.png'));
      await pg.eval('(' + STUB + ")('ok',true)"); await pg.eval("document.querySelector('#bsMenu [data-h=xl]').click()"); await pg.wait("!!window.__bsXl", 5000);
      assert.deepStrictEqual(await pg.eval("({u:__bsXl,box:!!document.querySelector('.mwrap .bp')})"), { u: XL, box: true });
      ok('1 Estimating bid box: ▾ next to Open bid sheet, Excel app works there too');
    } finally { await pg.close(); }
    pg = await open(B, 390);
    try {
      await pg.eval("lsSet('crewplans.bsHow','xl')");
      await pg.eval("document.querySelector('#tkBack').click()"); await pg.wait("!!document.querySelector('#tkMenu #tkBsh')");
      await pg.eval("Object.defineProperty(navigator,'userAgent',{configurable:true,value:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'})");
      await pg.eval('(' + STUB + ")('ok',true)"); await pg.eval("document.querySelector('#tkMenu #tkBsh').click()"); await pg.wait("window.__tabs[0]&&window.__tabs[0].url", 5000);
      assert.deepStrictEqual(await pg.eval("({u:__tabs[0].url,xl:__bsXl,how:bsHow(),dd:!!document.querySelector('#tkMenu [data-bsdd],#tkMenu #tkBshDd')})"), { u: 'https://sp/_layouts/15/Doc.aspx?x=1', xl: null, how: 'web', dd: false });
      ok('3 phone: always the browser, even with Excel picked on this device; no ▾ in the ☰ menu');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

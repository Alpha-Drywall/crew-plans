// Takeoff job file in the job's SharePoint folder (Ken, Dec 5: "you know what job it is; if there's a job folder it should go in it, if not the Downloads folder").
//  1 crew-sync tkfiles.js: save puts <job folder>/TAKEOFF FILES/<name>.json (never overwrites: conflictBehavior=rename), refuses non-takeoff text,
//    list = .json files newest first (no folder yet = empty), get reads only a file from that list
//  2 the app: Download job file calls crew-sync takeoff_file_save and says where it went; no folder / not connected / old server = download to this computer;
//    the Versions box lists the folder's job files and Load brings one back (same confirm as a file from the computer)
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const T = require('../../supabase/functions/crew-sync/tkfiles.js');
const html = fs.readFileSync('index.html', 'utf8');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";

(async () => {
  {
    const calls = []; let kids = null;
    const g = { drive: async () => 'D', req: async (m, p, b, h) => { calls.push({ m, p, len: b && b.length, h }); return { name: 'X TAKEOFF.json', webUrl: 'https://sp/x' }; },
      children: async () => { if (!kids) throw new Error('Graph GET x -> 404'); return kids; }, download: async id => new TextEncoder().encode('{"kind":"takeoff","id":"' + id + '"}') };
    const enc = p => p.split('/').map(encodeURIComponent).join('/');
    const fail = (c, m, s) => Object.assign(new Error(m), { code: c, status: s });
    const F = { path: 'ESTIMATING-SUBMITTAL INFO/BID TRANSFER/POSTINO\'S' };
    const r = await T.run(g, enc, fail, F, 'takeoff_file_save', { name: 'POSTINOS TAKEOFF: As bid?', text: '{"kind":"takeoff","data":{}}' });
    assert.strictEqual(calls[0].m, 'PUT');
    assert.ok(calls[0].p.includes(enc(F.path + '/TAKEOFF FILES/POSTINOS TAKEOFF- As bid-.json') + ':/content?@microsoft.graph.conflictBehavior=rename'), calls[0].p);
    assert.strictEqual(calls[0].h['Content-Type'], 'application/json'); assert.deepStrictEqual(r, { name: 'X TAKEOFF.json', web_url: 'https://sp/x', path: F.path + '/TAKEOFF FILES' });
    await assert.rejects(T.run(g, enc, fail, F, 'takeoff_file_save', { name: 'a', text: '{"kind":"other"}' }), e => e.code === 'bad_file');
    await assert.rejects(T.run(g, enc, fail, F, 'takeoff_file_save', { name: 'a', text: 'not json' }), e => e.code === 'bad_file');
    assert.deepStrictEqual((await T.run(g, enc, fail, F, 'takeoff_file_list', {})).files, [], 'no TAKEOFF FILES folder yet = empty list');
    kids = [{ id: 'a', name: 'old.json', file: {}, lastModifiedDateTime: '2026-12-01T00:00:00Z' }, { id: 'b', name: 'new.json', file: {}, lastModifiedDateTime: '2026-12-05T00:00:00Z' }, { id: 'c', name: 'plan.pdf', file: {} }, { id: 'd', name: 'sub.json', folder: {} }];
    assert.deepStrictEqual((await T.run(g, enc, fail, F, 'takeoff_file_list', {})).files.map(x => x.id), ['b', 'a'], '.json files only, newest first');
    assert.strictEqual((await T.run(g, enc, fail, F, 'takeoff_file_get', { item_id: 'b' })).text, '{"kind":"takeoff","id":"b"}');
    await assert.rejects(T.run(g, enc, fail, F, 'takeoff_file_get', { item_id: 'c' }), e => e.code === 'no_file', 'only files from the list');
    assert.ok(/import '\.\/tkfiles\.js';/.test(ts) && /action === 'takeoff_file_save' \|\| action === 'takeoff_file_list' \|\| action === 'takeoff_file_get'/.test(ts) && /TkFiles\.run\(g, encPath/.test(ts), 'crew-sync wires the actions');
    ok('1 crew-sync: save to TAKEOFF FILES (no overwrite, takeoff files only), list newest first, get only listed files');
  }
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); return; }
  const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    await pg.eval(`tkDo({t:'item',v:{id:'a1',code:'A1',unit:'LF',sec:'INTERIOR',color:'#1e88e5'}});tkDo({t:'shape',v:{id:'p1',item:'a1',sheet:TKV.id,k:'line',p:[.1,.1,.5,.1]}});
      window.__dl=[];HTMLAnchorElement.prototype.click=function(){if(this.download)window.__dl.push(this.download)};
      window.__sp={};window.__inv=[];sb.functions.invoke=async(fn,o)=>{const b=o.body;window.__inv.push(b.action);const m=window.__mode;
        if(m==='old')return {data:{},error:null};if(m==='nofolder')return {data:{error:'No job folder',code:'no_folder'},error:null};
        if(b.action==='takeoff_file_save'){window.__sp[b.name]=b.text;return {data:{name:b.name,path:'BID TRANSFER/POSTINO\\'S/TAKEOFF FILES'},error:null}}
        if(b.action==='takeoff_file_list')return {data:{path:'BID TRANSFER/POSTINO\\'S/TAKEOFF FILES',files:Object.keys(window.__sp).map(k=>({id:k,name:k,lastModified:new Date().toISOString()}))},error:null};
        if(b.action==='takeoff_file_get')return {data:{name:b.item_id,text:window.__sp[b.item_id]},error:null};return {data:{},error:null}};` + CLEAN);
    const toast = () => pg.eval("(document.querySelector('.toast')||{}).textContent||''");
    const window_mode = m => pg.eval("window.__mode=" + JSON.stringify(m));
    await window_mode('ok'); await pg.eval('tkJobFileDl(TK.data,"")'); await pg.sleep(200);
    assert.deepStrictEqual(await pg.eval('[window.__inv.slice(-1)[0],Object.keys(window.__sp).length,window.__dl.length]'), ['takeoff_file_save', 1, 0], 'saved in the job folder, no download');
    assert.ok(/saved to the job folder: BID TRANSFER\/POSTINO'S\/TAKEOFF FILES\/POSTINOS TAKEOFF \d{4}-\d\d-\d\d \d{4}\.json/.test(await toast()), await toast());
    await window_mode('nofolder'); await pg.eval('tkJobFileDl(TK.data,"")'); await pg.sleep(200);
    assert.strictEqual(await pg.eval('window.__dl.length'), 1, 'no job folder: downloaded to this computer');
    assert.ok(/No job folder is set.*downloaded to this computer/.test(await toast()), await toast());
    await window_mode('old'); await pg.eval('tkJobFileDl(TK.data,"")'); await pg.sleep(200);
    assert.strictEqual(await pg.eval('window.__dl.length'), 2, 'server not updated yet: downloaded');
    ok('2 Download job file: to the job folder; no folder or old server = download to this computer, and it says why');

    await window_mode('ok'); await pg.eval(CLEAN + ";tkDo({t:'del_item',id:'a1'});setTimeout(tkVersions);1");
    await pg.wait("!!document.querySelector('#tvFilesB')"); await pg.eval("document.querySelector('#tvFilesB').click()");
    await pg.wait("!!document.querySelector('[data-tvf]')"); assert.strictEqual(await pg.eval("document.querySelectorAll('[data-tvf]').length"), 1);
    await pg.eval("document.querySelector('[data-tvf]').click()");
    await pg.wait("[...document.querySelectorAll('.mwrap [data-ok]')].some(b=>b.textContent==='Load')");
    await pg.eval("[...document.querySelectorAll('.mwrap [data-ok]')].find(b=>b.textContent==='Load').click()");
    await pg.wait("TK.data.items.length===1&&TK.data.shapes.length===1", 8000);
    ok('2 Versions box lists the job folder\'s job files; Load brings one back');
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

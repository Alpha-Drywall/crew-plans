// Blank plan sheets from bulk Add plans (Elko bid, Dec 6): pdf.js 'display' drawing waits on animation frames, which the browser stops while the app is
// hidden, so every try timed out and a blank 1800 px placeholder was saved. Checks: a hidden app draws with intent 'print', a stalled or blank draw is
// tried once more with 'print', a page that still fails is NOT saved and is reported, alphaPlans.add returns sizes + failed, and Replace picture swaps
// only a sheet's picture (same id, sheet count, links / marks untouched; a sheet with a takeoff scale keeps its pixel size). Browser part needs Chrome (CI).
const fs = require('fs'), path = require('path'), assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
let n = 0; const ok = m => { n++; console.log('ok - ' + m); };
const grab = name => { const i = html.indexOf('async function ' + name + '('); assert.ok(i >= 0, name + ' is there'); const j = html.indexOf('\nasync function ', i + 10), k = html.indexOf('\nfunction ', i + 10); return html.slice(i, Math.min(j < 0 ? 1e9 : j, k < 0 ? 1e9 : k)); };
{
  const add = grab('addPlans'), draw = grab('planDraw'), rp = grab('sheetRepic');
  assert.ok(/intent:intent\|\|planIntent\(\)/.test(draw) && /const planIntent=\(\)=>document\.hidden\?'print':'display'/.test(html), 'hidden app draws with intent print');
  assert.ok(/drawAt\(big,45000,'print'\)/.test(draw) && /planBlank\(cv\)/.test(draw), 'one retry with print; blank draws count as failed');
  assert.ok(!/could not be drawn\.'/.test(add) && !/placeholder was added/.test(html), 'no placeholder sheet any more');
  assert.ok(/failed\.push\(/.test(add) && /return \{added,made:allMade,failed\}/.test(add), 'addPlans returns the pages it could not draw');
  assert.ok(/finally\{if\(c\)c\.width=c\.height=0;if\(page\)try\{page\.cleanup\(\)\}/.test(add) && /\}finally\{try\{pdf\.destroy\(\)\}catch\(e\)\{\}\}/.test(add), 'canvas, page and PDF freed after each sheet / file');
  assert.ok(/sizes,failed:r\.failed\|\|\[\]/.test(html) && /rerender:async\(jid,sid,which,pageNo\)/.test(html), 'alphaPlans.add returns sizes + failed; alphaPlans.rerender');
  assert.ok(!/from\('sheets'\)\.(delete|insert)/.test(rp) && !/from\('takeoffs'\)\.(update|insert|delete|upsert)/.test(rp) && !/lnkSave|from\('marks'\)/.test(rp), 'Replace picture never deletes or adds sheets, never writes the takeoff, marks or links');
  ok('source: print intent when hidden, retry, no placeholder, memory freed, sizes returned, Replace picture only swaps the picture');
}
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
// a fake pdf.js page: 'display' renders only when frames run (window.__frames), 'print' always; window.__blank = draws nothing
const FAKE = `(()=>{window.__frames=true;window.__blank=false;window.__renders=[];
  const page={getViewport:({scale})=>({width:2592*scale,height:1728*scale}),cleanup(){window.__cleaned=(window.__cleaned||0)+1},getTextContent:async()=>({items:[]}),
    render({canvasContext:g,viewport:vp,intent}){window.__renders.push(intent+':'+Math.round(Math.max(vp.width,vp.height)));let stop=false;
      const draw=()=>{if(!window.__blank){g.strokeStyle='#000';g.lineWidth=Math.max(2,vp.width/400);for(let x=40;x<vp.width;x+=vp.width/30){g.beginPath();g.moveTo(x,20);g.lineTo(x,vp.height-20);g.stroke()}}};
      const promise=new Promise((res,rej)=>{if(intent==='print'||window.__frames){setTimeout(()=>{if(!stop){draw();res()}},5)}});return {promise,cancel(){stop=true}}}};
  window.__page=page;window.__pdf={numPages:1,getPage:async()=>page,destroy(){window.__destroyed=(window.__destroyed||0)+1}};
  window.loadPdfJs=async()=>({getDocument:()=>({promise:Promise.resolve(window.__pdf)})});
  window.nameFromText=async()=>({num:'A2.01',title:'FLOOR PLAN'});window.revFromText=async()=>({});window.tkScaleFromPage=async()=>null;window.lnkFromPage=async()=>({refs:[],anc:[]});
  return true})()`;
(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found'); console.log('skip - no Chrome; ' + n + ' checks'); return; }
  try {
    const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK, init: BASE_INIT });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded", 15000);
      await pg.eval("S.tab='plans';openJob('" + BID + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets");
      await pg.eval(FAKE);
      // planBlank
      assert.deepStrictEqual(await pg.eval(`(()=>{const a=document.createElement('canvas');a.width=1800;a.height=1200;const g=a.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,1800,1200);const w=planBlank(a);
        g.strokeStyle='#000';g.lineWidth=3;g.strokeRect(30,30,1740,1140);const lines=planBlank(a);const z=document.createElement('canvas');z.width=900;z.height=600;return [w,lines,planBlank(z)]})()`), [true, false, true], 'white and empty canvases are blank; a sheet border is not');
      ok('planBlank: white / empty = blank, a drawn sheet = not blank');
      // visible + frames: one display draw; hidden: print straight away; frames stopped but not flagged hidden: display stalls, retry with print at full size
      const r1 = await pg.eval("(async()=>{window.__renders=[];const d=await planDraw(__page,{});const o={w:d.c&&d.c.width,slow:d.slow,r:__renders.slice()};if(d.c)d.c.width=0;return o})()");
      assert.ok(r1.w > 4000 && !r1.slow && r1.r.length === 1 && /^display:/.test(r1.r[0]), 'visible: one display draw at full size ' + JSON.stringify(r1));
      const r2 = await pg.eval("(async()=>{window.__frames=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});window.__renders=[];const d=await planDraw(__page,{});delete document.hidden;const o={w:d.c&&d.c.width,r:__renders.slice()};if(d.c)d.c.width=0;return o})()");
      assert.ok(r2.w === r1.w && r2.r.length === 1 && /^print:/.test(r2.r[0]), 'hidden: print draw at full size, no stall ' + JSON.stringify(r2));
      const r3 = await pg.eval("(async()=>{window.__frames=false;/* real 45 s timeout */window.__renders=[];const d=await planDraw(__page,{});const o={w:d.c&&d.c.width,slow:d.slow,r:__renders.slice()};if(d.c)d.c.width=0;window.__frames=true;return o})()");
      assert.ok(r3.w === r1.w && !r3.slow && r3.r.length === 2 && /^display:/.test(r3.r[0]) && /^print:/.test(r3.r[1]), 'stalled display draw: retried once with print at full size, not saved at 1800 ' + JSON.stringify(r3));
      ok('planDraw: hidden app uses print; a stalled draw is retried with print at full size (the Elko 1800 px case)');
      // addPlans: a page that comes out blank is not stored and is reported; a good page returns its size
      const before = await pg.eval('S.sheets.length');
      const a1 = await pg.eval("(async()=>{window.__blank=true;const r=await addPlans([new File(['%PDF'],'A2.01.pdf',{type:'application/pdf'})],{auto:true});window.__blank=false;document.querySelectorAll('.mwrap').forEach(e=>e.remove());return {added:r.added,failed:r.failed,made:r.made.length,destroyed:window.__destroyed||0}})()");
      assert.ok(a1.added === 0 && a1.made === 0 && a1.failed.length === 1 && a1.failed[0].page === 1 && /blank/.test(a1.failed[0].why) && a1.destroyed >= 1, 'blank page not saved, reported ' + JSON.stringify(a1));
      await pg.eval('loadSheets()'); await pg.sleep(300);
      assert.strictEqual(await pg.eval('S.sheets.length'), before, 'no sheet row added for the blank page');
      const a2 = await pg.eval("(async()=>{const c0=window.__cleaned||0;const r=await addPlans([new File(['%PDF'],'A2.01.pdf',{type:'application/pdf'})],{auto:true});document.querySelectorAll('.mwrap').forEach(e=>e.remove());const m=r.made[0]||{};return {added:r.added,failed:r.failed.length,w:m.w,h:m.h,small:m.small,cleaned:(window.__cleaned||0)-c0}})()");
      assert.ok(a2.added === 1 && a2.failed === 0 && a2.w > 4000 && a2.h > 3000 && a2.small === false && a2.cleaned >= 1, 'good page saved at full size, size returned, page cleaned up ' + JSON.stringify(a2));
      ok('addPlans: a blank page is NOT saved and is listed in failed; good pages return w / h');
      // Replace picture: same sheet id and count, new picture path + full size; with a takeoff scale the size stays
      await pg.eval("loadSheets()"); await pg.sleep(300);
      const rp = await pg.eval("(async()=>{const s=S.sheets.find(x=>x.id==='s1');const n0=S.sheets.length;const r=await sheetRepic(s,new File(['%PDF'],'A1.01.pdf',{type:'application/pdf'}),1,{quiet:true});await loadSheets();const t=S.sheets.find(x=>x.id==='s1');return {n0,n1:S.sheets.length,id:t&&t.id,path:t&&t.path,w:t&&t.w,res:r}})()");
      assert.ok(rp.n0 === rp.n1 && rp.id === 's1' && /\/sheets\/s1_r[a-z0-9]+\.jpg$/.test(rp.path) && rp.w > 4000 && !rp.res.kept_size, 'no scale: new sharp picture, same sheet ' + JSON.stringify(rp));
      const rp2 = await pg.eval(`(async()=>{await sb.from('takeoffs').insert({job_id:'${BID}',data:{scales:{s2:{fpp:.05}}},rev:1});const s=S.sheets.find(x=>x.id==='s2');const r=await sheetRepic(s,new File(['%PDF'],'A1.02.pdf',{type:'application/pdf'}),1,{quiet:true});return {w:r.w,h:r.h,kept:r.kept_size}})()`);
      assert.ok(rp2.kept && rp2.w === 3600 && rp2.h === 2400, 'sheet with a takeoff scale keeps its 3600 x 2400 size ' + JSON.stringify(rp2));
      const bad = await pg.eval("(async()=>{window.__page.getViewport=({scale})=>({width:1000*scale,height:1000*scale});try{await sheetRepic(S.sheets.find(x=>x.id==='s1'),new File(['%PDF'],'x.pdf',{type:'application/pdf'}),1,{quiet:true});return 'saved'}catch(e){return e.message}})()");
      assert.ok(/not the same shape/.test(bad), 'a page of another shape is refused: ' + bad);
      ok('Replace picture: keeps sheet id and count, sharp when unscaled, same size when the takeoff has a scale, wrong-shape page refused');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' plan hidden-draw tests passed');
})().catch(e => { console.error(e); process.exit(1); });

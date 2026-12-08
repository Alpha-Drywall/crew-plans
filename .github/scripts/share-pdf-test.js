// Plans > Share PDF: pick pages, Plain / With markups / With takeoff (office only), Email size or Print quality, one PDF to share or save.
// Checks the picker (search, All, size estimate), the pages it makes (legend first for takeoff, real sheet size, tappable detail links to other chosen pages),
// no dollar signs anywhere in the PDF text, field users never get the takeoff choice, and the takeoff Markup PDF still makes its legend + sheets after the shared drawing code moved.
// jsPDF is a stand-in that records what is drawn (the CDN is not reachable in tests); sheet pictures are drawn in the page.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
let n = 0; const ok = s => { n++; console.log('ok - ' + s); };

const FAKE = `window.__pdf=[];window.jspdf={jsPDF:function(o){const me={pages:[{size:o.format,ops:[]}],cur:0,saved:null,
  addPage(f){me.pages.push({size:f,ops:[]});me.cur=me.pages.length-1;return P},setPage(k){me.cur=k-1;return P},getNumberOfPages(){return me.pages.length},
  text(t,x,y){me.pages[me.cur].ops.push(['text',String(t)]);return P},addImage(d,f,x,y,w,h){me.pages[me.cur].ops.push(['img',w,h,String(d).slice(0,23)]);return P},
  link(x,y,w,h,o){me.pages[me.cur].ops.push(['link',x,y,w,h,o.pageNumber]);return P},output(){return new Blob(['%PDF-fake'],{type:'application/pdf'})},save(nm){me.saved=nm}};
  const P=new Proxy(me,{get:(t,k)=>k in t?t[k]:()=>P});window.__pdf.push(me);return P}};`;
const IMG = "sheetImage=async s=>{const c=document.createElement('canvas');c.width=3600;c.height=2400;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,3600,2400);g.strokeRect(300,300,2400,1700);const i=new Image();await new Promise(r=>{i.onload=r;i.src=c.toDataURL('image/png')});return i};pdfP=Promise.resolve();1";
const DATA = `window.__db.marks.push({id:'mk1',job_id:'${J0}',sheet_id:'js1',layer:'plans',phase:'frame',kind:'box',pts:[.2,.2,.5,.5],w:.006,created_at:'2026-12-01'});
  window.__db.pins.push({id:'pn1',job_id:'${J0}',sheet_id:'js1',layer:'plans',x:.6,y:.4,kind:'issue',status:'open',text:'x',created_at:'2026-12-01'});
  window.__db.takeoffs.push({job_id:'${J0}',rev:1,data:{items:[{id:'i1',code:'W1',desc:'Wall type 1',sec:'WALLS',unit:'LF',h:10,color:'#e53935'},{id:'i2',code:'C1',desc:'Ceiling',sec:'CEILINGS',unit:'SF',color:'#1e88e5'},{id:'i3',code:'X9',desc:'Not on these pages',sec:'WALLS',unit:'LF',color:'#43a047'}],
    shapes:[{id:'sh1',item:'i1',sheet:'js1',k:'line',p:[.1,.6,.7,.6]},{id:'sh2',item:'i2',sheet:'js1',k:'poly',p:[.2,.2,.4,.2,.4,.4,.2,.4]},{id:'sh3',item:'i3',sheet:'js2',k:'line',p:[.1,.1,.3,.1]}],scales:{js1:{fpp:.02},js2:{fpp:.02}}}});1`;

function mockFor(role) {
  if (role === 'office') return MOCK0;
  let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
  m = m.replace('is_anonymous:false}', 'is_anonymous:false,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
const memSeed = "window.__seedMembers=['" + J0 + "','j331','j318'].map(j=>({job_id:j,user_id:'u-office',role:'editor',name:'Ken'}));\n";

async function boot(B, w, role) {
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: mockFor(role), init: (role === 'office' ? '' : memSeed) + BASE_INIT + FAKE + SEED });
  await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
  await pg.eval(IMG); await pg.eval(DATA);
  await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove());openJob('" + J0 + "')");
  await pg.wait("S.view==='job'&&S.loaded.sheets", 15000);
  await pg.eval("LNK.c.js1={v:1,refs:[{d:'3',s:'A5.01',x:.3,y:.7,r:.01},{d:'2',s:'A9.99',x:.4,y:.7,r:.01},{d:'5',s:'A1.02',x:.5,y:.7,r:.01},{d:'1',s:'A5.01',x:.6,y:.7,r:.01,kn:'NOTE'}],anc:[]};LNK.c.js5={v:1,refs:[],anc:[]};LNK.c.js2={v:1,refs:[],anc:[]};S.tab='plans';render();1");
  await pg.wait("!!document.querySelector('#plShare')", 8000);
  return pg;
}
const allText = "window.__pdf[window.__pdf.length-1].pages.map(p=>p.ops.filter(o=>o[0]==='text').map(o=>o[1]).join(' ')).join(' | ')";

(async () => {
  const B = await launch();
  if (!B) { console.log('no Chrome found: browser checks skipped'); return; }
  try {
    /* office, computer */
    let pg = await boot(B, 1280, 'office');
    await pg.eval("document.querySelector('#plShare').click()"); await pg.wait("!!document.querySelector('.mwrap [data-sp]')", 4000);
    assert.strictEqual(await pg.eval("[...document.querySelectorAll('.mwrap input[name=spk]')].map(x=>x.value).join(',')"), 'plain,marks,tk', 'office: Plain, With markups, With takeoff');
    assert.ok(await pg.eval("document.querySelector('.mwrap [data-go]').disabled&&/No pages/.test(document.querySelector('.mwrap [data-est]').textContent)"), 'Make PDF waits for a page');
    await pg.eval("(()=>{const q=document.querySelector('.mwrap [data-sq]');q.value='a5';q.dispatchEvent(new Event('input'));document.querySelector('.mwrap [data-all]').click()})()");
    assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('.mwrap [data-sp] input:checked')].map(x=>x.value)"), ['js5'], 'Find a sheet + All picks only the sheets shown');
    await pg.eval("(()=>{const q=document.querySelector('.mwrap [data-sq]');q.value='';q.dispatchEvent(new Event('input'));document.querySelector('.mwrap [data-sp] input[value=js1]').click()})()");
    const e1 = await pg.eval("document.querySelector('.mwrap [data-est]').textContent");
    assert.ok(/^2 pages · about 2 MB$/.test(e1), 'estimate: ' + e1);
    await pg.eval("document.querySelector('.mwrap input[name=sps][value=p]').click()");
    await pg.eval("document.querySelector('.mwrap [data-all]').click()");
    assert.ok(/^10 pages · about 10 MB$/.test(await pg.eval("document.querySelector('.mwrap [data-est]').textContent")), 'all 10 pages (3600 x 2400) at Print quality: about 10 MB, no warning');
    await pg.eval("document.querySelector('.mwrap [data-none]').click();['js1','js5'].forEach(v=>document.querySelector('.mwrap [data-sp] input[value='+v+']').click());document.querySelector('.mwrap input[name=sps][value=e]').click();document.querySelector('.mwrap input[name=spk][value=tk]').click()");
    ok('picker: office gets all three choices; find, All / None, page count and size estimate with a too-big warning');

    await pg.eval("document.querySelector('.mwrap [data-go]').click()");
    await pg.wait("!!document.querySelector('.mwrap [data-info]')", 20000);
    const r = await pg.eval("(()=>{const p=window.__pdf[window.__pdf.length-1];return {sizes:p.pages.map(x=>x.size),imgs:p.pages.map(x=>x.ops.filter(o=>o[0]==='img').length),links:p.pages.map(x=>x.ops.filter(o=>o[0]==='link').map(o=>o[5])),info:document.querySelector('.mwrap [data-info]').textContent,name:document.querySelector('.mwrap b').textContent}})()");
    assert.deepStrictEqual(r.sizes, [[1224, 792], [2592, 1728], [2592, 1728]], 'legend page, then each sheet at its real 36 x 24 in size');
    assert.deepStrictEqual(r.imgs, [0, 1, 1], 'one picture per sheet page');
    assert.deepStrictEqual(r.links, [[], [3], []], 'bubble 3/A5.01 on A1.01 jumps to page 3; links to sheets not in the PDF, missing sheets and keynotes are left out');
    assert.ok(/^3 pages · [\d.]+ MB · 1 tappable links$/.test(r.info) && /Takeoff \d{4}-\d\d-\d\d\.pdf$/.test(r.name), 'result: ' + r.info + ' / ' + r.name);
    const tx = await pg.eval(allText);
    assert.ok(/Takeoff legend/.test(tx) && /Wall type 1/.test(tx) && /Ceiling/.test(tx) && !/Not on these pages/.test(tx), 'legend lists only items on the chosen pages');
    assert.ok(!/\$/.test(tx), 'no dollar amounts anywhere in the PDF');
    assert.ok(await pg.eval("!!document.querySelector('.mwrap [data-save]')&&!document.querySelector('.mwrap [data-share]')"), 'Save on a computer (Share… only where the device can share files)');
    ok('With takeoff: legend first, sheets at real size, tappable link to another chosen page, no prices, Save');

    await pg.eval("document.querySelector('.mwrap [data-x]').click();S.sheets.forEach(s=>{s.w=6000;s.h=4000});sharePdfBox();document.querySelector('.mwrap input[name=sps][value=p]').click();document.querySelector('.mwrap [data-all]').click()");
    assert.ok(/^10 pages · about 26 MB\. Too big for most email/.test(await pg.eval("document.querySelector('.mwrap [data-est]').textContent")), 'big 6000 px sheets at Print quality: warned before making it');
    await pg.eval("document.querySelector('.mwrap [data-x]').click();S.sheets.forEach(s=>{s.w=3600;s.h=2400})");
    const m = await pg.eval("(async()=>{const cs=curSheets().filter(s=>s.id==='js1');const m=await sharePdfMake(cs,'marks',true,false);const p=window.__pdf[window.__pdf.length-1];const r={info:m.querySelector('[data-info]').textContent,name:m.file.name,links:p.pages[0].ops.filter(o=>o[0]==='link').length,img:p.pages[0].ops.find(o=>o[0]==='img')};m.close();return r})()");
    assert.ok(/^1 page · /.test(m.info) && /Plans with markups/.test(m.name) && m.links === 0 && /^data:image\/jpeg/.test(m.img[3]), 'With markups, Print quality, links off: ' + JSON.stringify(m));
    ok('With markups at Print quality, links switched off');

    await pg.eval("(async()=>{const T=tkFor('" + J0 + "');await tkLoad('" + J0 + "',true);await tkMarkupPdf()})()"); await pg.sleep(1500);
    const mk = await pg.eval("(()=>{const p=window.__pdf[window.__pdf.length-1];return {saved:p.saved,pages:p.pages.length,imgs:p.pages.map(x=>x.ops.filter(o=>o[0]==='img').length)}})()");
    assert.ok(/TAKEOFF MARKUPS\.pdf$/.test(mk.saved) && mk.pages === 3 && mk.imgs.join() === '0,1,1', 'takeoff Markup PDF still works: ' + JSON.stringify(mk));
    ok('takeoff Markup PDF still makes its legend and every marked sheet');
    assert.deepStrictEqual(pg.errors, [], 'no page errors');
    await pg.close();

    /* foreman, phone */
    pg = await boot(B, 390, 'foreman');
    assert.ok(await pg.eval("(()=>{const b=document.querySelector('#plShare').getBoundingClientRect();return b.width>20&&b.right<=innerWidth})()"), 'Share PDF button on the field Plans page, on screen');
    await pg.eval("document.querySelector('#plShare').click()"); await pg.wait("!!document.querySelector('.mwrap [data-sp]')", 4000);
    assert.strictEqual(await pg.eval("[...document.querySelectorAll('.mwrap input[name=spk]')].map(x=>x.value).join(',')"), 'plain,marks', 'field users: no takeoff choice');
    assert.ok(await pg.eval("(()=>{const c=document.querySelector('.mwrap .mcard').getBoundingClientRect();return c.right<=innerWidth+1&&c.left>=-1})()"), 'picker fits the phone');
    await pg.eval("document.querySelector('.mwrap [data-x]').click()");
    const f = await pg.eval("(async()=>{const m=await sharePdfMake(curSheets().filter(s=>s.id==='js1'),'tk',false,true);const r={name:m.file.name,n:window.__pdf[window.__pdf.length-1].pages.length,tx:" + allText + "};m.close();return r})()");
    assert.ok(/ - Plans \d/.test(f.name) && f.n === 1 && !/legend|\$/.test(f.tx), 'a takeoff request from a field login makes a plain PDF: ' + JSON.stringify(f));
    ok('field login (390 px): button fits, Plain and With markups only, never takeoff or prices');
    assert.deepStrictEqual(pg.errors, [], 'no page errors');
    await pg.close();
    console.log(n + ' passed');
  } finally { await B.close(); }
})().catch(e => { console.error(e); process.exit(1); });

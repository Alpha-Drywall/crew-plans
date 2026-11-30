// Tests for Add plans from job folder (Plans tab, office only) and window.alphaPlans (the same without the screen, for Claude):
//  1 who sees it: pfOk is office only (not foremen, view-only crew, View as / practice); the button sits next to + Add plans, English and Spanish
//  2 the list: newest first as crew-sync sends it, size and date shown, files already in the app marked (sheet number in the file name, or added before here)
//  3 picked files are downloaded in the browser (crew-sync plan_file_url link -> fetch -> File) and handed to addPlans exactly like the Upload plans picker
//  4 alphaPlans.files / add: same list, add opens the job, downloads and calls addPlans with {auto:true} (every page, suggested revision matches), clear errors
// sb.functions.invoke, fetch and addPlans are stubbed in the page, so no SharePoint or pdf.js is needed. Browser part needs Chrome (required in CI).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

/* ---- 1 + 2 pure parts ---- */
{
  const ctx = { S: {}, isPractice: () => false, isAdminRole: () => true, String, Number, Math, Set, JSON, Date, isNaN, parseFloat, isFinite, Object, Array };
  vm.runInNewContext(['pfOk', 'num', 'pfSize', 'sheetNum', 'isCheckTitle', 'pfAddedGet', 'pfMark'].map(grab).join('\n') + '\n;this.pfOk=pfOk;this.pfSize=pfSize;this.pfMark=pfMark;', Object.assign(ctx, { lsGet: k => ctx.__ls[k] || null, __ls: {} }));
  const who = (S, role, practice) => { ctx.S = S; ctx.isAdminRole = () => role === 'admin'; ctx.isPractice = () => !!practice; return ctx.pfOk(); };
  assert.strictEqual(who({ isAdmin: true, job: { id: 'j' } }, 'admin'), true, 'office on a job');
  assert.strictEqual(who({ isAdmin: true }, 'admin'), true, 'office, no job open (alphaPlans.files)');
  assert.strictEqual(who({ isAdmin: false, job: { id: 'j' } }, 'editor'), false, 'foreman');
  assert.strictEqual(who({ isAdmin: false, job: { id: 'j' } }, 'viewer'), false, 'view-only crew');
  assert.strictEqual(who({ isAdmin: false, realAdmin: true, viewAs: 'field', job: { id: 'j' } }, 'editor'), false, 'office viewing as foreman');
  assert.strictEqual(who({ isAdmin: true, asUser: { name: 'X' }, job: { id: 'j' } }, 'admin'), false, 'view as a person');
  assert.strictEqual(who({ isAdmin: true, job: { id: 'j' } }, 'admin', true), false, 'practice');
  ok('1 pfOk: office only; foremen, view-only crew, View as and practice never get it');

  assert.strictEqual(ctx.pfSize(322230), '315 KB'); assert.strictEqual(ctx.pfSize(12002350), '11.4 MB'); assert.strictEqual(ctx.pfSize(300 * 1048576), '300 MB');
  ctx.__ls['acv.pfAdded.J'] = JSON.stringify({ itm9: { name: 'Bid Set.pdf' } });
  const marked = ctx.pfMark('J', [{ id: 'a', name: 'A1.01 - FLOOR PLAN.pdf' }, { id: 'b', name: 'A1.03 - ROOF PLAN.pdf' }, { id: 'itm9', name: 'Bid Set.pdf' }, { id: 'c', name: 'A1.02 - OLD.pdf' }, { id: 'd', name: 'Specs.pdf' }],
    [{ name: 'A1.01 – FLOOR PLAN', is_current: true }, { name: 'A1.02 – OLD', is_current: false }, { name: 'Page 3 – CHECK TITLE' }]);
  assert.deepStrictEqual(marked.map(f => f.added), [true, false, true, false, false], 'already added: current sheet number or added before on this device');
  ok('2 list helpers: sizes in KB / MB, files already in the app marked (current sheet number in the name, or added from the folder before)');
}

/* ---- 1 + 3 static wiring ---- */
{
  const plans = grab('renderPlans');
  assert.ok(/const addB=addB0\+\(pfOk\(\)\?'<button class="btn sm" id="planFolder"/.test(plans), 'button only with pfOk, right after + Add plans');
  assert.ok(plans.includes("vl('Add plans from job folder','Agregar planos de la carpeta')"), 'English and Spanish label');
  const bind = grab('bindPlans');
  assert.ok(bind.includes("f.onchange=()=>{const files=[...f.files];f.value='';if(files.length)addPlans(files)}"), 'Upload plans picker unchanged');
  assert.ok(bind.includes("$('#planFolder');if(pfb)pfb.onclick=plansFromFolder"), 'button wired');
  const pf = grab('plansFromFolder');
  assert.ok(pf.includes('await addPlans(got);'), 'picked files go to addPlans with no options, like the picker');
  assert.ok(/async function addPlans\(files,opt\)\{\n  opt=opt\|\|\{\};/.test(src), 'addPlans takes an optional second argument');
  assert.ok(src.includes("if(pdf.numPages>1&&!opt.auto){pb.style.display='none';pages=await pickPages(pdf,file.name);"), 'page picker kept unless auto');
  assert.ok(!/bank/i.test(pf + grab('pfDownload') + grab('pfFetchAll')), 'no banked hours text');
  ok('1 + 3 wiring: button next to + Add plans with pfOk, Upload plans picker unchanged, both call addPlans the same way');
}

/* ---- screens ---- */
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111', BID = '22222222-2222-4222-8222-222222222222';
function mockFor(kind) {
  if (kind === 'office') return MOCK0;
  let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
  m = m.replace('is_anonymous:false}', kind === 'foreman' ? 'is_anonymous:false,user_metadata:{pw_set:true}}' : 'is_anonymous:true,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
const memSeed = role => "window.__seedMembers=['" + J0 + "','" + BID + "'].map(j=>({job_id:j,user_id:'u-office',role:'" + role + "',name:'Crew'}));\n";
const CLEAN = "document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
// stubs: crew-sync plan_files / plan_file_url, SharePoint download links, and addPlans (records what it was handed)
const STUBS = `(()=>{window.__added=[];window.__fn=[];window.__dl=[];
  const files=[{id:'itmNew',name:'A1.03 - ROOF PLAN.pdf',path:'Split Sheets/A1.03 - ROOF PLAN.pdf',folder:'Split Sheets',size:1317292,lastModified:'2026-11-30T17:30:57Z'},
    {id:'itmOld',name:'A1.01 - FLOOR PLAN.pdf',path:'A1.01 - FLOOR PLAN.pdf',folder:'',size:322230,lastModified:'2026-11-20T10:00:00Z'},
    {id:'itmSet',name:'Bid Set.pdf',path:'Bid Documents/Bid Set.pdf',folder:'Bid Documents',size:52428800,lastModified:'2026-11-01T10:00:00Z'}];
  sb.functions.invoke=async(n,o)=>{const b=o.body;window.__fn.push(n+':'+b.action);
    if(b.action==='plan_files')return {data:{folder:'ESTIMATING-SUBMITTAL INFO/BID TRANSFER/POSTINO\\'S',files,truncated:false},error:null};
    if(b.action==='plan_file_url'){const f=files.find(x=>x.id===b.item_id);return {data:{url:'https://sp.test/dl/'+b.item_id+'?tempauth=x',name:f.name,size:f.size,lastModified:f.lastModified,path:f.path},error:null}}
    return {data:{},error:null}};
  const f0=window.fetch;window.fetch=async(u,o)=>{u=String(u);if(u.startsWith('https://sp.test/')){window.__dl.push(u);return new Response(new Blob(['%PDF-1.4 test '+u],{type:'application/pdf'}),{status:200})}return f0(u,o)};
  window.addPlans=async(files,opt)=>{window.__added.push({names:files.map(f=>f.name),files:files.every(f=>f instanceof File),pdf:files.every(f=>f.type==='application/pdf'),head:await files[0].slice(0,5).text(),opt:opt||null,job:S.job&&S.job.id});return {added:files.length,made:[{id:'s1'}]}};
  return true})()`;

async function withApp(B, app, w, kind, fn, ls) {
  const init = (kind === 'viewer' || kind === 'foreman' ? memSeed(kind === 'viewer' ? 'viewer' : 'editor') : '') + BASE_INIT +
    "if(!sessionStorage.getItem('__pf')){sessionStorage.setItem('__pf','1');['crewplans.lastJob','acv.viewAs','acv.viewAsUser','acv.practice','crewplans.homeSec'].forEach(k=>localStorage.removeItem(k));" + (ls || '') + "}";
  const pg = await openApp(B, { width: w, height: 900, app, mock: mockFor(kind), init });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); await pg.sleep(200);
    return await fn(pg);
  } finally { await pg.close(); }
}
const openPlans = async (pg, id) => { await pg.eval("S.tab='plans';openJob('" + id + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets"); await pg.eval("S.tab='plans';render()"); await pg.sleep(300); await pg.eval(CLEAN); };

async function browser() {
  const B = await launch();
  if (!B) {
    if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)');
    console.log('skip - no Chrome here; browser checks not run'); return;
  }
  try {
    for (const w of [1440, 390]) await withApp(B, html, w, 'office', async pg => {
      await openPlans(pg, BID);
      assert.ok(await pg.eval("!!document.querySelector('.pbar #planFile')&&!!document.querySelector('.pbar #planFolder')"), w + ' office: Upload plans and Add plans from job folder in the Plans bar');
      if (w >= 700) assert.ok(/Add plans from job folder/.test(await pg.eval("document.querySelector('#planFolder').textContent")), 'label shown on a computer');
      else assert.strictEqual(await pg.eval("document.querySelector('#planFolder').getAttribute('aria-label')"), 'Add plans from job folder', 'phone: icon with the label for screen readers');
      if (w < 700) return;
      await pg.eval(STUBS);
      await pg.eval("document.querySelector('#planFolder').click()");
      await pg.wait("document.querySelectorAll('.mwrap input[data-i]').length===3");
      const L = await pg.eval("(()=>{const m=[...document.querySelectorAll('.mwrap')].pop();return {rows:[...m.querySelectorAll('label')].map(l=>l.innerText.replace(/\\s+/g,' ')),ok:m.querySelector('[data-ok]').disabled,folder:m.innerText.includes(\"BID TRANSFER/POSTINO'S\")}})()");
      assert.ok(/^A1\.03 - ROOF PLAN\.pdf Split Sheets · 1\.3 MB/.test(L.rows[0]) && /^A1\.01 - FLOOR PLAN\.pdf ✓ already added/.test(L.rows[1]) && /50 MB/.test(L.rows[2]), 'rows: newest first, folder, size, already-added mark ' + JSON.stringify(L.rows));
      assert.ok(L.ok && L.folder, 'Add disabled until something is picked; folder path shown');
      await pg.eval("(()=>{const m=[...document.querySelectorAll('.mwrap')].pop();const c=m.querySelectorAll('input[data-i]');c[0].click();c[2].click();m.querySelector('[data-ok]').click()})()");
      await pg.wait('window.__added.length===1');
      const a = await pg.eval('({a:window.__added[0],fn:window.__fn,dl:window.__dl,ls:localStorage.getItem("acv.pfAdded.' + BID + '")})');
      assert.deepStrictEqual(a.a, { names: ['A1.03 - ROOF PLAN.pdf', 'Bid Set.pdf'], files: true, pdf: true, head: '%PDF-', opt: null, job: BID }, 'picked files handed to addPlans as PDF Files, no options (same as the picker) ' + JSON.stringify(a.a));
      assert.deepStrictEqual(a.fn, ['crew-sync:plan_files', 'crew-sync:plan_file_url', 'crew-sync:plan_file_url'], 'one fresh link per file');
      assert.strictEqual(a.dl.length, 2, 'downloaded straight from SharePoint in the browser');
      assert.ok(/itmNew/.test(a.ls) && /itmSet/.test(a.ls), 'remembered as added');
      // the Upload plans picker goes to the same function
      await pg.eval("(()=>{const dt=new DataTransfer();dt.items.add(new File(['%PDF-1.4'],'Picked.pdf',{type:'application/pdf'}));const f=document.querySelector('#planFile');f.files=dt.files;f.dispatchEvent(new Event('change'))})()");
      await pg.wait('window.__added.length===2');
      assert.deepStrictEqual(await pg.eval('window.__added[1].opt'), null, 'picker: addPlans(files) too');
      ok(w + ' office: list, pick two, progress download, same addPlans call as the Upload plans picker');

      // a download that the browser can't make: a clear message, nothing added
      await pg.eval("window.fetch=async()=>{throw new TypeError('Failed to fetch')};document.querySelector('#planFolder').click()");
      await pg.wait("document.querySelectorAll('.mwrap input[data-i]').length===3");
      await pg.eval("(()=>{const m=[...document.querySelectorAll('.mwrap')].pop();m.querySelector('input[data-i]').click();m.querySelector('[data-ok]').click()})()");
      await pg.wait("!!document.querySelector('.toast')&&/could not download A1\\.03/.test(document.querySelector('.toast').textContent)", 5000);
      assert.strictEqual(await pg.eval('window.__added.length'), 2, 'nothing added when the download fails');
      ok('blocked download: says so and suggests Upload plans');

      // alphaPlans for Claude: from another screen, opens the job, every page
      await pg.eval(STUBS + ";S.job=null;S.view='jobs';render()"); await pg.sleep(200);
      const files = await pg.eval("alphaPlans.files('" + BID + "')");
      assert.deepStrictEqual(files.map(f => [f.id, f.added]), [['itmNew', true], ['itmOld', true], ['itmSet', true]], 'files() with added marks');
      const r = await pg.eval("alphaPlans.add('" + BID + "',['Bid Documents/Bid Set.pdf','nope.pdf'])");
      assert.strictEqual(await pg.eval('S.view+"|"+S.job.id'), 'job|' + BID, 'job opened');
      const a2 = await pg.eval('window.__added[0]');
      assert.deepStrictEqual([a2.names, a2.files, a2.opt], [['Bid Set.pdf'], true, { auto: true }], 'add(): addPlans with {auto:true}');
      assert.deepStrictEqual([r.files, r.missing, r.sheets, r.names], [['Bid Documents/Bid Set.pdf'], ['nope.pdf'], 1, ['A1.01 - FLOOR PLAN']], 'result: files, missing names, stored sheet names ' + JSON.stringify(r));
      const err = await pg.eval("alphaPlans.add('" + BID + "',['nope.pdf']).then(()=>'',e=>e.message)");
      assert.ok(/No PDF in .* matches nope\.pdf/.test(err), 'no match: clear error');
      ok('alphaPlans.files / add: list with marks, opens the job, downloads, addPlans {auto:true}, returns stored sheet names');
    });

    for (const [kind, ls] of [['foreman', ''], ['viewer', ''], ['office', "localStorage.setItem('acv.viewAs','field');"]]) await withApp(B, html, 1440, kind, async pg => {
      await openPlans(pg, J0);
      const s = await pg.eval("({btn:!!document.querySelector('#planFolder'),fn:typeof plansFromFolder,ok:pfOk()})");
      assert.deepStrictEqual(s, { btn: false, fn: 'function', ok: false }, kind + (ls ? ' (View as foreman)' : '') + ': no button ' + JSON.stringify(s));
      const e = await pg.eval("alphaPlans.files('" + J0 + "').then(()=>'',e=>e.message)");
      assert.strictEqual(e, 'Office login required', kind + ': page function refuses');
    }, ls);
    ok('foremen, view-only crew and View as foreman: no button, alphaPlans refuses');
  } finally { await B.close(); }
}

browser().then(() => console.log(n + ' tests passed')).catch(e => { console.error(e); process.exit(1); });

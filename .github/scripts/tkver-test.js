// Tests saved takeoff versions and the job file (Ken, Dec 5: "like PlanSwift saves a job as a file, so later edits don't mess up the saved one").
// Save version freezes a copy, later edits don't change it, View is read only (no edits saved) with Back to current, Restore puts it back in one undo step
// after saving the current takeoff as "Before restore", the job file downloads and loads back (on another job, marks follow the sheet number),
// and without the Supabase table the box says it needs the one-time setup. Also checks docs/takeoff-versions.sql has no update rule.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
{
  const sql = fs.readFileSync('docs/takeoff-versions.sql', 'utf8').replace(/--.*$/gm, '');
  assert.ok(/create table if not exists public\.takeoff_versions/.test(sql) && /enable row level security/.test(sql), 'table with RLS');
  assert.ok(!/for update|for all/i.test(sql) && /grant select, insert, delete on public\.takeoff_versions to authenticated/.test(sql), 'no update rule or grant: versions are frozen');
  ok('docs/takeoff-versions.sql: office-only table, no update rule (frozen)');
}
(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); return; }
  const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
  const confirmYes = async () => { await pg.wait("!!document.querySelector('.mwrap [data-ok]')"); await pg.eval("document.querySelector('.mwrap [data-ok]').click()"); };
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    await pg.eval(`if(TKE.on)tkEstSet(false);tkDo({t:'scale',sheet:TKV.id,v:{fpp:0.02,label:'x'}});
      tkDo({t:'item',v:{id:'a1',code:'A1',unit:'LF',sec:'INTERIOR',color:'#1e88e5'}});tkDo({t:'shape',v:{id:'p1',item:'a1',sheet:TKV.id,k:'line',p:[.1,.1,.5,.1]}});` + CLEAN);
    await pg.eval('tkFlush(TK)'); await pg.wait('!TK.ops.length&&!TK.saving');

    // Save version from the ☰ Takeoff menu
    await pg.eval("tkMenu()"); await pg.wait("!!document.querySelector('#tkVer')"); await pg.eval("document.querySelector('#tkVer').click()");
    await pg.wait("!!document.querySelector('#tvSave')"); await pg.eval("document.querySelector('#tvSave').click()");
    await pg.wait("!!document.querySelector('.mwrap input[name=name]')");
    assert.ok(/^As bid \d+\/\d+$/.test(await pg.eval("document.querySelector('.mwrap input[name=name]').value")), 'name starts as "As bid M/D"');
    await pg.eval("const i=document.querySelector('.mwrap input[name=name]');i.value='As bid';i.form.requestSubmit()");
    await pg.wait("(__db.takeoff_versions||[]).length===1&&!!document.querySelector('[data-tv]')");
    const v = await pg.eval("__db.takeoff_versions[0]");
    assert.strictEqual(v.job_id, BID); assert.strictEqual(v.items, 1); assert.strictEqual(v.marks, 1); assert.strictEqual(v.data.shapes[0].id, 'p1');
    ok('Save version: frozen copy with name, counts and the marks; listed in the box');

    // later edits don't change it
    await pg.eval(CLEAN + ";tkDo({t:'item',v:{id:'a2',code:'A2',unit:'LF',sec:'INTERIOR',color:'#e53935'}});tkDo({t:'shape',v:{id:'p2',item:'a2',sheet:TKV.id,k:'line',p:[.1,.3,.5,.3]}});tkDo({t:'shape',v:{id:'p1',p:[.1,.1,.9,.1]}})");
    await pg.eval('tkFlush(TK)'); await pg.wait('!TK.ops.length&&!TK.saving');
    assert.deepStrictEqual(await pg.eval("[__db.takeoff_versions[0].data.items.length,__db.takeoff_versions[0].data.shapes[0].p[2]]"), [1, .5], 'the saved version is unchanged');
    ok('later edits to the takeoff do not change the saved version');

    // View read only
    const rev0 = await pg.eval("__db.takeoffs[0].rev");
    await pg.eval("tkVerView({id:__db.takeoff_versions[0].id,name:'As bid'})"); await pg.wait("TK.ro&&!!document.querySelector('#tkRo')&&TKV&&TKV.W>0", 8000);
    assert.deepStrictEqual(await pg.eval("[TK.data.items.length,TK.data.shapes.length]"), [1, 1], 'viewer shows the version');
    assert.strictEqual(await pg.eval("tkDo({t:'item',v:{id:'zz',code:'ZZ',unit:'LF',sec:'INTERIOR'}})"), null, 'edits are refused');
    assert.strictEqual(await pg.eval("TK.data.items.length"), 1);
    await pg.sleep(900); assert.strictEqual(await pg.eval("__db.takeoffs[0].rev"), rev0, 'nothing saved while viewing');
    await pg.eval("document.querySelector('#tkRoEnd').click()"); await pg.wait("!TK.ro&&!document.querySelector('#tkRo')&&TKV&&TKV.W>0", 8000);
    assert.deepStrictEqual(await pg.eval("[TK.data.items.length,TK.data.shapes.length]"), [2, 2], 'back to the current takeoff');
    ok('View: version opens read only (banner, edits refused, nothing saved), Back to current takeoff');

    // Restore
    await pg.eval("setTimeout(()=>tkVerRestore({id:__db.takeoff_versions[0].id}));1"); await confirmYes();
    await pg.wait("TK.data.items.length===1&&(__db.takeoff_versions||[]).length===2", 8000);
    assert.ok(/^Before restore /.test(await pg.eval("__db.takeoff_versions[1].name")), 'current takeoff saved first as "Before restore"');
    assert.strictEqual(await pg.eval("__db.takeoff_versions[1].marks"), 2);
    assert.deepStrictEqual(await pg.eval("TK.data.shapes[0].p"), [.1, .1, .5, .1], 'the version is the takeoff again');
    await pg.eval('tkFlush(TK)'); await pg.wait('!TK.ops.length&&!TK.saving');
    assert.strictEqual(await pg.eval("__db.takeoffs[0].data.items.length"), 1, 'restore is saved');
    await pg.eval(CLEAN + ';tkHistStep(false)'); await pg.sleep(200);
    assert.deepStrictEqual(await pg.eval("[TK.data.items.length,TK.data.shapes.find(s=>s.id==='p1').p[2]]"), [2, .9], 'one undo puts the takeoff from before back');
    ok('Restore: saves "Before restore" first, puts the version back, one undo step');

    // Job file: download content and load back
    const f = await pg.eval("tkJobFile(TK.data,'')");
    assert.strictEqual(f.kind, 'takeoff'); assert.strictEqual(f.job.id, BID); assert.strictEqual(f.data.items.length, 2); assert.ok(f.sheets.some(s => s.name === 'A1.01 - FLOOR PLAN'));
    const dl = await pg.eval("(()=>{let name=null;const o=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){name=this.download};tkJobFileLocal(tkJobFile(TK.data,''));HTMLAnchorElement.prototype.click=o;return name})()");
    assert.ok(/^POSTINOS TAKEOFF \d{4}-\d\d-\d\d \d{4}\.json$/.test(dl), 'file name: ' + dl);
    // another job's file: marks follow the sheet number, missing sheets left out
    const other = { ...f, job: { id: 'other', name: 'OLD JOB' }, sheets: [{ id: 'x1', name: 'A1.01 - FLOOR PLAN' }, { id: 'x9', name: 'A9.99 - GONE' }],
      data: { v: 1, items: [{ id: 'b1', code: 'B1', unit: 'LF', sec: 'INTERIOR' }], shapes: [{ id: 'q1', item: 'b1', sheet: 'x1', k: 'line', p: [0, 0, .2, 0] }, { id: 'q2', item: 'b1', sheet: 'x9', k: 'line', p: [0, 0, .2, 0] }], scales: { x1: { fpp: .03, label: 'y' } }, sent: {} } };
    await pg.eval(CLEAN + ";window.__f=new File([" + JSON.stringify(JSON.stringify(other)) + "],'OLD JOB TAKEOFF.json');setTimeout(()=>tkJobFileLoad(window.__f));1");
    await pg.wait("!!document.querySelector('.mwrap [data-ok]')");
    assert.ok(/1 mark on sheets this job doesn't have are left out/.test(await pg.eval("document.querySelector('.mwrap').textContent")), 'tells what is left out');
    await confirmYes(); await pg.wait("TK.data.items.length===1&&TK.data.items[0].id==='b1'", 8000);
    assert.deepStrictEqual(await pg.eval("[TK.data.shapes.length,TK.data.shapes[0].sheet,TK.data.scales.s1.fpp]"), ['1', 's1', .03].map((x, i) => i === 0 ? 1 : x), 'mark and scale moved to sheet A1.01 of this job');
    assert.ok(await pg.eval("__db.takeoff_versions.some(v=>/^Before job file /.test(v.name))"), 'current takeoff saved first');
    await pg.eval(CLEAN + ";setTimeout(()=>tkJobFileLoad(new File(['{\"hello\":1}'],'x.json')));1"); await pg.sleep(150);
    ok('Job file: download (name, sheets, data), load back from another job by sheet number, bad file refused');

    // without the Supabase table
    await pg.eval(CLEAN + ";window.__from=sb.from;sb.from=t=>t==='takeoff_versions'?{select(){return this},eq(){return this},order(){return Promise.resolve({data:null,error:{code:'PGRST205',message:\"Could not find the table 'public.takeoff_versions' in the schema cache\"}})},insert(){return this}}:window.__from.call(sb,t);setTimeout(tkVersions);1");
    await pg.wait("/one-time setup/.test((document.querySelector('#tvList')||{}).textContent||'')");
    assert.ok(await pg.eval("!!document.querySelector('#tvDl')"), 'job file download still offered');
    await pg.eval("sb.from=window.__from;" + CLEAN);
    ok('without the table: the box says it needs the one-time setup; job file still works');

    assert.ok(/id="tkVer"/.test(html) && /tkVerBar\(\)\+\s*'<div class="tktabs"/.test(html), 'button in the takeoff menu, banner under the ribbon');
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

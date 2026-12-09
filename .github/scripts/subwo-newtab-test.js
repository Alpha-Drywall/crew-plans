// Sub work order "Save as new tab" (Ken, Dec 9): the pay period's tab was already made by hand (other jobs' cards not in the app),
// and the only button was "Replace tab", which would wipe those lines. Now the office can save the app's lines on a tab with its own name.
//  1 crew-sync subwo.js: tab names cleaned to Excel's rules; write() with body.tab + new_tab copies the last tab to that name,
//    leaves the period's tab alone and refuses a name that's already there; info() lists the workbook's tabs.
//  2 index.html: default name "<period> <job>", next free name, Excel's rules.
//  3 in the app: the preview shows "Save as new tab" only when the period's tab exists AND the server lists tabs (an older crew-sync
//    would ignore the name and write over the period's tab); it sends tab + new_tab.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert');
const W = require('../../supabase/functions/crew-sync/subwo.js');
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

/* a tiny made-up workbook (no company files in this public repo) */
function book() {
  const sheet = sel => `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView ${sel ? 'tabSelected="1" ' : ''}workbookViewId="0"/></sheetViews><sheetData/></worksheet>`;
  return {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/worksheets/sheet1.xml" ContentType="w"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="w"/></Types>',
    'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="1"/></bookViews><sheets><sheet name="11.24.26" sheetId="240" r:id="rId1"/><sheet name="12.8.26" sheetId="241" r:id="rId2"/></sheets><calcPr calcId="1"/></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': sheet(false), 'xl/worksheets/sheet2.xml': sheet(true),
  };
}

(async () => {
  /* ---- 1 server ---- */
  assert.strictEqual(W.cleanTab(' 12.8.26  Dalling '), '12.8.26 Dalling');
  assert.strictEqual(W.cleanTab('a/b:c*d?[e]\\f'), 'a b c d e f');
  assert.strictEqual(W.cleanTab("'x'"), 'x');
  assert.strictEqual(W.cleanTab('x'.repeat(40)).length, 31);
  assert.strictEqual(W.cleanTab('  '), '');
  ok('1 tab names follow Excel\'s rules (no [ ] : * ? / \\, max 31)');

  const top = [{ name: 'Alvarez Construction', folder: {} }];
  const kids = [{ name: 'Alvarez Construction  WO- 2026.xlsx', file: {}, id: 'B', lastModifiedDateTime: '2026-12-08' }];
  const mk = () => {
    const calls = [], st = { sheets: ['11.24.26', '12.8.26'], grid: {} };
    const g = {
      drive: async () => 'D', retry: fn => fn(), sheets: async () => st.sheets.slice(),
      children: async p => (p === 'SUBCONTRACTORS' ? top : kids), download: async () => book(),
      req: async (m, p, b) => { calls.push({ m, p }); if (m === 'PUT') { st.sheets = W.tabNames(b); st.put = b; return { id: 'B', name: 'x.xlsx' }; } return { id: 'B', name: 'Alvarez Construction  WO- 2026.xlsx', eTag: 'E1', webUrl: 'https://sp/wo' }; },
      setFormulas: async (id, tab, a, v) => { calls.push({ m: 'SET', tab, a }); if (a.startsWith('B13')) v.forEach((r, i) => { st.grid[12 + i] = st.grid[12 + i] || Array(11).fill(''); st.grid[12 + i][1] = r[0]; }); if (a.startsWith('D13')) v.forEach((r, i) => { const row = st.grid[12 + i] = st.grid[12 + i] || Array(11).fill(''); [3, 4, 5, 6, 7].forEach((c, k) => { row[c] = r[k]; }); }); },
      formulas: async () => Array.from({ length: 22 }, (_, i) => st.grid[i] || Array(11).fill('')),
    };
    return { g, calls, st };
  };
  const zip = { unzip: b => b, zip: f => f };
  const body = { sub: 'Alvarez Construction', end: '2026-12-08', lines: [{ name: 'Dalling Hangar Elko', job: '328', code: '122', qty: 72, price: 35 }, { name: 'Dalling Hangar Elko(PERD)', job: '328', code: '124', qty: 16, price: 25 }] };
  {
    const A = mk();
    const r = await W.write(A.g, zip, Object.assign({ tab: '12.8.26 Dalling', new_tab: true }, body), p => p);
    assert.deepStrictEqual(A.st.sheets, ['11.24.26', '12.8.26', '12.8.26 Dalling'], 'new tab added after the period\'s tab, which is kept');
    assert.ok(A.calls.filter(c => c.m === 'SET').every(c => c.tab === '12.8.26 Dalling'), 'only the new tab is filled');
    assert.strictEqual(r.tab, '12.8.26 Dalling'); assert.strictEqual(r.total, 2920);
    ok('1 Save as new tab: copies the last tab to the typed name and fills only that tab; the period\'s tab is left alone');
  }
  {
    const A = mk();
    await assert.rejects(W.write(A.g, zip, Object.assign({ tab: '12.8.26', new_tab: true }, body), p => p), /already in/, 'period tab name refused');
    await assert.rejects(W.write(A.g, zip, Object.assign({ tab: '12.8.26 ', new_tab: true }, body), p => p), /already in/);
    A.st.sheets.push('12.8.26 Dalling');
    await assert.rejects(W.write(A.g, zip, Object.assign({ tab: '12.8.26 DALLING', new_tab: true }, body), p => p), /already in/, 'case ignored');
    await assert.rejects(W.write(A.g, zip, Object.assign({ tab: '//', new_tab: true }, body), p => p), /Type a name/);
    assert.ok(!A.calls.some(c => c.m === 'PUT' || c.m === 'SET'), 'nothing written when refused');
    ok('1 a name that is already a tab is refused before anything is written (never writes over a hand-made tab)');
  }
  {
    const A = mk();
    await W.write(A.g, zip, body, p => p);
    assert.ok(!A.calls.some(c => c.m === 'PUT') && A.calls.filter(c => c.m === 'SET').every(c => c.tab === '12.8.26'), 'no name = same as before (Replace fills the period tab)');
    ok('1 without a name, writing works as before');
  }
  {
    const A = mk();
    A.g.formulas = async () => Array.from({ length: 22 }, () => Array(11).fill(''));
    const info = await W.info(A.g, { sub: 'Alvarez Construction', end: '2026-12-08' });
    assert.strictEqual(info.exists, true); assert.deepStrictEqual(info.tabs, ['11.24.26', '12.8.26']);
    ok('1 info lists the workbook\'s tabs (the app uses it to offer Save as new tab)');
  }

  /* ---- 2 default name ---- */
  const H = vm.runInNewContext(['swoCleanTab', 'swoNewTabName'].map(grab).join('\n') + ';({swoCleanTab,swoNewTabName})',
    { num: v => parseFloat(v) || 0, tcTitleCase: s => String(s || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase()), String, Set, Object });
  const tot = { lines: [{ job: '321', jobName: 'TRONA VALLEY', code: '112', hrs: 10 }, { job: '328', jobName: 'DALLING HANGAR ELKO', code: '122', hrs: 72 }] };
  assert.strictEqual(H.swoNewTabName('12.8.26', tot, { tabs: ['12.8.26'], names: {} }), '12.8.26 Dalling', 'job with the most hours');
  assert.strictEqual(H.swoNewTabName('12.8.26', tot, { tabs: ['12.8.26'], names: { 328: 'Dalling Hangar Elko(PERD)' } }), '12.8.26 Dalling');
  assert.strictEqual(H.swoNewTabName('12.8.26', tot, { tabs: ['12.8.26', '12.8.26 Dalling'], names: {} }), '12.8.26 Dalling 2', 'next free name');
  assert.strictEqual(H.swoNewTabName('12.8.26', { lines: [] }, { tabs: ['12.8.26'] }), '12.8.26 (2)');
  assert.strictEqual(H.swoCleanTab('a:b'), W.cleanTab('a:b'));
  ok('2 default name "<period> <job>", next free name when taken');

  /* ---- 3 in the app ---- */
  let browser; try { browser = require('./browser.js'); } catch (e) { browser = null; }
  const B = browser && await browser.launch();
  if (!B) { console.log('ok - (no Chrome here: in-app checks skipped)'); console.log(n + ' tests passed'); return; }
  const FIX = path.join(__dirname, 'fixtures');
  const MOCK = fs.readFileSync(path.join(FIX, 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(FIX, 'seed-office.js'), 'utf8');
  const PATCH = ";(window.__seedRoster||[]).forEach((r,i)=>{r.works_for=i===0?'Alvarez Construction':null});";
  async function withPage(w, fn) {
    const pg = await browser.openApp(B, { width: w, height: 900, app: html, mock: MOCK, init: browser.BASE_INIT + SEED + PATCH });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval("document.querySelectorAll('.mwrap,.splash,#splash').forEach(e=>e.remove())");
      await fn(pg);
      assert.deepStrictEqual(pg.errors, [], 'no page errors at ' + w);
    } finally { await pg.close(); }
  }
  const setup = tabs => `(()=>{const nm=TC.roster[0].name;const x=TC.list.find(c=>(c.workers||[]).some(w=>w.name===nm));x.status='submitted';const j=S.jobs.find(j=>/^\\s*\\d{3}/.test(j.name))||S.jobs[0];window.__no=tcJobNo(j.name)||'321';
    x.workers.forEach(w=>{if(w.name===nm){w.days={0:[{job:__no,code:'112',hrs:10}]};w.extra=[]}});
    window.__sent=null;pfCall=async b=>{if(b.action==='sub_wo_info')return {folder:'SUBCONTRACTORS/Alvarez Construction',file:'Alvarez Construction  WO- 2026.xlsx',tab:'12.8.26',exists:true,newBook:false,prices:{[__no+'|112']:{price:35,tab:'11.24.26'}},codePrices:{},names:{},perd:{},badTabs:[]${tabs ? ",tabs:['11.24.26','12.8.26']" : ''}};
      window.__sent=b;return {ok:true,file:'x',webUrl:'',tab:b.tab||'12.8.26',total:350,lines:1,newBook:null}}})()`;
  try {
    for (const w of [390, 1440]) {
      await withPage(w, async pg => {
        await pg.eval('openTimecards()');
        await pg.wait("!!TC.card&&!TC.loading&&!!document.querySelector('[data-subwo]')");
        await pg.eval(setup(true));
        await pg.eval("document.querySelector('[data-subwo]').click()");
        await pg.wait("!!document.querySelector('[data-swo] [data-gonew]')");
        assert.ok(/Replace tab /.test(await pg.eval("document.querySelector('[data-swo] [data-go]').textContent")), 'Replace still there');
        await pg.eval("document.querySelector('[data-swo] [data-gonew]').click()");
        await pg.wait("!!document.querySelector('.mwrap form [name=name]')");
        assert.ok(/^\d+\.\d+\.\d+ \S+/.test(await pg.eval("document.querySelector('.mwrap form [name=name]').value")), 'default name starts with the period');
        // a taken name is refused in the app; nothing is sent
        await pg.eval("(()=>{const f=document.querySelector('.mwrap form [name=name]').form;f.querySelector('[name=name]').value='12.8.26';f.requestSubmit()})()");
        await pg.sleep(200);
        assert.strictEqual(await pg.eval('window.__sent'), null, 'taken name: nothing sent');
        await pg.eval("document.querySelector('[data-swo] [data-gonew]').click()");
        await pg.wait("!!document.querySelector('.mwrap form [name=name]')");
        await pg.eval("(()=>{const f=document.querySelector('.mwrap form [name=name]').form;f.querySelector('[name=name]').value='12.8.26 Dalling';f.requestSubmit()})()");
        await pg.wait('!!window.__sent');
        const sent = await pg.eval('window.__sent');
        assert.strictEqual(sent.action, 'sub_wo_write'); assert.strictEqual(sent.tab, '12.8.26 Dalling'); assert.strictEqual(sent.new_tab, true);
        await pg.wait("/Work order saved/.test(document.body.textContent)&&/12\\.8\\.26 Dalling/.test(document.body.textContent)");
        ok(w + ': period tab already there -> Save as new tab with a name; taken names refused');
      });
    }
    await withPage(1440, async pg => {
      await pg.eval('openTimecards()');
      await pg.wait("!!TC.card&&!TC.loading&&!!document.querySelector('[data-subwo]')");
      await pg.eval(setup(false));
      await pg.eval("document.querySelector('[data-subwo]').click()");
      await pg.wait("!!document.querySelector('[data-swo] [data-go]')");
      assert.strictEqual(await pg.eval("document.querySelectorAll('[data-gonew]').length"), 0);
      ok('1440: older server (no tab list) = no Save as new tab, so it can never write over the period tab');
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

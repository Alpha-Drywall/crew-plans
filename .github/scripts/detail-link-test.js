// Detail links on plan sheets (PlanGrid-style): finding the bubbles (12 over A501, 12/A501) and detail titles in a page's text, and in the viewer:
// tap a bubble -> the detail's sheet opens zoomed to the detail, ‹ Back to <sheet> (and the phone / browser back) returns to the same spot,
// ‹ Sheets still closes the viewer, links to sheets not in the job stay hidden, field users see links but not the office tools (🔗 Link, 🔗 Find links).
const fs = require('fs');
const vm = require('vm');
const path = require('path');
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
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(['clamp', 'SHEET_NO', 'NOT_SHEET_NO', 'tbZone', 'textLines', 'LNK_DET', 'lnkKey', 'lnkSheetTok', 'lnkR4', 'lnkFind', 'lnkParse'].map(grab).join('\n') + '\n;globalThis.f={lnkFind,lnkParse,lnkKey}', ctx);
const { lnkFind, lnkParse, lnkKey } = ctx.f; const J = x => JSON.parse(JSON.stringify(x));

/* text items as pageTextItems makes them: baseline-left x, y (y down), direction, width, size; on a 36 x 24 in sheet (2592 x 1728 pt) */
const W = 2592, H = 1728;
const it = (s, x, y, size, dx = 1, dy = 0) => ({ s, x, y, dx, dy, w: s.length * size * 0.55, size });
/* a callout bubble centred at cx, cy: detail number above the line, sheet number below */
const bubble = (cx, cy, d, s, sz = 12) => [it(d, cx - d.length * sz * 0.275, cy - sz * 0.35, sz), it(s, cx - s.length * sz * 0.75 * 0.275, cy + sz * 1.25, sz * 0.75)];
const titleBlock = num => [it('SHEET NO.', 2320, 1578, 10), it(num, 2340, 1648, 48), it('SHEET TITLE', 2320, 1468, 10), it('FIRST FLOOR PLAN', 2320, 1498, 18)];

{
  const items = [...titleBlock('A101'), ...bubble(800, 828, '12', 'A501'), ...bubble(1200, 1128, '3', 'A5.02'), it('5/A501', 1500, 728, 10),
    it('101', 500, 1028, 12), it("12'-6\"", 600, 628, 10), it('A', 296, 223, 14), it('12', 900, 1328, 9), it('SEE 4/A-301 FOR MORE', 300, 300, 10),
    ...bubble(2400, 1550, '2', 'A601')];
  const r = lnkFind(items, W, H);
  const got = J(r.refs.map(x => x.d + '/' + x.s).sort());
  assert.deepStrictEqual(got, ['12/A501', '3/A5.02', '5/A501'], 'the two bubbles and the one-line 5/A501 are found; room numbers, dimensions, grid bubbles, notes and the title block are not: ' + got);
  const b = r.refs.find(x => x.d === '12');
  assert.ok(Math.abs(b.x - 800 / W) < 0.004 && Math.abs(b.y - 828 / H) < 0.01, 'bubble position is its centre, as a fraction of the sheet: ' + JSON.stringify(b));
  assert.ok(b.r > 0.004 && b.r < 0.02, 'bubble size: ' + b.r);
  ok('a plan: stacked bubbles and 12/A501 text are links; room numbers, dimensions, grid bubbles, notes and the title block are not');
}
{
  const items = [...titleBlock('A501'), ...bubble(400, 1428, '12', 'A501', 16), it('TYPICAL HEAD OF WALL', 450, 1418, 14), it('SCALE: 3" = 1\'-0"', 450, 1438, 9),
    it('5', 1395, 1434, 16), it('BULKHEAD', 1440, 1423, 14), it('SCALE: 1 1/2" = 1\'-0"', 1440, 1443, 9), it('7', 300, 400, 16)];
  const r = lnkFind(items, W, H);
  assert.deepStrictEqual(J(r.refs.map(x => x.d + '/' + x.s)), ['12/A501'], 'the title bubble with its own sheet number is kept (it marks where detail 12 is)');
  assert.deepStrictEqual(J(r.anc.map(x => x.d)), ['12', '5'], 'a title next to a SCALE line marks its detail (12 too, when it has its sheet number: callouts on the same sheet zoom to it); a lone 7 does not');
  ok('a detail sheet: title bubbles (with or without the sheet number) mark where each detail is');
}
{
  /* a sheet shown turned 90°: text runs up the page (dx 0, dy -1); the bubble is stacked along the text's own "down" */
  const up = (s, x, y, size) => ({ s, x, y, dx: 0, dy: -1, w: s.length * size * 0.55, size });
  const items = [up('12', 1000, 900, 12), up('A501', 1015, 905, 9), up('101', 500, 500, 12)];
  const r = lnkFind(items, W, H);
  assert.deepStrictEqual(J(r.refs.map(x => x.d + '/' + x.s)), ['12/A501'], 'rotated bubble found: ' + JSON.stringify(r.refs));
  ok('rotated text: a bubble drawn sideways is still found');
}
{
  assert.deepStrictEqual(JSON.parse(JSON.stringify(lnkParse('12/A501'))), { d: '12', s: 'A501' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(lnkParse(' 3 / a5.01 '))), { d: '3', s: 'A5.01' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(lnkParse('A-501'))), { d: '', s: 'A-501' });
  assert.strictEqual(lnkParse('hello'), null); assert.strictEqual(lnkParse('12/'), null);
  assert.strictEqual(lnkKey('A5.01'), lnkKey('a-501')); assert.strictEqual(lnkKey('A5.01'), 'A501');
  ok('typed links: 12/A501, 3 / a5.01 and A-501 read; A5.01, A-501 and A501 are the same sheet');
}

const saveCheck = (async () => {
  /* saving: the bucket takes JPEG / PNG / PDF only and has no overwrite rule, so JSON falls back to a PDF label and a change removes the old file first */
  const run = async (allowJson) => {
    const store = {}, log = [], c = { LNK: { c: {} }, idbPut: async () => { }, Blob: class { constructor(a) { this.t = a.join(''); } } };
    c.putFile = async (p, b, ty) => { log.push('put ' + ty); if (ty === 'application/json' && !allowJson) throw new Error('mime type application/json is not supported'); if (store[p]) throw new Error('The resource already exists'); store[p] = b.t; };
    c.rmFiles = async ps => { log.push('rm'); ps.forEach(p => delete store[p]); return { data: [] }; };
    c.globalThis = c; vm.runInNewContext(['lnkPath', 'lnkPut', 'lnkSave'].map(grab).join('\n') + ';globalThis.save=lnkSave', c);
    await c.save({ id: 's1', job_id: 'j1' }, { v: 1, refs: [], anc: [] }); await c.save({ id: 's1', job_id: 'j1' }, { v: 1, refs: [{ d: '1', s: 'A1' }], anc: [] });
    return { log: log.join(', '), body: store['j1/sheets/s1_links.json'], cached: JSON.stringify(c.LNK.c.s1.refs) };
  };
  return Promise.all([run(false), run(true)]).then(([a, b]) => {
    assert.strictEqual(a.log, 'put application/json, put application/pdf, put application/json, put application/pdf, rm, put application/json, put application/pdf', 'today\'s bucket: ' + a.log);
    assert.strictEqual(b.log, 'put application/json, put application/json, put application/pdf, rm, put application/json', 'bucket that takes JSON: ' + b.log);
    [a, b].forEach(x => { assert.ok(x.body.includes('"d":"1"'), 'the changed links are stored'); assert.strictEqual(x.cached, '[{"d":"1","s":"A1"}]'); });
    ok('saving links: works with the bucket as it is (PDF label), and as JSON if the bucket allows it; a change replaces the old file');
  });
})();
/* ---- in the app ---- */
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
function mockFor(role) {
  if (role === 'office') return MOCK0;
  let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
  m = m.replace('is_anonymous:false}', role === 'viewer' ? 'is_anonymous:true,user_metadata:{pw_set:true}}' : 'is_anonymous:false,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
const memSeed = role => "window.__seedMembers=['" + J0 + "'].map(j=>({job_id:j,user_id:'u-office',role:'" + role + "',name:'Ken'}));\n";
/* js1 = A1.01, js5 = A5.01, js4 = A3.01 in the seed. A1.01 has three bubbles: 12/A5.01, 7/A3.01 (no title found there) and 3/A9.99 (not in this job). A5.01 has detail 12's title. */
const LINKS = "LNK.c.js1={v:1,refs:[{d:'12',s:'A501',x:.3,y:.4,r:.006},{d:'7',s:'A3.01',x:.5,y:.4,r:.006},{d:'3',s:'A999',x:.6,y:.6,r:.006}],anc:[]};LNK.c.js5={v:1,refs:[{d:'12',s:'A5.01',x:.7,y:.75,r:.01}],anc:[]};LNK.c.js4={v:1,refs:[],anc:[]}";
async function withApp(B, w, role, fn) {
  const init = (role !== 'office' ? memSeed(role) : '') + BASE_INIT + SEED;
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: mockFor(role), init });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
    await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#tabBody .grid .sheet')", 15000);
    await pg.eval(LINKS);
    return await fn(pg);
  } finally { await pg.close(); }
}
const clickEl = async (pg, sel) => { const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`); assert.ok(r, 'on screen: ' + sel); await pg.click(r[0], r[1]); };
const open = async (pg, id) => { await pg.eval("openSheet('" + id + "')"); await pg.wait("V&&V.id==='" + id + "'&&V.W>0&&V.lnk!==undefined", 15000); await pg.sleep(200); };
const lastToast = pg => pg.eval("(()=>{const t=[...document.querySelectorAll('#toasts > *')].pop();return t?t.textContent:''})()");

async function viewerRun(B, w, role) {
  return withApp(B, w, role, async pg => {
    const o = {};
    await pg.eval("S.tab='plans';render()"); await pg.sleep(200);
    o.findBtn = await pg.eval("!!document.querySelector('#lnkFind')");
    await open(pg, 'js1');
    o.links = await pg.eval("[...document.querySelectorAll('#lnkLayer .lnk')].map(b=>b.title)");
    o.linkTool = await pg.eval("(()=>{layersPanel();const b=!!document.querySelector('.mwrap [data-lnked]');document.querySelectorAll('.mwrap').forEach(m=>m.close());return b})()");
    o.t0 = await pg.eval('JSON.stringify(V.t)');
    /* tap 12/A5.01 */
    await clickEl(pg, '#lnkLayer .lnk[title="12/A501"]'); await pg.wait("V&&V.id==='js5'&&V.W>0&&!LNK.pend", 10000); await pg.sleep(200);
    o.jump = await pg.eval(`(()=>{const r=V.stage.getBoundingClientRect(),a={x:.7*V.W*V.t.s+V.t.x,y:.75*V.H*V.t.s+V.t.y},fs=Math.min(r.width/V.W,r.height/V.H)*.97;
      return {zoomed:V.t.s>fs*2,ax:a.x/r.width,ay:a.y/r.height,back:(document.querySelector('#lnkBack')||{}).textContent||'',flash:!!document.querySelector('.lnkfl'),title:document.querySelector('.vt').textContent}})()`);
    await clickEl(pg, '#lnkBack'); await pg.wait("V&&V.id==='js1'&&V.W>0&&!LNK.pend", 10000); await pg.sleep(200);
    o.backT = await pg.eval('JSON.stringify(V.t)'); o.backBtn = await pg.eval("!!document.querySelector('#lnkBack')");
    /* the phone / browser back does the same */
    await clickEl(pg, '#lnkLayer .lnk[title="12/A501"]'); await pg.wait("V&&V.id==='js5'&&!LNK.pend", 10000); await pg.sleep(200);
    await pg.eval('history.back()'); await pg.wait("V&&V.id==='js1'&&!LNK.pend", 10000); await pg.sleep(300);
    o.histBack = await pg.eval("({open:!!V&&!document.querySelector('#viewer').hidden,hash:location.hash,t:JSON.stringify(V.t)})");
    /* a detail with no title found: the sheet opens and says so */
    await clickEl(pg, '#lnkLayer .lnk[title="7/A3.01"]'); await pg.wait("V&&V.id==='js4'&&!LNK.pend", 10000); await pg.sleep(200);
    o.noAnchor = await lastToast(pg);
    /* ‹ Sheets after a jump closes the viewer and leaves no sheet history behind */
    await clickEl(pg, '#vBack'); await pg.wait('!V', 5000); await pg.sleep(600);
    o.closed = await pg.eval("({v:!!V,hash:location.hash,st:LNK.st.length})");
    if (role === 'office') {
      await open(pg, 'js1');
      await pg.eval("document.querySelectorAll('#toasts > *').forEach(e=>e.remove())"); await pg.sleep(200); await pg.eval('layersPanel()'); await pg.sleep(200); await clickEl(pg, '.mwrap [data-lnked]'); await pg.wait("V.mode==='link'&&!document.querySelector('.mwrap')", 3000);
      o.edMode = await pg.eval("({n:document.querySelectorAll('#lnkLayer .lnk').length,ed:document.querySelector('#lnkLayer').classList.contains('lked')})");
      const c = await pg.eval("(()=>{const r=V.stage.getBoundingClientRect();return [r.left+.8*V.W*V.t.s+V.t.x,r.top+.2*V.H*V.t.s+V.t.y]})()");
      await pg.click(c[0], c[1]); await pg.wait("!!document.querySelector('.mwrap form [name=to]')", 5000);
      await pg.eval("(()=>{const i=document.querySelector('.mwrap form [name=to]');i.value='4/A3.01';i.closest('form').requestSubmit()})()");
      await pg.wait("(V.lnk.refs||[]).some(r=>r.m&&r.d==='4')", 5000);
      o.saved = await pg.eval("JSON.stringify(LNK.c.js1.refs.filter(r=>r.m).map(r=>[r.d,r.s,Math.round(r.x*10)/10,Math.round(r.y*10)/10]))");
      await clickEl(pg, '#modeRow [data-mode=pin]'); o.offInDraw = await pg.eval("getComputedStyle(document.querySelector('#lnkLayer .lnk')).pointerEvents");
    }
    return o;
  });
}

(async () => {
  await saveCheck;
  const B = await launch();
  if (!B) { console.log('no Chrome found: browser checks skipped'); console.log(n + ' passed'); return; }
  try {
    for (const [w, role] of [[1440, 'office'], [390, 'viewer'], [390, 'office']]) {
      const o = await viewerRun(B, w, role), who = role + ' at ' + w + ' px';
      assert.deepStrictEqual(o.links.sort(), ['12/A501', '7/A3.01'], who + ': bubbles to sheets in the job show, 3/A999 (not in the job) does not');
      assert.ok(o.jump.zoomed && Math.abs(o.jump.ax - .35) < .02 && Math.abs(o.jump.ay - .62) < .02, who + ': A5.01 opens zoomed in on detail 12: ' + JSON.stringify(o.jump));
      assert.ok(o.jump.title.includes('A5.01'), who + ': the A5.01 sheet is open');
      assert.strictEqual(o.jump.back, '‹ ' + (role === 'viewer' ? 'Back to ' : 'Back to ') + 'A1.01', who + ': ‹ Back to A1.01 shows');
      assert.ok(o.jump.flash, who + ': the detail is flashed');
      assert.strictEqual(o.backT, o.t0, who + ': ‹ Back returns to A1.01 at the same zoom and spot');
      assert.ok(!o.backBtn, who + ': no Back button once back where you started');
      assert.deepStrictEqual(o.histBack, { open: true, hash: '#sheet', t: o.t0 }, who + ': the phone / browser back returns to A1.01 and keeps the viewer open');
      assert.ok(/Detail 7 wasn't found/.test(o.noAnchor), who + ': says when the detail could not be found: ' + o.noAnchor);
      assert.deepStrictEqual(o.closed, { v: false, hash: '', st: 0 }, who + ': ‹ Sheets after jumps closes the viewer');
      if (role === 'office') {
        assert.ok(o.findBtn && o.linkTool, 'office: 🔗 Find links and Link details by hand (in Layers) are there');
        assert.deepStrictEqual(o.edMode, { n: 3, ed: true }, 'office: in Link mode every link shows (also 3/A999) so wrong ones can be removed');
        assert.strictEqual(o.saved, JSON.stringify([['4', 'A3.01', 0.8, 0.2]]), 'office: a typed link is saved where it was tapped');
        assert.strictEqual(o.offInDraw, 'none', 'office: links do not catch taps while placing a pin');
      } else assert.ok(!o.findBtn && !o.linkTool, 'field: no 🔗 Find links or Link details by hand');
      ok(who + ': tap a bubble -> detail sheet zoomed to the detail; ‹ Back / phone back return to the same spot; ‹ Sheets closes' + (role === 'office' ? '; Link tool adds a link' : '; no office tools'));
    }
    /* office at 1440 px: Links from job folder lists the job folder's plan PDFs (the list comes from the same crew-sync call Add plans from job folder uses) */
    const fl = await withApp(B, 1440, 'office', async pg => {
      await pg.eval("S.tab='plans';render()"); await pg.sleep(200);
      await pg.eval("sb.functions.invoke=async(n,o)=>({data:{folder:'BID TRANSFER/JOB',files:[{id:'f1',name:'A - PLANS.pdf',path:'x/A.pdf',size:1000}],truncated:false},error:null})");
      const had = await pg.eval("!!document.querySelector('#lnkFolder')");
      await clickEl(pg, '#lnkFolder'); await pg.wait("!!document.querySelector('.mwrap [data-i]')", 5000);
      const listed = await pg.eval("document.querySelector('.mwrap').textContent.includes('A - PLANS.pdf')");
      await pg.eval("document.querySelectorAll('.mwrap').forEach(m=>m.close())");
      return { had, listed };
    });
    assert.ok(fl.had && fl.listed, 'office: Links from job folder lists the job folder PDFs: ' + JSON.stringify(fl));
    ok('office at 1440 px: Links from job folder lists the plan PDFs in the job folder');
    /* office on a phone: 🔗 Find links (pick a whole plan set PDF) is on the phone row as an icon; the Plans tools never scroll sideways */
    const ph = await withApp(B, 360, 'office', async pg => { await pg.eval("S.tab='plans';render()"); await pg.sleep(300);
      return pg.eval("({there:!!document.querySelector('#lnkFind'),shown:document.querySelector('#lnkFind').getClientRects().length,sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth})"); });
    assert.ok(ph.there && ph.shown && ph.sw <= ph.cw, 'office at 360 px: Find links shown (icon), no sideways scroll: ' + JSON.stringify(ph));
    ok('office at 360 px: Find links is on the phone too (icon), the Plans tools fit');
  } finally { await B.close(); }
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });

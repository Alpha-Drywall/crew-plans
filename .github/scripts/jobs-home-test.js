// Tests for the Jobs home (office, Operations › Jobs): the job list and the old Dashboard in one page, with App | Board views.
// Part 1 (pure, functions pulled out of index.html): the KPI tiles use the same maths as the old Dashboard; Active / Needs attention / Done split and count;
// Last report wording; the Board's values from the app (job #, GC, supplier, foreman, location, start date, last labor date), typed values winning and
// clearing back to the app's value; the Excel rows in JOB BOARD.xlsx order; the board write (re-read, only labor.board changes, updated_at check and retry,
// insert when the job has no row, never an upsert of the whole row).
// Part 2 (source): no Dashboard tab; an old 'dash' section opens Jobs; App | Board saved per device; Help / guide updated; no banked hours text.
// Part 3 (headless Chrome on the fake back end): App / Board switch remembered after a reload and right-most in the row; filters and the Needs attention count;
// KPI tiles = the Dashboard maths on the rows shown; Board values from the app; a click-to-type cell saves only labor.board (update with the updated_at check,
// no upsert) and clearing it goes back to the app's value; Move to retention / Back to active from the ⋯ job menu (Active, Done, Retention table);
// an old remembered Dashboard section opens Jobs; foremen and view-only crew keep their own home (no page row, no Board, no retention item).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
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
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

/* ---- part 1: pure ---- */
const NAMES = ['num', 'dayDiff', 'boardClean', 'JB_KEYS', 'jhSplit', 'jhNo', 'jhProj', 'jhMdy', 'jhBoardRow', 'JB_COLS', 'JB_RCOLS', 'jbVal', 'jhBoardAoa', 'jhAgo', 'dashKpiVals', 'jhBoardSave'];
function load(ctx) {
  const c = Object.assign({ Math, Date, String, Number, Set, Object, Array, JSON, isFinite, parseFloat, Error, vl: (e) => e, today: () => '2026-11-30', pmName: id => ({ o1: 'Ken', o2: 'Rob' })[id] || '', S: {} }, ctx || {});
  vm.runInNewContext(NAMES.map(grab).join('\n') + '\n;globalThis.__f={' + NAMES.join(',') + '}', Object.assign(c, { globalThis: c }));
  c.q = c.q || (async p => { const r = await p; if (r.error) throw r.error; return r.data; });
  return c;
}
/* the KPI maths exactly as the Dashboard had it (renderDash on main before this change) */
function oldKpi(rs, jobsFlagged) {
  const sum = f => rs.reduce((a, r) => a + (Number(f(r)) || 0), 0), con = sum(r => r.contract), bil = sum(r => r.billed$), wd = rs.filter(r => r.done != null && r.contract > 0), wdc = wd.reduce((a, r) => a + r.contract, 0),
    avgDone = wdc ? wd.reduce((a, r) => a + r.done * r.contract, 0) / wdc : null, ov = rs.filter(r => r.over).length, ub = rs.filter(r => r.under).length, np = rs.filter(r => r.nudge).length;
  return { att: jobsFlagged, con, bil, avgDone, ov, ub, np, lines: rs.filter(r => r.contract).length };
}
/* a fake Supabase for the board write: one job_budget table; records every request; .is / .eq filters; update returns the rows it changed */
function fakeSb(rows, hook) {
  const log = [];
  const from = table => {
    const st = { op: 'select', f: [], payload: null, maybe: false };
    const b = {
      select() { return b }, eq(c, v) { st.f.push([c, v]); return b }, is(c, v) { st.f.push([c, v === null ? null : v, 'is']); return b }, maybeSingle() { st.maybe = true; return b },
      update(v) { st.op = 'update'; st.payload = v; return b }, insert(v) { st.op = 'insert'; st.payload = v; return b }, upsert(v) { st.op = 'upsert'; st.payload = v; return b },
      then(res, rej) {
        return Promise.resolve().then(() => {
          log.push({ op: st.op, f: st.f.map(x => x.slice()) });
          if (hook) hook(st, rows);
          const hit = rows.filter(r => st.f.every(([c, v, k]) => k === 'is' ? r[c] == null : r[c] === v));
          if (st.op === 'select') return { data: st.maybe ? (hit[0] ? JSON.parse(JSON.stringify(hit[0])) : null) : hit, error: null };
          if (st.op === 'update') { hit.forEach(r => Object.assign(r, JSON.parse(JSON.stringify(st.payload)))); return { data: hit.map(r => ({ job_id: r.job_id })), error: null } }
          if (st.op === 'insert') { if (rows.some(r => r.job_id === st.payload.job_id)) return { data: null, error: { code: '23505', message: 'duplicate key' } }; rows.push(JSON.parse(JSON.stringify(st.payload))); return { data: null, error: null } }
          return { data: null, error: { message: 'not allowed in this test: ' + st.op } };
        }).then(res, rej);
      }
    };
    return b;
  };
  return { sb: { from }, log };
}

(async () => {
  const F = load().__f;

  await t('KPI tiles: the same numbers as the old Dashboard (contract, billed, Done weighted by contract, counts)', () => {
    const rs = [{ contract: 200000, billed$: 105000, done: 50, flags: 1, over: 1, under: 0, nudge: null }, { contract: 0, billed$: 0, done: 80, flags: 0 }, { contract: 50000, billed$: 10000, done: null, flags: 2, under: 12, nudge: { days: 3 } },
      { contract: 100000, billed$: 0, done: 20, flags: 0 }, { contract: 626754, billed$: 407390, done: 70, flags: 1, over: 2 }];
    const K = F.dashKpiVals(rs), O = oldKpi(rs, rs.filter(r => r.flags).length);
    assert.strictEqual(K.n, 5);
    ['att', 'con', 'bil', 'ov', 'ub', 'np', 'lines'].forEach(k => assert.strictEqual(K[k], O[k], k));
    assert.ok(Math.abs(K.avgDone - O.avgDone) < 1e-9, 'Done weighted by contract');
    const E = F.dashKpiVals([]); assert.strictEqual(E.n, 0); assert.strictEqual(E.con, 0); assert.strictEqual(E.avgDone, null);
    assert.ok(/kpi\(K\.n,'Job'\+\(K\.n===1\?'':'s'\)/.test(html) && html.includes("kpi(wait?w:dashP(K.avgDone),'Done (from hours)'"), 'same tile labels: Jobs, Contract, Billed to date, Done (from hours)');
  });

  await t('filters: Active = not in Retention, Needs attention = active jobs with a flag (the chip count), Done = Retention jobs', () => {
    const jobs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], R = { a: { flags: 2 }, b: { flags: 0 }, c: { flags: 1 }, d: { flags: 0 } };
    const sp = F.jhSplit(jobs, R, j => j.id === 'c' || j.id === 'd');
    assert.deepStrictEqual([...sp.active.map(j => j.id)], ['a', 'b']);
    assert.deepStrictEqual([...sp.att.map(j => j.id)], ['a'], 'a flagged job in Retention does not count');
    assert.deepStrictEqual([...sp.done.map(j => j.id)], ['c', 'd']);
  });

  await t('Last report: Today / Yesterday / n days ago / –', () => {
    assert.strictEqual(F.jhAgo('2026-11-30', '2026-11-30'), 'Today');
    assert.strictEqual(F.jhAgo('2026-12-02', '2026-11-30'), 'Today', 'a future date reads Today');
    assert.strictEqual(F.jhAgo('2026-11-29', '2026-11-30'), 'Yesterday');
    assert.strictEqual(F.jhAgo('2026-11-27T10:00:00Z', '2026-11-30'), '3 days ago');
    assert.strictEqual(F.jhAgo(null, '2026-11-30'), '–'); assert.strictEqual(F.jhAgo('', '2026-11-30'), '–');
  });

  await t('Board: values from the app (job #, project, GC, PM, supplier from PO lines, foreman, location, start date, last labor date)', () => {
    const j = { id: 'j', name: '328 - Dalling Hangar Elko', gc_name: 'Ormaza', pm: 'o1', addr: 'Elko, NV' };
    const L = { materials: { lines: [{ sup: 'LKL' }, { sup: 'lkl ' }, { sup: 'FBM' }, { sup: '' }, {}] }, lookahead: { '2026-11-18': ['Juan'], '2026-11-16': [], bad: ['x'] } };
    const r = F.jhBoardRow(j, L, { fm: ['Juan Romero', 'Luis Duarte'], first: '2026-11-17', last: '2026-11-25' });
    assert.strictEqual(r.no, '328'); assert.strictEqual(r.project, 'DALLING HANGAR ELKO'); assert.strictEqual(r.gc, 'ORMAZA'); assert.strictEqual(r.pm, 'Ken');
    assert.deepStrictEqual([r.supplier.v, r.supplier.src], ['LKL, FBM', 'app'], 'distinct suppliers on the PO lines');
    assert.deepStrictEqual([r.foreman.v, r.foreman.src], ['Juan Romero, Luis Duarte', 'app'], 'editors on the job');
    assert.deepStrictEqual([r.location.v, r.location.src], ['Elko, NV', 'app']);
    assert.deepStrictEqual([r.start.v, r.start.src], ['11/17/26', 'app'], 'first labor day or first planned lookahead day, whichever is first');
    assert.deepStrictEqual([r.equipment.v, r.equipment.src, r.notes.v], ['', '', ''], 'no app source: blank until typed');
    assert.deepStrictEqual([r.last_labor.v, r.ret], ['11/25/26', false]);
    const bare = F.jhBoardRow({ id: 'x', name: 'No number job' }, null, null);
    assert.strictEqual(bare.no, ''); assert.strictEqual(bare.project, 'NO NUMBER JOB'); assert.strictEqual(bare.supplier.v, ''); assert.strictEqual(bare.start.v, '');
  });

  await t('Board: a typed value wins over the app\'s; clearing it goes back to the app\'s; retention and last labor date', () => {
    const j = { id: 'j', name: '320 - IFA Elko', addr: 'Elko, NV' };
    const L = { materials: { lines: [{ sup: 'FBM' }] }, board: { supplier: 'LKL', start: 'Q2 2027', equipment: 'Scissor lift', notes: '  ', location: '', retention: { on: true, last_labor: '10/2/26' }, junk: 5 } };
    const r = F.jhBoardRow(j, L, { last: '2026-09-30' });
    assert.deepStrictEqual([r.supplier.v, r.supplier.src, r.supplier.app], ['LKL', 'typed', 'FBM']);
    assert.deepStrictEqual([r.start.v, r.start.src], ['Q2 2027', 'typed'], 'start date is free text (Q2 2027)');
    assert.deepStrictEqual([r.equipment.v, r.equipment.src], ['Scissor lift', 'typed']);
    assert.deepStrictEqual([r.notes.v, r.location.v, r.location.src], ['', 'Elko, NV', 'app'], 'blank typed values fall back');
    assert.deepStrictEqual([r.ret, r.last_labor.v, r.last_labor.src, r.last_labor.app], [true, '10/2/26', 'typed', '9/30/26']);
    const c = F.boardClean(L.board);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(c)), { start: 'Q2 2027', supplier: 'LKL', equipment: 'Scissor lift', retention: { on: true, last_labor: '10/2/26' } }, 'only the board keys, strings, trimmed');
    delete L.board.supplier;
    assert.deepStrictEqual([F.jhBoardRow(j, L, {}).supplier.v, F.jhBoardRow(j, L, {}).supplier.src], ['FBM', 'app'], 'cleared: back to the PO supplier');
  });

  await t('⤓ Excel: the board in JOB BOARD.xlsx order and the Retention table (PROJECT, JOB #, LAST LABOR DATE)', () => {
    assert.deepStrictEqual(JSON.parse(JSON.stringify(F.JB_COLS.map(c => c[1]))), ['PROJECT', 'JOB #', 'GC', 'START DATE', 'SUPPLIER', 'FOREMAN', 'PM', 'EQUIPMENT', 'LOCATION', 'NOTES']);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(F.JB_RCOLS.map(c => c[1]))), ['PROJECT', 'JOB #', 'LAST LABOR DATE']);
    const r = F.jhBoardRow({ id: 'j', name: '331 - Nordic Valley WWTP', gc_name: 'Hogan', pm: 'o1' }, { board: { start: 'Q2 2027', notes: 'Starts in spring' } }, { fm: ['Juan'] });
    const A = JSON.parse(JSON.stringify(F.jhBoardAoa([r], [r])));
    assert.deepStrictEqual(A.board[1], ['NORDIC VALLEY WWTP', '331', 'HOGAN', 'Q2 2027', '', 'Juan', 'Ken', '', '', 'Starts in spring']);
    assert.deepStrictEqual(A.ret, [['PROJECT', 'JOB #', 'LAST LABOR DATE'], ['NORDIC VALLEY WWTP', '331', '']]);
  });

  await t('board write: re-reads the row, changes only labor.board, writes only if updated_at is unchanged (else re-reads and tries again), never upserts', async () => {
    const rows = [{ job_id: 'j', updated_at: '2026-11-30T01:00:00Z', labor: { hours: { '112': 100 }, materials: { lines: [{ id: 'm1', sup: 'FBM' }] }, billing: { lines: [{ n: 'Framing', v: 1000 }] }, board: { notes: 'old' } } }];
    let bumped = false;
    // someone else writes the row between our read and our first write
    const { sb, log } = fakeSb(rows, (st, rs) => { if (st.op === 'update' && !bumped) { bumped = true; rs[0].updated_at = '2026-11-30T01:00:05Z'; rs[0].labor.materials.lines.push({ id: 'm2', sup: 'LKL' }); } });
    const C = load({ sb }); const L = await C.__f.jhBoardSave('j', B => { B.equipment = 'Lift'; delete B.notes; });
    assert.deepStrictEqual(log.map(x => x.op), ['select', 'update', 'select', 'update'], 'first write refused (updated_at changed), re-read, second write');
    assert.ok(log.filter(x => x.op === 'update').every(x => x.f.some(f => f[0] === 'updated_at')), 'every write is conditional on updated_at');
    assert.deepStrictEqual(rows[0].labor.materials.lines.map(l => l.id), ['m1', 'm2'], 'the other writer\'s change is kept');
    assert.deepStrictEqual(rows[0].labor.hours, { '112': 100 }); assert.deepStrictEqual(rows[0].labor.billing, { lines: [{ n: 'Framing', v: 1000 }] });
    assert.deepStrictEqual(rows[0].labor.board, { equipment: 'Lift' }, 'only the board key changed (cleared notes gone, empty retention left out)');
    assert.notStrictEqual(rows[0].updated_at, '2026-11-30T01:00:05Z', 'updated_at stamped');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(L.board)), { equipment: 'Lift' });
    assert.ok(!log.some(x => x.op === 'upsert'), 'no upsert');
  });

  await t('board write: a job with no job_budget row gets one (insert); a row with no updated_at is matched with IS NULL; gives up after 4 tries', async () => {
    const rows = [];
    const a = fakeSb(rows); await load({ sb: a.sb }).__f.jhBoardSave('new', B => { B.retention.on = true; });
    assert.deepStrictEqual(a.log.map(x => x.op), ['select', 'insert']); assert.deepStrictEqual(rows[0].labor, { board: { retention: { on: true, last_labor: '' } } });
    const rows2 = [{ job_id: 'k', labor: { lookahead: { '2026-12-01': ['Juan'] } } }];
    const b = fakeSb(rows2); await load({ sb: b.sb }).__f.jhBoardSave('k', B => { B.location = 'Ogden, UT'; });
    assert.ok(b.log[1].f.some(f => f[0] === 'updated_at' && f[2] === 'is'), 'IS NULL when the row has no updated_at yet');
    assert.deepStrictEqual(rows2[0].labor, { lookahead: { '2026-12-01': ['Juan'] }, board: { location: 'Ogden, UT' } });
    const rows3 = [{ job_id: 'z', updated_at: 'a', labor: {} }];
    const c = fakeSb(rows3, (st, rs) => { if (st.op === 'update') rs[0].updated_at = String(Math.random()); });
    await assert.rejects(load({ sb: c.sb }).__f.jhBoardSave('z', B => { B.notes = 'x'; }), /changed this job/);
    assert.strictEqual(c.log.filter(x => x.op === 'update').length, 4);
  });

  /* ---- part 2: source ---- */
  await t('source: no Dashboard tab, an old \'dash\' section opens Jobs, App | Board per device, Retention in the ⋯ job menu (office only)', () => {
    assert.ok(/const HOME_SECS=\[\['jobs','Jobs'\],\['bids','Bids'\],\['tc','Time cards'\],\['exp','Expenses'\],\['look','Lookahead'\]\];/.test(html), 'section list without Dashboard');
    assert.ok(html.includes("const OPS_SECS=['jobs','tc','exp','look'];"));
    assert.ok(html.includes("if(S.view==='dash'){S.view='jobs';"), 'a dash view becomes Jobs');
    assert.ok(html.includes("function openDash(){if(!homeTabs())return;homeGo('jobs')}"));
    assert.ok(html.includes("const jhView=()=>{const v=lsGet(JH_VIEW);return v==='board'?'board':v==='results'&&homeTabs()?'results':'app'};") && html.includes("JH_VIEW='acv.jobsView'"), 'App | Board saved per device');
    assert.ok(/pageRow\(\{id:'jobs',title:vl\('Jobs','Trabajos'\),switches:chips,actions:acts,formApp:fa(,cls:vw==='board'\?'jhbd':'')?\}\)/.test(html), 'App | Board in the Form | App slot (right-most)');
    assert.ok(html.includes("(homeTabs()&&j.stage!=='bid'?'<button class=\"btn\" data-a=\"ret\">'"), 'retention item for office only, jobs only');
    assert.ok(/@media print\{@page\{size:landscape/.test(html), 'the board prints landscape');
    const i = html.indexOf('/* ===== Jobs home (office)'), seg = html.slice(i, html.indexOf('function bindJobsHome', i) + 2000);
    assert.ok(i > 0 && !/bank/i.test(seg), 'no banked hours text');
    const guide = fs.readFileSync('docs/UI-GUIDE.md', 'utf8');
    assert.ok(/App \| Board/.test(guide) && /Dashboard is part of Jobs|folded into Jobs/i.test(guide), 'docs/UI-GUIDE.md describes the Jobs home and the App | Board slot');
  });

  /* ---- part 3: browser ---- */
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const J0 = '11111111-1111-4111-8111-111111111111';
  const mockFor = role => {
    if (role === 'office') return MOCK0;
    let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
    return m.replace('is_anonymous:false}', role === 'viewer' ? 'is_anonymous:true,user_metadata:{pw_set:true}}' : 'is_anonymous:false,user_metadata:{pw_set:true}}');
  };
  // extra seed: 318 IFA Elko over budget on 112 with an FBM PO and a GC; 322 with an LKL PO; foremen on J0; a daily report on 331 three days ago
  const EXTRA = "(function(){const b=window.__seedBudget;const f=id=>{let r=b.find(x=>x.job_id===id);if(!r){r={job_id:id,labor:{}};b.push(r)}return r};" +
    "Object.assign(f('j318').labor,{hpd:10,hours:{'112':100},cost:{as_of:'2026-11-20',history:[{date:'2026-11-20',used:{'112':150}}]},materials:{lines:[{id:'m1',po:'001',sup:'FBM',item:'Stud',qty:10}]}});" +
    "Object.assign(f('j322').labor,{materials:{lines:[{id:'m2',po:'002',sup:'LKL',item:'Board',qty:10}]}});" +
    "const d=new Date();d.setDate(d.getDate()-3);const p2=x=>String(x).padStart(2,'0');window.__seedLogs=(window.__seedLogs||[]).concat([{id:'lgx331',job_id:'j331',date:d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate()),hours:20,user_id:'u-f'}]);" +
    "window.__seedMembers=window.__seedMembers||[{job_id:'" + J0 + "',user_id:'u-f1',name:'Juan Perez',role:'editor'},{job_id:'" + J0 + "',user_id:'u-v',name:'Viewer Vic',role:'viewer'}];})();\n";
  const CLEAN = "document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
  async function withApp(w, role, fn, pre) {
    const init = BASE_INIT + (pre || '') + SEED + EXTRA + (role === 'office' ? "document.addEventListener('DOMContentLoaded',()=>{});" : '');
    let mock = mockFor(role); if (role === 'office') mock = mock.replace('members:[]', 'members:window.__seedMembers||[]');
    const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock, init });
    try { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); await fn(pg); assert.deepStrictEqual(pg.errors, [], 'no page errors'); }
    finally { await pg.close(); }
  }
  const clickEl = async (pg, sel) => { const r = await pg.eval("(()=>{const e=document.querySelector(" + JSON.stringify(sel) + ");if(!e)return null;e.scrollIntoView({block:'nearest'});const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()"); assert.ok(r, 'nothing to click: ' + sel); await pg.click(r[0], r[1]); };
  const READY = "S.view==='jobs'&&!!S.dash&&!!S.jh&&!!document.querySelector('main.hm')";
  try {
    await t('App | Board: a click switches, the choice is saved per device and kept after a reload; App | Board is the right-most item of the page row', async () => {
      for (const w of [1440, 820]) await withApp(w, 'office', async pg => {
        await pg.eval("localStorage.removeItem('acv.jobsView');lsSet('crewplans.jobView','all');homeGo('jobs')"); await pg.wait(READY + "&&!!document.querySelector('main.hm tr.drow')");
        const last = () => pg.eval("(()=>{const l=[...document.querySelectorAll('.pgrow .prr>*')].filter(e=>e.getClientRects().length);return l[l.length-1].className+'|'+!!l[l.length-1].querySelector('[data-jhv]')})()");
        assert.strictEqual(await last(), 'prfa|true', 'App | Board right-most at ' + w);
        assert.ok(await pg.eval("!!document.querySelector('.pgrow [data-jhv=app].on')&&!document.querySelector('.jboard')"), 'App view by default');
        await clickEl(pg, '.pgrow [data-jhv=board]'); await pg.wait("lsGet('acv.jobsView')==='board'&&!!document.querySelector('.jboard')&&!!document.querySelector('.pgrow [data-jhv=board].on')");
        assert.ok(await pg.eval("!document.querySelector('#jhSum')&&!!document.querySelector('#jbXlsx')&&!!document.querySelector('#jbPrint')"), 'Board: ⤓ Excel and print, no Hide summary');
        await pg.eval('location.reload()'); await pg.sleep(300); await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
        await pg.eval("homeGo('jobs')"); await pg.wait(READY + "&&!!document.querySelector('.jboard')");
        assert.strictEqual(await last(), 'prfa|true', 'still right-most after the reload');
        await clickEl(pg, '.pgrow [data-jhv=app]'); await pg.wait("lsGet('acv.jobsView')==='app'&&!document.querySelector('.jboard')&&!!document.querySelector('main.hm tr.drow')");
        // Hide summary: remembered per device
        await clickEl(pg, '#jhSum'); await pg.wait("lsGet('acv.jobsSummary')==='hide'&&!document.querySelector('#jhKpis')");
        await clickEl(pg, '#jhSum'); await pg.wait("!lsGet('acv.jobsSummary')&&!!document.querySelector('#jhKpis')");
      });
    });

    await t('App view: Needs attention count and filter, flagged rows tinted, KPI tiles = the Dashboard maths on the rows shown, Last report, a row opens the job on its tab', async () => {
      await withApp(1440, 'office', async pg => {
        await pg.eval("lsSet('acv.jobsView','app');lsSet('crewplans.jobView','all');S.jobsF='active';homeGo('jobs')"); await pg.wait(READY + "&&!!document.querySelector('tr.drow.dhot')");
        const s = await pg.eval("(()=>{const rows=[...document.querySelectorAll('tr.drow')];return {n:rows.length,hot:rows.filter(r=>r.classList.contains('dhot')).map(r=>r.dataset.dj),tint:getComputedStyle(document.querySelector('tr.dhot td')).backgroundColor,chip:document.querySelector('.pgrow [data-jf=att]').textContent,chipHot:document.querySelector('.pgrow [data-jf=att]').classList.contains('hot'),kb:[...document.querySelectorAll('#jhKpis .kb')].map(e=>e.textContent),side:document.querySelector('.dside .chd .muted').textContent,lr:[...document.querySelectorAll('tr.drow')].map(r=>r.dataset.dj+':'+r.querySelector('.jhlr').textContent)}})()");
        assert.strictEqual(s.n, 6); assert.deepStrictEqual(s.hot, ['j318'], 'IFA Elko is over budget');
        assert.strictEqual(s.tint, 'rgb(255, 248, 247)', 'flagged row tinted');
        assert.ok(/Needs attention · (⚠ )?1$/.test(s.chip) && s.chipHot, 'chip count in red: ' + s.chip); assert.strictEqual(s.side, '1');
        const K = await pg.eval("(()=>{const jobs=S.jobs.filter(j=>!jhRetOn(j.id)),R=dashRows(jobs),K=dashKpiVals(jobs.map(j=>R[j.id]));return {n:String(K.n),con:K.con?moneyK(K.con):'–',done:dashP(K.avgDone)}})()");
        assert.deepStrictEqual([s.kb[0], s.kb[1], s.kb[3]], [K.n, K.con, K.done], 'tiles show the Dashboard maths');
        assert.ok(s.lr.includes('j331:3 days ago') && s.lr.includes('j327:–'), 'Last report: ' + s.lr.join(', '));
        await clickEl(pg, '.pgrow [data-jf=att]'); await pg.wait("document.querySelectorAll('tr.drow').length===1");
        assert.strictEqual(await pg.eval("document.querySelector('#jhKpis .kb').textContent"), '1', 'tiles follow the filter');
        await clickEl(pg, 'tr.drow[data-dj=j318]'); await pg.wait("S.view==='job'&&S.job.id==='j318'&&S.tab==='labor'");
        await clickEl(pg, '.pgrow #back'); await pg.wait("S.view==='jobs'&&!S.job&&!!document.querySelector('tr.drow')");
        await pg.eval("S.jobsF='active';render()");
      });
    });

    await t('Board view: values from the app; click a cell, type, Enter saves only labor.board (update with the updated_at check, no upsert); clearing goes back to the app\'s value', async () => {
      await withApp(1440, 'office', async pg => {
        await pg.eval("lsSet('acv.jobsView','board');lsSet('crewplans.jobView','all');S.jobsF='active';homeGo('jobs')"); await pg.wait(READY + "&&!!document.querySelector('.jboard tr[data-jb=j318]')");
        const cell = (id, k) => pg.eval("(()=>{const r=document.querySelector('.jboard .jbg tr[data-jb=\"" + id + "\"]');const c=[...r.children];const i=" + JSON.stringify(['project', 'no', 'gc', 'start', 'supplier', 'foreman', 'pm', 'equipment', 'location', 'notes']) + ".indexOf('" + k + "');return c[i].textContent})()");
        assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('.jboard .jbg thead th')].map(e=>e.textContent)"), ['PROJECT', 'JOB #', 'GC', 'START DATE', 'SUPPLIER', 'FOREMAN', 'PM', 'EQUIPMENT', 'LOCATION', 'NOTES']);
        assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('.jboard .jbr thead th')].map(e=>e.textContent)"), ['PROJECT', 'JOB #', 'LAST LABOR DATE']);
        assert.strictEqual(await cell('j318', 'no'), '318'); assert.strictEqual(await cell('j318', 'supplier'), 'FBM'); assert.strictEqual(await cell('j318', 'location'), 'Elko, NV'); assert.strictEqual(await cell('j318', 'pm'), 'Rob');
        assert.strictEqual(await cell(J0, 'foreman'), 'Juan Perez', 'editors only, not view-only crew');
        assert.ok(/^\d+\/\d+\/\d\d$/.test(await cell(J0, 'start')), 'start date from the lookahead plan');
        await pg.eval("window.__calls.length=0;var r=__db.job_budget.find(x=>x.job_id==='j318');r.updated_at='2026-11-01T00:00:00Z'");
        const before = await pg.eval("JSON.stringify(Object.assign({},__db.job_budget.find(x=>x.job_id==='j318').labor,{board:undefined}))");
        await clickEl(pg, '.jboard .jbg tr[data-jb=j318] td[data-bk=supplier]'); await pg.wait("!!document.querySelector('.jbin')");
        await pg.eval("var i=document.querySelector('.jbin');i.value='LKL';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))");
        await pg.wait("((__db.job_budget.find(x=>x.job_id==='j318').labor||{}).board||{}).supplier==='LKL'");
        await pg.wait("!document.querySelector('.jbin')"); await pg.sleep(150);
        assert.strictEqual(await cell('j318', 'supplier'), 'LKL', 'typed value wins');
        assert.strictEqual(await pg.eval("JSON.stringify(Object.assign({},__db.job_budget.find(x=>x.job_id==='j318').labor,{board:undefined}))"), before, 'everything else on the row unchanged');
        const calls = await pg.eval('window.__calls.filter(c=>c.startsWith("job_budget:"))');
        assert.ok(calls.includes('job_budget:update') && !calls.includes('job_budget:upsert'), 'update, never upsert: ' + calls);
        assert.notStrictEqual(await pg.eval("__db.job_budget.find(x=>x.job_id==='j318').updated_at"), '2026-11-01T00:00:00Z', 'updated_at stamped');
        // clear it: back to the PO supplier
        await clickEl(pg, '.jboard .jbg tr[data-jb=j318] td[data-bk=supplier]'); await pg.wait("!!document.querySelector('.jbin')");
        await pg.eval("var i=document.querySelector('.jbin');i.value='';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))");
        await pg.wait("!('supplier' in ((__db.job_budget.find(x=>x.job_id==='j318').labor||{}).board||{}))"); await pg.wait("!document.querySelector('.jbin')"); await pg.sleep(150);
        assert.strictEqual(await cell('j318', 'supplier'), 'FBM', 'cleared: back to the app\'s value');
        // a cell with no app source on a job with no job_budget row yet: inserts one
        await clickEl(pg, '.jboard .jbg tr[data-jb=j327] td[data-bk=equipment]'); await pg.wait("!!document.querySelector('.jbin')");
        await pg.eval("var i=document.querySelector('.jbin');i.value='Scissor lift';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))");
        await pg.wait("(((__db.job_budget.find(x=>x.job_id==='j327')||{}).labor||{}).board||{}).equipment==='Scissor lift'"); await pg.sleep(150);
        assert.ok(await pg.eval("!!(__db.job_budget.find(x=>x.job_id==='j327').labor.lookahead)"), 'lookahead plan kept');
        assert.strictEqual(await cell('j327', 'equipment'), 'Scissor lift');
        // Esc cancels
        await clickEl(pg, '.jboard .jbg tr[data-jb=j327] td[data-bk=notes]'); await pg.wait("!!document.querySelector('.jbin')");
        await pg.eval("window.__calls.length=0;var i=document.querySelector('.jbin');i.value='nope';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
        await pg.sleep(200); assert.ok(await pg.eval("!document.querySelector('.jbin')&&!window.__calls.some(c=>c==='job_budget:update'||c==='job_budget:insert')"), 'Esc: nothing saved');
        // a project name opens the job
        await clickEl(pg, '.jboard .jbg tr[data-jb=j318] .jbopen'); await pg.wait("S.view==='job'&&S.job.id==='j318'");
        await pg.eval("closeJob()"); await pg.wait("S.view==='jobs'&&!!document.querySelector('.jboard')");
        // ⤓ Excel builds the same rows (ExcelJS is a CDN script: stubbed here)
        await pg.eval("window.__xl=null;window.loadExcel=async()=>{};window.ExcelJS={Workbook:function(){const rows={};this.addWorksheet=()=>({getRow:i=>({font:null,getCell:c=>{const o={};Object.defineProperty(o,'value',{set:v=>{(rows[i]=rows[i]||{})[c]=v}});return Object.assign(o,{fill:null})}}),getColumn:()=>({}),views:null});this.xlsx={writeBuffer:async()=>{window.__xl=rows;return new ArrayBuffer(1)}}}}");
        await clickEl(pg, '#jbXlsx'); await pg.wait('!!window.__xl');
        const xl = await pg.eval("window.__xl");
        assert.deepStrictEqual(Object.values(xl[1]).slice(0, 10), ['PROJECT', 'JOB #', 'GC', 'START DATE', 'SUPPLIER', 'FOREMAN', 'PM', 'EQUIPMENT', 'LOCATION', 'NOTES']);
        assert.strictEqual(xl[1][12], 'PROJECT', 'Retention table to the right (column L)'); assert.strictEqual(xl[1][14], 'LAST LABOR DATE');
      });
    });

    await t('Retention: ⋯ job menu Move to retention / Back to active (office); leaves Active, shows under Done and in the Retention table', async () => {
      await withApp(1440, 'office', async pg => {
        await pg.eval("lsSet('acv.jobsView','board');lsSet('crewplans.jobView','all');S.jobsF='active';homeGo('jobs')"); await pg.wait(READY + "&&!!document.querySelector('.jboard')");
        await pg.eval("openJob('j331')"); await pg.wait("S.view==='job'&&!!document.querySelector('#jmenu')"); await pg.eval(CLEAN);
        await clickEl(pg, '#jmenu'); await pg.wait("!!document.querySelector('.mwrap [data-a=ret]')");
        assert.strictEqual(await pg.eval("document.querySelector('.mwrap [data-a=ret]').textContent"), 'Move to retention');
        await clickEl(pg, '.mwrap [data-a=ret]'); await pg.wait("!!(((__db.job_budget.find(x=>x.job_id==='j331')||{}).labor||{}).board||{}).retention");
        assert.deepStrictEqual(await pg.eval("__db.job_budget.find(x=>x.job_id==='j331').labor.board.retention.on"), true);
        await pg.eval("closeJob()"); await pg.wait("S.view==='jobs'&&!!document.querySelector('.jboard')&&!!document.querySelector('.jbr tr[data-jb=j331]')");
        assert.ok(await pg.eval("!document.querySelector('.jbg tr[data-jb=j331]')"), 'not on the Active board');
        await pg.wait("/\\d+\\/\\d+\\/\\d\\d/.test(document.querySelector('.jbr tr[data-jb=j331]').children[2].textContent)", 8000);
        await clickEl(pg, '.pgrow [data-jf=done]'); await pg.wait("!!document.querySelector('.jbg tr[data-jb=j331]')&&document.querySelectorAll('.jbg tbody tr[data-jb]').length===1");
        await clickEl(pg, '.pgrow [data-jhv=app]'); await pg.wait("document.querySelectorAll('tr.drow').length===1&&!!document.querySelector('tr.drow[data-dj=j331]')");
        await pg.eval("S.jobsF='active';render()"); await pg.wait("!document.querySelector('tr.drow[data-dj=j331]')");
        await pg.eval("openJob('j331')"); await pg.wait("S.view==='job'&&!!document.querySelector('#jmenu')"); await pg.eval(CLEAN);
        await clickEl(pg, '#jmenu'); await pg.wait("!!document.querySelector('.mwrap [data-a=ret]')");
        assert.strictEqual(await pg.eval("document.querySelector('.mwrap [data-a=ret]').textContent"), 'Back to active');
        await clickEl(pg, '.mwrap [data-a=ret]'); await pg.wait("!((__db.job_budget.find(x=>x.job_id==='j331').labor.board||{}).retention||{}).on");
        await pg.eval("closeJob()"); await pg.wait("S.view==='jobs'&&!!document.querySelector('tr.drow[data-dj=j331]')");
      });
    });

    await t('an old remembered Dashboard section (or a homeGo(\'dash\') link) opens Jobs; no Dashboard tab in the top bar', async () => {
      await withApp(1200, 'office', async pg => {
        assert.ok(await pg.eval("S.view!=='dash'&&!!document.querySelector('.pgrow[data-pgrow=jobs]')&&!document.querySelector('[data-sec=dash]')&&document.querySelector('.hsec .on').dataset.sec==='jobs'&&lsGet('crewplans.homeSec')==='jobs'"), 'landed on Jobs');
        assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('.hsec [data-sec]')].map(b=>b.dataset.sec)"), ['jobs', 'tc', 'exp', 'look']);
        await pg.eval("homeGo('tc')"); await pg.wait("S.view==='tc'"); await pg.eval("homeGo('dash')"); await pg.wait("S.view==='jobs'&&!!document.querySelector('main.hm tr.drow,main.hm .jboard')");
        assert.strictEqual(await pg.eval("lsGet('crewplans.homeSec')"), 'jobs');
        await pg.eval("S.view='dash';render()"); await pg.wait("S.view==='jobs'&&!!document.querySelector('.pgrow[data-pgrow=jobs]')");
      }, "localStorage.setItem('crewplans.homeSec','dash');localStorage.setItem('crewplans.opsSec','dash');localStorage.setItem('acv.jobsView','app');");
    });

    await t('foremen and view-only crew: their own home as before (job cards, no page row, no App | Board, no retention item in a job)', async () => {
      for (const role of ['foreman', 'viewer']) for (const w of [390, 1440]) {
        await withApp(w, role, async pg => {
          await pg.eval('render()'); await pg.sleep(300);
          const r = await pg.eval("({row:document.querySelectorAll('.pgrow').length,jhv:!!document.querySelector('[data-jhv]'),board:!!document.querySelector('.jboard,#jhKpis,tr.drow'),cards:document.querySelectorAll('.job').length,newJob:!!document.querySelector('#newJob')})");
          assert.deepStrictEqual(r, { row: 0, jhv: false, board: false, cards: r.cards, newJob: false }, role + ' at ' + w);
          assert.ok(r.cards > 0, role + ' at ' + w + ': job cards');
          await pg.eval("openJob('" + J0 + "')"); await pg.wait("!!document.querySelector('#tabBody')");
          assert.ok(await pg.eval("!document.querySelector('#jmenu')&&!document.querySelector('[data-a=ret]')"), role + ': no job menu / retention');
        }, "localStorage.removeItem('crewplans.lastJob');window.__seedMembers=['" + J0 + "','j331','j318'].map(j=>({job_id:j,user_id:'u-office',role:'" + (role === 'viewer' ? 'viewer' : 'editor') + "',name:'Ken'}));\n");
      }
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

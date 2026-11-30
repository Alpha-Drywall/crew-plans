// Tests for renaming a sheet: one rename shows everywhere at once (Plans, Progress, takeoff title / tabs / menu, pop-out), is written to the
// picked sheet only (not the other rows of its revision group, which can be different drawings sharing a number), is put back on a failed write or Undo, and the Takeoff viewer re-points at fresh rows when the sheet list reloads.
// Also: thumbnail files (*_t.jpg) are never added as sheets, and consultant / Division lines are never used as a sheet title.
const fs = require('fs');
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
// ---- fakes ----
const log = { updates: [], repaints: 0, toasts: [], undo: null, tabsRender: 0, menuRender: 0, pushes: 0 };
let failWrites = false;
const sb = { from: () => ({ update: patch => { const u = { patch, filter: null }; log.updates.push(u);
  const done = () => Promise.resolve(failWrites ? { error: { message: 'row-level security' } } : { error: null, data: null });
  return { in: (k, ids) => { u.filter = ['in', ids.slice()]; return done() }, eq: (k, id) => { u.filter = ['eq', id]; return done() } } } }) };
const S = { sheets: [], view: 'job', tab: 'plans', loaded: {}, job: { id: 'j1' } };
const dom = { '.vbar .vtn': { title: '', innerHTML: '' }, '#tkNext': { disabled: false }, '#tkPrev': { disabled: false } };
const ctx = {
  Math, Date, String, Number, Set, Object, Array, JSON, RegExp, Error, Promise, S, sb,
  $: sel => dom[sel] || null, $$: () => [],
  toast: (m, a) => { log.toasts.push(m); if (a && a.fn) log.undo = a },
  errMsg: e => String(e && e.message || e), render: () => { log.repaints++ }, jobId: () => 'j1',
  tkSheets: () => S.sheets.filter(s => s.is_current !== false), tkTabsRender: () => { log.tabsRender++ },
  tkRenderBody: () => { log.menuRender++ }, tkpPush: () => { log.pushes++ }, tkOk: () => true,
};
const names = ['esc', 'gid', 'groupRows', 'cleanSheetName', 'q', 'run', 'loadSheets', 'sheetsRepaint', 'tkvTitleHtml', 'tkSheetsSync', 'renameSheet',
  'BAD_TITLE', 'cleanTitle', 'titleOk', 'isThumbFile', 'TITLE_KW', 'curSheets'];
const T = vm.runInNewContext('let TKV=null,TK=null,sheetsSeq=0;\n' + names.map(grab).join('\n') + '\n;({groupRows,cleanSheetName,renameSheet,loadSheets,sheetsRepaint,tkSheetsSync,tkvTitleHtml,titleOk,cleanTitle,isThumbFile,TITLE_KW,setTKV:v=>{TKV=v},setTK:v=>{TK=v},getTKV:()=>TKV})', ctx);
let n = 0; const J = x => JSON.parse(JSON.stringify(x));
const t = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('ok - ' + name) });
const row = (id, name, o) => Object.assign({ id, name, group_id: id, rev: 1, is_current: true, job_id: 'j1' }, o);
const reset = () => { log.updates = []; log.repaints = 0; log.toasts = []; log.undo = null; log.tabsRender = 0; log.menuRender = 0; log.pushes = 0; failWrites = false; T.setTKV(null); T.setTK(null); S.tab = 'plans'; S.view = 'job';
  dom['.vbar .vtn'] = { title: '', innerHTML: '' };
  S.sheets = [row('a2', 'A-101 – FIRST FLOOR PLAN', { group_id: 'a1', rev: 2 }), row('a1', 'A-101 – FIRST FLOOR PLAN', { group_id: 'a1', is_current: false }), row('b1', 'A-102 – SECOND FLOOR PLAN')] };

(async () => {
  await t('groupRows: every revision of a sheet, none of the others', () => {
    reset(); assert.deepStrictEqual(J(T.groupRows(S.sheets, 'a2').map(r => r.id).sort()), ['a1', 'a2']);
    assert.deepStrictEqual(J(T.groupRows(S.sheets, 'b1').map(r => r.id)), ['b1']); assert.deepStrictEqual(J(T.groupRows(S.sheets, 'zz')), []);
  });
  await t('cleanSheetName: trims, collapses spaces, 80 characters', () => {
    assert.strictEqual(T.cleanSheetName('  A-101   –  PLAN '), 'A-101 – PLAN'); assert.strictEqual(T.cleanSheetName('x'.repeat(200)).length, 80); assert.strictEqual(T.cleanSheetName(null), '');
  });
  await t('rename: S.sheets changes at once, is written to the picked sheet only, then repaints Plans / Progress', async () => {
    reset(); const p = T.renameSheet('a2', 'A-101 – LEVEL 1 PLAN');
    assert.strictEqual(S.sheets.find(s => s.id === 'a2').name, 'A-101 – LEVEL 1 PLAN', 'optimistic');
    assert.ok(log.repaints >= 1, 'repainted before the write finished');
    assert.strictEqual(await p, true);
    assert.deepStrictEqual(J(log.updates[0].filter), ['in', ['a2']]); assert.deepStrictEqual(J(log.updates[0].patch), { name: 'A-101 – LEVEL 1 PLAN' });
    assert.strictEqual(log.updates.length, 1);
    assert.strictEqual(S.sheets.find(s => s.id === 'a1').name, 'A-101 – FIRST FLOOR PLAN', 'the other row of the group keeps its name');
    assert.strictEqual(S.sheets.find(s => s.id === 'b1').name, 'A-102 – SECOND FLOOR PLAN', 'other sheets untouched');
    assert.ok(log.undo, 'an Undo toast');
  });
  await t('rename: the Progress tab repaints too, and nothing re-renders the job shell while the takeoff viewer is open', () => {
    reset(); S.tab = 'progress'; T.sheetsRepaint(); assert.strictEqual(log.repaints, 1);
    S.tab = 'takeoff'; T.sheetsRepaint(); assert.strictEqual(log.repaints, 1, 'takeoff tab: no shell render');
    S.tab = 'plans'; T.setTKV({ id: 'a2', sh: S.sheets[0], list: [], ni: 0 }); T.setTK({}); T.sheetsRepaint(); assert.strictEqual(log.repaints, 1, 'viewer open: no shell render');
  });
  await t('rename: a failed write puts every old name back', async () => {
    reset(); failWrites = true; const r = await T.renameSheet('a2', 'NEW');
    assert.strictEqual(r, false); S.sheets.forEach(s => assert.ok(!/NEW/.test(s.name))); assert.strictEqual(S.sheets.find(s => s.id === 'a1').name, 'A-101 – FIRST FLOOR PLAN');
  });
  await t('rename: blank or unchanged names write nothing', async () => {
    reset(); assert.strictEqual(await T.renameSheet('a2', '   '), false); assert.strictEqual(await T.renameSheet('a2', 'A-101 – FIRST FLOOR PLAN'), true); assert.strictEqual(log.updates.length, 0);
  });
  await t('rename: Undo restores the previous name', async () => {
    reset(); S.sheets.find(s => s.id === 'a1').name = 'A-101 – OLD TITLE';
    await T.renameSheet('a2', 'A-101 – LEVEL 1'); const u = log.undo; assert.ok(u); log.updates = [];
    await u.fn();
    assert.strictEqual(S.sheets.find(s => s.id === 'a2').name, 'A-101 – FIRST FLOOR PLAN'); assert.strictEqual(S.sheets.find(s => s.id === 'a1').name, 'A-101 – OLD TITLE');
    assert.deepStrictEqual(J(log.updates.map(x => x.filter)), [['eq', 'a2']]);
  });
  await t('takeoff viewer: a sheet list reload re-points TKV.sh / list and repaints title, tabs, menu and pop-out', () => {
    reset(); const old = S.sheets[0]; T.setTK({ job: 'j1' }); T.setTKV({ id: 'a2', sh: old, list: [old, S.sheets[2]], ni: 0 });
    // what loadSheets does: fresh row objects from the database with the new name
    S.sheets = [row('a2', 'A-101 – RENAMED', { group_id: 'a1', rev: 2 }), row('a1', 'A-101 – RENAMED', { group_id: 'a1', is_current: false }), row('b1', 'A-102 – SECOND FLOOR PLAN')];
    T.sheetsRepaint(); const v = T.getTKV();
    assert.strictEqual(v.sh, S.sheets[0], 'TKV.sh is the fresh row'); assert.strictEqual(v.sh.name, 'A-101 – RENAMED');
    assert.ok(/RENAMED/.test(dom['.vbar .vtn'].innerHTML) && /\(1\/2\)/.test(dom['.vbar .vtn'].innerHTML), dom['.vbar .vtn'].innerHTML); assert.strictEqual(dom['.vbar .vtn'].title, 'A-101 – RENAMED');
    assert.ok(log.tabsRender >= 1 && log.pushes >= 1);
    assert.strictEqual(v.list.length, 2); assert.strictEqual(v.ni, 0); assert.strictEqual(dom['#tkNext'].disabled, false); assert.strictEqual(dom['#tkPrev'].disabled, true);
  });
  await t('loadSheets: a slow older reload cannot overwrite a newer one', async () => {
    reset(); let resolve1; const calls = [];
    const sbq = { from: () => ({ select: () => ({ eq: () => ({ order: () => { const i = calls.length; calls.push(i); return i === 0 ? new Promise(r => { resolve1 = r }) : Promise.resolve({ data: [row('new', 'NEW')], error: null }) } }) }) }) };
    const T2 = vm.runInNewContext('let TKV=null,TK=null,sheetsSeq=0;\n' + ['q', 'loadSheets', 'sheetsRepaint'].map(grab).join('\n') + ';({loadSheets})', { ...ctx, sb: sbq, S });
    const p1 = T2.loadSheets(); const p2 = T2.loadSheets(); await p2; resolve1({ data: [row('stale', 'STALE')], error: null }); await p1;
    assert.deepStrictEqual(J(S.sheets.map(s => s.id)), ['new']);
  });
  await t('titleOk: consultant credits and Division lines are not sheet titles; real titles pass', () => {
    ['STRUCTURAL', 'STRUCTURAL.', 'ELECTRICAL', 'MECHANICAL', 'PLUMBING', 'DIVISION 26 ELECTRICAL', 'STRUCTURAL ENGINEER', 'ELECTRICAL ENGINEERING', 'MEP CONSULTANTS'].forEach(x => assert.strictEqual(T.titleOk(x), false, x));
    ['FIRST FLOOR PLAN', 'REFLECTED CEILING PLAN', 'ELECTRICAL SITE PLAN', 'STRUCTURAL NOTES', 'PARTITION TYPES', 'GENERAL NOTES'].forEach(x => assert.strictEqual(T.titleOk(x), true, x));
    assert.strictEqual(T.cleanTitle(' FIRST FLOOR PLAN. '), 'FIRST FLOOR PLAN');
  });
  await t('isThumbFile: *_t.jpg and other thumbnail files are skipped, real sheet images are not', () => {
    ['A-400B_t.jpg', 'A-226B_t.JPG', 'A-226A_t.jpeg', 'a1b2c3_t.png', 'sheet-thumb.jpg', 'A-101.thumbnail.png', 'Thumbs.db'].forEach(x => assert.strictEqual(T.isThumbFile({ name: x }), true, x));
    ['A-400B.jpg', 'A-226B.png', 'IMG_2041.jpg', 'Plot.jpeg', 'notes.jpg', 'ratio_t_b.jpg'].forEach(x => assert.strictEqual(T.isThumbFile({ name: x }), false, x));
  });
  await t('wiring: addPlans skips thumbnails; takeoff tabs and the Takeoff menu offer Rename sheet; a new revision keeps the sheet name', () => {
    const add = grab('addPlans'); assert.ok(/if\(isThumbFile\(file\)\)\{skippedThumbs\+\+;continue\}/.test(add));
    const tabs = grab('tkTabsBind'); assert.ok(/addEventListener\('contextmenu'/.test(tabs) && /tkTabMenu/.test(tabs) && /550/.test(tabs), 'right-click and long-press');
    assert.ok(/Rename sheet/.test(grab('tkTabMenu')) && /undoMenuBtn/.test(grab('tkTabMenu')), 'Undo at the top of the menu');
    assert.ok(/id="tkRen"/.test(grab('tkMenu')) && /#tkRen/.test(grab('tkMenu')));
    const cn = grab('commitNew'); assert.ok((cn.match(/update\(\{name:old\.name,group_id:g/g) || []).length === 2, 'revision rows take the sheet name');
    const ed = grab('editSheet'); assert.ok(!/groupRows/.test(ed) && /update\(\{name:n,sort:o/.test(ed), 'Edit sheet renames only that sheet');
    assert.ok(!/groupRows/.test(grab('autoNameSheets') || '') && !/groupRows/.test(grab('organizeSheets')), 'Check names / Scan & fix rename only the sheet they read');
  });
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1) });

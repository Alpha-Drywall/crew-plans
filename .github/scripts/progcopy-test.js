// Tests for copying / moving markups between the Plans and Progress layers: marks and pins only (never takeoff shapes), no duplicates on repeat, sheet turned on for Progress with Undo, pin notes and photos kept, editors only.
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
let n = 0; const pend = []; const t = (name, fn) => { const r = fn(); n++; if (r && r.then) pend.push(r.then(() => console.log('ok - ' + name))); else console.log('ok - ' + name); };
function world(over) {
  const db = { marks: [{ id: 'm1', job_id: 'j', sheet_id: 's1', layer: 'plans', kind: 'box', phase: 'p1', pts: [0.1, 0.1, 0.2, 0.2], w: 0.006, created_by: 'u' }], pins: [{ id: 'p1', job_id: 'j', sheet_id: 's1', layer: 'plans', x: 0.5, y: 0.5, kind: 'issue', text: 'Check header', photos: ['j/photos/a.jpg'], status: 'open' }] };
  const w = { db, toasts: [], rpcs: [], S: { sheets: [{ id: 's1', name: 'A1.1', on_progress: false }, { id: 's2', name: 'A1.2', on_progress: true }], tab: 'progress' }, V: null, canWrite: () => true };
  w.q = p => p; w.run = async p => { const d = await p; return d == null ? true : d; }; w.errMsg = e => String(e); w.render = () => {}; w.loadSheetData = () => {};
  w.toast = (m, a) => w.toasts.push({ m, a });
  w.sb = {
    rpc: (f, a) => { w.rpcs.push([f, a]); return Promise.resolve(1); },
    from: tb => ({
      select: () => ({ in: (c, ids) => Promise.resolve(db[tb].filter(r => ids.includes(r[c]))) }),
      insert: rows => { [].concat(rows).forEach(r => db[tb].push(JSON.parse(JSON.stringify(r)))); return Promise.resolve(null); },
      delete: () => ({ in: (c, ids) => { db[tb] = db[tb].filter(r => !ids.includes(r[c])); return Promise.resolve(null); } }),
    }),
  };
  Object.assign(w, over);
  w.globalThis = w; w.Set = Set; w.Math = Math; w.String = String; w.Array = Array; w.Date = Date; w.JSON = JSON; w.Promise = Promise;
  const names = ['pcId', 'pcOther', 'pcName', 'pcRows', 'pcDo'];
  vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={' + names.join(',') + '}', w);
  return w;
}
const groups = w => [{ table: 'marks', rows: w.db.marks.slice() }, { table: 'pins', rows: w.db.pins.slice() }];
t('copy id is stable per source + layer, distinct across layers, uuid-shaped', () => {
  const w = world(); const a = w.f.pcId('m1', 'progress');
  assert.strictEqual(a, w.f.pcId('m1', 'progress')); assert.notStrictEqual(a, w.f.pcId('m1', 'plans')); assert.notStrictEqual(a, w.f.pcId('m2', 'progress'));
  assert.ok(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/.test(a));
});
t('rows: pins keep note, photos, status; takeoff-shaped rows and rows already on the target are skipped', () => {
  const w = world(); const r = w.f.pcRows('pins', w.db.pins, 'progress', 'now')[0];
  assert.strictEqual(r.text, 'Check header'); assert.strictEqual(JSON.stringify(r.photos), JSON.stringify(['j/photos/a.jpg'])); assert.strictEqual(r.layer, 'progress'); assert.strictEqual(r.status, 'open');
  assert.strictEqual(w.f.pcRows('marks', [{ id: 'k1', k: 'line', item: 'i', layer: 'plans' }], 'progress', 'now').length, 0, 'takeoff shape');
  assert.strictEqual(w.f.pcRows('marks', [{ id: 'x', layer: 'progress', kind: 'box' }], 'progress', 'now').length, 0);
});
t('copy to Progress: adds copies, keeps originals, turns the sheet on (rpc) with an Undo toast', async () => {
  const w = world(); const r = await w.f.pcDo(groups(w), { target: 'progress', move: false });
  assert.strictEqual(r.n, 2); assert.strictEqual(w.db.marks.length, 2); assert.strictEqual(w.db.pins.length, 2);
  assert.ok(w.db.marks.some(m => m.layer === 'plans') && w.db.marks.some(m => m.layer === 'progress'));
  assert.strictEqual(JSON.stringify(w.rpcs[0]), JSON.stringify(['set_progress_sheets', { ids: ['s1'], val: true }])); assert.strictEqual(w.S.sheets[0].on_progress, true);
  const tt = w.toasts[w.toasts.length - 1]; assert.ok(/Copied 2 markups to Progress/.test(tt.m) && /now on the Progress tab/.test(tt.m)); assert.ok(tt.a && tt.a.fn);
  await tt.a.fn(); assert.strictEqual(w.db.marks.length, 1); assert.strictEqual(w.db.pins.length, 1); assert.strictEqual(w.S.sheets[0].on_progress, false, 'Undo turns the sheet back off');
});
t('repeating the copy does not duplicate', async () => {
  const w = world(); await w.f.pcDo(groups(w), { target: 'progress' }); const r = await w.f.pcDo(groups(w), { target: 'progress' });
  assert.strictEqual(r.n, 0); assert.strictEqual(r.dup, 2); assert.strictEqual(w.db.marks.length, 2);
  assert.ok(/Nothing new/.test(w.toasts[w.toasts.length - 1].m));
});
t('move: originals removed, and Undo puts everything back', async () => {
  const w = world(); const r = await w.f.pcDo(groups(w), { target: 'progress', move: true });
  assert.strictEqual(w.db.marks.length, 1); assert.strictEqual(w.db.marks[0].layer, 'progress'); assert.strictEqual(w.db.pins[0].layer, 'progress'); assert.strictEqual(r.moved, 2);
  await w.toasts[w.toasts.length - 1].a.fn();
  assert.strictEqual(w.db.marks.length, 1); assert.strictEqual(w.db.marks[0].layer, 'plans'); assert.strictEqual(w.db.marks[0].created_by, 'u'); assert.strictEqual(w.db.pins[0].layer, 'plans');
});
t('sheet already on Progress is not touched; reverse copy to Plans never changes on_progress', async () => {
  const w = world(); w.db.marks[0].sheet_id = 's2'; w.db.marks[0].layer = 'progress'; w.db.pins = [];
  const r = await w.f.pcDo([{ table: 'marks', rows: w.db.marks.slice() }], { target: 'plans' });
  assert.strictEqual(r.n, 1); assert.strictEqual(w.rpcs.length, 0); assert.strictEqual(w.S.sheets[1].on_progress, true);
  const w2 = world(); w2.db.marks[0].sheet_id = 's2'; await w2.f.pcDo([{ table: 'marks', rows: w2.db.marks.slice() }], { target: 'progress' }); assert.strictEqual(w2.rpcs.length, 0);
});
t('editors only (canWrite)', async () => {
  const w = world({ canWrite: () => false }); const r = await w.f.pcDo(groups(w), { target: 'progress' });
  assert.strictEqual(r, null); assert.strictEqual(w.db.marks.length, 1); assert.strictEqual(w.rpcs.length, 0);
});
t('UI wiring: Select tool, selection bar, right-click menu, pin dialog buttons, Progress bulk button', () => {
  assert.ok(src.includes('data-mode="select">☝ Select'));
  assert.ok(/V\.mode==='select'&&canWrite\(\)\)\{const m=nearestMark\(p\)/.test(src));
  assert.ok(/st\.addEventListener\('contextmenu',pcContext\)/.test(src));
  assert.ok(src.includes("data-pcp=\"copy\"") && src.includes("data-pc=\"move\""));
  assert.ok(/id="progCopy"/.test(src) && /pcb\.onclick=progCopyPicker/.test(src));
  assert.ok(/function pcSelDo\(sel,move\)\{const to=pcOther\(V\.layer\)/.test(src), 'reverse (Plans) when on the Progress side');
  assert.ok(!/tkvCopyMarks|TK\.data/.test(grab('pcDo') + grab('pcRows')), 'never touches takeoff data');
});
Promise.all(pend).then(() => console.log(n + ' tests passed'));

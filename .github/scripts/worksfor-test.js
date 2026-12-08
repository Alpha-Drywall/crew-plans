// Tests for "Works for": which sub a worker works for (crew list setting, per-card override, office tags, Excel name cell).
// Part 1 pulls the helpers out of index.html and crew-sync. Part 2 opens the office time cards in headless Chrome (browser.js, fake backend)
// and checks the Sub tag, the per-card pick, the paper card's (A.C) + company, the office "Works for a sub" list and that a foreman sees none of it.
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

/* ---- part 1: helpers ---- */
{
  const names = ['tcKey', 'tcRoster', 'tcSubTag', 'tcSubOf', 'tcStampSubs', 'tcSubList'];
  const ctx = { S: {}, TC: { roster: [] }, String, Map };
  const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
  assert.strictEqual(T.tcSubTag('Alvarez Construction'), 'A.C');
  assert.strictEqual(T.tcSubTag('Alvarez Construction LLC'), 'A.C');
  assert.strictEqual(T.tcSubTag('The Smith Drywall Co.'), 'S.D');
  assert.strictEqual(T.tcSubTag(''), '');
  ok('initials match the office (A.C) tag');

  ctx.TC.roster = [{ name: 'Javier Mena', works_for: 'Alvarez Construction' }, { name: 'Luis Ortiz', works_for: null }];
  assert.strictEqual(T.tcSubOf({ name: 'javier mena ' }), 'Alvarez Construction', 'falls back to the crew list');
  assert.strictEqual(T.tcSubOf({ name: 'Luis Ortiz' }), '', 'Alpha');
  assert.strictEqual(T.tcSubOf({ name: 'Javier Mena', sub: '' }), '', 'card says Alpha for this pay period');
  assert.strictEqual(T.tcSubOf({ name: 'Luis Ortiz', sub: 'Garcia Framing' }), 'Garcia Framing', 'card override wins');
  assert.strictEqual(T.tcSubOf({ name: 'Nobody' }), '', 'not on the list = Alpha');
  ok('works for: card override, else crew list, else Alpha');

  const c = { workers: [{ name: 'Javier Mena' }, { name: 'Luis Ortiz' }, { name: 'Pat', sub: '' }] };
  T.tcStampSubs(c); T.tcStampSubs(c);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(c.workers)), [{ name: 'Javier Mena', sub: 'Alvarez Construction' }, { name: 'Luis Ortiz' }, { name: 'Pat', sub: '' }]);
  ok('stamping fills only blanks from the crew list, Alpha workers stay as they were, running it twice changes nothing');

  ctx.TC.card = { workers: [{ name: 'x', sub: 'Garcia Framing' }] }; ctx.TC.list = [{ workers: [{ name: 'y', sub: 'alvarez construction' }] }];
  assert.deepStrictEqual(JSON.parse(JSON.stringify(T.tcSubList())), ['Alvarez Construction', 'Garcia Framing'], 'one entry per sub, case ignored');
  ok('sub pick list comes from the crew list and this period\'s cards');

  // crew-sync: the Excel EMPLOYEE name cell gets "(A.C)" for sub workers
  const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
  const a = ts.indexOf('export function tcSubTag'), b = ts.indexOf('export function tcPatches');
  const js = ts.slice(a, b).replace(/^export /gm, '').replace(/\(n: unknown\)/, '(n)').replace(/\(w: TcWorker\)/, '(w)').replace(/ as any/g, '');
  const X = vm.runInNewContext(js + '\n;({tcSubTag, tcNameCell})', {});
  assert.strictEqual(X.tcNameCell({ name: 'Javier Mena', sub: 'Alvarez Construction' }), 'Javier Mena (A.C)');
  assert.strictEqual(X.tcNameCell({ name: 'Luis Ortiz' }), 'Luis Ortiz');
  assert.strictEqual(X.tcNameCell({ name: 'Luis Ortiz', sub: '' }), 'Luis Ortiz');
  assert.ok(/set\(base, 2, w \? tcNameCell\(w\) : ''\);/.test(ts), 'tcPatches writes the name cell through tcNameCell');
  ok('crew-sync Excel name cell: "Name (A.C)" for sub workers, plain name for Alpha');

  assert.ok(/tcRefreshRates\(true\);tcStampSubs\(c\);/.test(html), 'submit stamps works for on the card');
  assert.ok(/c\.workers\.push\(\.\.\.add\);tcStampSubs\(c\);/.test(html), 'adding workers stamps works for');
  assert.ok(fs.existsSync('docs/crew-roster-works-for.sql') && /add column if not exists works_for/.test(fs.readFileSync('docs/crew-roster-works-for.sql', 'utf8')), 'SQL file, safe to run twice');
  ok('stamped on add and on submit; one-time SQL is in docs');
}

/* ---- part 2: in the app ---- */
const FIX = path.join(__dirname, 'fixtures');
const MOCK = fs.readFileSync(path.join(FIX, 'mock-supabase.js'), 'utf8');
const SEED = fs.readFileSync(path.join(FIX, 'seed-office.js'), 'utf8');
const PATCH = ";(window.__seedRoster||[]).forEach((r,i)=>{r.works_for=i===0?'Alvarez Construction':null});";
async function withPage(B, w, fn, extra) {
  const pg = await openApp(B, { width: w, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED + PATCH + (extra || '') });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
    await pg.eval("document.querySelectorAll('.mwrap,.splash,#splash').forEach(e=>e.remove())");
    await fn(pg);
    assert.deepStrictEqual(pg.errors, [], 'no page errors at ' + w);
  } finally { await pg.close(); }
}
(async () => {
  const B = await launch();
  if (!B) { console.log('ok - (no Chrome here: in-app checks skipped)'); console.log(n + ' tests passed'); return; }
  try {
    for (const w of [390, 1440]) {
      await withPage(B, w, async pg => {
        await pg.eval('openTimecards()');
        await pg.wait("!!TC.card&&!TC.loading&&!!document.querySelector('[data-tc]')");
        const sub = await pg.eval("(()=>{const r=TC.roster[0];return {name:r.name,wf:r.works_for}})()");
        assert.strictEqual(sub.wf, 'Alvarez Construction');
        const list = await pg.eval("document.querySelector('.tcsubs')&&document.querySelector('.tcsubs').textContent");
        assert.ok(list && list.includes('Alvarez Construction (A.C)') && list.includes(sub.name), w + ': office list shows who works for the sub: ' + list);
        assert.ok(await pg.eval("[...document.querySelectorAll('.tcrow .muted')].some(e=>/\\(1 sub\\)/.test(e.textContent))"), w + ': foreman row counts sub workers');
        // open the foreman card that has him
        await pg.eval("(()=>{const nm=" + JSON.stringify(sub.name) + ";const x=TC.list.find(c=>(c.workers||[]).some(w=>w.name===nm));document.querySelector('[data-tc=\"'+x.id+'\"]').click()})()");
        await pg.wait("!!document.querySelector('#tcMine')&&!TC.loading");
        const i = await pg.eval("TC.card.workers.findIndex(w=>w.name===" + JSON.stringify(sub.name) + ")");
        await pg.eval("lsSet(TC_VIEW_K,'app');TC.open=" + i + ";TC.force=true;render()");
        await pg.wait("!!document.querySelector('[data-w=\"" + i + "\"] .tcsub')");
        assert.ok((await pg.eval("document.querySelector('[data-w=\"" + i + "\"] .tcsub').textContent")).includes('Sub: Alvarez Construction'));
        assert.strictEqual(await pg.eval("document.querySelector('select[data-wsub=\"" + i + "\"]').value"), 'Alvarez Construction', 'per-card pick shows the crew list value');
        // change on this card only
        await pg.eval("(()=>{const s=document.querySelector('select[data-wsub=\"" + i + "\"]');s.value='';s.onchange()})()");
        await pg.wait("!document.querySelector('[data-w=\"" + i + "\"] .tcsub')");
        assert.strictEqual(await pg.eval("TC.card.workers[" + i + "].sub"), '', 'this card says Alpha now');
        assert.strictEqual(await pg.eval("TC.roster[0].works_for"), 'Alvarez Construction', 'crew list unchanged');
        await pg.eval("(()=>{const s=document.querySelector('select[data-wsub=\"" + i + "\"]');s.value='Alvarez Construction';s.onchange()})()");
        await pg.wait("!!document.querySelector('[data-w=\"" + i + "\"] .tcsub')");
        ok(w + ': office sees the Sub tag and can change it on one card');
        // form view paper card
        await pg.eval("lsSet(TC_VIEW_K,'form');TC.fw=" + i + ";TC.force=true;render()");
        await pg.wait("!!document.querySelector('#tcPaper .tcp-co')");
        assert.ok((await pg.eval("document.querySelector('#tcPaper .tcp-nm').textContent")).endsWith('(A.C)'));
        assert.strictEqual(await pg.eval("document.querySelector('#tcPaper .tcp-co').textContent"), 'Alvarez Construction');
        await pg.eval('tcLiveRefresh()');
        assert.strictEqual(await pg.eval("document.querySelectorAll('#tcPaper .tcp-co').length"), 1, 'redraw keeps one company line');
        ok(w + ': paper card shows "Name (A.C)" and the company');
        // crew list panel pick
        await pg.eval('tcRosterPanel()');
        await pg.wait("!!document.querySelector('[data-rs=\"0\"]')");
        assert.strictEqual(await pg.eval("document.querySelector('[data-rs=\"0\"]').value"), 'Alvarez Construction');
        await pg.eval("(()=>{const s=document.querySelector('[data-rs=\"1\"]');s.value='Alvarez Construction';s.onchange()})()");
        await pg.wait("TC.roster[1].works_for==='Alvarez Construction'");
        ok(w + ': Crew list & rates sets works for once per worker');
      });
    }
    // a foreman sees none of it
    await withPage(B, 390, async pg => {
      await pg.eval("S.isAdmin=false;openTimecards()");
      await pg.wait("!!TC.card&&!TC.loading");
      await pg.eval("TC.card.workers=[{name:TC.roster[0].name,rate:'',days:{}}];TC.open=0;TC.force=true;render()");
      await pg.sleep(150);
      assert.strictEqual(await pg.eval("document.querySelectorAll('.tcsub,[data-wsub],.tcp-co,.tcsubs').length"), 0, 'no sub tags for field users');
      ok('field users see no Works for');
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

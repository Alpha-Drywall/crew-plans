// Tests for the office "Missing time cards" box (who hasn't turned in a card for the pay period, Teams / email nudge, Skip, People list)
// and the missing count on Home. Part 1 pulls the helpers out of index.html. Part 2 opens the office time cards in headless Chrome (fake backend).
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
const names = ['tcKey', 'isoAddD', 'TC_ANCHOR', 'tcPeriodOf', 'tcHrs', 'tcDayHrs', 'tcWHrs', 'tcDuePeriod', 'tcNameMatch', 'tcMissRows', 'tcMissN', 'tcMd', 'tcMissMsg'];
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { Math, Date, String, Number, Set, Object, Array, JSON });
{
  // periods start on Wednesdays: 2026-11-25 to 2026-12-08, next one 2026-12-09
  assert.strictEqual(T.tcDuePeriod('2026-12-09'), '2026-11-25', 'Wednesday: the period that just ended');
  assert.strictEqual(T.tcDuePeriod('2026-12-11'), '2026-11-25', 'Friday: still the period that just ended');
  assert.strictEqual(T.tcDuePeriod('2026-12-12'), '2026-12-09', 'Saturday on: the current period');
  assert.strictEqual(T.tcDuePeriod('2026-12-08'), '2026-11-25', 'last day of a period: that period');
  ok('due period: Wed-Fri look back, then the current one');

  assert.ok(T.tcNameMatch('Hugo', 'Hugo aguas'));
  assert.ok(T.tcNameMatch(' juan  alvarez', 'Juan Alvarez'));
  assert.ok(!T.tcNameMatch('Juan Alvarez', 'Juan Perez'), 'two full names with the same first name are different people');
  assert.ok(!T.tcNameMatch('', 'Juan'));
  ok('name match: same name, or first name only');

  const P = '2026-11-25', wk = h => [{ name: 'A', days: { 0: [{ hrs: String(h) }] } }];
  const fms = [{ user_id: 'u1', name: 'Hugo', email: 'h@alpha-drywall.com' }, { user_id: 'u2', name: 'Pepe Adame', email: 'pepe@gmail.com' }, { user_id: 'u5', name: 'Nobody Yet', email: '' }];
  const cards = [
    { id: 'c1', owner: 'u1', foreman: 'Hugo aguas', period_start: P, status: 'submitted', workers: wk(8) },
    { id: 'c2', owner: 'u2', foreman: 'Jose Adame', period_start: P, status: 'draft', workers: wk(16) },
    { id: 'c3', owner: 'u3', foreman: 'Ken VanSickle', period_start: '2026-11-11', status: 'submitted', workers: wk(8) },
    { id: 'c4', owner: 'u4', foreman: 'Old Timer', period_start: '2026-09-30', status: 'submitted', workers: wk(8) },
    { id: 'c5', owner: 'u6', foreman: 'Next Period', period_start: '2026-12-09', status: 'draft', workers: wk(8) }];
  const set = { expect: [{ name: 'Humberto Garcia', email: 'humberto@alpha-drywall.com' }, { name: 'hugo', email: '' }], skip: { [P]: ['nobody yet'] } };
  const rows = T.tcMissRows(P, fms, cards, set), by = Object.fromEntries(rows.map(r => [r.name, r]));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(rows.map(r => r.name + ':' + r.st))), ['Pepe Adame:draft', 'Ken VanSickle:none', 'Humberto Garcia:nologin', 'Nobody Yet:skip', 'Hugo:in']);
  assert.strictEqual(by['Pepe Adame'].hrs, 16, 'draft shows its hours');
  assert.strictEqual(by['Pepe Adame'].card.id, 'c2', 'card found by login, not by name');
  assert.strictEqual(by.Hugo.email, 'h@alpha-drywall.com', 'the office-added "hugo" is the same person as the Hugo login');
  assert.ok(!by['Old Timer'] && !by['Next Period'], 'only cards from the 6 weeks before count, never later periods');
  assert.strictEqual(T.tcMissN(rows), 3, 'draft + nothing yet + no login = missing; skip and in are not');
  ok('rows: logins, recent cards and office names, one per person, missing first');

  const r2 = T.tcMissRows(P, [], [{ id: 'x', owner: 'u9', foreman: 'Humberto', period_start: P, status: 'submitted', workers: [] }], { expect: [{ name: 'Humberto Garcia' }] });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r2.map(r => r.name + ':' + r.st))), ['Humberto:in'], 'office-added name merges with the card he turned in');
  assert.strictEqual(T.tcMissRows(P, [], [], {}).length, 0);
  ok('office name merges with the login that turned in the card');

  const m = T.tcMissMsg({ name: 'Pepe Adame', st: 'draft' }, P);
  assert.ok(/^Hi Pepe, your time card for 11\/25 - 12\/8 isn't turned in yet/.test(m) && m.includes('Hola Pepe') && m.includes('⏱ Time cards'), m);
  assert.ok(T.tcMissMsg({ name: 'Humberto Garcia', st: 'nologin' }, P).includes('Make my foreman login'), 'no login: tells him how to make one');
  ok('nudge text: English then Spanish, first name, the period');
}

/* ---- part 2: in the app ---- */
const FIX = path.join(__dirname, 'fixtures');
const MOCK = fs.readFileSync(path.join(FIX, 'mock-supabase.js'), 'utf8');
const SEED = fs.readFileSync(path.join(FIX, 'seed-office.js'), 'utf8');
const PATCH = ";window.__seedCards[1].status='submitted';";
async function withPage(B, w, fn) {
  const pg = await openApp(B, { width: w, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED + PATCH });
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
        // Home: the count loads for the due period and matches the rows
        await pg.wait("!!TCM.home", 8000);
        const home = await pg.eval("(()=>{const H=TCM.home;const n=tcMissN(tcMissRows(H.per,H.fms,H.cards,TCM.set));const b=document.querySelector('.hhead .tcmb');return {per:H.per,due:tcDuePeriod(tcToday()),n,b:b?b.textContent:''}})()");
        assert.strictEqual(home.per, home.due);
        assert.strictEqual(home.b, home.n ? String(home.n) : '', w + ': Home count shows the missing number: ' + JSON.stringify(home));
        ok(w + ': Home count (' + home.n + ' for ' + home.per + ')');
        await pg.eval("(()=>{const per=tcDuePeriod(tcToday());TCM.home={per,fms:[],at:Date.now(),cards:[{id:'z1',owner:'u-z',foreman:'Zed Test',period_start:per,status:'draft',workers:[]},{id:'z2',owner:'u-y',foreman:'Yan Test',period_start:per,status:'submitted',workers:[]}]};render()})()");
        const bs = await pg.eval("[...document.querySelectorAll('.hhead .tcmb')].map(e=>e.textContent+'|'+(e.closest('[data-div]')?'div':e.closest('[data-sec]')?'sec':'?'))");
        assert.ok(bs.includes('1|div'), w + ': count on Operations: ' + bs);
        ok(w + ': Home count drawn on Operations' + (bs.includes('1|sec') ? ' and the Time cards tab' : ''));

        await pg.eval('openTimecards()');
        await pg.wait("!!TC.card&&!TC.loading&&!!document.querySelector('#tcMiss .tcmr')", 8000);
        let box = await pg.eval("document.querySelector('#tcMiss').textContent");
        assert.ok(/2 time cards missing/.test(box) && /1 of 3 in/.test(box), w + ': 2 drafts missing, 1 submitted: ' + box);
        assert.ok(/Juan Perez/.test(box) && /Draft, not submitted/.test(box) && /Submitted/.test(box));
        const first = await pg.eval("document.querySelector('#tcMiss .tcmr b').textContent");
        assert.notStrictEqual(first, 'Dave Miller', 'the submitted one is not first');
        ok(w + ': box lists drafts first, the submitted one last');

        // office adds Humberto (no login): Teams nudge with his name and the period
        await pg.eval("tcMissSave(s=>{s.expect=[{name:'Humberto Garcia',email:'humberto@alpha-drywall.com'},{name:'Pepe Adame',email:''}]}).then(tcMissPaint)");
        await pg.wait("/Humberto Garcia/.test(document.querySelector('#tcMiss').textContent)");
        const hum = await pg.eval("(()=>{const r=[...document.querySelectorAll('#tcMiss .tcmr')].find(e=>/Humberto/.test(e.textContent));const a=r.querySelector('a[href*=\"teams.microsoft.com\"]');return {t:r.textContent,href:a&&decodeURIComponent(a.href)}})()");
        assert.ok(/No app login yet/.test(hum.t), hum.t);
        assert.ok(hum.href && hum.href.includes('users=humberto@alpha-drywall.com') && hum.href.includes('Hi Humberto') && hum.href.includes('Make my foreman login'), w + ': Teams link: ' + hum.href);
        assert.ok(await pg.eval("!![...document.querySelectorAll('#tcMiss [data-tcmcopy]')].length"), 'no email: Copy text');
        box = await pg.eval("document.querySelector('#tcMiss').textContent");
        assert.ok(/4 time cards missing/.test(box), box);
        ok(w + ': office-added names show with a Teams nudge (or Copy text)');

        // Skip one, then Undo
        await pg.eval("[...document.querySelectorAll('#tcMiss .tcmr')].find(e=>/Juan Perez/.test(e.textContent)).querySelector('[data-tcmskip]').click()");
        await pg.wait("/3 time cards missing/.test(document.querySelector('#tcMiss').textContent)");
        assert.ok(await pg.eval("/Skipped this period/.test(document.querySelector('#tcMiss').textContent)"));
        await pg.eval("document.querySelector('#tcMiss [data-tcmunskip]').click()");
        await pg.wait("/4 time cards missing/.test(document.querySelector('#tcMiss').textContent)");
        ok(w + ': Skip this period and Undo');

        // Open a foreman's card from the box
        await pg.eval("[...document.querySelectorAll('#tcMiss .tcmr')].find(e=>/Juan Perez/.test(e.textContent)).querySelector('[data-tc]').click()");
        await pg.wait("!!TC.card&&TC.card.foreman==='Juan Perez'&&!!document.querySelector('#tcMine')");
        assert.ok(await pg.eval("!document.querySelector('#tcMiss')"), 'box only on the office\'s own card page');
        ok(w + ': Open goes to that foreman\'s card');
      });
    }
    // a foreman never sees it
    const pg = await openApp(B, { width: 390, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED + PATCH + ";window.__asForeman=1;" });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded", 15000);
      await pg.eval("S.isAdmin=false;openTimecards()");
      await pg.wait("!!TC.card&&!TC.loading");
      assert.ok(await pg.eval("!document.querySelector('#tcMiss')&&!document.querySelector('.tcmb')"), 'no box or count for field users');
      ok('field users see no missing box or count');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

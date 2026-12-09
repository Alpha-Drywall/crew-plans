// Another person opening a submitted card that pays fewer hours than were worked sees the paid hours day by day (what went to Excel),
// so the days add up to the card's total. The worked hours stay saved. tcform-test / bank-test are protected, so these checks live here.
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
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

(async () => {
  const names = ['num', 'r2', 'tcHrs', 'tcDayHrs', 'tcWHrs', 'tcPaidView', 'tcSaveWorkers'];
  const ctx = { S: { me: { id: 'u-office' } }, Math, Number, String, Object, Array, JSON, parseFloat, isFinite };
  const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
  const card = owner => {
    const days = {}, paid = {};
    for (let d = 0; d < 10; d++) { days[d] = [{ job: '331', code: '112', hrs: '12' }]; paid[d] = [{ job: '331', code: '112', hrs: 8 }]; }
    return { id: 'c1', owner, status: 'submitted', workers: [{ name: 'Boss', days, paid, bankRes: { on: true, paid: 80 } }, { name: 'Crew', days: { 0: [{ job: '331', code: '112', hrs: '8' }] } }] };
  };
  const mine = T.tcPaidView(card('u-office'));
  assert.strictEqual(T.tcWHrs(mine.workers[0]), 120, 'own card: worked hours shown');
  const c = T.tcPaidView(card('u-boss')), w = c.workers[0];
  assert.strictEqual(T.tcWHrs(w), 80, 'someone else\'s card: the days add up to the paid 80');
  assert.strictEqual(T.tcWHrs(c.workers[1]), 8, 'other workers unchanged');
  assert.ok(!Object.keys(w).includes('_worked') && !JSON.stringify(c).includes('_worked'), 'nothing extra saved');
  T.tcPaidView(c); assert.strictEqual(T.tcWHrs(w), 80, 'running it twice changes nothing');
  ok('paid hours day by day on someone else\'s card; own card unchanged');

  let saved = JSON.parse(JSON.stringify(T.tcSaveWorkers(c.workers)));
  assert.strictEqual(saved[0].days[0][0].hrs, '12', 'saving without an edit keeps the worked hours');
  assert.strictEqual(saved[0].paid[0][0].hrs, 8); assert.strictEqual(saved[0].bankRes.paid, 80);
  w.days[0] = [{ job: '331', code: '112', hrs: '6' }];
  saved = JSON.parse(JSON.stringify(T.tcSaveWorkers(c.workers)));
  assert.strictEqual(saved[0].days[0][0].hrs, '6', 'an office edit is saved');
  assert.strictEqual(saved[0].paid[0][0].hrs, '6'); assert.strictEqual(saved[0].bankRes.paid, 78, 'paid total follows the edit');
  ok('save: worked hours kept; an office edit becomes the days and the paid hours');

  /* ---- in the app ---- */
  let browser; try { browser = require('./browser.js'); } catch (e) { browser = null; }
  const B = browser && await browser.launch();
  if (!B) { console.log('ok - (no Chrome here: in-app checks skipped)'); console.log(n + ' tests passed'); return; }
  const FIX = path.join(__dirname, 'fixtures');
  const MOCK = fs.readFileSync(path.join(FIX, 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(FIX, 'seed-office.js'), 'utf8');
  try {
    const pg = await browser.openApp(B, { width: 1440, height: 900, app: html, mock: MOCK, init: browser.BASE_INIT + SEED });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval("document.querySelectorAll('.mwrap,.splash,#splash').forEach(e=>e.remove())");
      await pg.eval('openTimecards()');
      await pg.wait("!!TC.card&&!TC.loading&&!!document.querySelector('[data-tc]')");
      await pg.eval(`(()=>{const x=window.__db.timecards.find(c=>c.id===document.querySelector('[data-tc]').dataset.tc);const w=x.workers[0];
        const days={},paid={};for(let d=0;d<10;d++){days[d]=[{job:'331',code:'112',hrs:'12'}];paid[d]=[{job:'331',code:'112',hrs:8}]}
        Object.assign(w,{days,paid,bankRes:{on:true,paid:80}});x.status='submitted';window.__id=x.id})()`);
      await pg.eval("document.querySelector('[data-tc=\"'+__id+'\"]').click()");
      await pg.wait("TC.card&&TC.card.id===__id");
      assert.strictEqual(await pg.eval('tcWHrs(TC.card.workers[0])'), 80, 'opened card shows the paid hours by day');
      await pg.eval('TC.card.dirty=true;tcFlush()');
      await pg.wait('!TC.card.dirty');
      assert.strictEqual(await pg.eval("window.__db.timecards.find(c=>c.id===__id).workers[0].days[0][0].hrs"), '12', 'worked hours still saved');
      assert.deepStrictEqual(pg.errors, []);
      ok('1440: office opens the card, days add up to the total, saving keeps the worked hours');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

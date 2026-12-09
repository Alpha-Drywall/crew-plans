// Daily report → ⏱ Open time card: a new line on an empty day starts on the job you came from, so the time card doesn't ask
// "Pick job…" again (Josh, Dec 9). Opened from Home it still starts blank / copies the day before, as before.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
let n = 0; const ok = s => { n++; console.log('ok - ' + s); };
(async () => {
  const B = await launch();
  if (!B) { console.log('ok - skipped (no Chrome)'); return; }
  try {
    const pg = await openApp(B, { width: 390, height: 844, app: html, mock: MOCK, init: BASE_INIT + SEED });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval("S.tab='log';openJob('" + J0 + "')");
      await pg.wait("S.view==='job'&&!!document.querySelector('#logForm')", 10000);
      // a day with no lines yet: the first one this pay period that is empty for worker 0
      await pg.eval("tcOpenDay(today())");
      await pg.wait("S.view==='tc'&&TC.card&&!!document.querySelector('[data-addl]')", 10000);
      const pick = await pg.eval("(()=>{const w=TC.card.workers[0];const b=[...document.querySelectorAll('[data-addl]')].find(x=>{const [i,d]=x.dataset.addl.split('-').map(Number);return i===0&&!((w.days||{})[d]||[]).length&&!((w.days||{})[d-1]||[]).length});return b?b.dataset.addl:null})()");
      assert.ok(pick, 'an empty day to add a line on');
      await pg.eval(`document.querySelector('[data-addl="${pick}"]').click()`);
      await pg.sleep(300);
      const [i, d] = pick.split('-');
      const sel = await pg.eval(`(()=>{const s=document.querySelector('select[data-job="${i}-${d}-0"]');return s&&s.value})()`);
      const line = await pg.eval(`TC.card.workers[${i}].days[${d}][0]`);
      assert.strictEqual(sel, 'j:' + J0, 'job already picked');
      assert.ok(line.kind === 'job' && line.job === '330' && /U OF U/.test(line.name), JSON.stringify(line));
      ok('from the daily report: + Line on an empty day starts on job 330, no "Pick job…"');

      await pg.eval("closeTimecards()"); await pg.wait("S.view==='job'", 5000);
      await pg.eval("homeGo('tc')"); await pg.wait("S.view==='tc'&&!TC.backJob", 10000);
      assert.strictEqual(await pg.eval('tcBackLine()'), null, 'from Home: no job to start on');
      ok('opened from Home: lines start as before');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

// Daily Report tab on a computer: the form side (time card nudge, 🦺 Toolbox talk, the report form) stays at the TOP of the left column,
// with the saved reports beside it on the right, however long that list is. (Dec 9: the Toolbox talk box had no column, so the
// grid pushed it and the form down below the full height of the saved-reports list.) Phone: one column, talk above the form.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
let n = 0; const ok = s => { n++; console.log('ok - ' + s); };
const LOGS = "(()=>{for(let i=1;i<=30;i++){const x=new Date(Date.now()-i*864e5);const d=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');__db.logs.push({id:'lg'+i,job_id:'" + J0 + "',date:d,notes:'Hung board on level '+i,crew:[],hours:8})}return 1})()";
const box = id => `(()=>{const e=document.getElementById('${id}');if(!e)return null;const r=e.getBoundingClientRect();return {x:r.left,y:r.top+scrollY,h:r.height,w:r.width}})()`;
(async () => {
  const B = await launch();
  if (!B) { console.log('ok - skipped (no Chrome)'); return; }
  try {
    for (const [w, h, wide] of [[1440, 900, true], [390, 844, false]]) {
      const pg = await openApp(B, { width: w, height: h, app: html, mock: MOCK, init: BASE_INIT + SEED });
      try {
        await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
        await pg.eval(LOGS);
        await pg.eval("S.tab='log';openJob('" + J0 + "')");
        await pg.wait("S.view==='job'&&!!document.querySelector('#talkBox .ttcard')&&document.querySelectorAll('#logList .card').length>10", 10000); await pg.sleep(400);
        const t = await pg.eval(box('talkBox')), f = await pg.eval(box('logForm')), l = await pg.eval(box('logList')), tb = await pg.eval(box('tabBody'));
        assert.ok(t.y < f.y, 'talk above the form');
        if (wide) {
          assert.ok(l.x > f.x + f.w - 2, 'saved reports on the right');
          assert.ok(l.h > 1200, 'the saved list is long: ' + l.h);
          assert.ok(t.y - tb.y < 120, 'talk box at the top of the left column: ' + (t.y - tb.y));
          assert.ok(f.y - (t.y + t.h) < 40, 'form right under the talk box, not below the list: gap ' + (f.y - (t.y + t.h)));
          ok('computer: talk and form at the top on the left, saved reports on the right');
        } else {
          assert.ok(Math.abs(l.x - f.x) < 2 && l.y > f.y, 'one column, list under the form');
          ok('phone: one column, talk, then the form, then saved reports');
        }
      } finally { await pg.close(); }
    }
  } finally { await B.close(); }
  console.log(n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

// Foreman phone polish (investor demo pass), measured in a real headless Chrome at 360 and 390 px with a foreman login:
//  - Receipts: Category, Job and Cost code each get a full row on phones (side by side they were cut to "G…", "Pick the…"); nothing overlaps
//  - Time card (both views) and its Crew list: no pay rates and no $ for foremen; the button says "Crew list"
//  - job header: no "Editor" app jargon for foremen; view-only crew still see "View only"
//  - sheet list: sheet names wrap to two lines on phones instead of being cut short
//  - no sideways scroll on any of these screens
// SHOTS=<dir> saves screenshots for the PR.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
const SHOTS = process.env.SHOTS || '';
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

function mockFor(role) {
  if (role === 'office') return MOCK0;
  const m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]').replace('is_anonymous:false}', 'is_anonymous:false,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
const memSeed = "window.__seedMembers=['" + J0 + "','j331','j318'].map(j=>({job_id:j,user_id:'u-office',role:'editor',name:'Ken'}));\n";
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip,.toasts>*').forEach(e=>e.remove())";
async function withApp(B, w, role, fn) {
  const init = (role === 'foreman' ? memSeed : '') + BASE_INIT +
    "if(!sessionStorage.getItem('__fp')){sessionStorage.setItem('__fp','1');Object.keys(localStorage).filter(k=>/^(crewplans\\.lastJob|acv\\.lastSheet\\.|acv\\.lang|acv\\.viewAs|crewplans\\.homeSec)/.test(k)).forEach(k=>localStorage.removeItem(k))}" + SEED;
  const pg = await openApp(B, { width: w, height: w === 360 ? 780 : 844, app: html, mock: mockFor(role), init });
  try { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); await pg.sleep(300); return await fn(pg); }
  finally { await pg.close(); }
}
const sideways = pg => pg.eval('document.documentElement.scrollWidth>innerWidth+1');
const openJob = async pg => { await pg.eval("openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#tabBody .sheet[data-id]')"); await pg.sleep(300); await pg.eval(CLEAN); };
const EXPROW = `(()=>{const r=document.querySelector('#expForm .expjr');if(!r)return null;const f=[...r.querySelectorAll('select')].map(s=>{const b=s.getBoundingClientRect();return {n:s.name,l:b.left,r:b.right,t:b.top,b:b.bottom,w:b.width,v:s.value}});const rb=r.getBoundingClientRect();return {w:rb.width,f}})()`;

(async () => {
  const B = await launch();
  if (!B) { console.log('ok - skipped (no Chrome)'); return; }
  try {
    for (const w of [360, 390]) {
      const tag = 'foreman ' + w + ' px';
      await withApp(B, w, 'foreman', async pg => {
        // receipts from the job list: no job picked
        await pg.eval('openExp()'); await pg.wait("S.view==='exp'&&!!document.querySelector('#expForm .expjr')"); await pg.sleep(200);
        let e = await pg.eval(EXPROW);
        assert.deepStrictEqual(e.f.map(x => x.n), ['category', 'job_id', 'cost_code'], tag + ': receipt fields');
        e.f.forEach(x => assert.ok(x.w >= e.w - 2, tag + ': ' + x.n + ' takes the full row (' + Math.round(x.w) + ' of ' + Math.round(e.w) + ')'));
        e.f.slice(1).forEach((x, i) => assert.ok(x.t >= e.f[i].b - 0.5, tag + ': ' + x.n + ' sits under ' + e.f[i].n));
        assert.ok(!(await sideways(pg)), tag + ': receipts: no sideways scroll');
        if (SHOTS) { await pg.eval(CLEAN); await pg.shot(path.join(SHOTS, 'receipts-' + w + '.png')); }
        // job: header without "Editor", sheet names on two lines
        await pg.eval("S.view='jobs';render()"); await pg.wait("!!document.querySelector('.job[data-id=\"" + J0 + "\"]')");
        await openJob(pg);
        const sub = await pg.eval("[...document.querySelectorAll('#jt .sub,#jt2 .sub')].map(e=>e.textContent).join(' | ')");
        assert.ok(sub && !/Editor/.test(sub) && !/·\s*$/.test(sub.trim()), tag + ': job header has no "Editor" and no dangling dot: ' + sub);
        const nm = await pg.eval("[...document.querySelectorAll('#tabBody .sheet .sname')].map(e=>{const cs=getComputedStyle(e);return {ws:cs.whiteSpace,lines:Math.round((e.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom))/parseFloat(cs.lineHeight)),t:e.textContent}})");
        assert.ok(nm.length > 0 && nm.every(x => x.ws !== 'nowrap'), tag + ': sheet names may wrap');
        assert.ok(nm.some(x => x.lines === 2) && nm.every(x => x.lines <= 2), tag + ': long names use two lines, never more ' + JSON.stringify(nm.map(x => x.lines)));
        assert.ok(!(await sideways(pg)), tag + ': sheet list: no sideways scroll');
        if (SHOTS) await pg.shot(path.join(SHOTS, 'sheets-' + w + '.png'));
        // time card: hours only, no pay rates or $ anywhere (Ken, Dec 9), the crew list button says Crew list
        await pg.eval('openTimecards()'); await pg.wait("S.view==='tc'&&!TC.loading&&!!document.querySelector('#tcRosterBtn')"); await pg.sleep(300);
        for (const v of ['app', 'form']) {
          await pg.eval("tcSetView('" + v + "');TC.force=true;render()"); await pg.sleep(300);
          const t = await pg.eval("({txt:document.querySelector('main').innerText,rate:!!document.querySelector('[data-rate],#tcDol'),btn:document.querySelector('#tcRosterBtn').textContent})");
          assert.ok(!/\$/.test(t.txt) && !t.rate, tag + ' ' + v + ' view: no $ or rate field on the time card');
          assert.strictEqual(t.btn, 'Crew list', tag + ': button says Crew list');
        }
        assert.ok(!(await sideways(pg)), tag + ': time card: no sideways scroll');
        if (SHOTS) { await pg.eval("tcSetView('app');TC.force=true;render()"); await pg.sleep(200); await pg.shot(path.join(SHOTS, 'timecard-' + w + '.png')); }
        await pg.eval("document.querySelector('#tcRosterBtn').click()"); await pg.wait("!!document.querySelector('[data-rl]')"); await pg.sleep(200);
        const rm = await pg.eval("(()=>{const m=document.querySelector('[data-rl]').closest('dialog,.mwrap,.modal')||document.body;return {txt:m.innerText,rr:!!m.querySelector('[data-rr]')}})()");
        assert.ok(!rm.rr && !/rate|\$/i.test(rm.txt), tag + ': crew list has no rates ' + rm.txt.slice(0, 120));
      });
      ok(tag + ': receipt fields stacked, no $ or rates on the time card, no "Editor" in the header, sheet names on two lines');
    }
    assert.ok(html.includes("S.role==='viewer'?'View only':S.role==='editor'?'':'Office'"), 'source: view-only crew still see "View only" in the job header');
    ok('source: view-only label kept');
    // wide screens keep the three receipt fields side by side and one-line sheet names
    await withApp(B, 1024, 'foreman', async pg => {
      await pg.eval('openExp()'); await pg.wait("S.view==='exp'&&!!document.querySelector('#expForm .expjr')"); await pg.sleep(200);
      const e = await pg.eval(EXPROW);
      assert.ok(Math.abs(e.f[0].t - e.f[2].t) < 1, '1024 px: receipt fields stay on one row');
    });
    ok('foreman 1024 px: receipt fields still on one row');
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error('not ok - ' + e.message); process.exit(1); });

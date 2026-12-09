// Insurance & certs (office, ☰ → Admin tools): expiry math, what counts as due (a renewed row clears the old one), the sub
// work order warning, then in headless Chrome: ☰ → 🛡 Insurance & certs → + Add a sub COI → listed with Expired → count on Operations.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const SHOTS = process.env.SHOTS || '';
let n = 0; const ok = s => { n++; console.log('ok - ' + s); };
const lines = src.split('\n');
const grab = name => { const i = lines.findIndex(l => new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)').test(l)); if (i < 0) throw new Error('not found: ' + name); let j = i + 1; while (j < lines.length && /^\s/.test(lines[j])) j++; return lines.slice(i, j).join('\n'); };
const H = new Function(['INS_SOON', 'insLeft', 'insState', 'insDue', 'insKey', 'insSubWarn'].map(grab).join('\n') + ';const today=()=>"2026-12-09",fmtDay=s=>s;return {insLeft,insState,insDue,insSubWarn};')();
const T = '2026-12-09';
assert.strictEqual(H.insLeft({ expires: '2026-12-19' }, T), 10); assert.strictEqual(H.insLeft({ expires: '2026-12-08' }, T), -1); assert.strictEqual(H.insLeft({}, T), null);
assert.strictEqual(H.insState({ expires: '2027-06-01' }, T), 'ok'); assert.strictEqual(H.insState({ expires: '2027-01-08' }, T), 'soon'); assert.strictEqual(H.insState({ expires: '2026-12-01' }, T), 'expired'); assert.strictEqual(H.insState({}, T), 'none');
const rows = [
  { id: 1, kind: 'sub', who: 'Alvarez Construction LLC', what: 'COI (all)', expires: '2026-06-01' },
  { id: 2, kind: 'sub', who: 'Alvarez Construction', what: 'COI (all)', expires: '2027-06-01' },
  { id: 3, kind: 'sub', who: 'Valles Drywall', what: 'COI (all)', expires: '2026-12-20' },
  { id: 4, kind: 'cert', who: 'Juan Alvarez', what: 'Lift / MEWP', expires: '2026-11-30' },
  { id: 5, kind: 'alpha', who: 'Alpha Drywall', what: 'COI (all)', expires: '2027-06-01' },
  { id: 6, kind: 'cert', who: 'Pepe Adame', what: 'OSHA 10', expires: '2026-01-01', retired: true }];
assert.deepStrictEqual(H.insDue(rows, T).map(r => r.id), [4, 3], 'renewed Alvarez COI clears the old one; retired rows skipped; soonest first');
assert.strictEqual(H.insSubWarn(rows, 'Alvarez Construction', T), '', 'renewed: no warning (LLC / spacing ignored)');
assert.ok(/Valles Drywall's COI \(all\) expires 2026-12-20/.test(H.insSubWarn(rows, 'Valles Drywall', T)));
assert.ok(/expired.*before paying/.test(H.insSubWarn(rows.slice(0, 1), 'Alvarez Construction', T)));
assert.ok(/No insurance \(COI\) on file for Prime/.test(H.insSubWarn(rows, 'Prime Industrial', T)));
ok('expiry math, due list (renewals clear the old row), and the sub work order warning');

(async () => {
  const B = await launch();
  if (!B) { console.log('ok - skipped (no Chrome)'); return; }
  try {
    const pg = await openApp(B, { width: 1280, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval("(()=>{const d=n=>{const x=new Date(Date.now()+n*864e5);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};__db.compliance_docs=[{id:'c1',kind:'alpha',who:'Alpha Drywall',what:'COI (all)',expires:d(170)},{id:'c2',kind:'cert',who:'Juan Alvarez',what:'Lift / MEWP',expires:d(12)}];__db.crew_roster=(__db.crew_roster||[]).concat([{id:'cr9',name:'Hugo Agua',works_for:'Alvarez Construction',active:true}]);INS.rows=null;INS.at=0;homeGo('jobs');return 1})()");
      await pg.wait("!!document.querySelector('.hdiv [data-div=ops] i.insb')", 6000);
      assert.strictEqual(await pg.eval("document.querySelector('.hdiv [data-div=ops] i.insb').textContent"), '1');
      ok('Operations shows 1 due (the lift card in 12 days), not the Alpha COI good till next year');
      await pg.eval("document.querySelector('#acct').click()");
      await pg.wait("!!document.querySelector('.mwrap [data-ins]')");
      await pg.eval("document.querySelector('.mwrap [data-ins]').click()");
      await pg.wait("!!document.querySelector('.mwrap [data-insnew=sub]')", 5000);
      const t0 = await pg.eval("[...document.querySelectorAll('.mwrap')].pop().textContent");
      assert.ok(/Alpha Drywall insurance/.test(t0) && /Juan Alvarez/.test(t0) && /12 days/.test(t0) && /OK/.test(t0), t0);
      await pg.eval("document.querySelector('[data-insnew=sub]').click()");
      await pg.wait("!!document.querySelector('.mwrap form [name=who]')", 4000);
      assert.ok(await pg.eval("[...document.querySelectorAll('#insWhoDL option')].some(o=>o.value==='Alvarez Construction')"), 'subs from the crew list');
      await pg.eval("(()=>{const f=[...document.querySelectorAll('.mwrap form')].pop();f.who.value='Alvarez Construction';f.expires.value='2026-01-15';f.file_url.value='javascript:alert(1)';f.requestSubmit()})()");
      await pg.sleep(300); assert.strictEqual(await pg.eval("__db.compliance_docs.length"), 2, 'non-https link refused');
      await pg.eval("(()=>{const f=[...document.querySelectorAll('.mwrap form')].pop();f.file_url.value='https://x.sharepoint.com/SUBCONTRACTORS/Alvarez/COI.pdf';f.requestSubmit()})()");
      await pg.wait("__db.compliance_docs.length===3&&/Expired/.test([...document.querySelectorAll('.mwrap')].pop().textContent)", 4000);
      const row = await pg.eval("__db.compliance_docs[2]");
      assert.ok(row.kind === 'sub' && row.who === 'Alvarez Construction' && row.what === 'COI (all)' && row.expires === '2026-01-15', JSON.stringify(row));
      assert.strictEqual(await pg.eval("insDue(INS.rows).length"), 2);
      if (SHOTS) { await pg.eval("document.querySelectorAll('.toasts>*').forEach(e=>e.remove())"); await pg.shot(path.join(SHOTS, 'ins-1.png')); }
      ok('☰ → 🛡 Insurance & certs: three groups, + Add a sub COI (sub picked from the crew list, link must be https), shows Expired');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

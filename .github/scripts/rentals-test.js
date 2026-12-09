// Equipment rentals (Materials tab -> 🏗 Rentals): days-on-rent and cost math, then in a real headless Chrome:
// foreman on a phone adds a lift (no $ anywhere), taps it, Call off -> rental_call_off RPC + a "Call Off <item> @ <job>" email to the rep;
// office sees and enters rates, sees about-cost, and "On rent, all jobs" with the no-daily-report flag. SHOTS=<dir> saves screenshots.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
const SHOTS = process.env.SHOTS || '';
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

const lines = src.split('\n');
const grab = name => { const i = lines.findIndex(l => new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)').test(l)); if (i < 0) throw new Error('not found: ' + name); let j = i + 1; while (j < lines.length && /^\s/.test(lines[j])) j++; return lines.slice(i, j).join('\n'); };
const H = new Function(['rentDays', 'rentCost', 'rentNoTable'].map(grab).join('\n') + ';const num=v=>+v||0,today=()=>"2026-12-09";return {rentDays,rentCost,rentNoTable};')();
assert.strictEqual(H.rentDays({ on_date: '2026-12-01' }, '2026-12-09'), 8);
assert.strictEqual(H.rentDays({ on_date: '2026-12-09' }, '2026-12-09'), 1, 'same day = 1 day');
assert.strictEqual(H.rentDays({ on_date: '2026-11-01', off_date: '2026-11-15' }, '2026-12-09'), 14, 'called off: stops at the off date');
const R = { day: 150, week: 400, month: 900 };
assert.strictEqual(H.rentCost(1, R), 150);
assert.strictEqual(H.rentCost(3, R), 400, '3 days costs more than a week: week rate');
assert.strictEqual(H.rentCost(9, R), 700, 'a week + 2 days');
assert.strictEqual(H.rentCost(20, R), 900, '20 days: the 4-week rate is cheaper');
assert.strictEqual(H.rentCost(30, R), 1200, '4 weeks + 2 days');
assert.strictEqual(H.rentCost(10, { week: 400 }), 800, 'week rate only');
assert.strictEqual(H.rentCost(10, null), null); assert.strictEqual(H.rentCost(10, {}), null);
assert.ok(H.rentNoTable({ message: 'relation "public.equipment_rentals" does not exist' }) && !H.rentNoTable({ message: 'Failed to fetch' }));
ok('days on rent and about-cost with day / week / 4-week rates (cheapest mix)');

const memSeed = "window.__seedMembers=['" + J0 + "'].map(j=>({job_id:j,user_id:'u-office',role:'editor',name:'Ken'}));\n";
const foremanMock = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]').replace('is_anonymous:false}', 'is_anonymous:false,user_metadata:{pw_set:true}}');
assert.notStrictEqual(foremanMock, MOCK0);
const CLEAN = "document.querySelectorAll('.tipb,.tipw,.tip,.ptip,.toasts>*').forEach(e=>e.remove())";
const RPC = "(()=>{const o=sb.rpc.bind(sb);window.__rpc=[];sb.rpc=async(n,a)=>{if(n!=='rental_call_off')return o(n,a);__rpc.push(a);const r=__db.equipment_rentals.find(x=>x.id===a.p_id);r.off_date=a.p_date;r.off_name=a.p_name;return {data:null,error:null}};window.__mail=null;rentGo=u=>{window.__mail=u};return 1})()";
const init0 = BASE_INIT + "if(!sessionStorage.getItem('__rt')){sessionStorage.setItem('__rt','1');Object.keys(localStorage).filter(k=>/^(crewplans\\.lastJob|acv\\.lastSheet\\.|acv\\.lang)/.test(k)).forEach(k=>localStorage.removeItem(k))}" + SEED;

(async () => {
  const B = await launch();
  if (!B) { console.log('ok - skipped (no Chrome)'); return; }
  try {
    // ---- foreman on a phone ----
    let pg = await openApp(B, { width: 390, height: 844, app: html, mock: foremanMock, init: memSeed + init0 });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval(RPC);
      await pg.eval("S.tab='mat';openJob('" + J0 + "')");
      await pg.wait("S.view==='job'&&!!document.querySelector('#rentBox .rentcard')", 10000); await pg.sleep(300); await pg.eval(CLEAN);
      let card = await pg.eval("document.querySelector('#rentBox').textContent");
      assert.ok(/Rentals/.test(card) && /Nothing on rent/.test(card) && !/all jobs/.test(card), card);
      await pg.eval("document.querySelector('[data-rentnew]').click()");
      await pg.wait("!!document.querySelector('.mwrap form [name=item]')");
      assert.ok(!(await pg.eval("!!document.querySelector('.mwrap [name=day],.mwrap [name=week],.mwrap [name=month],.mwrap [name=off_date]')")), 'no rates or off date for a foreman');
      assert.ok(!/\$/.test(await pg.eval("document.querySelector('.mwrap').textContent")), 'no $ on the form');
      assert.strictEqual(await pg.eval("document.querySelector('.mwrap [name=vendor]').value"), 'United Rentals', 'vendor starts as United Rentals');
      await pg.eval("(()=>{const f=document.querySelector('.mwrap form');f.item.value=\"19' scissor lift\";f.contract_no.value='241234567';f.rep_email.value='rep@ur.test';const d=new Date(Date.now()-5*864e5);f.on_date.value=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');f.requestSubmit()})()");
      await pg.wait("(__db.equipment_rentals||[]).length===1&&/On rent 5 days/.test(document.querySelector('#rentBox').textContent)", 5000);
      const row = await pg.eval("__db.equipment_rentals[0]");
      assert.ok(row.job_id === J0 && row.item === "19' scissor lift" && row.vendor === 'United Rentals' && row.contract_no === '241234567' && !row.off_date, JSON.stringify(row));
      assert.ok(!(await pg.eval("__calls.some(c=>c.startsWith('equipment_rental_rates'))")), 'foreman never reads or writes rates');
      assert.ok(!(await pg.eval('document.documentElement.scrollWidth>innerWidth+1')), 'no sideways scroll');
      if (SHOTS) { await pg.eval(CLEAN); await pg.shot(path.join(SHOTS, 'rent-1-foreman.png')); }
      ok('foreman, Materials tab: Rentals card, + Add a lift (no $ or rates), saved and shows "On rent 5 days"');

      await pg.eval("document.querySelector('#rentBox [data-rent]').click()");
      await pg.wait("!!document.querySelector('.mwrap [data-off]')");
      assert.ok(!/\$|Rate|Cost/.test(await pg.eval("document.querySelector('.mwrap').textContent")) && !(await pg.eval("!!document.querySelector('.mwrap [data-ed]')")), 'view: no $, no Edit');
      await pg.eval("document.querySelector('.mwrap [data-off]').click()");
      await pg.wait("!!document.querySelector('.mwrap form [name=day]')");
      assert.ok(/rep@ur\.test/.test(await pg.eval("document.querySelector('.mwrap').textContent")));
      if (SHOTS) { await pg.eval(CLEAN); await pg.shot(path.join(SHOTS, 'rent-2-calloff.png')); }
      await pg.eval("document.querySelector('.mwrap form').requestSubmit()");
      await pg.wait("!!window.__mail", 4000);
      const rpc = await pg.eval('__rpc[0]'), mail = await pg.eval('__mail');
      assert.ok(rpc.p_id === row.id && /^\d{4}-\d\d-\d\d$/.test(rpc.p_date), JSON.stringify(rpc));
      assert.ok(mail.startsWith('mailto:rep@ur.test?subject=') && decodeURIComponent(mail).includes("Call Off 19' scissor lift @ 330 - U OF U") && decodeURIComponent(mail).includes('contract #241234567'), mail);
      await pg.wait("/Called off \\(1\\)/.test(document.querySelector('#rentBox').textContent)", 4000);
      ok('Call off: logs the date through rental_call_off and opens "Call Off <item> @ <job>" to the rep with the contract #; moves to Called off');
    } finally { await pg.close(); }

    // ---- office ----
    pg = await openApp(B, { width: 1280, height: 900, app: html, mock: MOCK0, init: init0 });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval(`(()=>{const d=n=>{const x=new Date(Date.now()-n*864e5);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
        __db.equipment_rentals=[{id:'r1',job_id:'${J0}',item:"26' scissor lift",vendor:'United Rentals',on_date:d(9)},{id:'r2',job_id:'j318',item:'Telehandler',vendor:'Herc Rentals',on_date:d(20)}];
        __db.equipment_rental_rates=[{rental_id:'r1',day:150,week:400,month:900}];__db.logs=(__db.logs||[]).concat([{id:'l1',job_id:'${J0}',date:d(1)},{id:'l2',job_id:'j318',date:d(8)}]);return 1})()`);
      await pg.eval("S.tab='mat';openJob('" + J0 + "')");
      await pg.wait("S.view==='job'&&/about \\$700/.test((document.querySelector('#rentBox')||{}).textContent||'')", 10000);
      await pg.eval("document.querySelector('#rentBox [data-rent]').click()");
      await pg.wait("!!document.querySelector('.mwrap [data-ed]')");
      assert.ok(/\$150\/day/.test(await pg.eval("document.querySelector('.mwrap').textContent")));
      await pg.eval("document.querySelector('.mwrap [data-ed]').click()");
      await pg.wait("!!document.querySelector('.mwrap form [name=day]')");
      assert.strictEqual(await pg.eval("document.querySelector('.mwrap form [name=week]').value"), '400');
      await pg.eval("(()=>{const f=document.querySelector('.mwrap form');f.week.value='350';f.requestSubmit()})()");
      await pg.wait("__db.equipment_rental_rates.some(r=>r.rental_id==='r1'&&+r.week===350&&+r.day===150)", 4000);
      // (the stand-in database's upsert matches on id, so it adds a row; Supabase upserts on rental_id, the key)
      ok('office: about-cost on the card ($700 for 9 days), rates shown and edited (office-only table)');

      await pg.eval("document.querySelector('[data-rentall]').click()");
      await pg.wait("[...document.querySelectorAll('.mwrap')].some(m=>/On rent, all jobs/.test(m.textContent))", 5000);
      const all = await pg.eval("[...document.querySelectorAll('.mwrap')].pop().textContent");
      assert.ok(/2 open/.test(all) && /Telehandler/.test(all) && /IFA ELKO/.test(all) && /no rate/.test(all), all);
      assert.ok(/No daily report in 8 days/.test(all) && (all.match(/No daily report/g) || []).length === 1, 'only the idle job is flagged');
      if (SHOTS) { await pg.eval(CLEAN); await pg.shot(path.join(SHOTS, 'rent-3-alljobs.png')); }
      ok('office "On rent, all jobs": every open rental, days, cost so far, and a flag on the job with no daily report in 3+ days');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  console.log(n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

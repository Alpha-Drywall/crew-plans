// Tests for the Quantities view's way back (Ken, Dec 5: "I went from the takeoff sheet to the estimate, and there's no way to get back"):
// the view is called Quantities (Ken, Dec 5: not Estimating, which is a home page division) and its toolbar starts with ‹ Back to takeoff, which returns to the plans. Computer and phone.
// SHOTS=<dir> also saves screenshots.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222', SHOTS = process.env.SHOTS;
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const clickEl = async (pg, sel) => { const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return b.width?[b.left+b.width/2,b.top+b.height/2]:null})()`); assert.ok(r, 'on screen: ' + sel); await pg.click(r[0], r[1]); };

async function run(B, w) {
  const init = BASE_INIT + "if(!sessionStorage.getItem('__kt')){sessionStorage.setItem('__kt','1');localStorage.removeItem('acv.pageWidth')}" + SEED;
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK, init });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await clickEl(pg, '.hsec [data-bpane=tk]'); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await clickEl(pg, '[data-tkp="' + BID + '"]'); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    await pg.eval("['a','b'].forEach((id,i)=>tkDo({t:'item',v:{id:'w'+id,name:'Wall '+id,code:'S'+i,desc:'3-5/8 20ga w/ 5/8 X both sides',unit:'LF',sec:'INTERIOR',color:'#e53935'}}))");
    await pg.sleep(1500); await pg.eval(CLEAN);
    const lbl = await pg.eval("document.querySelector('#tkv [data-tkv=\"est\"]').textContent.trim()");
    assert.strictEqual(lbl, 'Quantities', 'the switch says Quantities');
    assert.strictEqual(await pg.eval("document.querySelector('#tkv [data-tkv=\"plans\"]').textContent.trim()"), 'Takeoff', 'the other side says Takeoff, not Plans (Ken, Dec 5: Plans read like a link to the job plans)');
    if (SHOTS) await pg.shotV(path.join(SHOTS, 'w' + w + '-1-plans.png'));
    await clickEl(pg, '#tkv [data-tkv="est"]');
    await pg.wait("TKE.on&&!document.querySelector('#tkEst').hidden&&!!document.querySelector('#tkEsT th.c-name')"); await pg.sleep(800); await pg.eval(CLEAN);
    await pg.wait("document.querySelector('#tkv').classList.contains('tkesto')");
    const d = await pg.eval(`(()=>{const b=document.querySelector('#tkEst .tkes-bar .tkes-b');return {first:b&&b.dataset.eb,txt:b&&b.textContent.trim(),aria:document.querySelector('#tkEst .tkes-bar').getAttribute('aria-label'),vis:!!(b&&b.getBoundingClientRect().width)}})()`);
    assert.deepStrictEqual(d, { first: 'back', txt: '‹ Back to takeoff', aria: 'Quantities', vis: true }, 'Back to takeoff is the first button in the Quantities bar');
    if (SHOTS) await pg.shotV(path.join(SHOTS, 'w' + w + '-2-estimating.png'));
    await clickEl(pg, '#tkEst [data-eb="back"]'); await pg.sleep(300);
    const p = await pg.eval(`({on:!!TKE.on,est:document.querySelector('#tkEst').hidden,cls:document.querySelector('#tkv').classList.contains('tkesto'),plans:document.querySelector('#tkv [data-tkv="plans"]').classList.contains('on'),stage:!!document.querySelector('#tkStage').getBoundingClientRect().width})`);
    assert.deepStrictEqual(p, { on: false, est: true, cls: false, plans: true, stage: true }, 'Back to takeoff shows the plans again');
    if (SHOTS) await pg.shotV(path.join(SHOTS, 'w' + w + '-3-back.png'));
    ok((w < 700 ? 'phone' : 'computer') + ': Takeoff | Quantities switch, ‹ Back to takeoff first in the bar, it returns to the plans');
  } finally { await pg.close(); }
}
(async () => {
  assert.ok(/S\('est','Quantities'/.test(html), 'ribbon button says Quantities'); ok('ribbon Output group says Quantities');
  for (const w of [1400, 390]) { const B = await launch(); try { await run(B, w); } finally { await B.close(); } }/* a fresh browser each: the app reopens the last takeoff on the next load */
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

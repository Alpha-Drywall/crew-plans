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
    // the old bid page (Takeoff | Plans tabs) must not flash before the viewer opens (Ken, Dec 5): watch every frame until #tkv is up
    await pg.eval("window.__flash=0;(function f(){if(document.querySelector('#tkv'))return;const a=document.querySelector('#app'),t=a&&a.querySelector('[data-jobshell] .tabs');if(t&&getComputedStyle(a).visibility!=='hidden'&&t.getBoundingClientRect().height>0)window.__flash++;requestAnimationFrame(f)})()");
    await clickEl(pg, '[data-tkp="' + BID + '"]'); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    assert.strictEqual(await pg.eval('window.__flash'), 0, 'the bid page with its Takeoff | Plans tabs never shows while the takeoff opens');
    assert.ok(!(await pg.eval("document.body.classList.contains('tkcov')")), 'the opening cover is gone once the viewer is up');
    ok((w < 700 ? 'phone' : 'computer') + ': opening a bid goes straight to the takeoff, no flash of the old bid page');
    await pg.eval("['a','b'].forEach((id,i)=>tkDo({t:'item',v:{id:'w'+id,name:'Wall '+id,code:'S'+i,desc:'3-5/8 20ga w/ 5/8 X both sides',unit:'LF',sec:'INTERIOR',color:'#e53935'}}))");
    await pg.sleep(1500); await pg.eval(CLEAN);
    const lbl = await pg.eval("document.querySelector('#tkv [data-tkv=\"est\"]').textContent.trim()");
    assert.strictEqual(lbl, 'Quantities', 'the switch says Quantities');
    assert.ok(!(await pg.eval("!!document.querySelector('#tkv [data-tkv=\"plans\"]')")), 'no Plans button next to Quantities (Ken, Dec 5: it did nothing)');
    if (SHOTS) await pg.shotV(path.join(SHOTS, 'w' + w + '-1-plans.png'));
    // + Add sheets right in the takeoff (Ken, Dec 5): ribbon Sheets group on a computer, More on a phone; same upload as Add plans (tkUploadPlans)
    const addSel = w < 700 ? '#tkMore' : '#tkRb [data-rp="#tkAddSh"]';
    assert.ok(await pg.eval("!!document.querySelector('#tkAddSh')"), 'Add sheets button is there');
    await pg.eval("window.__pick=null;HTMLInputElement.prototype.click=function(){if(this.type==='file')window.__pick=this.id+'|'+this.accept+'|'+this.multiple}");
    await clickEl(pg, addSel); if (w < 700) { await pg.sleep(200); if (SHOTS) await pg.shotV(path.join(SHOTS, 'w' + w + '-0-more.png')); await clickEl(pg, '#tkMoreP #tkAddSh'); }
    await pg.sleep(200);
    assert.strictEqual(await pg.eval('window.__pick'), 'tkPlanFile|application/pdf,image/*,.heic,.heif|true', 'Add sheets opens the same file picker as Upload plans');
    await pg.eval("const f=document.querySelector('#tkPlanFile');if(f)f.remove()");
    ok((w < 700 ? 'phone: More' : 'computer: ribbon Sheets group') + ' has + Add sheets, which opens the Upload plans picker');
    await clickEl(pg, '#tkv [data-tkv="est"]');
    await pg.wait("TKE.on&&!document.querySelector('#tkEst').hidden&&!!document.querySelector('#tkEsT th.c-name')"); await pg.sleep(800); await pg.eval(CLEAN);
    await pg.wait("document.querySelector('#tkv').classList.contains('tkesto')");
    const d = await pg.eval(`(()=>{const b=document.querySelector('#tkEst .tkes-bar .tkes-b');return {first:b&&b.dataset.eb,txt:b&&b.textContent.trim(),aria:document.querySelector('#tkEst .tkes-bar').getAttribute('aria-label'),vis:!!(b&&b.getBoundingClientRect().width)}})()`);
    assert.deepStrictEqual(d, { first: 'back', txt: '‹ Back to takeoff', aria: 'Quantities', vis: true }, 'Back to takeoff is the first button in the Quantities bar');
    if (SHOTS) await pg.shotV(path.join(SHOTS, 'w' + w + '-2-estimating.png'));
    await clickEl(pg, '#tkEst [data-eb="back"]'); await pg.sleep(300);
    const p = await pg.eval(`({on:!!TKE.on,est:document.querySelector('#tkEst').hidden,cls:document.querySelector('#tkv').classList.contains('tkesto'),qOn:document.querySelector('#tkv [data-tkv="est"]').classList.contains('on'),stage:!!document.querySelector('#tkStage').getBoundingClientRect().width})`);
    assert.deepStrictEqual(p, { on: false, est: true, cls: false, qOn: false, stage: true }, 'Back to takeoff shows the plans again');
    if (SHOTS) await pg.shotV(path.join(SHOTS, 'w' + w + '-3-back.png'));
    await clickEl(pg, '#tkv [data-tkv="est"]'); await pg.wait('TKE.on'); await clickEl(pg, '#tkv [data-tkv="est"]'); await pg.sleep(200);
    assert.ok(!(await pg.eval('TKE.on')), 'tapping Quantities again goes back to the plans');
    ok((w < 700 ? 'phone' : 'computer') + ': Quantities button (no Plans button), ‹ Back to takeoff first in the bar, it returns to the plans');
  } finally { await pg.close(); }
}
(async () => {
  assert.ok(!/S\('est',/.test(html) && /G\('File',B\('open','Open job'/.test(html), 'Quantities lives in the top bar only; the ribbon starts with File (Open job, Save job, Versions, Send to bid sheet, Markup PDF)'); ok('ribbon: no second Quantities button; File group starts the ribbon');
  for (const w of [1400, 390]) { const B = await launch(); try { await run(B, w); } finally { await B.close(); } }/* a fresh browser each: the app reopens the last takeoff on the next load */
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

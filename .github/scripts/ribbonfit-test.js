// Tests for the takeoff ribbon fitting itself to the screen like Word / Excel (Ken, Dec 5: "make the ribbon like Excel ... for each different screen size"):
// full size when there is room, then compact buttons, then the small buttons icon only, then every button icon only (names stay in the tooltip).
// It never runs off the right edge at the computer widths checked here. SHOTS=<dir> also saves screenshots.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222', SHOTS = process.env.SHOTS;
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
async function look(B, w) {
  const pg = await openApp(B, { width: w, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkRb')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000);
    await pg.sleep(800); await pg.eval(CLEAN);
    if (SHOTS) await pg.shotV(path.join(SHOTS, 'ribbon-' + w + '.png'));
    return await pg.eval(`(()=>{const r=document.querySelector('#tkRb'),vis=e=>e.getBoundingClientRect().width>0&&getComputedStyle(e).display!=='none';
      const btns=[...r.querySelectorAll('.rbB,.rbS')].filter(vis);
      return {over:r.scrollWidth-r.clientWidth,lvl:['rbS3','rbS2','rbS1'].find(c=>r.classList.contains(c))||'full',
        bigLbl:btns.filter(b=>b.classList.contains('rbB')&&!b.classList.contains('rbL')).every(b=>{const l=b.querySelector('span:not(.ic)');return l&&vis(l)}),
        smallLbl:btns.filter(b=>b.classList.contains('rbS')).every(b=>{const l=b.querySelector('.rbT');return l&&vis(l)}),
        titled:btns.every(b=>(b.title||'').trim().length>1)}})()`);
  } finally { await pg.close(); }
}
(async () => {
  const B = await launch(); const R = {};
  try { for (const w of [1920, 1440, 1280, 1000, 760]) R[w] = await look(B, w); } finally { await B.close(); }
  Object.keys(R).forEach(w => { assert.ok(R[w].over <= 1, w + ': the ribbon fits (' + R[w].over + 'px over, ' + R[w].lvl + ')'); assert.ok(R[w].titled, w + ': every button keeps its name as a tooltip'); });
  ok('the ribbon fits at 1920, 1440, 1280, 1000 and 760 px, every button keeps a tooltip (' + Object.keys(R).map(w => w + ' ' + R[w].lvl).join(', ') + ')');
  assert.deepStrictEqual([R[1920].lvl, R[1920].bigLbl, R[1920].smallLbl], ['full', true, true], 'big screen / TV: full size, every name showing');
  ok('big screen (1920): full size with every name showing');
  assert.ok(R[1280].bigLbl && R[1280].smallLbl, 'laptop (1280): still every name showing'); ok('laptop (1280): every name still showing (compact if needed)');
  const order = ['full', 'rbS1', 'rbS2', 'rbS3'], ix = w => order.indexOf(R[w].lvl);
  assert.ok(ix(1920) <= ix(1440) && ix(1440) <= ix(1280) && ix(1280) <= ix(1000) && ix(1000) <= ix(760), 'narrower screens never get a bigger ribbon');
  assert.ok(R[760].lvl !== 'full', 'a narrow window shrinks the ribbon');
  ok('narrower screens step down in order: full, compact, small icons, all icons');
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

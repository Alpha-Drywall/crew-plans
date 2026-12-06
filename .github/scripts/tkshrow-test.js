// Tests sheet rows line up on every screen (Ken, Dec 6): in Items > By sheet, a row with a bulb and a row without one put the scale mark,
// the count and the bulb slot in the same spot, and are the same height, on a phone (390), a tablet (820) and a computer (1440).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); return; }
  try {
    for (const width of [390, 820, 1440]) {
      const pg = await openApp(B, { width, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
      try {
        await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
        await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
        await pg.eval("const t=document.querySelector('.hsec [data-bpane=tk]');if(t)t.click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
        await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
        await pg.eval(`if(TKE.on)tkEstSet(false);tkDo({t:'item',v:{id:'w1',code:'362S162-20',unit:'LF',sec:'INTERIOR',color:'#c2185b'}});
          tkDo([{t:'shape',v:{id:'l1',item:'w1',sheet:TKV.id,k:'line',p:[.2,.3,.6,.3]}}]);if(document.querySelector('#tkv').classList.contains('tvh'))document.querySelector('#tkPanT').click();
          tkvwSet({by:'sheet'});tkvSide();` + CLEAN); await pg.sleep(400);
        const rows = await pg.eval(`[...document.querySelectorAll('#tkSide .tksh')].map(r=>{const b=s=>{const e=r.querySelector(s);if(!e)return null;const x=e.getBoundingClientRect();return [Math.round(x.left),Math.round(x.right)]};
          return {h:Math.round(r.getBoundingClientRect().height),bulb:!!r.querySelector('.tkshe:not(.tkshe0)'),sc:b('.tksc,.tkns'),ct:b('.ct'),slot:b('.tkshe')}})`);
        const a = rows.find(r => r.bulb), z = rows.find(r => !r.bulb);
        assert.ok(a && z, width + ': a row with a bulb and one without: ' + JSON.stringify(rows));
        assert.deepStrictEqual([a.sc, a.ct, a.slot], [z.sc, z.ct, z.slot], width + ': scale mark, count and bulb slot line up: ' + JSON.stringify(rows));
        assert.ok(Math.abs(a.h - z.h) <= 1, width + ': same row height: ' + a.h + ' vs ' + z.h);
        ok(width + 'px: rows with and without a bulb line up and are the same height');
      } finally { await pg.close(); }
    }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

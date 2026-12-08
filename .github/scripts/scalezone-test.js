// Tests scale zones (Ken, Dec 8): a box or outline on a takeoff sheet around a part drawn at another scale (enlarged plan, elevations).
// Marks inside use the zone's scale, the rest the sheet scale; no zones = the same numbers as before; zones survive a sheet-scale change and undo;
// a mark crossing a zone edge is flagged; the bar reads SCALE text inside the zone.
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
  const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
  try {
    // pure math first
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    const pure = await pg.eval(`(()=>{const sheet={w:1000,h:1000},sc={fpp:.1},line={k:'line',p:[.1,.1,.2,.1]},inZ={k:'line',p:[.6,.6,.7,.6]},area={k:'poly',p:[.6,.6,.7,.6,.7,.7,.6,.7]},cross={k:'line',p:[.4,.6,.7,.6]};
      const z={...sc,zones:[{id:'z1',p:[.5,.5,.9,.5,.9,.9,.5,.9],fpp:.05,label:'1/4'}]},poly={...sc,zones:[{id:'z2',p:[.5,.5,.9,.5,.5,.9],fpp:.05,label:'x'}]};
      return {plain:[tkShapeQty(line,sheet,sc),tkShapeQty(inZ,sheet,sc)],zoned:[tkShapeQty(line,sheet,z),tkShapeQty(inZ,sheet,z),tkShapeQty(area,sheet,z)],
        cross:[tkZoneCross(z,cross),tkZoneCross(z,inZ),tkZoneCross(sc,cross)],tri:[tkShapeQty({k:'line',p:[.55,.55,.6,.55]},sheet,poly),tkShapeQty({k:'line',p:[.8,.8,.85,.8]},sheet,poly)],
        prog:tpPieceQty(inZ,0,sheet,z),txt:tkScaleRead(tkZoneTextOf([{s:'ENLARGED PLAN',x:60,y:60},{s:'SCALE: 1/4" = 1\\'-0"',x:60,y:70},{s:'1/8" = 1\\'-0"',x:10,y:95}],100,100,[.5,.5,.9,.5,.9,.9,.5,.9])).best}})()`);
    assert.deepStrictEqual(pure.plain.map(v => Math.round(v * 100) / 100), [10, 10], 'no zones: sheet scale');
    assert.deepStrictEqual(pure.zoned.map(v => Math.round(v * 100) / 100), [10, 5, 25], 'inside the zone: zone scale (line and area); outside: sheet scale');
    assert.deepStrictEqual(pure.cross, [true, false, false], 'crossing a zone edge is flagged');
    assert.deepStrictEqual(pure.tri.map(v => Math.round(v * 100) / 100), [2.5, 5], 'an outline (not a box) zone: inside vs outside the triangle');
    assert.strictEqual(Math.round(pure.prog * 100) / 100, 5, 'job progress pieces use the zone scale too');
    assert.strictEqual(pure.txt && pure.txt.label, '1/4" = 1\'-0"', 'SCALE text inside the zone is read, text outside is not');
    ok('zone math: inside / outside / outline / crossing / progress / text inside the zone');

    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    await pg.eval(`if(TKE.on)tkEstSet(false);tkDo({t:'scale',sheet:TKV.id,v:{fpp:0.02,label:'1/8" = 1\\'-0"',how:'preset'}});
      tkDo({t:'item',v:{id:'w1',code:'W1',unit:'LF',sec:'WALLS',color:'#1e88e5'}});
      tkDo({t:'shape',v:{id:'in1',item:'w1',sheet:TKV.id,k:'line',p:[.6,.6,.7,.6]}});tkDo({t:'shape',v:{id:'out1',item:'w1',sheet:TKV.id,k:'line',p:[.1,.1,.2,.1]}});tkvPaint();` + CLEAN); await pg.sleep(200);
    const q = id => pg.eval(`Math.round(tkShapeQty(TK.data.shapes.find(s=>s.id==='${id}'),TKV.sh,tkScaleOf(TKV.id))*1000)/1000`);
    const q0 = [await q('in1'), await q('out1')];
    assert.strictEqual(q0[0], q0[1], 'same length, same scale before any zone');
    await pg.eval("tkScaleBox()"); await pg.sleep(150);
    assert.ok(await pg.eval("!!document.querySelector('#tkScBar [data-zadd]')"), 'Set scale bar has Add scale zone');
    await pg.eval("document.querySelector('#tkScBar [data-zadd]').click()"); await pg.sleep(150);
    assert.strictEqual(await pg.eval("TKV.mode+'/'+TKV.scb.k"), 'scale/zpick', 'picking zone corners');
    const X = (fx, fy) => pg.eval(`(()=>{const r=TKV.stage.getBoundingClientRect();return [r.left+TKV.t.x+${fx}*TKV.W*TKV.t.s,r.top+TKV.t.y+${fy}*TKV.H*TKV.t.s]})()`);
    await pg.eval("tkvFit()"); await pg.sleep(200);
    const a = await X(.5, .5), b = await X(.9, .9);
    await pg.click(a[0], a[1]); await pg.sleep(120); await pg.click(b[0], b[1]); await pg.sleep(250);
    assert.strictEqual(await pg.eval("TKV.scb&&TKV.scb.k"), 'zset', 'two corners -> zone scale bar');
    assert.ok(await pg.eval("!!document.querySelector('#tkLive [data-zones] polygon')"), 'the new zone shows on the plan');
    await pg.eval(`(()=>{const s=document.querySelector('#tkScBar [data-zsc]');const i=[...s.options].findIndex(o=>o.text==='1/4" = 1\\'-0"');s.value=s.options[i].value;document.querySelector('#tkScBar [data-zok]').click()})()`); await pg.sleep(250);
    const z = await pg.eval("tkScaleOf(TKV.id).zones");
    assert.strictEqual(z.length, 1, 'one zone saved'); assert.strictEqual(z[0].label, '1/4" = 1\'-0"');
    assert.deepStrictEqual(z[0].p.map(v => Math.round(v * 20) / 20), [.5, .5, .9, .5, .9, .9, .5, .9], 'box corners');
    const q1 = [await q('in1'), await q('out1')];
    const zf = await pg.eval("(()=>{const sh=TKV.sh,W=TKV.W,H=TKV.H,pp=sh.pw&&sh.ph?[sh.pw,sh.ph]:tkGuessPaper(W,H);return tkPresetFpp(4,(W>=H)===(pp[0]>=pp[1])?pp[0]:pp[1],W)})()");
    assert.ok(Math.abs(z[0].fpp / zf - 1) < .01, 'zone fpp = 1/4" on this paper: ' + z[0].fpp + ' vs ' + zf);
    assert.ok(Math.abs(q1[0] - q0[0] * zf / 0.02) < .01, 'the mark inside the zone uses the zone scale: ' + q1 + ' vs ' + q0);
    assert.strictEqual(q1[1], q0[1], 'the mark outside is unchanged');
    ok('Add scale zone: 2 corners, pick its scale, marks inside use it, outside unchanged');

    assert.ok(/zone 1\/4/.test(await pg.eval("tkvQtyText(TK.data.shapes.find(s=>s.id==='in1'))")), 'selected mark says which zone');
    await pg.eval("tkDo({t:'shape',v:{id:'x1',item:'w1',sheet:TKV.id,k:'line',p:[.4,.6,.7,.6]}})");
    assert.ok(/crosses a scale zone edge/.test(await pg.eval("tkvQtyText(TK.data.shapes.find(s=>s.id==='x1'))")), 'a mark crossing the edge is flagged');
    ok('marks say their zone; a mark across the zone edge is flagged');

    await pg.eval("tkScSet({fpp:0.025,label:'measured',how:'cal'},false)"); await pg.sleep(100);
    assert.strictEqual(await pg.eval("(tkScaleOf(TKV.id).zones||[]).length"), 1, 'changing the sheet scale keeps the zone');
    assert.strictEqual(await q('in1'), q1[0], 'and the zone scale');
    await pg.eval("tkHistStep(false)"); await pg.sleep(100);
    await pg.eval("tkHistStep(false)"); await pg.sleep(100);
    await pg.eval("tkHistStep(false)"); await pg.sleep(100);
    assert.strictEqual(await pg.eval("(tkScaleOf(TKV.id).zones||[]).length"), 0, 'undo takes the zone back off');
    assert.strictEqual(await q('in1'), q0[0], 'and the mark is back to the sheet scale');
    ok('sheet scale change keeps zones; undo removes the zone');

    await pg.eval("tkHistStep(true)"); await pg.sleep(100);
    await pg.eval("tkScaleBox()"); await pg.sleep(100);
    await pg.eval("document.querySelector('#tkScBar [data-zed]').click()"); await pg.sleep(150);
    await pg.eval("document.querySelector('#tkScBar [data-zdel]').click()"); await pg.sleep(150);
    assert.strictEqual(await pg.eval("(tkScaleOf(TKV.id).zones||[]).length"), 0, 'Delete zone');
    await pg.eval("TKV.ortho=false;document.querySelectorAll('.toast').forEach(e=>e.remove());tkZoneStart(true)"); await pg.sleep(100);
    for (const [fx, fy] of [[.5, .5], [.9, .5], [.9, .9], [.6, .9], [.5, .5]]) { const c = await X(fx, fy); await pg.click(c[0], c[1]); await pg.sleep(600); }
    assert.strictEqual(await pg.eval("TKV.scb&&TKV.scb.k+':'+TKV.scb.zone.p.length+(TKV.scb.zone.poly?'':' not outline')"), 'zset:8', 'an outline zone closes on its first point');
    await pg.eval("tkScClose()");
    ok('change / delete a zone from the scale bar; outline zone');
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

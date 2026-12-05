// Tests takeoff batch 3 (Ken, Dec 5): default sheet order G / A / S / rest, By sheet + Sort A–Z sorts sheets by number (A107 < A207 < A401), press and hold a sheet and drag it
// to reorder (saved, undo, page order follows), and Markup PDF area labels sit inside their own area.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222';
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const vm = require('vm');
{ // unit: label spot inside its own area; sheet order op + undo
  const grab = name => { const i = html.indexOf('function ' + name + '('); let d = 0, j = html.indexOf('{', i); for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}' && !--d) break; } return html.slice(i, j + 1); };
  const ctx = {}; vm.createContext(ctx); vm.runInContext(grab('tkInsidePt') + ';' + grab('tkShDisc') + ';' + grab('tkShOrdered'), ctx);
  const ins = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const U = [0, 0, .3, 0, .3, .8, .7, .8, .7, 0, 1, 0, 1, 1, 0, 1]; // a U shape: its corner average (.5,.45) is in the notch, outside the area
  const P = []; for (let i = 0; i < U.length; i += 2) P.push([U[i] * 1000, U[i + 1] * 1000]);
  assert.ok(!ins(P, 500, 450), 'the corner average of the U is outside it');
  const q = ctx.tkInsidePt(U, 1000, 1000); assert.ok(ins(P, q[0], q[1]), 'the label spot is inside the U: ' + q);
  const sq = ctx.tkInsidePt([.2, .2, .6, .2, .6, .6, .2, .6], 1000, 1000); assert.ok(Math.abs(sq[0] - 400) < 15 && Math.abs(sq[1] - 400) < 15, 'a square keeps its label in the middle: ' + sq);
  const L = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  assert.deepStrictEqual(ctx.tkShOrdered(L, ['c', 'a']).map(s => s.id), ['c', 'a', 'b', 'd'], 'ordered sheets first, the rest after');
  assert.deepStrictEqual(ctx.tkShOrdered(L, null).map(s => s.id), ['a', 'b', 'c', 'd'], 'no order saved and no sheet numbers = as they came');
  const N = ['M101 - HVAC', 'A2.01 - X', 'S-201 - Y', 'E101 - Z', 'G001 - COVER', 'A1.01 - W', 'AD101 - DEMO', 'P101 - Q', 'G-002 - CODE'].map((name, i) => ({ id: 'n' + i, name }));
  assert.deepStrictEqual(ctx.tkShOrdered(N, null).map(s => s.name.split(' - ')[0]).join(','), 'G001,G-002,A1.01,A2.01,AD101,S-201,E101,M101,P101', 'default: G, then A, then S, then the rest by letter, numbers in order');
  ok('Markup PDF area labels sit inside their own area (U / L shapes too); saved sheet order with new sheets after');
}
(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); return; }
  const pg = await openApp(B, { width: 1440, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    await pg.eval(`if(TKE.on)tkEstSet(false);tkvwSet({by:'item'});tkDo({t:'scale',sheet:TKV.id,v:{fpp:0.02,label:'x'}});
      tkDo({t:'item',v:{id:'a1',code:'A1',unit:'SF',sec:'CEILINGS',color:'#1e88e5'}});tkDo({t:'item',v:{id:'a2',code:'A2',unit:'SF',sec:'CEILINGS',color:'#e53935'}});tkDo({t:'item',v:{id:'a3',code:'A3',unit:'SF',sec:'CEILINGS',color:'#43a047'}});
      
      tkvSide();tkvPaint();` + CLEAN); await pg.sleep(300);
    // more sheets on this job, uploaded out of order
    await pg.eval(`(()=>{const s0=S.sheets.find(s=>s.is_current!==false);['A401 - ROOF PLAN','A207 - ELEVATIONS','A107 - ENLARGED PLAN','A-101 - SITE','S201 - FRAMING','E101 - POWER','G001 - COVER','M101 - HVAC'].forEach((n,i)=>S.sheets.push(Object.assign({},s0,{id:'xs'+i,name:n})));tkvwSet({by:'sheet'});tkvSide()})()`); await pg.sleep(250);
    const rowsNow = () => pg.eval("[...document.querySelectorAll('#tkSide .tksh .nm')].map(e=>e.textContent.split(' - ')[0]).join(',')");
    assert.strictEqual(await rowsNow(), 'G001,A1.01,A1.02,A-101,A107,A207,A401,S201,E101,M101', 'Entered (default): G, then A, then S, then the rest by letter, each by number');
    await pg.eval("const so=document.querySelector('#tkSide #tkSort');so.value='az';so.onchange()"); await pg.sleep(250);
    assert.strictEqual(await rowsNow(), 'A1.01,A1.02,A-101,A107,A207,A401,E101,G001,M101,S201', 'A–Z: by sheet number, numbers in order (A107 before A207 before A401)');
    ok('Sort A–Z in By sheet sorts sheets by number: A-101, A107, A207, A401');
    const C = n => pg.eval(`(()=>{const r=[...document.querySelectorAll('#tkSide .tksh')].find(e=>e.textContent.includes('${n}')).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
    let a = await C('A401'), b = await C('A1.01');
    await pg.drag(a[0], a[1], b[0], b[1] - 6, 10, 500); await pg.sleep(300);
    assert.strictEqual(await rowsNow(), 'A401,A1.01,A1.02,A-101,A107,A207,E101,G001,M101,S201', 'hold and drag A401 above A1.01 moves it there');
    assert.strictEqual(await pg.eval("tkpSort()"), 'entered', 'Sort goes back to Entered so your order shows');
    assert.strictEqual(await pg.eval("tkSheets().map(s=>s.name.split(' - ')[0]).join(',')"), 'A401,A1.01,A1.02,A-101,A107,A207,E101,G001,M101,S201', 'the page order (Page Up / Down) follows');
    a = await C('A107'); b = await C('A207');
    await pg.drag(a[0], a[1], b[0], b[1] + 6, 10); await pg.sleep(300);
    assert.strictEqual(await rowsNow(), 'A401,A1.01,A1.02,A-101,A107,A207,E101,G001,M101,S201', 'a quick drag without the hold moves nothing');
    await pg.eval('tkHistStep(false)'); await pg.sleep(250);
    assert.strictEqual(await rowsNow(), 'G001,A1.01,A1.02,A-101,A107,A207,A401,S201,E101,M101', 'Ctrl+Z puts the order back');
    await pg.eval('tkHistStep(true)'); await pg.sleep(250);
    assert.deepStrictEqual(await pg.eval("TK.data.shOrd.slice(0,2).join()===['xs0',S.sheets[0].id].join()"), true, 'redo: saved with the takeoff');
    assert.ok(await pg.eval("!!document.querySelector('#tkSide #tkShDef')"), 'a dragged order shows ↺ Default order');
    await pg.eval("document.querySelector('#tkSide #tkShDef').click()"); await pg.sleep(250);
    assert.strictEqual(await rowsNow(), 'G001,A1.01,A1.02,A-101,A107,A207,A401,S201,E101,M101', '↺ Default order puts G, A, S, rest back');
    assert.ok(await pg.eval("!document.querySelector('#tkSide #tkShDef')&&!TK.data.shOrd"), 'and the button goes away');
    await pg.eval('tkHistStep(false)'); await pg.sleep(250);
    assert.ok((await rowsNow()).startsWith('A401,'), 'Undo brings your dragged order back');
    await pg.eval("document.querySelector('#tkSide #tkShDef').click()"); await pg.sleep(250);
    ok('press and hold a sheet, drag it up / down: moves it, saved with the takeoff, page order follows, undo / redo, ↺ Default order');
    if (process.env.SHOT) await pg.shotV(process.env.SHOT);
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

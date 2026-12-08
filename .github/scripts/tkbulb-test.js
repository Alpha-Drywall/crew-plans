// Tests the takeoff light bulbs stay off (Ken, Dec 7: door items he turned off came back on by themselves).
// Cause: tkOpen rebuilt TKV with hide:{} on every sheet change / reopen, so the saved off list (acv.tkHide.<job>) was never read back.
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
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    await pg.eval(`if(TKE.on)tkEstSet(false);tkvwSet({by:'item'});
      tkDo({t:'item',v:{id:'d1',code:'D1',unit:'EA',sec:'HMDFS',color:'#1e88e5'}});tkDo({t:'item',v:{id:'d2',code:'D2',unit:'EA',sec:'HMDFS',color:'#e53935'}});tkDo({t:'item',v:{id:'w1',code:'W1',unit:'LF',sec:'INTERIOR',color:'#43a047'}});
      tkDo({t:'shape',v:{id:'c1',item:'d1',sheet:TKV.id,k:'count',p:[.3,.3]}});tkDo({t:'shape',v:{id:'c2',item:'d2',sheet:TKV.id,k:'count',p:[.4,.4]}});tkvSide();tkvPaint();` + CLEAN); await pg.sleep(200);
    const eyeOff = id => pg.eval(`(()=>{const b=document.querySelector('#tkSide .tkeye[data-eye="${id}"]');return !!b&&b.classList.contains('off')})()`);
    await pg.eval(`document.querySelector('#tkSide .tkeye[data-eye="d1"]').click()`); await pg.sleep(150);
    await pg.eval(`document.querySelector('#tkSide .tkeye[data-eye="d2"]').click()`); await pg.sleep(150);
    assert.ok(await eyeOff('d1') && await eyeOff('d2'), 'both door bulbs are off after the clicks');
    assert.ok(!/#1e88e5/i.test(await pg.eval("document.querySelector('#tkShapes').innerHTML")), 'D1 is not drawn');

    const sid = await pg.eval('TKV.id'), other = await pg.eval('(tkSheets().find(s=>s.id!==TKV.id)||{}).id||null');
    await pg.eval(`tkOpen(${JSON.stringify(other || sid)},true)`); await pg.wait('TKV&&TKV.W>0', 10000); await pg.sleep(300);
    assert.deepStrictEqual(await pg.eval("[!!TKV.hide.d1,!!TKV.hide.d2,!!TKV.hide.w1]"), [true, true, false], 'still off after turning to ' + (other ? 'another sheet' : 'the sheet again'));
    await pg.eval(`tkOpen(${JSON.stringify(sid)},true)`); await pg.wait('TKV&&TKV.W>0', 10000); await pg.sleep(300); await pg.eval('tkvSide();' + CLEAN);
    assert.ok(await eyeOff('d1') && await eyeOff('d2'), 'list bulbs still off back on the first sheet');
    assert.ok(!/#1e88e5|#e53935/i.test(await pg.eval("document.querySelector('#tkShapes').innerHTML")), 'door marks still not drawn');
    ok('bulbs turned off stay off when changing sheets');

    // closing the takeoff (TKV gone) and opening it again, like a reload: read back from this device
    await pg.eval("TKV=null"); await pg.eval(`tkOpen(${JSON.stringify(sid)},true)`); await pg.wait('TKV&&TKV.W>0', 10000); await pg.sleep(300);
    assert.deepStrictEqual(await pg.eval("[!!TKV.hide.d1,!!TKV.hide.d2,!!TKV.hide.w1]"), [true, true, false], 'read back from the saved list on reopen');
    ok('bulbs turned off stay off after closing and reopening the takeoff');

    // another job's off list does not carry over
    await pg.eval("TKV.hj='some-other-job'"); await pg.eval(`tkOpen(${JSON.stringify(sid)},true)`); await pg.wait('TKV&&TKV.W>0', 10000); await pg.sleep(200);
    assert.deepStrictEqual(await pg.eval("[!!TKV.hide.d1,TKV.hj===TK.job]"), [true, true], 'a job change reloads this job\'s own list');
    await pg.eval(`document.querySelector('#tkSide .tkeye[data-eye="d1"]').click()`); await pg.sleep(150);
    await pg.eval("TKV=null"); await pg.eval(`tkOpen(${JSON.stringify(sid)},true)`); await pg.wait('TKV&&TKV.W>0', 10000); await pg.sleep(200);
    assert.deepStrictEqual(await pg.eval("[!!TKV.hide.d1,!!TKV.hide.d2]"), [false, true], 'turning one back on is remembered too');
    ok('each job keeps its own list; turning a bulb back on is remembered');
  } finally { await pg.close(); await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

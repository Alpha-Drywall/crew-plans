// Online now on the Estimating page (office only): Supabase Realtime Presence on the private channel 'office-online'.
// Checks: office joins and sends name / where / away; the panel lists other office people (not you) with where they are;
// idle 5 min or hidden = Away; field users never join or see it; a refused channel (SQL not run) keeps it hidden.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
(async () => {
  await t('source: private channel, office SQL in docs', () => {
    assert.ok(html.includes("sb.channel('office-online',{config:{private:true,presence:{key:S.me.id}}})"));
    const sql = fs.readFileSync('docs/office-online.sql', 'utf8');
    assert.ok(/realtime\.topic\(\) = 'office-online'/.test(sql) && /expenses_is_office\(\)/.test(sql));
  });
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); console.log(n + ' tests passed'); return; }
  // a presence channel the test drives: window.__PR.state = who else is online, __PR.sync() fires the sync event, __PR.tracked = what this app sent
  const FAKE = "window.__PR={tracked:[],names:[],subs:0,mode:window.__prMode||'ok'};const __pc=(name,opt)=>{__PR.names.push(name);__PR.opt=opt;let syncs=[];const c={on(t,f,cb){if(t==='presence')syncs.push(cb);return c},subscribe(cb){__PR.subs++;setTimeout(()=>cb&&cb(__PR.mode==='ok'?'SUBSCRIBED':'CHANNEL_ERROR'),0);return c},track(p){__PR.tracked.push(p);return Promise.resolve('ok')},presenceState(){return __PR.state||{}}};__PR.sync=()=>syncs.forEach(f=>f());return c};";
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8').replace('channel(){return chan}', 'channel(n,o){return n===\'office-online\'?__pc(n,o):chan}');
  assert.ok(MOCK.includes('__pc(n,o)'), 'mock patched');
  const SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const others = "{'u-josh':[{n:'Josh',w:'Takeoff: Dalling',a:0,t:2},{n:'Josh',w:'Jobs',a:1,t:1}],'u-rob':[{n:'Rob',w:'Estimating',a:1,t:1}]}";
  const open = async (w, init) => { const pg = await openApp(B, { width: w, height: 900, app: html, mock: FAKE + MOCK, init: BASE_INIT + (init || '') + SEED });
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
    await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())"); return pg; };
  try {
    await t('office: joins, sends name and where, lists the others (busy first), Away after idle', async () => {
      for (const w of [390, 1280, 1920]) {
        const pg = await open(w);
        try {
          await pg.eval("homeGo('bids')");
          await pg.wait("__PR.tracked.length>0", 5000);
          const last = await pg.eval("__PR.tracked[__PR.tracked.length-1]");
          assert.strictEqual(last.n, 'Ken'); assert.strictEqual(last.w, 'Estimating'); assert.strictEqual(last.a, 0);
          assert.strictEqual(await pg.eval("__PR.opt.config.private===true&&__PR.opt.config.presence.key===S.me.id"), true);
          await pg.eval("__PR.state=Object.assign(" + others + ",{[S.me.id]:[{n:'Ken',w:'Estimating',a:0,t:3}]});__PR.sync()");
          const rows = await pg.eval("[...document.querySelectorAll('#app .onl .onlr')].map(r=>r.querySelector('.onln').textContent+'|'+r.querySelector('.onlw').textContent+'|'+r.classList.contains('aw'))");
          assert.deepStrictEqual(rows, ['Josh|Takeoff: Dalling|false', 'Rob|Away · Estimating|true'], 'at ' + w);
          const faces = await pg.eval("[...document.querySelectorAll('#app .hhead .onf .onfc')].map(b=>b.textContent+'|'+b.classList.contains('aw'))");
          assert.deepStrictEqual(faces, ['J|false', 'R|true'], 'faces in the top bar at ' + w);
          if (w >= 600) assert.ok(await pg.eval("(()=>{const f=document.querySelector('#app .hhead .onf').getBoundingClientRect(),a=document.querySelector('#acct').getBoundingClientRect();return f.right<=a.left+1&&f.left>=0})()"), 'faces sit left of the menu at ' + w);
          const box = await pg.eval("(()=>{const o=document.querySelector('#app .onl').getBoundingClientRect(),l=document.querySelector('#app main .bidc').getBoundingClientRect();return {side:o.left>=l.right,inView:o.right<=innerWidth,left:o.left,right:o.right,lr:l.right}})()");
          if (w >= 1660) assert.ok(box.side && box.inView, 'beside the list at ' + w + ': ' + JSON.stringify(box));
          else assert.ok(!box.side && box.right <= w, 'above the list at ' + w + ': ' + JSON.stringify(box));
          // idle 5 min -> away
          await pg.eval("ON.last=Date.now()-6*60*1000;onTick()");
          assert.strictEqual(await pg.eval("__PR.tracked[__PR.tracked.length-1].a"), 1);
          await pg.eval("document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))");
          assert.strictEqual(await pg.eval("__PR.tracked[__PR.tracked.length-1].a"), 0, 'a tap brings you back');
          // where follows the page
          await pg.eval("homeGo('jobs')");
          await pg.wait("__PR.tracked[__PR.tracked.length-1].w==='Jobs'", 3000);
          assert.strictEqual(await pg.eval("!!document.querySelector('#app .onl')"), false, 'panel only on Estimating');
          assert.strictEqual(await pg.eval("document.querySelectorAll('#app .hhead .onf .onfc').length"), 2, 'faces stay on Operations too');
          assert.strictEqual(await pg.eval("getComputedStyle(document.querySelector('#app .hhead .onf')).display==='none'"), w < 600, 'phones hide the faces (no room), computers show them at ' + w);
          if (w === 1920 && process.env.SHOT) { await pg.eval("homeGo('bids')"); await new Promise(r => setTimeout(r, 300)); await pg.eval("__PR.sync()"); await pg.shot(process.env.SHOT); }
          if (w === 390 && process.env.SHOT2) { await pg.eval("homeGo('bids')"); await new Promise(r => setTimeout(r, 300)); await pg.eval("__PR.sync()"); await pg.shot(process.env.SHOT2); }
          assert.deepStrictEqual(pg.errors, [], 'no page errors');
        } finally { await pg.close(); }
      }
    });
    await t('nobody else online says so', async () => {
      const pg = await open(1280);
      try { await pg.eval("homeGo('bids')"); await pg.wait("__PR.tracked.length>0", 5000); await pg.eval("__PR.state={[S.me.id]:[{n:'Ken',w:'Estimating',a:0,t:1}]};__PR.sync()");
        assert.strictEqual(await pg.eval("document.querySelector('#app .onl .onl0').textContent"), 'Only you right now'); } finally { await pg.close(); }
    });
    await t('refused channel (SQL not run): panel hidden, no retry loop', async () => {
      const pg = await open(1280, "window.__prMode='err';");
      try { await pg.eval("homeGo('bids')"); await new Promise(r => setTimeout(r, 400)); await pg.eval("render()"); await new Promise(r => setTimeout(r, 200));
        assert.strictEqual(await pg.eval("__PR.subs"), 1, 'tried once');
        assert.strictEqual(await pg.eval("document.querySelector('#app .onl').hidden"), true);
        assert.deepStrictEqual(pg.errors, []); } finally { await pg.close(); }
    });
    await t('office viewing as field: leaves the channel, sees nothing', async () => {
      const pg = await open(1280);
      try { await pg.eval("homeGo('bids')"); await pg.wait("__PR.tracked.length>0", 5000);
        await pg.eval("S.viewAs='field';S.isAdmin=false;render()");
        assert.strictEqual(await pg.eval("ON.ch===null&&!document.querySelector('#app .onl')&&!document.querySelector('#app .onfc')"), true); } finally { await pg.close(); }
    });
  } finally { await B.close(); }
  console.log(n + ' online now tests passed');
})().catch(e => { console.error(e); process.exit(1); });

// Tests for ‹ Back on the office item pages: one ‹ Back in the page row (left, the same look as ‹ Jobs on a job page), saying where it goes,
// back to exactly where you were: Jobs Board / App list with the same view, filter and scroll; the Bid list with the same My / All and filter;
// a bid opened from its panel says ‹ Bid and opens the panel again; Time cards: a foreman's card → ‹ My time card, a job's Daily report → ‹ Daily report.
// The phone / browser Back button does the same as ‹ Back on a job page (one history entry, no #hash, so #sheet / #takeoff keep working on top).
// Nothing new when there is nowhere to go back to. At 820 px and on a phone the ‹ Back does not overlap the title or the row's buttons.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

(async () => {
  /* ---- source ---- */
  await t('source: the record, the restore, the history entry and the labels (English and Spanish)', () => {
    assert.ok(html.includes("if(!(S.view==='job'&&S.job&&S.job.id===id))jobRetMark(id);"), 'openJob records where it was opened from');
    assert.ok(html.includes("if(typeof jobRetBack==='function')jobRetBack(home);"), 'closeJob restores the list');
    assert.ok(html.includes("$('#back').onclick=pr?jobBack:()=>closeJob();"), 'office page row ‹ Back = jobBack; foremen keep closeJob');
    assert.ok(/history\.pushState\(\{acvJob:id\},''\)/.test(html) && !/pushState\([^)]*#job/.test(html), 'history entry without a #hash');
    assert.ok(html.includes("vl('Bid','Licitación')") && html.includes("vl('My time card','Mi tarjeta de tiempo')") && html.includes("vl('Daily report','Reporte diario')"), 'labels in Spanish too');
  });

  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  const J0 = '11111111-1111-4111-8111-111111111111', BID = '22222222-2222-4222-8222-222222222222';
  const CLEAN = "document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
  async function withApp(w, fn, pre, h) {
    const pg = await openApp(B, { width: w, height: h || (w < 700 ? 700 : 600), app: html, mock: MOCK, init: BASE_INIT + (pre || '') + SEED });
    try { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); await fn(pg); assert.deepStrictEqual(pg.errors, [], 'no page errors'); }
    finally { await pg.close(); }
  }
  const click = async (pg, sel) => { const r = await pg.eval("(()=>{const e=document.querySelector(" + JSON.stringify(sel) + ");if(!e)return null;e.scrollIntoView({block:'nearest'});const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()"); assert.ok(r, 'nothing to click: ' + sel); await pg.click(r[0], r[1]); };
  const backTxt = "(document.querySelector('.pgrow .prback')||{}).textContent";
  /* the page row: ‹ Back left-most, not overlapping the title or anything else in the row, the row inside the screen */
  const ROWFIT = `(()=>{const p=[...document.querySelectorAll('.pgrow')].find(e=>e.getClientRects().length);if(!p)return 'no row';const b=p.querySelector('.prback');if(!b)return 'no back';
    const R=e=>e.getBoundingClientRect(),rb=R(b),items=[...p.querySelectorAll('.prl>*,.prr>*')].filter(e=>e!==b&&e.getClientRects().length&&R(e).width);
    if(rb.left<0||rb.right>innerWidth)return 'back off screen';if(items.some(e=>R(e).left<rb.left-1&&Math.abs(R(e).top-rb.top)<rb.height))return 'not left-most';
    const hit=items.find(e=>{const r=R(e);return r.left<rb.right-1&&r.right>rb.left+1&&r.top<rb.bottom-1&&r.bottom>rb.top+1});return hit?'overlaps '+(hit.className||hit.tagName):'ok'})()`;
  const BIG = 'window.__wantBig=1;';
  /* a bid opens on its Takeoff: go to its Plans tab the way a person does (☰ Takeoff menu › Plans), where the page row is */
  const toPlans = async pg => {
    await pg.sleep(300); if (await pg.eval("S.tab==='takeoff'")) { await pg.wait("!!TKV&&TKV.W>0"); await pg.eval("tkMenu()"); await pg.wait("!!document.querySelector('#tkPlans')"); await pg.eval("document.querySelector('#tkPlans').click()"); }
    await pg.wait("S.tab==='plans'&&!TKV&&!document.querySelector('#tkv')&&!!document.querySelector('.pgrow #back')"); await pg.eval(CLEAN);
  };
  try {
    await t('Jobs Board → a job → ‹ Jobs: Board view, filter and scroll kept; the browser Back button does the same', async () => {
      for (const w of [1440, 820]) await withApp(w, async pg => {
        await pg.eval("lsSet('acv.jobsView','board');lsSet('crewplans.jobView','all');S.jobsF='active';homeGo('jobs')"); await pg.wait("!!document.querySelector('.jboard .jbopen')&&document.documentElement.scrollHeight>innerHeight+300");
        const y0 = await pg.eval("(()=>{const y=Math.min(400,document.documentElement.scrollHeight-innerHeight-10);window.scrollTo(0,y);return scrollY})()"); assert.ok(y0 > 100, 'scrolled down: ' + y0);
        const sel = await pg.eval("(()=>{const l=[...document.querySelectorAll('.jboard .jbg .jbopen')];const e=l.find(b=>{const r=b.getBoundingClientRect();const hd=document.querySelector('.pgrow');const top=hd?hd.getBoundingClientRect().bottom:150;return r.top>top+20&&r.bottom<innerHeight-10&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===b});return e?'.jboard .jbg .jbopen[data-dj=\"'+e.dataset.dj+'\"]':null})()");
        assert.ok(sel, 'a job on screen');
        for (const how of ['button', 'browser']) {
          await pg.eval("window.scrollTo(0," + y0 + ")"); await pg.sleep(100);
          await click(pg, sel); await pg.wait("S.view==='job'&&!!document.querySelector('.pgrow #back')"); await pg.sleep(150); await pg.eval(CLEAN);
          assert.strictEqual(await pg.eval(backTxt), '‹ Jobs', 'the one ‹ Jobs (not a second button)');
          assert.strictEqual(await pg.eval("document.querySelectorAll('.prback').length"), 1);
          assert.strictEqual(await pg.eval(ROWFIT), 'ok', 'row fits at ' + w);
          assert.ok(await pg.eval("!!(history.state&&history.state.acvJob)&&location.hash===''"), 'one history entry, no #hash');
          if (how === 'button') await click(pg, '.pgrow #back'); else await pg.eval('history.back()');
          await pg.wait("S.view==='jobs'&&!S.job&&!!document.querySelector('.jboard')"); await pg.sleep(400);
          const s = await pg.eval("({y:scrollY,board:lsGet('acv.jobsView'),f:S.jobsF,st:history.state,hash:location.hash})");
          assert.ok(Math.abs(s.y - y0) <= 2, how + ' at ' + w + ': scroll kept ' + s.y + ' vs ' + y0);
          assert.deepStrictEqual([s.board, s.f, s.st, s.hash], ['board', 'active', null, ''], how + ': Board, Active, history entry gone');
        }
      }, BIG);
    });

    await t('Jobs App view (old Dashboard) with Needs attention → a job → ‹ Jobs: App view and the filter kept', async () => {
      await withApp(1440, async pg => {
        await pg.eval("lsSet('acv.jobsView','app');lsSet('crewplans.jobView','all');homeGo('jobs')"); await pg.wait("!!document.querySelector('tr.drow')");
        await click(pg, '.pgrow [data-jf=att]'); await pg.wait("S.jobsF==='att'&&!!document.querySelector('tr.drow')");
        await click(pg, 'tr.drow'); await pg.wait("S.view==='job'&&!!document.querySelector('.pgrow #back')");
        await click(pg, '.pgrow #back'); await pg.wait("S.view==='jobs'&&!!document.querySelector('tr.drow')");
        assert.deepStrictEqual(await pg.eval("[lsGet('acv.jobsView'),S.jobsF,!!document.querySelector('.pgrow [data-jf=att].on')]"), ['app', 'att', true]);
        await pg.eval("S.jobsF='active'");
      }, BIG);
    });

    await t('Bid list (All, Open filter) → a bid → ‹ Bids: All and the filter kept; from the bid panel → ‹ Bid opens the panel again', async () => {
      for (const w of [1440, 820, 390]) await withApp(w, async pg => {
        await pg.eval("lsSet('crewplans.bidView','all');lsSet('crewplans.bidPane','list');lsSet('crewplans.bidFilt','all');homeGo('bids')"); await pg.wait("!!document.querySelector('.bidc')");
        await click(pg, '[data-bfilt=open]'); await pg.wait("lsGet('crewplans.bidFilt')==='open'&&!!document.querySelector('.bidc [data-go]')");
        const id = await pg.eval("document.querySelector('.bidc [data-go]').dataset.go");
        await click(pg, '.bidc [data-go="' + id + '"]'); await pg.wait("S.view==='job'&&!!S.job");
        await toPlans(pg);
        assert.strictEqual(await pg.eval(backTxt), '‹ Bids'); assert.strictEqual(await pg.eval(ROWFIT), 'ok', 'row fits at ' + w);
        await click(pg, '.pgrow #back'); await pg.wait("S.view==='jobs'&&!!document.querySelector('.bidc')");
        assert.deepStrictEqual(await pg.eval("[lsGet('crewplans.homeSec'),lsGet('crewplans.bidView'),lsGet('crewplans.bidFilt'),!!document.querySelector('[data-bfilt=open].on'),!!document.querySelector('.mwrap .bp')]"), ['bids', 'all', 'open', true, false]);
        // the bid's panel → Open plans & takeoff → its Plans tab → ‹ Bid → the panel again
        await click(pg, '.bidc[data-bid="' + BID + '"]'); await pg.wait("!!document.querySelector('.mwrap .bp [data-open]')");
        await click(pg, '.mwrap .bp [data-open]'); await pg.wait("S.view==='job'&&S.job.id==='" + BID + "'");
        await toPlans(pg);
        assert.strictEqual(await pg.eval(backTxt), '‹ Bid'); assert.strictEqual(await pg.eval(ROWFIT), 'ok', 'row fits at ' + w);
        await click(pg, '.pgrow #back'); await pg.wait("S.view==='jobs'&&!!document.querySelector('.mwrap .bp')");
        assert.strictEqual(await pg.eval("lsGet('crewplans.homeSec')"), 'bids');
      });
    });

    await t('Time cards: a foreman\'s card → ‹ My time card (your card, back at the Crew time cards list); a job\'s Daily report → ‹ Daily report; none on your own card', async () => {
      for (const w of [1440, 820, 390]) await withApp(w, async pg => {
        await pg.eval("homeGo('tc')"); await pg.wait("S.view==='tc'&&!TC.loading&&!!TC.card&&!!document.querySelector('[data-tc]')"); await pg.eval(CLEAN);
        assert.ok(await pg.eval("!document.querySelector('.pgrow .prback')"), 'own card: nothing to go back to');
        const y0 = await pg.eval("(()=>{document.querySelector('[data-tc]').scrollIntoView({block:'center'});return scrollY})()");
        await click(pg, '[data-tc]'); await pg.wait("!!TC.card&&TC.card.owner!==S.me.id&&!!document.querySelector('.pgrow .prback')"); await pg.eval(CLEAN);
        assert.strictEqual(await pg.eval(backTxt), '‹ My time card'); assert.strictEqual(await pg.eval(ROWFIT), 'ok', 'row fits at ' + w);
        await click(pg, '.pgrow .prback'); await pg.wait("!TC.loading&&!!TC.card&&TC.card.owner===S.me.id&&!document.querySelector('.pgrow .prback')"); await pg.sleep(200);
        const y1 = await pg.eval('scrollY'); assert.ok(Math.abs(y1 - y0) <= 2, 'back at the list: ' + y1 + ' vs ' + y0);
        // from a job's Daily report (Open time card for a day)
        await pg.eval("homeGo('jobs');openJob('" + J0 + "')"); await pg.wait("S.view==='job'");
        await pg.eval("tcOpenDay(today())"); await pg.wait("S.view==='tc'&&!TC.loading&&!!document.querySelector('.pgrow .prback')"); await pg.eval(CLEAN);
        assert.strictEqual(await pg.eval(backTxt), '‹ Daily report'); assert.strictEqual(await pg.eval(ROWFIT), 'ok', 'row fits at ' + w);
        assert.ok(await pg.eval("(()=>{const b=document.querySelector('#tcBack');return !b||getComputedStyle(b).visibility==='hidden'})()"), 'not two backs');
        await click(pg, '.pgrow .prback'); await pg.wait("S.view==='job'&&S.job.id==='" + J0 + "'&&S.tab==='log'");
      }, '', 700);
    });

    await t('opened directly (a link / the last job at start): ‹ Jobs as before, nothing to restore; foremen get no history entry', async () => {
      await withApp(1440, async pg => {
        await pg.wait("S.view==='job'&&!!S.job"); assert.ok(await pg.eval("S.ret==null"), 'no origin recorded');
        await click(pg, '.pgrow #back'); await pg.wait("S.view==='jobs'&&!S.job");
      }, "localStorage.setItem('crewplans.lastJob','" + J0 + "');");
      const fm = MOCK.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]').replace('is_anonymous:false}', 'is_anonymous:false,user_metadata:{pw_set:true}}');
      const pg = await openApp(B, { width: 390, height: 844, app: html, mock: fm, init: "window.__seedMembers=[{job_id:'" + J0 + "',user_id:'u-office',role:'editor',name:'Ken'}];localStorage.removeItem('crewplans.lastJob');" + BASE_INIT + SEED });
      try {
        await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
        await pg.eval("openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&!!document.querySelector('#tabBody')");
        assert.ok(await pg.eval("!history.state&&!document.querySelector('.pgrow')"), 'foreman: no entry, no page row');
        assert.deepStrictEqual(pg.errors, []);
      } finally { await pg.close(); }
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

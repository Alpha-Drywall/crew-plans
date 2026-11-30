// Tests for the Home button: every job screen has it, and goHome finishes the drawing, flushes takeoff ops, then leaves the job for the office homepage.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

function world(over) {
  const log = [];
  const ctx = Object.assign({
    log, S: { view: 'job', tab: 'takeoff', job: { id: 'j' }, role: 'admin', fromDash: true, chan: {} }, V: null, TK: null, TKV: null,
    sb: { removeChannel: () => log.push('removeChannel') }, homeTabs: () => true, dashOk: () => true, toast: m => log.push('toast:' + m),
    lsGet: () => 'tc', lsSet: (k, v) => log.push('ls:' + k + '=' + v), render: () => log.push('render'), closeSheet: () => log.push('closeSheet'),
    window: { scrollTo() {} }, setTimeout, clearTimeout, Promise,
    tkvFinish: async () => { log.push('finish'); ctx.TKV.draft = []; },
    tkClose: x => { log.push('tkClose:' + x); ctx.TKV = null; },
    tkFlush: async T => { log.push('flush'); T.ops.splice(0); },
  }, over);
  vm.runInNewContext(['homeLand', 'closeJob', 'goHome', 'tkLeave'].map(grab).join('\n') + '\n;globalThis.__f={goHome,closeJob,homeLand}', Object.assign(ctx, { globalThis: ctx }));
  ctx.f = ctx.__f; return ctx;
}

(async () => {
  await t('every job screen has a Home button wired to goHome', () => {
    assert(/id="jhome"[^>]*>/.test(html) && html.includes("$('#jhome').onclick=goHome"), 'job header');
    assert(html.includes('id="tkHomeB"') && html.includes("$('#tkHomeB').onclick=goHome"), 'Takeoff viewer bar');
    assert(html.includes('id="tkHome"') && /\$\('#tkHome',m\)\.onclick=\(\)=>\{tkMenuClose\(\);goHome\(\)\}/.test(html), 'Takeoff menu');
    assert(html.includes('id="vHome"') && html.includes('goHome()}'), 'plans viewer');
  });
  await t('homeLand: only Jobs and Bids are homepages', () => {
    const c = world();
    assert(c.f.homeLand('jobs') && c.f.homeLand('bids'));
    ['tc', 'look', 'dash', null, ''].forEach(s => assert(!c.f.homeLand(s), String(s)));
  });
  await t('goHome from the Takeoff viewer: finishes the drawing, flushes pending ops, then leaves to the jobs page (not the dashboard)', async () => {
    const T = { ops: [1, 2], saving: false, fail: 0, t: 0 };
    const c = world({ TK: T, TKV: { mode: 'draw', draft: [{}, {}] } });
    await c.f.goHome();
    assert.deepStrictEqual(c.log.filter(x => !/^ls:/.test(x)), ['finish', 'tkClose:true', 'flush', 'removeChannel', 'render']);
    assert.strictEqual(T.ops.length, 0);
    assert.strictEqual(c.S.view, 'jobs'); assert.strictEqual(c.S.job, null); assert.strictEqual(c.S.fromDash, false);
    assert(c.log.includes('ls:crewplans.homeSec=jobs'), 'a stale Time cards/Dashboard section falls back to Jobs');
  });
  await t('goHome waits for a save already in flight and gives up (with a note) when the network is down', async () => {
    const T = { ops: [1], saving: true, fail: 0, t: 0 };
    const c = world({ TK: T, TKV: null });
    setTimeout(() => { T.saving = false; T.ops.splice(0) }, 200);
    await c.f.goHome(); assert.strictEqual(c.S.view, 'jobs');
    const T2 = { ops: [1], saving: false, fail: 0, t: 0 };
    const c2 = world({ TK: T2, tkFlush: async T => { T.fail = 1 } });
    await c2.f.goHome(); assert(c2.log.some(x => x.startsWith('toast:Takeoff not saved yet')), 'warns'); assert.strictEqual(c2.S.view, 'jobs'); assert.strictEqual(T2.ops.length, 1, 'ops kept for the background retry');
  });
  await t('goHome from a plain job tab closes the plans viewer and does not double-run', async () => {
    const T = { ops: [1], saving: true, fail: 0, t: 0 }; setTimeout(() => { T.saving = false; T.ops.splice(0) }, 200);
    const c = world({ V: {}, TK: T, S: { view: 'job', tab: 'plans', job: { id: 'j' }, chan: null, fromDash: false } });
    const a = c.f.goHome(), b = c.f.goHome(); await Promise.all([a, b]);
    assert.strictEqual(c.log.filter(x => x === 'render').length, 1);
    assert(c.log.includes('closeSheet'));
  });
  await t('office home has Estimating / Operations divisions: Bids under Estimating, the rest under Operations, last one remembered', () => {
    assert(html.includes("const homeDivOf=s=>s==='bids'?'est':'ops'"), 'division map');
    assert(html.includes('class="hdiv"') && html.includes("data-div=") && html.includes("'Estimating'") && html.includes("'Operations'"), 'division bar');
    assert(/function homeDivGo\(d\)\{if\(d==='est'\)return homeGo\('bids'\)/.test(html), 'Estimating opens Bids');
    assert(html.includes("if(OPS_SECS.includes(s))lsSet('crewplans.opsSec',s)"), 'last Operations section remembered');
    assert(/data-sec="'\+s\[0\]/.test(html) && html.includes("homeDivOf(s[0])==='ops'"), 'section bar lists only Operations sections');
    assert(html.includes('homeLand=s=>s===\'bids\'||s===\'jobs\''), 'Home still lands on Bids or Jobs');
  });
  await t('Estimating has its own second row (Bid list / Summary) in the same bar as Operations, so nothing shifts', () => {
    assert(html.includes('aria-label="Estimating sections"') && /data-bpane="'\+p\[0\]/.test(html), 'estimating row in the home bar');
    assert(/:'<nav class="hsec" aria-label="Estimating sections">'/.test(html), 'row always rendered for Estimating (no flash)');
    assert(!/<div class="hseg" role="tablist"><button role="tab" data-bpane/.test(html), 'old in-page switch is gone');
    assert(html.includes("else{S.tkPick=false;lsSet('crewplans.bidPane',b.dataset.bpane)}"), 'row buttons remember the last pane');
    assert(html.includes('id="trkDl"'), 'tracker export button kept');
  });
  await t('Estimating third tab Takeoff: picker lists bids only, same My/All chips, three sections, opens the bid on Takeoff, remembers no pane', () => {
    assert(html.includes("['tk','Takeoff']"), 'Takeoff tab in the estimating row');
    assert(html.includes("if(S.tkPick)return h+tkPickHtml()"), 'picker replaces the pane');
    assert(/j\.stage==='bid'&&j\.bid_status!=='nobid'&&bidMatch\(j,q\)/.test(html), 'bids only, searchable');
    assert(html.includes("tkPickHtml(){") && html.includes("return bidScopeBar(true)+"), 'picker reuses the bid list chips (same bar, same remembered view)');
    assert(html.includes("(bv==='all'||(j.pm&&j.pm===S.myOfficeId))"), 'My bids filters by the signed-in estimator');
    assert(['To take off', 'Takeoff started', 'Submitted / past due'].every(x => html.includes("'" + x + "'")), 'three sections');
    assert(html.includes("if(x&&!y)return -1;if(!x&&y)return 1"), 'undated last');
    assert(html.includes("'Due today'") && html.includes("'Due tomorrow'") && html.includes("'Due in '+n+' days'"), 'relative due labels');
    assert(html.includes('data-tkcoll') && html.includes("!searching&&!S.tkPastOpen"), 'past due folded by default, open while searching');
    assert(html.includes('id="tkSort"') && ['Sort: Due date', 'Sort: Name', 'Sort: GC'].every(x => html.includes(x)), 'sort menu');
    assert(html.includes("S.tkPick=false;openJob(el.dataset.tkp)"), 'pick opens through openJob (lands on Takeoff)');
    assert(!/lsSet\('crewplans\.[A-Za-z]*',?'tk'/.test(html) && html.includes("if(b.dataset.bpane==='tk'){S.tkPick=true"), 'tk pane is not stored');
    assert(html.includes("function homeGo(s){S.tkPick=false;"), 'leaving clears it');
    assert(html.includes('data-bpane="tk"'), 'tip for the tab');
  });
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

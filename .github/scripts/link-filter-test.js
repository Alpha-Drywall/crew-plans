// Links on/off by kind: each saved link falls in one kind; hidden kinds are not drawn (Plans and takeoff); the choice is kept on this device.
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
const store = {};
const ctx = {
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v) } },
  curSheets: () => [{ id: 's1', name: 'A1.0 FLOOR PLAN' }, { id: 's2', name: 'A10.1 DOORS' }, { id: 's3', name: 'A7.1 ELEVATIONS' }, { id: 's4', name: 'A5.1 DETAILS' }],
  sheetNo: s => (/^\s*([A-Z]{1,3}[-.]?\d{1,3}(?:\.\d{1,3})?)/i.exec(s.name || '') || [])[1] || '',
  vl: (e) => e, esc: x => String(x), built: 0
};
ctx.globalThis = ctx;
const names = ['num', 'lnkKey', 'lnkTarget', 'lnkOwn', 'lnkLocalTarget', 'LNK_KINDS', 'lnkKindOf', 'lnkHidden', 'lnkSetHidden', 'lnkFilterHtml', 'lnkShown'];
vm.runInNewContext('var V=null,TKV=null;function lnkBuild(){globalThis.built++};function tkLnkBuild(){};' + names.map(grab).join('\n') + '\n;globalThis.f={lnkKindOf,lnkHidden,lnkSetHidden,lnkFilterHtml,lnkShown,LNK_KINDS};globalThis.setV=v=>{V=v}', ctx);
const f = ctx.f;
let n = 0; const ok = name => { n++; console.log('ok - ' + name) };

const refs = [
  { d: '5', s: 'A5.1', x: .1, y: .1, r: .005, a: 1 },                       // detail bubble
  { d: '2', s: 'A7.1', x: .2, y: .2, r: .005, a: 1, g: 0 },                 // elevation group
  { d: '4', s: 'A7.1', x: .25, y: .2, r: .005, a: 1, sh: 'r', el: 1 },      // boxed elevation marker
  { d: '1A', s: 'A5.1', x: .3, y: .3, r: .005, a: 1, sh: 'd' },             // wall tag diamond
  { d: 'B3', s: 'A5.1', x: .35, y: .3, r: .005, a: 1, wb: 1 },              // wall tag box
  { d: '106A', s: 'A10.1', x: .4, y: .4, r: .005, a: 1, dt: 1 },            // door
  { d: 'A', s: 'A10.1', x: .5, y: .5, r: .005, a: 1, wn: 1, sh: 'h' },      // window
  { d: '3', s: 'A1.0', x: .6, y: .6, r: .005, a: 1, sh: 'd', kn: 'PATCH' }, // keynote
  { d: '9', s: 'A5.1', x: .7, y: .7, r: .005, m: 1, sh: 'd' }               // hand link
];
assert.deepStrictEqual(refs.map(r => f.lnkKindOf(r)), ['det', 'elev', 'elev', 'wall', 'wall', 'door', 'win', 'kn', 'hand']);
ok('each link falls in one kind: details, elevations, wall tags, doors, windows, keynotes, hand links');

const show = () => f.lnkShown().map(r => r.d);
ctx.setV({ layer: 'plans', mode: 'pan', sh: { id: 's1', name: 'A1.0 FLOOR PLAN' }, W: 2592, H: 1728, lnk: { v: 1, refs, anc: [] } });
const all = show();
assert.ok(['5', '2', '4', '1A', 'B3', '106A', 'A', '9'].every(d => all.includes(d)), 'everything on by default');
f.lnkSetHidden(new Set(['door', 'win']));
assert.ok(ctx.built > 0, 'the sheet is redrawn');
assert.ok(!show().includes('106A') && !show().includes('A') && show().includes('5'), 'doors and windows off, the rest on');
assert.strictEqual(store['acv.lnkHide'], JSON.stringify(['door', 'win']), 'kept on this device');
assert.strictEqual(refs.length, 9, 'nothing deleted');
f.lnkSetHidden(new Set(f.LNK_KINDS.map(k => k[0])));
assert.deepStrictEqual(show(), [], 'All off');
f.lnkSetHidden(new Set());
assert.deepStrictEqual(show().sort(), all.sort(), 'All on brings every link back');
ok('turning kinds off hides their markers, remembered on this device; All off / All on; nothing is deleted');

f.lnkSetHidden(new Set(['wall']));
const h = f.lnkFilterHtml(refs);
assert.strictEqual((h.match(/data-lfk=/g) || []).length, 7);
assert.ok(/data-lfk="wall" >/.test(h) && /data-lfk="door" checked/.test(h), 'wall unchecked, door checked');
assert.ok(/All on/.test(h) && /All off/.test(h));
ok('the panel lists the 7 kinds with counts and All on / All off');

/* phone takeoff: More has Links on/off, which opens the checkboxes (Ken Dec 7: no way to reach them on the phone) */
const path = require('path');
const { launch, openApp, BASE_INIT } = require('./browser.js');
(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); console.log('1..' + n); return; }
  const F = path.join(__dirname, 'fixtures'), BID = '22222222-2222-4222-8222-222222222222';
  const pg = await openApp(B, { width: 390, height: 844, app: html, mock: fs.readFileSync(path.join(F, 'mock-supabase.js'), 'utf8'), init: BASE_INIT + fs.readFileSync(path.join(F, 'seed-office.js'), 'utf8') });
  const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
    await pg.eval("lsSet('crewplans.bidView','all');homeGo('bids')"); await pg.sleep(300);
    await pg.eval("document.querySelector('.hsec [data-bpane=tk]').click()"); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
    await pg.eval("document.querySelector('[data-tkp=\"" + BID + "\"]').click()"); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(300);
    await pg.eval("TKV.lnk={v:1,refs:[{d:'12',s:'A501',x:.3,y:.3,r:.008,a:1,m:1}],anc:[]};" + CLEAN);
    await pg.eval("document.querySelector('#tkMore').click()"); await pg.sleep(300);
    const r = await pg.eval("(()=>{const b=document.querySelector('#tkLkShow');const r=b&&b.getBoundingClientRect();return r&&r.width>0?[r.left+r.width/2,r.top+r.height/2]:null})()");
    assert.ok(r, 'Links on/off is in More on the phone');
    await pg.click(r[0], r[1]); await pg.sleep(400);
    assert.strictEqual(await pg.eval("document.querySelectorAll('.mwrap [data-lfk]').length"), 7, 'it opens the 7 checkboxes');
    assert.deepStrictEqual(pg.errors, []);
    ok('phone takeoff: More > Links on/off opens the checkboxes');
  } finally { await pg.close(); await B.close(); }
  console.log('1..' + n);
})().catch(e => { console.error(e); process.exit(1); });

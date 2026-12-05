// Tests the PlanSwift-match pieces of the takeoff viewer: clicking a sheet in the list turns to it (the arrow opens / closes its items),
// PlanSwift keys (F3 Snap, F8 Ortho, F7 Fit, Page Up / Down, 1-4 tools, R record), and PlanSwift-style green / red status lights on items.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const grab = re => { const m = html.match(re); assert.ok(m, 'missing ' + re); return m[0]; };

t('PlanSwift keys do what PlanSwift does', () => {
  const src = grab(/const TK_PS_KEYS=[^\n]*\n/) + grab(/function tkPsKey\(e\)\{[\s\S]*?\n  return true\}/);
  const log = [];
  const ctx = { TKV: { snap: true, ortho: false, draft: [] }, lsSet: () => {}, toast: m => log.push(m), tkvTools: () => {}, tkvHover: () => {},
    tkvFit: () => log.push('fit'), tkStep: d => log.push('step' + d), tkvTakeOffBtn: () => log.push('rec'), tkvSetLm: m => log.push('lm:' + m) };
  vm.createContext(ctx); vm.runInContext(src + ';this.k=tkPsKey', ctx);
  const key = (k, o) => { let pd = false; const r = ctx.k(Object.assign({ key: k, preventDefault: () => { pd = true } }, o)); return r && pd; };
  assert.ok(key('F3')); assert.strictEqual(ctx.TKV.snap, false); assert.ok(key('F3')); assert.strictEqual(ctx.TKV.snap, true);
  assert.ok(key('F8')); assert.strictEqual(ctx.TKV.ortho, true);
  key('F7'); key('PageUp'); key('PageDown'); key('1'); key('2'); key('3'); key('4'); key('r');
  assert.deepStrictEqual(log.filter(x => !/^(Snap|Ortho)/.test(x)), ['fit', 'step-1', 'step1', 'lm:area', 'lm:run', 'lm:seg', 'lm:count', 'rec']);
  assert.strictEqual(ctx.k({ key: 'x', preventDefault() {} }), false, 'other keys pass through');
  assert.strictEqual(ctx.k({ key: '1', repeat: true, preventDefault() {} }), false, 'held number key does not repeat');
  ctx.TKV.draft = [{}]; log.length = 0; key('PageDown'); assert.deepStrictEqual(log, [], 'no page turn mid-drawing');
});
t('the keys are skipped with Ctrl / Cmd / Alt, in the Estimate table and in text boxes', () => {
  assert.ok(/if\(!mod&&!e\.altKey&&!TKE\.on&&tkPsKey\(e\)\)return;/.test(html));
  const kf = grab(/function tkvKey\(e\)\{[\s\S]*?tkPsKey\(e\)\)return;/);
  assert.ok(kf.indexOf("INPUT|TEXTAREA|SELECT") < kf.indexOf('tkPsKey(e)'), 'text boxes return first');
});
t('clicking a sheet row turns to that sheet; the arrow (or the open sheet) opens / closes its items', () => {
  assert.ok(/if\(r\.dataset\.xs!==c\.sid&&!\(e&&e\.target&&e\.target\.closest&&e\.target\.closest\('\.tkchev'\)\)\)\{act\(\{t:'open',sid:r\.dataset\.xs\}\);return\}if\(r\.dataset\.um\)return;tkToggleColl\(tkpShKey\(c,r\.dataset\.xs\)\);redraw\(\)\}/.test(html));
});
t('PlanSwift-style status lights on items: grey idle, green loaded, red recording (no green row highlight); a lit bulb glows', () => {
  assert.ok(/\.tkrec i\{display:block;width:11px;height:11px;border-radius:50%;background:radial-gradient\(circle at 35% 30%,#fff 0,#dde1e5/.test(html), 'grey light');
  assert.ok(/\.tkit\.on \.tkrec i\{background:radial-gradient\(circle at 35% 30%,#e3ffe6 0,#3ccf5c/.test(html), 'green light');
  assert.ok(/\.tkit\.rec \.tkrec i\{background:radial-gradient\(circle at 35% 30%,#ffe3e3 0,#f04a43/.test(html), 'red light');
  assert.ok(/\.tkit\.on\{border-color:var\(--head\);background:#f6f7f9\}/.test(html) && /\.tksh\.cur\{background:#fdf3dc/.test(html), 'rows keep their old highlight');
  assert.ok(/\.tkeye:not\(\.off\):not\(\.ph\)\{filter:drop-shadow\(0 0 3px #ffd54a\)\}/.test(html));
});
t('item groups look like PlanSwift folders: open / shut folder icon, items indented on a tree line', () => {
  const src = grab(/const TK_FOLDER=[^\n]*\n/) + grab(/function tkGroupHd\(key,title,right,cls\)\{[^\n]*\n/);
  const ctx = { coll: {}, tkIsColl: k => !!ctx.coll[k], esc: x => String(x) }; vm.createContext(ctx); vm.runInContext(src + ';this.g=tkGroupHd', ctx);
  const open = ctx.g('v:INTERIOR', 'Interior', '2', 'tksec'); ctx.coll['v:INTERIOR'] = 1; const shut = ctx.g('v:INTERIOR', 'Interior', '2', 'tksec');
  assert.ok(/tkfold/.test(open) && /#ffd970/.test(open) && /▾/.test(open), 'open folder');
  assert.ok(/tkfold/.test(shut) && !/#ffd970/.test(shut) && /▸/.test(shut) && / shut/.test(shut), 'shut folder');
  assert.ok(!/tkfold/.test(ctx.g('x', 'X', '', 'logday')), 'other group headers unchanged');
  assert.ok(/\.tksec~\.tkit\{margin-left:14px;position:relative\}/.test(html) && /\.tksec~\.tkit::before\{content:'';position:absolute;left:-9px/.test(html));
});
console.log(n + ' tests passed');

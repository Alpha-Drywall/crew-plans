// Tests the takeoff view defaults: desktop vs phone, saved values win, takeoff text size follows the app Text size unless chosen.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const src = (fs.readFileSync('index.html', 'utf8').match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  return lines[i];
}
const names = ['num', 'clamp', 'viewGet', 'vpick', 'tkvwDesktop', 'tkvwEnv', 'tkvwDefaults', 'tkvwTextEff', 'tkvwGet'];
const code = names.map(grab).join('\n') + '\n;({' + names.join(',') + '})';
let mq = {}, store = {}, w = 1440;
const ctx = { matchMedia: q => ({ matches: !!mq[q] }), lsGet: k => (k in store ? store[k] : null) };
Object.defineProperty(ctx, 'innerWidth', { get: () => w });
const T = vm.runInNewContext(code, ctx);
const DESK = { '(pointer:fine)': true, '(hover:hover)': true }, PHONE = { '(pointer:coarse)': true, '(hover:none)': true };
const set = (m, width, st) => { mq = m; w = width; store = st || {}; };

set(DESK, 1440);
let d = T.tkvwDefaults();
assert.strictEqual(d.style, 'compact'); assert.strictEqual(d.width, 320); assert.strictEqual(d.big, 'off'); assert.strictEqual(d.text, 'auto');
let o = T.tkvwGet();
assert.deepStrictEqual([o.style, o.text, o.width, o.big, o.textOwn], ['compact', 'S', 320, 'off', false], 'first-run desktop look');
set(DESK, 1024); assert.strictEqual(T.tkvwGet().style, 'compact', '1024 counts as desktop');
set(DESK, 1023); o = T.tkvwGet(); assert.deepStrictEqual([o.style, o.text, o.width, o.big], ['detail', 'M', 290, 'auto'], 'narrow window keeps phone defaults');
set(PHONE, 1440); o = T.tkvwGet(); assert.strictEqual(o.style, 'detail', 'coarse pointer keeps phone defaults');
set({ '(pointer:fine)': true }, 1440); assert.strictEqual(T.tkvwGet().style, 'detail', 'no hover = not desktop');
set(PHONE, 390); o = T.tkvwGet(); assert.deepStrictEqual([o.style, o.text, o.width, o.big], ['detail', 'M', 290, 'auto']);

// saved values win, only missing keys get the device default
set(DESK, 1440, { 'acv.view.takeoff': JSON.stringify({ style: 'detail', width: 400, big: 'on', text: 'L' }) });
o = T.tkvwGet(); assert.deepStrictEqual([o.style, o.width, o.big, o.text, o.textOwn], ['detail', 400, 'on', 'L', true]);
set(DESK, 1440, { 'acv.view.takeoff': JSON.stringify({ side: 'left' }) });
o = T.tkvwGet(); assert.deepStrictEqual([o.side, o.style, o.width], ['left', 'compact', 320], 'unsaved keys still get desktop defaults');
set(PHONE, 390, { 'acv.view.takeoff': JSON.stringify({ style: 'compact', text: 'M' }) });
o = T.tkvwGet(); assert.deepStrictEqual([o.style, o.text, o.textOwn], ['compact', 'M', true]);
set(DESK, 1440, { 'acv.view.takeoff': 'not json' });
assert.strictEqual(T.tkvwGet().style, 'compact', 'bad saved value falls back to defaults');

// text size: own choice > app Text size > device default
set(DESK, 1440, { 'acv.view.app': JSON.stringify({ text: 'L' }) });
o = T.tkvwGet(); assert.deepStrictEqual([o.text, o.textOwn], ['L', false], 'follows the app Text size');
set(PHONE, 390, { 'acv.view.app': JSON.stringify({ text: 'S' }) });
assert.strictEqual(T.tkvwGet().text, 'S', 'phone follows the app too');
set(DESK, 1440, { 'acv.view.app': JSON.stringify({ text: 'S' }), 'acv.view.takeoff': JSON.stringify({ text: 'M' }) });
o = T.tkvwGet(); assert.deepStrictEqual([o.text, o.textOwn], ['M', true], 'the takeoff choice overrides the app size');
assert.strictEqual(T.tkvwTextEff('', '', true), 'S'); assert.strictEqual(T.tkvwTextEff('', '', false), 'M');
assert.strictEqual(T.tkvwTextEff('x', 'L', true), 'L');
console.log('ok - takeoff view defaults, saved values win, text size inheritance');

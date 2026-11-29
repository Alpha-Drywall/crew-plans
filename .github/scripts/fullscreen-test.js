// Tests the Full screen option: hidden and never auto-entered in the installed app (standalone); the Install button leads on phones.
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
const names = ['fsStandalone', 'fsShown', 'fsAutoOk', 'instPrimary'];
const code = names.map(grab).join('\n') + '\n;({' + names.join(',') + '})';
let mq = {}, nav = {};
const ctx = { matchMedia: q => ({ matches: !!mq[q] }), navigator: nav };
Object.defineProperty(ctx, 'navigator', { get: () => nav });
const T = vm.runInNewContext(code, ctx);
const SA = '(display-mode: standalone)';
mq = {}; nav = {};
assert.strictEqual(T.fsStandalone(), false);
assert.strictEqual(T.fsShown(true, T.fsStandalone()), true);
assert.strictEqual(T.fsAutoOk('1', true, false, false), true);
mq = { '(display-mode: fullscreen)': true };
assert.strictEqual(T.fsStandalone(), false, 'page-level full screen is not the installed app');
mq = { [SA]: true };
assert.strictEqual(T.fsStandalone(), true);
assert.strictEqual(T.fsShown(true, true), false);
assert.strictEqual(T.fsAutoOk('1', true, false, true), false, 'no auto-enter when standalone');
mq = {}; nav = { standalone: true };
assert.strictEqual(T.fsStandalone(), true, 'iOS navigator.standalone');
assert.strictEqual(T.fsAutoOk('0', true, false, false), false);
assert.strictEqual(T.fsAutoOk('1', false, false, false), false);
assert.strictEqual(T.fsAutoOk('1', true, true, false), false);
assert.strictEqual(T.fsShown(false, false), false);
assert.strictEqual(T.instPrimary(true, false), true);
assert.strictEqual(T.instPrimary(true, true), false);
assert.strictEqual(T.instPrimary(false, false), false);
console.log('ok - fullscreen standalone suppression and install button priority');

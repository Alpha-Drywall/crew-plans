// View-only preview and "view as" block every server call that could change data. The takeoff progress drawing reads the
// takeoff through one read-only server function (takeoff_progress_base), so it must be on the read-only list, or the
// progress colors never show for view-only crew in preview. Saving progress stays blocked.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const m = html.match(/const RO_RPC=\[[^\]]*\];/); assert.ok(m, 'RO_RPC found');
const fnStart = html.indexOf('function roKind('), fnEnd = html.indexOf('\n}', fnStart) + 2;
const ctx = { isPractice: () => false, PR_TABLES: [], URL };
vm.createContext(ctx); vm.runInContext(m[0].replace('const ', 'var ') + html.slice(fnStart, fnEnd), ctx);
const k = (p, meth) => ctx.roKind(new URL('https://x.supabase.co' + p), meth);
assert.strictEqual(k('/rest/v1/rpc/takeoff_progress_base', 'POST'), 'read'); console.log('ok - view-only preview can load the takeoff for progress');
assert.strictEqual(k('/rest/v1/takeoff_progress', 'POST'), 'block'); console.log('ok - view-only preview still cannot mark progress');
assert.strictEqual(k('/rest/v1/takeoff_progress', 'GET'), 'read'); console.log('ok - view-only preview can read progress pieces');

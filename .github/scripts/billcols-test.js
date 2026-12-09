// Billing columns must not disappear after a daily report changes (realtime -> loadLogs) while Billing is open.
// Dec 9: loadLogs set S.loaded.labor=false on every tab but Labor, so on Billing "% from cost" / "% delivered"
// vanished (and "% from hours" said Loading hours...) until a page refresh.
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
async function main() {
  const calls = [];
  const ctx = {
    S: null, calls, toast: () => {}, errMsg: e => String(e),
    jobId: () => 'J1', q: async () => [], sb: { from: () => ({ select: () => ({ eq: () => ({ order: () => ({ limit: () => 'x' }) }) }) }) },
    loadMat: () => {}, tmNagSync: () => {}, renderLogList: () => {}, $: () => null,
    loadLabor: async () => { calls.push('loadLabor'); ctx.S.laborLoading = true; await null; ctx.S.loaded.labor = true; ctx.S.laborLoading = false; },
    render: () => calls.push('render'),
    document: { activeElement: null },
  };
  vm.createContext(ctx);
  vm.runInContext(grab('loadLogs') + '\n' + grab('billLaborRefresh') + '\nthis.loadLogs=loadLogs;this.billLaborRefresh=billLaborRefresh;', ctx);
  const tick = () => new Promise(r => setTimeout(r, 0));

  // on Billing: labor stays loaded (columns stay), refreshed in the background, then redrawn
  ctx.S = { tab: 'billing', loaded: { labor: true }, laborLoading: false };
  await ctx.loadLogs(); await tick(); await tick();
  assert.strictEqual(ctx.S.loaded.labor, true, 'Billing keeps labor loaded after a log change');
  assert.deepStrictEqual(calls, ['loadLabor', 'render'], 'Billing reloads labor then redraws: ' + calls);

  // typing in the billing card: refresh data but don't redraw under the PM's cursor
  calls.length = 0; ctx.document.activeElement = { closest: s => (s === '#billCard' ? {} : null) };
  await ctx.loadLogs(); await tick(); await tick();
  assert.deepStrictEqual(calls, ['loadLabor'], 'no redraw while typing: ' + calls);
  ctx.document.activeElement = null;

  // another tab (not Labor / Billing): still marked stale, reloaded when opened
  calls.length = 0; ctx.S = { tab: 'plans', loaded: { labor: true }, laborLoading: false };
  await ctx.loadLogs(); await tick();
  assert.strictEqual(ctx.S.loaded.labor, false, 'other tabs mark labor stale');
  assert.deepStrictEqual(calls, [], 'no labor reload off Billing');

  // Billing render: if labor isn't loaded (and isn't loading), it reloads it instead of staying on "Loading hours..."
  assert.ok(/else if\(S\.tab==='billing'\)\{[^\n]*bindBillingTab\(\);if\(S\.loaded\.billing&&!S\.loaded\.labor&&!S\.laborLoading\)billLaborRefresh\(jobId\(\)\)\}/.test(src), 'Billing render reloads missing labor');
  console.log('billcols-test: ok');
}
main().catch(e => { console.error(e); process.exit(1); });

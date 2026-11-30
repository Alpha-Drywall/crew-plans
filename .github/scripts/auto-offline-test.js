// Tests for auto-save for offline on iPads / tablets: who it is on for, which jobs, that its reads are the exact same URLs as the job loaders
// (the offline cache is keyed by URL), and that Remove keeps a job off the device.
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
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const UA = { ipad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', ipadDesk: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile', androidTab: 'Mozilla/5.0 (Linux; Android 14; SM-X200) Safari', androidPhone: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari', pc: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' };
function world(ua, touch, S, ls) {
  const store = Object.assign({}, ls || {});
  const ctx = { navigator: { userAgent: ua, maxTouchPoints: touch || 0 }, S, lsGet: k => store[k] == null ? null : store[k], store };
  vm.runInNewContext(['isTablet', 'autoOffOn', 'autoOffJobs'].map(grab).join('\n') + '\n;globalThis.__f={isTablet,autoOffOn,autoOffJobs}', Object.assign(ctx, { globalThis: ctx }));
  return Object.assign(ctx.__f, { store });
}
const JOBS = [{ id: 'a', stage: 'job', pm: 'ken' }, { id: 'b', stage: 'job', pm: 'josh' }, { id: 'c', stage: 'job', pm: 'ken' }];
t('tablets: iPad (both user agents) and Android tablets count; phones and computers do not', () => {
  assert(world(UA.ipad, 5, {}).isTablet()); assert(world(UA.ipadDesk, 5, {}).isTablet()); assert(world(UA.androidTab, 5, {}).isTablet());
  assert(!world(UA.ipadDesk, 0, {}).isTablet(), 'a Mac with no touch is a computer');
  assert(!world(UA.iphone, 5, {}).isTablet()); assert(!world(UA.androidPhone, 5, {}).isTablet()); assert(!world(UA.pc, 0, {}).isTablet());
});
t('on by default for field logins on a tablet; off for office and phones; the ☰ switch wins', () => {
  assert(world(UA.ipad, 5, { realAdmin: false }).autoOffOn());
  assert(!world(UA.ipad, 5, { realAdmin: true }).autoOffOn());
  assert(!world(UA.iphone, 5, { realAdmin: false }).autoOffOn());
  assert(world(UA.iphone, 5, { realAdmin: false }, { 'acv.autoOff': 'on' }).autoOffOn());
  assert(!world(UA.ipad, 5, { realAdmin: false }, { 'acv.autoOff': 'off' }).autoOffOn());
});
t('which jobs: field = the jobs they are on (new invites included); office = their own PM jobs; bids and removed jobs left out', () => {
  const f = world(UA.ipad, 5, { realAdmin: false, jobs: JOBS, myRoles: [{ job_id: 'a' }, { job_id: 'b' }] }, { 'acv.autoSkip.b': '1' });
  assert.deepStrictEqual(f.autoOffJobs().map(j => j.id), ['a']);
  const o = world(UA.ipad, 5, { realAdmin: true, myOfficeId: 'ken', jobs: JOBS.concat([{ id: 'd', stage: 'bid', pm: 'ken' }]) }, { 'acv.autoOff': 'on' });
  assert.deepStrictEqual(o.autoOffJobs().map(j => j.id), ['a', 'c']);
  assert.strictEqual(world(UA.iphone, 5, { realAdmin: false, jobs: JOBS, myRoles: [{ job_id: 'a' }] }).autoOffJobs().length, 0, 'off: no jobs');
});
t('the background saver reads exactly what the job loaders read (same URL = same offline cache entry)', () => {
  const body = name => { const s = grab(name); return s.slice(s.indexOf('=>') + 2).replace(/;$/, '').trim(); };
  const pairs = [['sheetsQ', 'loadSheets'], ['areasQ', 'loadAreas'], ['logsQ', 'loadLogs'], ['membersQ', 'loadMembers'], ['budgetQ', 'loadBudget']];
  pairs.forEach(([b, loader]) => assert(grab(loader).includes(body(b)), b + ' matches ' + loader + ': ' + body(b)));
  const role = body('myRoleQ').replace(/\bid\b/, 'ID');
  assert(grab('openJob').includes(role.replace('ID', 'id')), 'myRoleQ matches openJob role check');
  assert(src.includes('marksQ(s.id,l)') && src.includes('pinsQ(s.id,l)'), 'marks and pins use the viewer builders');
});
t('Remove on an auto job keeps it off the device; Save offline by hand brings it back; sign out forgets saved jobs', () => {
  const rm = grab('removeJobOffline'), sv = grab('saveJobOffline'), clr = grab('clearDeviceCache');
  assert(/if\(wasAuto\)lsSet\('acv\.autoSkip\.'\+job\.id,'1'\)/.test(rm));
  assert(sv.includes("lsSet('acv.autoSkip.'+job.id,null)"));
  assert(/acv\\\.\(saved\|autoSkip\)/.test(clr), 'sign out clears acv.saved.* and acv.autoSkip.*');
});
t('kicked off by job list loads, coming back online, reopening the app, and plans changing on the open job', () => {
  assert(grab('loadJobs').includes('autoOfflineSoon()'));
  assert(src.includes("window.addEventListener('online',()=>autoOfflineSoon(true))"));
  assert(grab('loadSheets').includes('autoOffStale(id)'));
  assert(src.includes("$('[data-autooff]',m).onclick"), '☰ switch wired');
});
console.log(n + ' auto-offline tests passed');

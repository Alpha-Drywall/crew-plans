// Tests for the vendors list (office_settings 'vendors'): main suppliers vs regional ones (area = state), which vendor a PO's supplier name means on a job,
// the app (index.html vendPick) and the Claude connector (lib/matorder.js moVendor) giving the same answer, the shortage email's "Sending to" box and
// picker, and the ☰ Vendors page (main first, then by state, the "ask Claude" note). Ken: "We'd just see L&W and think it was the right one."
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const M = require(path.join(__dirname, '..', '..', 'lib', 'matorder.js'));
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!lines[i].startsWith('const ') || /=>\{$|\{$/.test(lines[i]) && !/;$/.test(lines[i])) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
const names = ['esc', 'VEND_STATES', 'VEND_ST', 'VEND_AREA_NOTE', 'vendArea', 'vendTown', 'VEND_TOWNS', 'VEND_NV_MAIN', 'VEND_ID_NEAR', 'vendRe', 'vendJobPlace', 'vendPick', 'poVendor', 'vendLabel', 'vendStateName', 'poMailHead', 'vendGroups', 'vendCard'];
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { Math, String, Object, Array, JSON, RegExp, vl: e => e });
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

const L = [
  { name: 'LKL', email: 'lkl@x' }, { name: 'FBM', email: 'fbm@slc' }, { name: 'L&W Supply', email: 'lw@slc' },
  { name: 'L&W Supply (Idaho Falls)', area: 'ID', city: 'Idaho Falls, ID' }, { name: 'L&W Supply (Twin Falls)', area: 'ID', city: 'Twin Falls, ID', email: 'lw@tf' },
  { name: 'Western Wholesale Supply (Pocatello)', area: 'ID', city: 'Pocatello, ID', email: 'ww@poc' }, { name: 'Western Wholesale Supply (Idaho Falls)', area: 'ID', city: 'Idaho Falls, ID', email: 'ww@if' },
  { name: 'Quality Truss & Lumber (Filer)', area: 'ID', city: 'Filer, ID 83328', email: 'jon@qt' },
  { name: 'FBM (Reno)', area: 'NV', city: 'Reno, NV', email: 'fbm@reno' }, { name: 'L&W Supply (Nevada)', area: 'NV', city: 'Sparks, NV', email: 'lw@nv' }];
const SLC = { name: '325 - GRANARY SQUARE', addr: '600 S 400 W, Salt Lake City, UT / Jacobsen' }, RENO = { name: '340 - X', addr: '1 Main St, Reno, NV 89501' },
  TF = { name: '341 - Y', addr: '200 Blue Lakes Blvd, Twin Falls, ID' }, IF = { name: '342 - Z', addr: '1 Broadway, Idaho Falls, ID 83402' },
  BOISE = { name: '343 - B', addr: 'x, Boise, ID' }, NOADDR = { name: '328 - DALLING HANGAR', addr: '975 Terminal Way / Ormaza' }, OGDEN = { name: '344', addr: 'x, Ogden, UT' },
  ELKO = { name: '320 - IFA ELKO', addr: '545 30th Street, Elko, NV / Valley Design' }, WINN = { name: '345', addr: 'x, Winnemucca, NV' }, CARSON = { name: '346', addr: 'x, Carson City, NV' },
  JEROME = { name: '347', addr: 'x, Jerome, ID' }, REX = { name: '348', addr: 'x, Rexburg, ID' }, POC = { name: '349', addr: 'x, Pocatello, ID' }, TPS = { name: 'TOWNEPLACE SUITES IDAHO FALLS', addr: '' },
  WEND = { name: '350', addr: 'x, West Wendover, NV' };
const cases = [
  // main suppliers: Utah, Nevada out to Elko / Winnemucca / Wendover, and any job the app can't place
  ['FBM', SLC, 'FBM', true], ['FBM', NOADDR, 'FBM', true], ['L&W', SLC, 'L&W Supply', true], ['L&W Supply', SLC, 'L&W Supply', true],
  ['FBM', ELKO, 'FBM', true], ['L&W', ELKO, 'L&W Supply', true], ['L&W', WINN, 'L&W Supply', true], ['L&W', WEND, 'L&W Supply', true],
  // Reno branches past Elko / Winnemucca
  ['FBM', RENO, 'FBM (Reno)', true], ['L&W', CARSON, 'L&W Supply (Nevada)', true], ['L&W', RENO, 'L&W Supply (Nevada)', true],
  // Idaho: the branch in the job's town, Twin Falls-area towns to Twin Falls, else Idaho Falls
  ['L&W', TF, 'L&W Supply (Twin Falls)', true], ['L&W', JEROME, 'L&W Supply (Twin Falls)', true], ['L&W Supply', IF, 'L&W Supply (Idaho Falls)', true], ['L&W', BOISE, 'L&W Supply (Idaho Falls)', true],
  ['Western Wholesale', IF, 'Western Wholesale Supply (Idaho Falls)', true], ['Western Wholesale', POC, 'Western Wholesale Supply (Pocatello)', true],
  ['Western Wholesale', REX, 'Western Wholesale Supply (Idaho Falls)', true], ['Western Wholesale Supply', BOISE, 'Western Wholesale Supply (Idaho Falls)', true],
  ['L&W', TPS, 'L&W Supply (Idaho Falls)', true], ['FBM', BOISE, 'FBM', true],
  // a name only one vendor has is that vendor anywhere; an Idaho-only supplier is never guessed on a Utah job; exact names win
  ['LKL', RENO, 'LKL', true], ['Quality Truss', ELKO, 'Quality Truss & Lumber (Filer)', true], ['Western Wholesale', OGDEN, null, false],
  ['FBM (Reno)', SLC, 'FBM (Reno)', true], ['Home Depot', SLC, null, false], ['', SLC, null, false]];

t('where a job is: state and town from the address or name, and which vendors serve it', () => {
  const P = j => { const p = M.moJobPlace(j); return p.state + '|' + p.town + '|' + p.area; };
  assert.strictEqual(P(SLC), 'UT||main'); assert.strictEqual(P(ELKO), 'NV|ELKO|main'); assert.strictEqual(P(WINN), 'NV|WINNEMUCCA|main'); assert.strictEqual(P(WEND), 'NV|WEST WENDOVER|main');
  assert.strictEqual(P(RENO), 'NV|RENO|NV'); assert.strictEqual(P(CARSON), 'NV|CARSON CITY|NV'); assert.strictEqual(P({ addr: 'x, Las Vegas, NV' }), 'NV||NV');
  assert.strictEqual(P(IF), 'ID|IDAHO FALLS|ID'); assert.strictEqual(P(TPS), 'ID|IDAHO FALLS|ID'); assert.strictEqual(P(JEROME), 'ID|JEROME|ID');
  assert.strictEqual(P(NOADDR), '||main'); assert.strictEqual(P({ addr: '975 Terminal Way, Elko' }), 'NV|ELKO|main');
  assert.strictEqual(P({ addr: 'Ident Rd, IDA' }), '||main', 'ID inside a word is not Idaho');
});
t('Ken\'s rules: main suppliers out to Elko / Winnemucca / Wendover, Reno past that, Idaho by town else Idaho Falls; never a guess between two', () => {
  cases.forEach(([sup, job, want, sure]) => { const r = M.moVendor(sup, L, job); assert.strictEqual(r.v ? r.v.name : null, want, sup + ' on ' + (job.addr || job.name) + ': ' + r.why); assert.strictEqual(r.sure, sure, sup + ' on ' + job.addr); });
  assert.strictEqual(M.moVendor('Western Wholesale', L, OGDEN).why, 'other-area', 'an Idaho-only vendor is never used on a Utah job');
  assert.deepStrictEqual(M.moVendor('Western Wholesale', L, OGDEN).options.map(v => v.name).sort(), ['Western Wholesale Supply (Idaho Falls)', 'Western Wholesale Supply (Pocatello)'], 'the picker gets both');
});
t('the app and the connector pick the same vendor every time', () => {
  cases.forEach(([sup, job]) => { const a = T.vendPick(sup, L, job), b = M.moVendor(sup, L, job); assert.strictEqual(a.v ? a.v.name : null, b.v ? b.v.name : null, sup); assert.strictEqual(a.sure, b.sure); assert.strictEqual(a.why, b.why); });
  assert.strictEqual(T.poVendor('FBM', L, RENO).name, 'FBM (Reno)');
});
t('shortage email head: "Sending to" with the town, a red "Pick the vendor" when it can\'t tell, the picker grouped Main / Idaho / Nevada', () => {
  const v = L[4]; const h = T.poMailHead({ vendor: v, to: 'lw@tf', cc: ['pm@a'], subj: 'S', warn: [] }, L);
  assert.ok(/Sending to/.test(h) && /L&amp;W Supply \(Twin Falls\) · ID/.test(h) && /lw@tf/.test(h), h);
  assert.ok(/<optgroup label="Main suppliers">/.test(h) && /<optgroup label="Idaho \(ID\)">/.test(h) && /<optgroup label="Nevada \(NV\)">/.test(h));
  assert.ok(h.indexOf('Main suppliers') < h.indexOf('Idaho (ID)'), 'main first');
  assert.ok(new RegExp('<option value="4" selected>').test(h), 'the picked vendor is selected');
  assert.ok(/FBM · main supplier/.test(T.poMailHead({ vendor: L[1], to: 'fbm@slc', cc: [], subj: '', warn: [] }, L)));
  const none = T.poMailHead({ vendor: null, to: '', cc: [], subj: '', warn: ['Can’t tell'] }, L);
  assert.ok(/Pick the vendor/.test(none) && /<option value="-1">— pick —/.test(none) && !/ selected>/.test(none), none);
});
t('Vendors page: main suppliers first, then Idaho and Nevada, each with where it is used, notes, tap to call / email', () => {
  const G = T.vendGroups(L);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(G.map(g => g.area))), ['main', 'ID', 'NV']);
  assert.ok(/^Idaho \(ID\)/.test(G[1].title) && /Idaho Falls/.test(G[1].sub) && /Elko, Winnemucca and Wendover/.test(G[0].sub) && /past Elko and Winnemucca/.test(G[2].sub));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(G[0].list.map(v => v.name))), ['FBM', 'L&W Supply', 'LKL']);
  const c = T.vendCard({ name: 'Quality Truss & Lumber (Filer)', note: 'Has delivered wood to Elko.', contact: 'Jon Roberts', addr1: '21005 Highway 30', city: 'Filer, ID 83328', phone: '(208) 326-3131', email: 'jon@qtlumber.com' });
  assert.ok(/Has delivered wood to Elko\./.test(c) && /href="tel:2083263131"/.test(c) && /href="mailto:jon@qtlumber.com"/.test(c) && /Jon Roberts/.test(c), c);
  assert.ok(/No phone or email yet/.test(T.vendCard({ name: 'L&W Supply (Idaho Falls)' })));
  assert.ok(/To add, change or remove a vendor, ask Claude in any chat\./.test(html), 'the page tells people Claude edits the list');
  assert.ok(/data-vend>🏬/.test(html) && /vendorsPage\(\)/.test(html), 'in ☰ Admin tools');
});
t('the connector builds POs with the same rule and stops (nothing built) when two branches could fit', () => {
  const w = fs.readFileSync(path.join('supabase', 'functions', 'mcp', 'writes.js'), 'utf8');
  assert.ok(/MatOrder\.moVendor\(a\.vendor, L, j\)/.test(w) && /More than one on the vendors list could fit this job/.test(w));
});
console.log(n + ' tests passed');

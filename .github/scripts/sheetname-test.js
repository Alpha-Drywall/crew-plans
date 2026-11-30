// Tests for naming plan sheets on upload (Ken's split-and-name rules): the sheet number and title are read from the title block as the sheet displays
// (bottom-right corner first, then the right edge strip; page rotation applied), numbers in any format (A2.01FXA), wrapped titles joined, drawing tags /
// view titles / project / issue text never used. Fixture: real pdf.js 3.11 text items (positions, sizes, rotation) from 27 pages of a real bid set (job 320; names and addresses replaced)
// (.github/scripts/fixtures/sheetname-pages.json), so the 400 MB plan files are not needed.
// Also: duplicate names get " (2)", unreadable pages are "Page n – CHECK TITLE", project words repeated in OCR titles are dropped, and pages that share
// a sheet number are only made old versions when the revision logic is sure.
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
const names = ['num', 'TITLE_KW', 'SHEET_NUM', 'BAD_TITLE', 'cleanTitle', 'titleOk', 'SHEET_NO', 'NOT_SHEET_NO', 'NUM_LABEL', 'TITLE_LABEL', 'NOT_TITLE', 'ISSUE_LINE', 'tbZone',
  'textLines', 'lineStacks', 'joinTitle', 'sheetNameFromItems', 'pageTextItems', 'nameFromText', 'sheetLabel', 'checkTitleName', 'isCheckTitle', 'dedupeNames',
  'trimRepeatedTitleWords', 'trimRepeated0', 'OCR_WORDS', 'ocrWordFix', 'harmonizeNums', 'sheetNum', 'revText', 'usDate', 'revOrd', 'fpDiff', 'SAME_DRAWING_DIFF', 'classifyNew'];
const S = { sheets: [], job: { id: 'j1' } };
const FP = {};
const ctx = { Math, String, Number, Object, Array, JSON, RegExp, Promise, Set, Map, Infinity, S,
  curSheets: () => S.sheets.filter(s => s.is_current !== false), fpOfSheet: async s => FP[s.thumb_path || s.id] || null };
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
let n = 0;
const t = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('ok - ' + name) });
const vpOf = v => ({ width: v.width, height: v.height, transform: v.transform, convertToViewportPoint: (x, y) => { const m = v.transform; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] } });
const pageOf = items => ({ getTextContent: async () => ({ items: items.map(([str, a, b, c, d, e, f, width]) => ({ str, transform: [a, b, c, d, e, f], width })) }) });
// synthetic page: 3600 x 2400, rotation 0 (pdf y up -> viewport y down); it(str, xFrac, yFracFromTop, size)
const SW = 3600, SH = 2400, synVp = { width: SW, height: SH, transform: [1, 0, 0, -1, 0, SH] };
const it = (str, x, y, size, w) => [str, size, 0, 0, size, x * SW, SH - y * SH, w != null ? w : str.length * size * 0.6];

(async () => {
  const fx = JSON.parse(fs.readFileSync('.github/scripts/fixtures/sheetname-pages.json', 'utf8'));
  await t('fixture: 27 real pages (rotated 270 and 0, wrapped titles, FXA / RC suffixes, S3.1 x3, issue text, tag-only) read the right number and title', async () => {
    const bad = [];
    for (const p of fx) {
      const r = await T.nameFromText(pageOf(p.items), vpOf(p.vp));
      if (r.num !== p.expect.num || r.title !== p.expect.title) bad.push(p.id + ' (' + p.note + '): got ' + JSON.stringify(r) + ', want ' + JSON.stringify(p.expect));
    }
    assert.ok(fx.length >= 15 && fx.some(p => p.vp.transform[1] !== 0) && fx.some(p => p.vp.transform[1] === 0), 'rotated and unrotated pages');
    assert.deepStrictEqual(bad, []);
  });
  await t('fixture: drawing tags (P7, P3, DD.1, D.1) and view titles out on the drawing are never used', async () => {
    for (const p of fx) {
      const r = await T.nameFromText(pageOf(p.items), vpOf(p.vp));
      assert.ok(!/^(P\d|DD\.1|D\.1|WB-67)$/.test(r.num || ''), p.id + ' ' + r.num);
      assert.ok(!/KEY PLAN|CANOPY FRONT|ENLARGED MAIN FLOOR|TRASH ENCLOSURE|WALL SECTION|BEARING WALL|SHEET TITLE|can ons/.test(r.title || ''), p.id + ' ' + r.title);
    }
  });
  await t('fixture: three different pages numbered S3.1 and two A2.01FXA pages get " (2)", " (3)" names, only repeats change', async () => {
    const got = [];
    for (const p of fx) { const r = await T.nameFromText(pageOf(p.items), vpOf(p.vp)); got.push(T.sheetLabel(r.num, r.title)) }
    const fin = T.dedupeNames(got, new Set());
    assert.deepStrictEqual(fin.filter(x => /^S3\.1/.test(x)), ['S3.1 – FOUNDATION DETAILS', 'S3.1 – FOUNDATION DETAILS (2)', 'S3.1 – FOUNDATION DETAILS (3)']);
    assert.deepStrictEqual(fin.filter(x => /^A2\.01FXA/.test(x)), ['A2.01FXA – FLOOR FIXTURE PLAN', 'A2.01FXA – FLOOR FIXTURE PLAN (2)']);
    assert.deepStrictEqual(fin.filter((x, i) => x !== got[i]), ['A2.01FXA – FLOOR FIXTURE PLAN (2)', 'S3.1 – FOUNDATION DETAILS (2)', 'S3.1 – FOUNDATION DETAILS (3)', 'A2.01B – FLOOR PLAN (2)']); // A2.01B is in the fixture twice (bid set and Ken's upload)
  });
  await t('sheet number formats: A-101, A101, A1.01, G-001, A2.01FXA, AD1.1, FP-101, S0.0, C1; not job numbers, revisions or words', () => {
    ['A-101', 'A101', 'A1.01', 'G-001', 'A2.01FXA', 'A2.02RC', 'AD1.1', 'FP-101', 'ID-201', 'S0.0', 'C1', 'E1.5', 'A-101A'].forEach(x => assert.ok(T.SHEET_NO.test(x) && !T.NOT_SHEET_NO.test(x), x));
    ['574.000', '437', 'CAB', 'A', '4-16-25', 'ELEVATIONS'].forEach(x => assert.ok(!T.SHEET_NO.test(x), x));
    ['REV1', 'NO.2', 'NTS1'].forEach(x => assert.ok(T.NOT_SHEET_NO.test(x), x));
    // OCR: the whole number, not a word it is glued to
    assert.strictEqual('A2.01FXA'.match(T.SHEET_NUM)[1], 'A2.01FXA'); assert.strictEqual('S3.1DETAILS'.match(T.SHEET_NUM), null); assert.strictEqual('M0.1.'.match(T.SHEET_NUM)[1], 'M0.1');
  });
  await t('synthetic title block: SHEET NO. label wins over a bigger callout; SHEET TITLE label; wrapped lines joined; / becomes -', async () => {
    const items = [
      it('SEE A-501', .5, .5, 60), it('A-501', .8, .95, 30), // callout on the drawing and a detail tag in the corner
      it('SHEET NO.', .9, .9, 14), it('A-201', .9, .93, 40),
      it('SHEET TITLE', .9, .8, 14), it('FIRST FLOOR', .9, .83, 24), it('PARTITION/RCP PLAN', .9, .845, 24),
      it('PROJECT:', .9, .6, 20), it('SMITH SITE PLAN STORE', .9, .62, 30), it('FOR CONSTRUCTION', .9, .7, 30)];
    const r = await T.nameFromText(pageOf(items), vpOf(synVp));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r)), { num: 'A-201', title: 'FIRST FLOOR PARTITION-RCP PLAN' });
  });
  await t('synthetic: numbers and titles only out on the drawing are not used (no title block -> nothing, so OCR / CHECK TITLE runs)', async () => {
    const r = await T.nameFromText(pageOf([it('P7', .3, .4, 40), it('DD.1', .5, .3, 40), it('FIRST FLOOR PLAN', .4, .9, 40)]), vpOf(synVp));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r)), { num: null, title: null });
  });
  await t('synthetic: issue text under the title stops the title; the project / owner block and firm names are never the title', async () => {
    const r = await T.nameFromText(pageOf([it('A3.07', .93, .95, 40), it('EXTERIOR', .93, .885, 22), it('ELEVATIONS', .93, .9, 22), it('REFERENCE ONLY', .93, .915, 22), it('SEPARATE PERMIT', .93, .93, 22),
      it('OWNER:', .93, .6, 26), it('SITE PLAN STORE', .93, .615, 26), it('STRUCTURAL ENGINEERING', .93, .75, 26)]), vpOf(synVp));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r)), { num: 'A3.07', title: 'EXTERIOR ELEVATIONS' });
    assert.strictEqual(T.cleanTitle('FLOOR FIXTURE PLAN REFERENCE'), 'FLOOR FIXTURE PLAN'); assert.strictEqual(T.cleanTitle('ROOF PLAN ON SEPERATE PERMIT'), 'ROOF PLAN');
  });
  await t('synthetic: Title Case title blocks work; lower-case logo text is not a title', async () => {
    const r = await T.nameFromText(pageOf([it('A1.1', .93, .95, 40), it('can', .93, .8, 30), it('Second Floor', .93, .885, 22), it('Reflected Ceiling Plan', .93, .9, 22)]), vpOf(synVp));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r)), { num: 'A1.1', title: 'Second Floor Reflected Ceiling Plan' });
  });
  await t('a failed text read is never a crash', async () => {
    assert.deepStrictEqual(JSON.parse(JSON.stringify(await T.nameFromText({ getTextContent: async () => { throw new Error('x') } }, vpOf(synVp)))), { num: null, title: null });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(await T.nameFromText(pageOf([]), vpOf(synVp)))), { num: null, title: null });
  });
  await t('unreadable pages are "Page n – CHECK TITLE" (never a file-name fragment); same names get " (2)", " (3)", also against sheets already on the job', () => {
    assert.strictEqual(T.checkTitleName(7), 'Page 7 – CHECK TITLE'); assert.ok(T.isCheckTitle('Page 7 – CHECK TITLE') && T.isCheckTitle('page 12 - check title (2)') && !T.isCheckTitle('A-101 – PLAN'));
    assert.deepStrictEqual(T.dedupeNames(['A – X', 'B – Y', 'A – X', 'a – x', null], new Set(['b – y'])), ['A – X', 'B – Y (2)', 'A – X (2)', 'a – x (3)', null]);
    const add = grab('addPlans');
    assert.ok(/checkTitleName\(i\)/.test(add) && !/base\+' p'\+i/.test(add), 'no "<file> p3" names');
    assert.ok(/dedupeNames\(/.test(add) && /trimRepeatedTitleWords\(made\)/.test(add) && /harmonizeNums\(made\)/.test(add));
    assert.ok(/if\(!nm\.num\|\|!nm\.title\)/.test(add), 'the picture is read when the text layer has no number or no title');
  });
  await t('OCR titles: the project name repeated on every sheet is dropped; FIRST FLOOR / ENLARGED stay; text titles untouched', () => {
    const civ = ['CITY STORE SITE DESIGN TITLE SHEET', 'CITY STORE SITE DESIGN NOTES & LEGENDS', 'STORE SITE DESIGN GRADING PLAN', 'CITY STORE SITE DESIGN DETAILS', 'CITY STORE SITE DESIGN', 'FIRST FLOOR PLAN'].map(title => ({ title, ocrTitle: true }));
    civ.push({ title: 'STORE SITE DESIGN PLAN', ocrTitle: false });
    T.trimRepeatedTitleWords(civ);
    assert.deepStrictEqual(civ.map(x => x.title), ['TITLE SHEET', 'NOTES & LEGENDS', 'GRADING PLAN', 'DETAILS', null, 'FIRST FLOOR PLAN', 'STORE SITE DESIGN PLAN']);
    const mep = ['FIRST FLOOR PLUMBING PLAN', 'FIRST FLOOR POWER PLAN', 'FIRST FLOOR LIGHTING PLAN', 'FIRST FLOOR MECHANICAL PLAN', 'ENLARGED POWER PLANS'].map(title => ({ title, ocrTitle: true }));
    T.trimRepeatedTitleWords(mep); assert.strictEqual(mep[0].title, 'FIRST FLOOR PLUMBING PLAN');
  });
  await t('OCR word fixes: split drawing words joined, 1-2 character junk in front dropped', () => {
    assert.strictEqual(T.ocrWordFix('D ETAI LS'), 'DETAILS'); assert.strictEqual(T.ocrWordFix('UTI LITY PLAN'), 'UTILITY PLAN');
    assert.strictEqual(T.ocrWordFix('AB PLUMBING PLAN'), 'PLUMBING PLAN'); assert.strictEqual(T.ocrWordFix('5 LEGEND & SCHEDULES'), 'LEGEND & SCHEDULES');
    assert.strictEqual(T.ocrWordFix('FLOOR PLAN'), 'FLOOR PLAN'); assert.strictEqual(T.ocrWordFix('2ND FLOOR PLAN'), '2ND FLOOR PLAN');
  });
  await t('harmonizeNums: M / P / E sheets in an architectural set keep their numbers; a one-off OCR prefix slip is still fixed', () => {
    const set = ['A1.01', 'A2.01', 'A2.02', 'A3.01', 'M0.1', 'M1.1', 'E1.2'].map(num => ({ num, cands: [num, 'A7', 'A8'] }));
    T.harmonizeNums(set); assert.deepStrictEqual(set.map(x => x.num), ['A1.01', 'A2.01', 'A2.02', 'A3.01', 'M0.1', 'M1.1', 'E1.2']);
    const d = ['D-1', 'D-2', 'D-4', 'AD-3'].map(num => ({ num, cands: [num] })); d[3].cands.push('D-3');
    T.harmonizeNums(d); assert.deepStrictEqual(d.map(x => x.num), ['D-1', 'D-2', 'D-4', 'D-3']);
  });
  await t('upload: pages that share a sheet number are separate sheets unless the revision logic is sure (same picture, or a different revision / date)', async () => {
    S.sheets = []; const fp = v => new Uint8Array(96 * 64).fill(v);
    const mk = (id, num, rev, pic) => { FP['j1/sheets/' + id + '_t.jpg'] = pic; return { id, num, title: 'FOUNDATION DETAILS', name: num + ' – FOUNDATION DETAILS', rev: Object.assign({ rev: null, ord: null, label: '', date: null }, rev) } };
    // three detail sheets all marked S3.1, similar looking (2% of pixels differ), no revision marks: all three are new sheets
    const a = fp(255), b = fp(255), c = fp(255); for (let i = 0; i < 123; i++) { b[i] = 0; c[i + 200] = 0 }
    let made = await T.classifyNew([mk('s1', 'S3.1', {}, a), mk('s2', 'S3.1', {}, b), mk('s3', 'S3.1', {}, c)]);
    assert.deepStrictEqual(made.map(x => x.pick), ['__new', '__new', '__new']); assert.ok(/same sheet number/.test(made[0].why));
    // the same page twice: the copy is skipped
    made = await T.classifyNew([mk('d1', 'A-101', {}, a), mk('d2', 'A-101', {}, fp(255))]);
    assert.deepStrictEqual(made.map(x => x.pick), ['__skip', '__new']);
    // a similar page with a newer revision mark: the older one is not needed
    made = await T.classifyNew([mk('r1', 'A-102', { ord: 1, label: 'Rev 1' }, a), mk('r2', 'A-102', { ord: 2, label: 'Rev 2' }, b)]);
    assert.deepStrictEqual(made.map(x => x.pick), ['__skip', '__new']);
    // CHECK TITLE pages never match each other by "number"
    made = await T.classifyNew([Object.assign(mk('c1', null, {}, a), { name: 'Page 3 – CHECK TITLE', check: true }), Object.assign(mk('c2', null, {}, a), { name: 'Page 3 – CHECK TITLE (2)', check: true })]);
    assert.deepStrictEqual(made.map(x => x.pick), ['__new', '__new']);
  });
  await t('Scan & fix: same-number sheets are offered as old versions only when the pictures match, and ticked only when sure; renames touch only the picked sheet', () => {
    const org = grab('organizeSheets');
    assert.ok(/fpOfSheet\(srt\[0\]\)/.test(org) && /d>SAME_DRAWING_DIFF\)continue/.test(org) && /on:sure/.test(org) && !/old:srt\.slice\(1\),on:true/.test(org));
    assert.ok(!/groupRows/.test(org) && !/groupRows/.test(grab('renameSheet')) && !/groupRows/.test(grab('editSheet')) && !/groupRows/.test(grab('autoNameSheets')));
  });
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1) });

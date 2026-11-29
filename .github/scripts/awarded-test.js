// Tests for the Awarded card + estimator scoreboard on the Summary tab: which jobs count as awarded, missing amounts, This year / All time,
// shared credit lines kept in jobs.bid_notes (no new column), default credit = the job's estimator, nickname matching, scoreboard totals,
// duplicates (numbered job + bid copies): links, name/GC/amount matching, possible-duplicate chips, helpers; estimator filter, credit save / reset / device-only fallback, alphaBids.setCredit rules, tips and the Summary markup.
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
const names = ['num', 'money', 'dayDiff', 'BID_ST', 'BID_NOWORD_DAYS', 'bidNoWord', 'bidStat', 'bidGcs', 'claudeColErr', 'creditNote', 'creditLines', 'creditWho', 'awardAmt', 'awardedRows', 'awKey', 'awardedView', 'awLocal', 'awLocalGet', 'creditSave', 'creditSet', 'bidPlainNotes', 'awardedRows0', 'pipeRepaint', 'awardedAll', 'linkNote', 'bidLink', 'dupJobNo', 'DUP_FILL', 'DUP_DIST', 'dupToks', 'dupGcSame', 'dupAmtSame', 'dupPair', 'awLinkLocal', 'trkKey', 'gcKey', 'linkSave', 'linkBidSet', 'unlinkBidSet', 'dupReport', 'dupRef', 'bidDeletedInfo', 'bidDeleted'];
const store = {}, toasts = [];
const OFFICE = [{ id: 'o1', name: 'Ken' }, { id: 'o2', name: 'Rob' }, { id: 'o3', name: 'Josh' }, { id: 'o4', name: 'Tony' }];
let DB = {}, dbErr = null, rendered = 0;
const ctx = {
  Math, Date, String, Number, Set, Object, Array, JSON, RegExp, Error, Promise,
  S: { office: OFFICE, view: 'jobs' },
  pmName: id => (OFFICE.find(o => o.id === id) || {}).name || '',
  pipeAll: () => Object.values(DB),
  meOffice: () => 'Ken', today: () => '2026-11-28',
  lsGet: k => (k in store ? store[k] : null), lsSet: (k, v) => { if (v == null) delete store[k]; else store[k] = v; },
  toast: m => toasts.push(m), errMsg: e => String(e.message || e), render: () => rendered++, $: () => null,
  q: async p => { if (dbErr) throw dbErr; return p; },
  sb: { from: () => ({ select: () => ({ eq: (k, id) => ({ single: () => DB[id] }), in: (k, ids) => ids.map(i => DB[i]).filter(Boolean) }), update: v => ({ eq: (k, id) => { if (!dbErr) Object.assign(DB[id], v); return v; } }) }) },
};
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const t = (name, fn) => Promise.resolve(fn()).then(() => { n++; console.log('ok - ' + name); });
const TD = '2026-11-28';
const job = (id, o) => Object.assign({ id, name: id, stage: 'job', pm: 'o1', bid_amount: 100000, bid_status: 'won', result_date: '2026-06-01', created_at: '2026-01-05T00:00:00Z' }, o);
const fixture = () => ({
  a: job('a', { name: 'A Clinic', pm: 'o1', bid_amount: 100000, gc_name: 'Okland' }),
  b: job('b', { name: 'Veterans Home exterior', pm: 'o3', bid_amount: 200000, bid_notes: [{ at: '2026-05-01', text: 'hi' }, { kind: 'credit', lines: [{ estimator: 'o3', amount: 120000 }, { estimator: 'Kenny', amount: 80000 }] }] }),
  c: job('c', { name: 'No Amount Job', pm: 'o2', bid_amount: null }),
  d: job('d', { name: 'Old 2025 job', pm: 'o2', bid_amount: 50000, result_date: '2025-03-03' }),
  e: { id: 'e', name: 'Open bid', stage: 'bid', pm: 'o1', bid_amount: 999, bid_date: '2026-12-01' },
  f: { id: 'f', name: 'Won not yet a job', stage: 'bid', pm: 'o4', bid_status: 'won', bid_amount: 30000, bid_date: '2026-10-01' },
  g: { id: 'g', name: 'Lost bid', stage: 'bid', pm: 'o1', bid_status: 'lost', bid_amount: 777, bid_date: '2026-09-01' },
  h: job('h', { name: 'Old bid', pm: 'o1', bid_amount: 10000, revision_of: null }),
  i: job('i', { name: 'Re-bid of h', pm: 'o1', bid_amount: 12000, revision_of: 'h' }),
  z: job('z', { name: 'Zero amount', pm: 'o4', bid_amount: 0 }),
});
const rowsOf = () => T.awardedRows(Object.values(DB), TD, OFFICE, T.awLocalGet);

(async () => {
  await t('awarded = jobs and bids marked Won; open/lost bids and a bid replaced by a re-bid are out', () => {
    DB = fixture();
    const ids = rowsOf().map(r => r.id).sort();
    assert.deepStrictEqual(ids, ['a', 'b', 'c', 'd', 'f', 'i', 'z']);
  });
  await t('missing or zero amount -> amt null (counted, not totaled)', () => {
    DB = fixture();
    const r = Object.fromEntries(rowsOf().map(x => [x.id, x]));
    assert.strictEqual(r.c.amt, null); assert.strictEqual(r.z.amt, null); assert.strictEqual(r.a.amt, 100000);
  });
  await t('default credit = the job estimator with the full amount; no estimator -> "No estimator"', () => {
    DB = fixture(); DB.a.pm = null;
    const r = Object.fromEntries(rowsOf().map(x => [x.id, x]));
    assert.deepStrictEqual(J(r.a.lines), [{ id: '', name: 'No estimator', amount: 100000 }]);
    assert.deepStrictEqual(J(r.d.lines), [{ id: 'o2', name: 'Rob', amount: 50000 }]);
    assert.strictEqual(r.d.explicit, false);
  });
  await t('shared credit: the job appears once at full value; nickname Kenny -> Ken; diff 0', () => {
    DB = fixture();
    const b = rowsOf().find(x => x.id === 'b');
    assert.strictEqual(rowsOf().filter(x => x.id === 'b').length, 1);
    assert.strictEqual(b.amt, 200000); assert.strictEqual(b.explicit, true);
    assert.deepStrictEqual(J(b.lines.map(l => [l.name, l.amount])), [['Josh', 120000], ['Ken', 80000]]);
    assert.strictEqual(b.diff, 0);
  });
  await t('credit lines that do not add up show the difference; newest credit entry wins; bad lines ignored', () => {
    DB = fixture();
    DB.b.bid_notes = [{ kind: 'credit', lines: [{ estimator: 'o3', amount: 1 }] }, { kind: 'credit', lines: [{ estimator: 'o3', amount: 100000 }, { estimator: 'o1', amount: 50000 }, { estimator: '', amount: 5 }, { estimator: 'o2', amount: -3 }, { estimator: 'o4', amount: 'x' }] }];
    const b = rowsOf().find(x => x.id === 'b');
    assert.strictEqual(b.lines.length, 2); assert.strictEqual(b.diff, 50000);
    DB.b.bid_notes = [{ kind: 'credit', lines: [] }];
    assert.strictEqual(rowsOf().find(x => x.id === 'b').explicit, false, 'empty lines = default');
  });
  await t('creditWho: id, first name, nickname either way, unknown stays as typed', () => {
    assert.strictEqual(T.creditWho('o2', OFFICE).name, 'Rob');
    assert.strictEqual(T.creditWho('josh', OFFICE).id, 'o3');
    assert.strictEqual(T.creditWho('Kenny', OFFICE).id, 'o1');
    assert.strictEqual(T.creditWho('Joshua Carlson', OFFICE).id, 'o3');
    assert.strictEqual(T.creditWho('Bo', OFFICE).id, '');
    assert.strictEqual(T.creditWho('Bob', OFFICE).name, 'Bob');
  });
  await t('This year vs All time: count, total, missing count', () => {
    DB = fixture();
    const rows = rowsOf();
    const y = T.awardedView(rows, 2026, ''), all = T.awardedView(rows, null, '');
    // 2026: a 100000, b 200000, c missing, f 30000 (bid_date 2026-10-01), i 12000, z missing
    assert.strictEqual(y.n, 6); assert.strictEqual(y.total, 342000); assert.strictEqual(y.missing, 2);
    assert.strictEqual(all.n, 7); assert.strictEqual(all.total, 392000); assert.strictEqual(all.missing, 2);
  });
  await t('scoreboard: credited amounts, shared job counts once for each estimator, missing not totaled, sorted by total', () => {
    DB = fixture();
    const y = T.awardedView(rowsOf(), 2026, '');
    const E = Object.fromEntries(y.est.map(e => [e.name, e]));
    assert.strictEqual(E.Josh.amt, 120000); assert.strictEqual(E.Josh.n, 1);
    assert.strictEqual(E.Ken.amt, 80000 + 100000 + 12000); assert.strictEqual(E.Ken.n, 3);
    assert.strictEqual(E.Rob.amt, 0); assert.strictEqual(E.Rob.n, 1); assert.strictEqual(E.Rob.miss, 1);
    assert.strictEqual(E.Tony.amt, 30000); assert.strictEqual(E.Tony.n, 2); assert.strictEqual(E.Tony.miss, 1);
    assert.deepStrictEqual(y.est.map(e => e.name), ['Ken', 'Josh', 'Tony', 'Rob']);
  });
  await t('scoreboard lists only estimators with jobs in the selected period (no "0 jobs $0" rows); All time lists everyone with any job', () => {
    DB = fixture();
    const rows = rowsOf();
    const y26 = T.awardedView(rows, 2026, '').est, all = T.awardedView(rows, null, '').est;
    assert(y26.every(e => e.n > 0) && all.every(e => e.n > 0));
    assert.deepStrictEqual(y26.map(e => e.name).sort(), ['Josh', 'Ken', 'Rob', 'Tony']);
    assert.deepStrictEqual(all.map(e => e.name).sort(), ['Josh', 'Ken', 'Rob', 'Tony']);
    const e2025 = T.awardedView(rows, 2025, '');
    assert.strictEqual(e2025.n, 1); assert.deepStrictEqual(e2025.est.map(e => e.name), ['Rob']);
    assert.deepStrictEqual(T.awardedView(rows, 2019, '').est, []);
  });
  await t('estimator filter: only that estimator\'s jobs (shared job shows for both), case-insensitive', () => {
    DB = fixture();
    const rows = rowsOf();
    assert.deepStrictEqual(T.awardedView(rows, 2026, 'Josh').list.map(r => r.id), ['b']);
    assert.deepStrictEqual(T.awardedView(rows, 2026, 'ken').list.map(r => r.id).sort(), ['a', 'b', 'i']);
    assert.strictEqual(T.awardedView(rows, 2026, '').list.length, 6);
  });
  await t('list is newest first by award date (result date, else bid date, else created)', () => {
    DB = fixture();
    const w = rowsOf().map(r => r.when);
    assert.deepStrictEqual(w, w.slice().sort().reverse());
    assert.strictEqual(rowsOf().find(r => r.id === 'f').when, '2026-10-01'); assert.strictEqual(rowsOf().find(r => r.id === 'f').date, '');
  });
  await t('credit entries never show as notes', () => {
    DB = fixture();
    assert.deepStrictEqual(J(T.bidPlainNotes(DB.b.bid_notes)).map(x => x.text), ['hi']);
    assert(/kind!=='credit'/.test(html.match(/function bidPanelHtml[^\n]*/)[0]), 'bid panel hides credit entries');
  });
  await t('creditSave replaces the credit entry, keeps other notes; reset removes it', async () => {
    DB = fixture();
    assert(await T.creditSave(DB.b, [{ estimator: 'o3', amount: 100000 }, { estimator: 'o1', amount: 100000 }], 'Ken'));
    const cr = DB.b.bid_notes.filter(x => x.kind === 'credit');
    assert.strictEqual(cr.length, 1); assert.strictEqual(cr[0].lines[1].amount, 100000); assert.strictEqual(cr[0].by, 'Ken');
    assert.strictEqual(DB.b.bid_notes.filter(x => !x.kind).length, 1);
    assert(await T.creditSave(DB.b, null));
    assert.strictEqual(DB.b.bid_notes.filter(x => x.kind === 'credit').length, 0);
    assert.strictEqual(rowsOf().find(r => r.id === 'b').explicit, false);
  });
  await t('no bid_notes column: credit is kept on this device and still counts', async () => {
    DB = fixture(); delete DB.b.bid_notes; dbErr = new Error("Could not find the 'bid_notes' column of 'jobs' in the schema cache"); dbErr.code = 'PGRST204';
    assert(await T.creditSave(DB.b, [{ estimator: 'o3', amount: 150000 }, { estimator: 'o1', amount: 50000 }]));
    dbErr = null;
    assert(toasts.some(x => /this device only/.test(x)));
    const b = rowsOf().find(r => r.id === 'b');
    assert.strictEqual(b.explicit, true); assert.deepStrictEqual(J(b.lines.map(l => l.amount)), [150000, 50000]);
    assert(await T.creditSave(DB.b, null)); assert.strictEqual(rowsOf().find(r => r.id === 'b').explicit, false);
  });
  await t('alphaBids.setCredit: names / nicknames / ids, sum check, validation', async () => {
    DB = fixture(); DB.b.bid_notes = [{ at: '2026-05-01', text: 'keep' }];
    const r = await T.creditSet('b', [{ estimator: 'Josh', amount: 120000 }, { estimator: 'Kenny', amount: '$80,000' }]);
    assert.strictEqual(r.total, 200000); assert.strictEqual(r.difference, 0); assert.strictEqual(r.jobAmount, 200000);
    assert.deepStrictEqual(J(r.lines), [{ estimator: 'Josh', amount: 120000 }, { estimator: 'Ken', amount: 80000 }]);
    assert.strictEqual(DB.b.bid_notes.length, 2);
    const r2 = await T.creditSet('b', [{ estimator: 'Josh', amount: 100000 }]);
    assert.strictEqual(r2.difference, 100000); assert.strictEqual(DB.b.bid_notes.filter(x => x.kind === 'credit').length, 1);
    await assert.rejects(() => T.creditSet('b', [{ estimator: 'Nobody', amount: 1 }]), /Unknown estimator/);
    await assert.rejects(() => T.creditSet('b', [{ estimator: 'Josh', amount: 'abc' }]), /Bad amount/);
    await assert.rejects(() => T.creditSet('b', [{ estimator: 'Josh', amount: 1 }, { estimator: 'o3', amount: 2 }]), /Each estimator once/);
    const r3 = await T.creditSet('b', null); assert.strictEqual(r3.default, true); assert.strictEqual(DB.b.bid_notes.filter(x => x.kind === 'credit').length, 0);
    assert.strictEqual(DB.b.bid_notes.length, 1, 'other notes kept');
  });
  await t('Summary markup: hero Awarded card, scoreboard, one Year menu, Credit editor, helpers, tips EN+ES', () => {
    assert(html.includes('id="awCard"') && html.includes('id="awBoard"') && html.includes('id="awOpen"'));
    assert(/h\+=heroHtml\(T\);[\s\S]*if\(!T\.n&&!T\.awN\)/.test(src), 'the hero card (Won + scoreboard) shows even with no bids this year');
    assert(html.includes('id="pipeYear"') && html.includes('<option value="all"') && !html.includes('data-awp') && !html.includes('awSeg'), 'one Year menu with All time; the separate Awarded toggles are gone');
    assert(html.includes('amount missing') && html.includes('data-awc') && html.includes('Save credit'));
    assert(/window\.alphaBids=\{[\s\S]*setCredit:creditSet/.test(src));
    const TIPS = vm.runInNewContext('(' + src.match(/const TIPS=(\{[\s\S]*?\n\});/)[1] + ')', {});
    ['#awCard', '#awBoard'].forEach(s => { const x = TIPS.bids.find(y => y[0] === s); assert(x && x[1] && x[2], 'tip ' + s + ' in English and Spanish'); });
  });

  /* ---- duplicates: Ken's real cases ---- */
  const ken = () => ({
    s329: job('s329', { name: '329 - SILOS PARK EAST RETAIL', pm: 'o1', bid_amount: 1150000, gc_name: 'Hogan Construction', result_date: '2026-11-10' }),
    sb1: { id: 'sb1', name: 'Silo Park East Retail (Core & Shell)', stage: 'bid', bid_status: 'won', pm: 'o1', bid_amount: 1150000, gc_name: 'Hogan Construction', bid_date: '2026-09-15', result_date: '2026-10-20' },
    sb2: { id: 'sb2', name: 'Silo Park East Retail (Core & Shell)', stage: 'bid', bid_status: 'won', pm: 'o1', bid_amount: 1120000, gc_name: 'Hogan', bid_date: '2026-09-02' },
    u330: job('u330', { name: '330 - U OF U OR5 HYBRID ROOM UPGRADE', pm: 'o1', bid_amount: 640000, gc_name: 'Big-D Construction', result_date: '2026-11-12' }),
    ub: { id: 'ub', name: 'U of U Health - OR5 Hybrid Room Upgrade', stage: 'bid', bid_status: 'won', pm: 'o1', bid_amount: 640000, gc_name: 'Big-D Construction', bid_date: '2026-10-01' },
  });
  const load = o => { DB = o; return T.awardedAll(Object.values(DB), TD, OFFICE, T.awLocalGet) };
  const ids = a => J(a.map(r => r.id).sort());
  await t('Ken: Silo Park East x3 -> only 329 counts; U of U x2 -> only 330 counts', () => {
    const A = load(ken());
    assert.deepStrictEqual(ids(A.rows), ['s329', 'u330']);
    assert.deepStrictEqual(ids(A.excluded.map(x => x.row)), ['sb1', 'sb2', 'ub']);
    assert(A.excluded.every(x => x.reason === 'auto' && x.under.num));
    assert.strictEqual(T.awardedView(A.rows, 2026, '').total, 1150000 + 640000);
    assert.strictEqual(T.awardedView(A.rows, 2026, '').n, 2);
    assert.strictEqual(A.possible, 0);
  });
  await t('the bid copies of Ken\'s jobs do not reach the scoreboard either', () => {
    const E = T.awardedView(load(ken()).rows, null, '').est;
    assert.deepStrictEqual(J(E.map(e => [e.name, e.n, e.amt])), [['Ken', 2, 1790000]]);
  });
  await t('numbered job + bid copy whose name matches but GC and amount are missing: not left out, both flagged', () => {
    const o = ken(); delete o.ub.gc_name; delete o.ub.bid_amount;
    const A = load(o);
    assert.deepStrictEqual(ids(A.rows).filter(x => x === 'ub' || x === 'u330'), ['u330', 'ub']);
    assert(A.rows.find(r => r.id === 'ub').dup && A.rows.find(r => r.id === 'u330').dup);
    assert.strictEqual(A.possible, 1);
  });
  await t('GC similarity: Hogan = Hogan Construction (key), Big-D Construction != Hogan', () => {
    assert(T.dupGcSame([T.gcKey('Hogan Construction')], [T.gcKey('Hogan')]));
    assert(!T.dupGcSame([T.gcKey('Big-D Construction')], [T.gcKey('Hogan Construction')]));
    assert(!T.dupGcSame([], [T.gcKey('Hogan')]));
  });
  await t('amount equal within 0.5%; zero/missing never equal', () => {
    assert(T.dupAmtSame(640000, 640000)); assert(T.dupAmtSame(640000, 642000)); assert(!T.dupAmtSame(640000, 650000));
    assert(!T.dupAmtSame(null, null)); assert(!T.dupAmtSame(null, 5));
  });
  await t('name tokens: job number, punctuation, plural s and core/shell dropped; Ken\'s names line up', () => {
    assert.deepStrictEqual(J(T.dupToks('329 - SILOS PARK EAST RETAIL')), ['silo', 'park', 'east', 'retail']);
    assert.deepStrictEqual(J(T.dupToks('Silo Park East Retail (Core & Shell)')), ['silo', 'park', 'east', 'retail']);
    assert.deepStrictEqual(J(T.dupToks('330 - U OF U OR5 HYBRID ROOM UPGRADE')), ['u', 'or5', 'hybrid', 'room', 'upgrade']);
    assert.deepStrictEqual(J(T.dupToks('U of U Health - OR5 Hybrid Room Upgrade')), ['u', 'health', 'or5', 'hybrid', 'room', 'upgrade']);
  });
  await t('threshold 0.75: one extra word in 4 passes, 2 of 3 words does not; strong needs GC or amount', () => {
    const P = (a, b, o) => T.dupPair(Object.assign({ toks: T.dupToks(a), gcs: [], amt: null }, o || {}), Object.assign({ toks: T.dupToks(b), gcs: [], amt: null }, o || {}));
    const co = { gcs: ['hogan'] };
    assert.strictEqual(P('Silo Park East Retail', 'Silo Park East Retail Shops', co).cls, 'strong'); // 4/5 = 0.8
    assert.strictEqual(P('Silo Park East Retail', 'Silo Park East Retail Shops').cls, 'weak', 'no GC/amount: only weak');
    assert.strictEqual(P('Silo Park East', 'Silo Park East Retail', co).cls, 'strong'); // 3/4 = 0.75
    assert.strictEqual(P('Smith Clinic', 'Smith Clinic Expansion', co).cls, 'weak'); // 2/3 = 0.67, with GC: weak only
    assert.strictEqual(P('Smith Clinic', 'Smith Clinic Expansion').cls, ''); // loose name and nothing else in common
  });
  await t('weak name without corroboration is no match at all (no noise chip)', () => {
    const a = { toks: T.dupToks('Smith Clinic'), gcs: ['okland'], amt: 1000 }, b = { toks: T.dupToks('Smith Clinic Expansion'), gcs: ['hogan'], amt: 5000 };
    assert.strictEqual(T.dupPair(a, b).cls, '');
  });
  await t('veto: different phase, building, OR number or compass word is never a duplicate, even with the same GC and amount', () => {
    const P = (a, b) => T.dupPair({ toks: T.dupToks(a), gcs: ['hogan'], amt: 1000 }, { toks: T.dupToks(b), gcs: ['hogan'], amt: 1000 }).cls;
    assert.strictEqual(P('Riverside Medical Phase 1', 'Riverside Medical Phase 2'), '');
    assert.strictEqual(P('U of U OR5 Hybrid Room', 'U of U OR6 Hybrid Room'), '');
    assert.strictEqual(P('Silo Park East Retail', 'Silo Park West Retail'), '');
    assert.strictEqual(P('Main St Building A', 'Main St Building B') === 'strong', false);
    assert.strictEqual(P('Silo Park East Retail', 'Silo Park East Retail'), 'strong');
  });
  await t('two different numbered jobs are never merged, even with the same name', () => {
    const A = load({ a: job('a', { name: '310 - ACME WAREHOUSE', bid_amount: 5000, gc_name: 'Hogan' }), b: job('b', { name: '311 - ACME WAREHOUSE', bid_amount: 5000, gc_name: 'Hogan' }) });
    assert.deepStrictEqual(ids(A.rows), ['a', 'b']); assert.strictEqual(A.possible, 0); assert(A.rows.every(r => !r.dup));
  });
  await t('a bid named like "100 Main St" is not a numbered job (needs stage job and a separator)', () => {
    assert.strictEqual(T.dupJobNo({ stage: 'job', name: '329 - SILOS PARK EAST RETAIL' }), '329');
    assert.strictEqual(T.dupJobNo({ stage: 'job', name: '330 U OF U' }), '');
    assert.strictEqual(T.dupJobNo({ stage: 'bid', name: '329 - Silo' }), '');
    assert.strictEqual(T.dupJobNo({ stage: 'job', name: '1000 - Big' }), '');
    assert.strictEqual(T.dupJobNo({ stage: 'job', name: 'Veterans Home' }), '');
  });
  await t('bid copies with no numbered job: the best one counts (amount, newest) and shows possible duplicate; the rest are merged', () => {
    const o = ken(); delete o.s329; const A = load(o);
    assert.deepStrictEqual(ids(A.rows).filter(x => x.startsWith('sb')), ['sb1']);
    const r = A.rows.find(x => x.id === 'sb1');
    assert(r.dup && r.merged && r.absorbed.length === 1 && r.absorbed[0].id === 'sb2');
    assert.deepStrictEqual(J(A.excluded.filter(x => x.row.id === 'sb2').map(x => x.reason)), ['merged']);
    assert.strictEqual(A.possible, 1);
  });
  await t('merged bid copies: one with an amount beats one without', () => {
    const o = ken(); delete o.s329; delete o.sb1.bid_amount; delete o.sb1.result_date; o.sb2.bid_amount = 1150000; o.sb2.result_date = '';
    assert(load(o).rows.some(x => x.id === 'sb2') && !load(o).rows.some(x => x.id === 'sb1'));
  });
  await t('weak matches only get the chip: both counted, group count', () => {
    const A = load({ a: job('a', { name: 'Smith Clinic', gc_name: 'Okland', bid_amount: 1000 }), b: job('b', { name: 'Smith Clinic Expansion', gc_name: 'Okland Construction', bid_amount: 9000 }), c: job('c', { name: 'Veterans Home', bid_amount: 7 }) });
    assert.deepStrictEqual(ids(A.rows), ['a', 'b', 'c']); assert.strictEqual(A.excluded.length, 0);
    assert.strictEqual(A.possible, 1); assert.deepStrictEqual(J(A.groups[0].map(r => r.id).sort()), ['a', 'b']);
    assert(!A.rows.find(r => r.id === 'c').dup);
  });
  await t('explicit link: the bid is out of the count, total and scoreboard even when names, GC and amount all differ', () => {
    const o = ken(); o.ub.name = 'Hybrid OR project'; o.ub.gc_name = 'Other GC'; o.ub.bid_amount = 1;
    assert.strictEqual(load(o).rows.length >= 3, true, 'unlinked: not matched, counted');
    o.ub.bid_notes = [{ at: '2026-11-20', text: 'a note' }, T.linkNote('u330', 'Ken', TD, 't')];
    const A = load(o);
    assert(!A.rows.some(r => r.id === 'ub')); assert.strictEqual(A.excluded.find(x => x.row.id === 'ub').reason, 'link');
    assert.strictEqual(A.rows.find(r => r.id === 'u330').absorbed[0].id, 'ub');
  });
  await t('link: newest entry wins; link to a job that is gone or itself is ignored (bid keeps counting); cycles do not hide both', () => {
    const o = ken(); o.ub.bid_notes = [T.linkNote('s329', 'Ken', TD, 'a'), T.linkNote('u330', 'Ken', TD, 'b')];
    assert.strictEqual(T.bidLink(o.ub.bid_notes).job, 'u330');
    o.ub.bid_notes = [T.linkNote('gone', 'Ken', TD, 'a')]; o.ub.name = 'Hybrid OR project'; o.ub.gc_name = 'x'; o.ub.bid_amount = 3;
    assert(load(o).rows.some(r => r.id === 'ub'), 'missing target: still counted');
    o.ub.bid_notes = [T.linkNote('ub', 'Ken', TD, 'a')]; assert(load(o).rows.some(r => r.id === 'ub'));
    o.ub.bid_notes = [T.linkNote('sb1', 'Ken', TD, 'a')]; o.sb1.bid_notes = [T.linkNote('ub', 'Ken', TD, 'a')];
    const A = load(o); assert(A.rows.some(r => r.id === 'ub') || A.rows.some(r => r.id === 'sb1'), 'a cycle never removes both');
  });
  await t('a link on a bid that was already auto-excluded stays a link (explicit wins in the report)', () => {
    const o = ken(); o.sb1.bid_notes = [T.linkNote('s329', 'Claude', TD, 't')];
    const A = load(o); assert.strictEqual(A.excluded.find(x => x.row.id === 'sb1').reason, 'link');
  });
  await t('linked bid is hidden from the notes list; link entries never show as notes', () => {
    assert.deepStrictEqual(J(T.bidPlainNotes([{ text: 'x' }, T.linkNote('a', 'Ken', TD, 't')])).map(n => n.text), ['x']);
    assert(/kind!=='link'/.test(html.match(/function bidPanelHtml[^\n]*/)[0]), 'bid panel hides link entries');
  });
  await t('linkSave / unlink: one entry, other notes kept; unlink removes it', async () => {
    DB = ken(); DB.ub.bid_notes = [{ at: '2026-10-02', text: 'keep' }];
    assert(await T.linkSave(DB.ub, 'u330', 'Ken')); assert(await T.linkSave(DB.ub, 's329', 'Ken'));
    assert.strictEqual(DB.ub.bid_notes.filter(x => x.kind === 'link').length, 1); assert.strictEqual(T.bidLink(DB.ub.bid_notes).job, 's329');
    assert.strictEqual(DB.ub.bid_notes.filter(x => !x.kind).length, 1);
    assert(await T.linkSave(DB.ub, null)); assert.strictEqual(T.bidLink(DB.ub.bid_notes), null);
  });
  await t('no bid_notes column: the link stays on this device and still counts', async () => {
    DB = ken(); DB.ub.name = 'Hybrid OR project'; DB.ub.gc_name = 'x'; DB.ub.bid_amount = 3; delete DB.ub.bid_notes;
    dbErr = new Error("Could not find the 'bid_notes' column of 'jobs' in the schema cache"); dbErr.code = 'PGRST204';
    assert(await T.linkSave(DB.ub, 'u330')); dbErr = null;
    assert(toasts.some(x => /this device only/.test(x)));
    assert(!T.awardedAll(Object.values(DB), TD, OFFICE, T.awLocalGet).rows.some(r => r.id === 'ub'));
    assert(await T.linkSave(DB.ub, null)); assert(T.awardedAll(Object.values(DB), TD, OFFICE, T.awLocalGet).rows.some(r => r.id === 'ub'));
  });
  await t('credit and link both read from the local fallback', () => {
    DB = ken(); store['crewplans.creditLocal'] = JSON.stringify({ s329: { kind: 'credit', lines: [{ estimator: 'o2', amount: 1150000 }] } });
    store['crewplans.linkLocal'] = JSON.stringify({ ub: T.linkNote('u330', 'Ken', TD, 't') });
    assert.strictEqual(T.awLocalGet('s329').length, 1); assert.strictEqual(T.awLocalGet('ub')[0].kind, 'link');
    delete store['crewplans.creditLocal']; delete store['crewplans.linkLocal'];
  });
  await t('alphaBids.linkBid / unlinkBid: validation and result', async () => {
    DB = ken(); DB.sb1.bid_notes = [{ at: '2026-10-02', text: 'keep' }];
    const r = await T.linkBidSet('sb1', 's329');
    assert.deepStrictEqual(J(r), { bid: 'Silo Park East Retail (Core & Shell)', job: '329 - SILOS PARK EAST RETAIL', linked: true });
    assert.strictEqual(T.bidLink(DB.sb1.bid_notes).by, 'Claude'); assert.strictEqual(DB.sb1.bid_notes.length, 2);
    await assert.rejects(() => T.linkBidSet('sb1', 'sb2'), /not a numbered job/);
    await assert.rejects(() => T.linkBidSet('s329', 'u330'), /numbered job itself/);
    await assert.rejects(() => T.linkBidSet('sb1', 'sb1'), /itself/);
    await assert.rejects(() => T.linkBidSet('nope', 's329'), /No such bid/);
    await assert.rejects(() => T.linkBidSet('sb1', 'nope'), /No such job/);
    const u = await T.unlinkBidSet('sb1'); assert.strictEqual(u.unlinked, true); assert.strictEqual(T.bidLink(DB.sb1.bid_notes), null);
    assert.strictEqual((await T.unlinkBidSet('sb1')).unlinked, false);
  });
  await t('alphaBids.duplicates(): linked, auto-excluded with the fix call, and possible groups', () => {
    const o = ken(); o.sb1.bid_notes = [T.linkNote('s329', 'Claude', TD, 't')];
    o.x = job('x', { name: 'Smith Clinic', gc_name: 'Okland', bid_amount: 1000 }); o.y = { id: 'y', name: 'Smith Clinic Expansion', stage: 'bid', bid_status: 'won', gc_name: 'Okland', bid_amount: 9000, bid_date: '2026-10-01' };
    load(o); const R = T.dupReport();
    assert.deepStrictEqual(J(R.linked.map(x => x.bid.id)), ['sb1']);
    assert.deepStrictEqual(J(R.autoExcluded.map(x => x.bid.id).sort()), ['sb2', 'ub']);
    assert.strictEqual(R.autoExcluded.find(x => x.bid.id === 'ub').fix, "alphaBids.linkBid('ub','u330')");
    assert.strictEqual(R.possible.length, 1); assert.strictEqual(R.possible[0].fix, null);
    assert.strictEqual(R.counted, 4);
  });
  await t('awardBid reuses the same row (no second row is created); markup: chip, banner, Not counted list, Unlink, helpers, tips', () => {
    const f = html.match(/async function awardBid[^\n]*\n[^\n]*\n[^\n]*/)[0];
    assert(!/insert\(/.test(f) && /update\(o\)/.test(f), 'awardBid updates the bid row in place');
    assert(html.includes('possible duplicate') && html.includes('id="awDupB"') && html.includes('id="awEx"') && html.includes('data-unlink') && html.includes('Counted under job'));
    assert(/linkBid:linkBidSet,unlinkBid:unlinkBidSet,duplicates:/.test(src));
    const TIPS = vm.runInNewContext('(' + src.match(/const TIPS=(\{[\s\S]*?\n\});/)[1] + ')', {});
    const x = TIPS.bids.find(y => y[0] === '#awCard'); assert(/never counted twice/.test(x[1]) && /dos veces/.test(x[2]));
  });
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

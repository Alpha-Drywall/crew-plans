// Tests for the Awarded card + estimator scoreboard on the Summary tab: which jobs count as awarded, missing amounts, This year / All time,
// shared credit lines kept in jobs.bid_notes (no new column), default credit = the job's estimator, nickname matching, scoreboard totals,
// estimator filter, credit save / reset / device-only fallback, alphaBids.setCredit rules, tips and the Summary markup.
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
const names = ['num', 'money', 'dayDiff', 'BID_ST', 'BID_NOWORD_DAYS', 'bidNoWord', 'bidStat', 'bidGcs', 'claudeColErr', 'creditNote', 'creditLines', 'creditWho', 'awardAmt', 'awardedRows', 'awKey', 'awardedView', 'awLocal', 'awLocalGet', 'creditSave', 'creditSet', 'bidPlainNotes'];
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
  sb: { from: () => ({ select: () => ({ eq: (k, id) => ({ single: () => DB[id] }) }), update: v => ({ eq: (k, id) => { if (!dbErr) Object.assign(DB[id], v); return v; } }) }) },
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
  await t('scoreboard rows are the same in both periods (the card does not change height)', () => {
    DB = fixture();
    const rows = rowsOf();
    const a = T.awardedView(rows, 2026, '').est.map(e => e.name).sort(), b = T.awardedView(rows, null, '').est.map(e => e.name).sort();
    assert.deepStrictEqual(a, b);
    const e2025 = T.awardedView(rows, 2025, '');
    assert.strictEqual(e2025.n, 1); assert.deepStrictEqual(e2025.est.map(e => e.name).sort(), a);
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
  await t('Summary markup: Awarded card, scoreboard, period toggle, Credit editor, helpers, tips EN+ES', () => {
    assert(html.includes('id="awCard"') && html.includes('id="awBoard"') && html.includes('id="awOpen"'));
    assert(/h\+=awardedHtml\(\);\s*\n\s*if\(!T\.n\)/.test(src), 'awarded cards show even with no bids this year');
    assert(html.includes('data-awp') && html.includes('This year') && html.includes('All time'));
    assert(html.includes('amount missing') && html.includes('data-awc') && html.includes('Save credit'));
    assert(/window\.alphaBids=\{[\s\S]*setCredit:creditSet/.test(src));
    const TIPS = vm.runInNewContext('(' + src.match(/const TIPS=(\{[\s\S]*?\n\});/)[1] + ')', {});
    ['#awCard', '#awBoard'].forEach(s => { const x = TIPS.bids.find(y => y[0] === s); assert(x && x[1] && x[2], 'tip ' + s + ' in English and Spanish'); });
  });
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

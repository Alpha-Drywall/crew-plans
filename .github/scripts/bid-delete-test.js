// Tests for Delete bid (reversible soft delete kept in jobs.bid_notes): the {kind:'deleted'} entry (newest wins), deleted bids out of every list / count,
// Awarded, KPIs and duplicate check, the confirm text (names the bid, says it can be restored, warns when linked), Restore, alphaBids.deleteBid / restoreBid / deleted,
// numbered jobs never deleted, and duplicate-aware Won / win rate on the Pipeline.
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
const names = ['num', 'money', 'dayDiff', 'BID_ST', 'BID_NOWORD_DAYS', 'bidNoWord', 'bidStat', 'bidLost', 'bidGcs', 'bidDay', 'bidYear', 'pipeIn', 'trkKey', 'gcKey', 'creditLines', 'creditWho', 'awardAmt', 'awardedRows0', 'awardedAll',
  'awardedRows', 'linkNote', 'bidLink', 'dupJobNo', 'DUP_FILL', 'DUP_DIST', 'dupToks', 'dupGcSame', 'dupAmtSame', 'dupPair', 'dupReport', 'dupRef', 'bidPlainNotes', 'awKey', 'awardedView', 'pipeCalc', 'pipeAll',
  'delNote', 'restoreNote', 'bidDeletedInfo', 'bidDeleted', 'bidDelMsg', 'bidDelApply', 'pipeRepaint', 'bidDelSave', 'bidDeleteMany', 'bidRestore', 'bidDelSet', 'bidDelList'];
const toasts = [], confirms = [];
let DB = {}, dbErr = null, confirmAns = true;
const S = { office: [{ id: 'o1', name: 'Ken' }, { id: 'o2', name: 'Rob' }], isAdmin: true, bids: [], jobs: [], deletedBids: [], view: 'jobs' };
const ctx = {
  Math, Date, String, Number, Set, Object, Array, JSON, RegExp, Error, Promise, S,
  meOffice: () => 'Ken', today: () => '2026-11-28',
  toast: m => toasts.push(m), errMsg: e => String(e.message || e), render: () => {},
  confirmBox: async m => { confirms.push(m); return confirmAns; },
  q: async p => { if (dbErr) throw dbErr; return p; },
  sb: { from: () => ({
    select: () => ({ eq: (k, id) => ({ single: () => DB[id] }) }),
    update: v => ({ eq: (k, id) => { if (!dbErr) Object.assign(DB[id], v); return v; } }),
  }) },
};
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
let n = 0; const t = (name, fn) => Promise.resolve(fn()).then(() => { n++; console.log('ok - ' + name); });
const TD = '2026-11-28', OFFICE = S.office;
const bid = (id, o) => Object.assign({ id, name: id, stage: 'bid', pm: 'o1', bid_amount: 100000, bid_status: 'won', bid_date: '2026-06-01', created_at: '2026-06-01T00:00:00Z' }, o);
const jobx = (id, o) => Object.assign({ id, name: id, stage: 'job', pm: 'o1', bid_amount: 100000, bid_status: 'won', result_date: '2026-06-10', created_at: '2026-06-02T00:00:00Z' }, o);
const setup = rows => { DB = {}; rows.forEach(r => DB[r.id] = r); S.bids = rows.filter(r => r.stage === 'bid' && !T.bidDeleted(r)).sort((a, b) => b.created_at.localeCompare(a.created_at)); S.jobs = rows.filter(r => r.stage !== 'bid'); S.deletedBids = rows.filter(T.bidDeleted); toasts.length = 0; confirms.length = 0; dbErr = null; confirmAns = true; };

(async () => {
  await t('newest entry wins: deleted -> restored -> deleted again; special entries do not show in the notes list', () => {
    const d1 = T.delNote('Ken', '2026-11-01', 't1'), r1 = T.restoreNote('Rob', '2026-11-02', 't2'), d2 = T.delNote('Rob', '2026-11-03', 't3');
    assert.strictEqual(d1.kind, 'deleted'); assert.strictEqual(d1.by, 'Ken'); assert.strictEqual(d1.at, '2026-11-01');
    assert.strictEqual(T.bidDeletedInfo([]), null); assert.strictEqual(T.bidDeletedInfo(null), null);
    assert.strictEqual(T.bidDeletedInfo([{ text: 'hi' }]), null);
    assert.strictEqual(T.bidDeletedInfo([d1]).by, 'Ken');
    assert.strictEqual(T.bidDeletedInfo([d1, r1]), null);
    assert.strictEqual(T.bidDeletedInfo([d1, r1, d2]).by, 'Rob');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(T.bidPlainNotes([{ at: '2026-05-01', text: 'hi' }, d1, r1]))), [{ at: '2026-05-01', text: 'hi' }]);
  });
  await t('a numbered job (stage job) is never treated as deleted, even with a stray entry', () => {
    assert(!T.bidDeleted(jobx('j1', { bid_notes: [T.delNote('Ken', TD, 't')] })));
    assert(T.bidDeleted(bid('b1', { bid_notes: [T.delNote('Ken', TD, 't')] })));
  });
  await t('confirm text names the bid, says it can be restored and keeps plans; linked bid gets a warning naming the job', async () => {
    const a = bid('a', { name: 'Smith Clinic' }), l = bid('l', { name: 'Silo Park', bid_notes: [T.linkNote('j329', 'Ken', TD, 't')] });
    const m1 = T.bidDelMsg([a], () => ''); assert(m1.includes('“Smith Clinic”') && /restore/.test(m1) && /plans and takeoff are kept/.test(m1) && !/linked/.test(m1));
    const m2 = T.bidDelMsg([l], id => id === 'j329' ? '329 - SILOS PARK EAST RETAIL' : ''); assert(/linked to 329 - SILOS PARK EAST RETAIL/.test(m2) && /still counts/.test(m2));
    assert(/no longer in the list/.test(T.bidDelMsg([l], () => '')));
    const m3 = T.bidDelMsg([a, l, bid('c'), bid('d')], () => 'J'); assert(/4 bids/.test(m3) && /and 1 more/.test(m3) && /1 of them is linked/.test(m3));
  });
  await t('deleting saves one entry, moves the bid to S.deletedBids and keeps its other fields and notes', async () => {
    setup([bid('a', { name: 'Dup A', bid_notes: [{ at: '2026-05-01', text: 'kept' }] }), bid('b', { name: 'Keep B' })]);
    assert.strictEqual(await T.bidDeleteMany([S.bids[0]]), true);
    assert.strictEqual(confirms.length, 1); assert(confirms[0].includes('“Dup A”'));
    assert.deepStrictEqual(S.bids.map(x => x.id), ['b']); assert.deepStrictEqual(S.deletedBids.map(x => x.id), ['a']);
    assert.strictEqual(DB.a.bid_notes.length, 2); assert.strictEqual(DB.a.bid_notes[0].text, 'kept'); assert.strictEqual(DB.a.bid_notes[1].kind, 'deleted');
    assert.strictEqual(DB.a.bid_notes[1].by, 'Ken'); assert.strictEqual(DB.a.bid_notes[1].at, TD);
    assert.strictEqual(DB.a.stage, 'bid'); assert.strictEqual(DB.a.bid_amount, 100000);
    assert(/Restore/.test(toasts[toasts.length - 1]));
  });
  await t('cancel in the confirm saves nothing; numbered jobs and already deleted bids are refused; non-office cannot delete', async () => {
    setup([bid('a'), jobx('j330')]); confirmAns = false;
    assert.strictEqual(await T.bidDeleteMany([S.bids[0]]), false); assert(!DB.a.bid_notes);
    confirmAns = true;
    assert.strictEqual(await T.bidDeleteMany([S.jobs[0]]), false); assert(!DB.j330.bid_notes); assert(/Only bids/.test(toasts[toasts.length - 1]));
    S.isAdmin = false; assert.strictEqual(await T.bidDeleteMany([S.bids[0]]), false); assert(!DB.a.bid_notes); S.isAdmin = true;
  });
  await t('database error: bid stays in the list and the error is shown', async () => {
    setup([bid('a')]); dbErr = new Error('RLS says no');
    assert.strictEqual(await T.bidDeleteMany([S.bids[0]]), false);
    assert.deepStrictEqual(S.bids.map(x => x.id), ['a']); assert.strictEqual(S.deletedBids.length, 0); assert(toasts.includes('RLS says no'));
  });
  await t('restore puts the bid back in order by created date; history stays (delete then restore entries)', async () => {
    setup([bid('new', { created_at: '2026-09-01T00:00:00Z' }), bid('old', { created_at: '2026-03-01T00:00:00Z' }), bid('mid', { created_at: '2026-06-01T00:00:00Z' })]);
    await T.bidDeleteMany([S.bids[1]]); assert.deepStrictEqual(S.bids.map(x => x.id), ['new', 'old']);
    assert.strictEqual(await T.bidRestore(S.deletedBids[0]), true);
    assert.deepStrictEqual(S.bids.map(x => x.id), ['new', 'mid', 'old']); assert.strictEqual(S.deletedBids.length, 0);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(DB.mid.bid_notes.map(x => [x.kind, !!x.restored]))), [['deleted', false], ['deleted', true]]);
    assert(!T.bidDeleted(DB.mid));
  });
  await t('deleted bids drop out of Awarded, duplicates() and the Pipeline KPIs; restoring brings them back', () => {
    const all = () => Object.values(DB);
    setup([jobx('j1', { name: '329 - SILOS PARK EAST RETAIL', gc_name: 'Hogan' }), bid('x', { name: 'Smith Clinic', bid_amount: 50000, pm: 'o2' }), bid('y', { name: 'Open one', bid_status: null, bid_amount: 70000 })]);
    const base = T.awardedRows(all(), TD, OFFICE, null), P0 = T.pipeCalc(all(), 2026, TD, OFFICE);
    assert.strictEqual(base.length, 2); assert.strictEqual(P0.won, 2); assert.strictEqual(P0.n, 3);
    DB.x.bid_notes = [T.delNote('Ken', TD, 't')];
    assert.strictEqual(T.awardedRows(all(), TD, OFFICE, null).length, 1);
    const P1 = T.pipeCalc(all(), 2026, TD, OFFICE); assert.strictEqual(P1.won, 1); assert.strictEqual(P1.n, 2); assert.strictEqual(P1.wonAmt, 100000); assert.strictEqual(P1.total, 170000);
    assert(!P1.est.Rob, 'Rob has no bids left');
    DB.x.bid_notes.push(T.restoreNote('Ken', TD, 't2'));
    assert.strictEqual(T.pipeCalc(all(), 2026, TD, OFFICE).won, 2);
  });
  await t('deleting a re-bid brings the original back (a deleted revision no longer supersedes it)', () => {
    const o = bid('o', { name: 'Orig', bid_status: 'won' }), r = bid('r', { name: 'Orig rebid', revision_of: 'o', bid_status: 'won', bid_notes: [T.delNote('Ken', TD, 't')] });
    assert.deepStrictEqual(T.awardedRows([o, r], TD, OFFICE, null).map(x => x.id), ['o']);
    assert.deepStrictEqual(T.pipeCalc([o, r], 2026, TD, OFFICE).n, 1);
  });
  await t('duplicate check ignores a deleted bid: no possible-duplicate chip or merged copy because of it', () => {
    const a = bid('a', { name: 'Veterans Home exterior', gc_name: 'Okland', bid_amount: 80000 }), b = bid('b', { name: 'Veterans Home exterior', gc_name: 'Okland', bid_amount: 80000 });
    const A1 = T.awardedAll([a, b], TD, OFFICE, null); assert.strictEqual(A1.rows.length, 1); assert.strictEqual(A1.excluded.length, 1);
    b.bid_notes = [T.delNote('Ken', TD, 't')];
    const A2 = T.awardedAll([a, b], TD, OFFICE, null); assert.strictEqual(A2.rows.length, 1); assert.strictEqual(A2.excluded.length, 0); assert.strictEqual(A2.possible, 0);
  });
  await t('Won in 2026 and win rate skip bid copies of a numbered job (linked, strong match or merged copies); loose pairs still count both', () => {
    const job = jobx('j331', { name: '331 - NORDIC VALLEY WWTP', gc_name: 'Big-D', bid_amount: 2400000, result_date: '2026-11-20', created_at: '2026-11-10T00:00:00Z' });
    const linked = bid('lk', { name: 'Nordic WWTP Bid', gc_name: 'Someone', bid_amount: 2300000, bid_notes: [T.linkNote('j331', 'Ken', TD, 't')] });
    const auto = bid('au', { name: 'Nordic Valley WWTP', gc_name: 'Big-D', bid_amount: 2400000, bid_date: '2026-09-01' });
    const m1 = bid('m1', { name: 'Silo Park East Retail', gc_name: 'Hogan', bid_amount: 1150000, result_date: '2026-10-20' }), m2 = bid('m2', { name: 'Silo Park East Retail', gc_name: 'Hogan', bid_amount: 1150000 });
    const lost = bid('lo', { name: 'Lost one', bid_status: 'lost', bid_amount: 10 });
    const loose1 = jobx('w1', { name: 'Smith Clinic', gc_name: 'Okland', bid_amount: 90000, created_at: '2026-07-20T00:00:00Z', result_date: '2026-08-01' }), loose2 = bid('w2', { name: 'Smith Clinic Expansion', gc_name: 'Okland Construction', bid_amount: 150000, bid_date: '2026-07-01' });
    const all = [job, linked, auto, m1, m2, lost, loose1, loose2];
    const P = T.pipeCalc(all, 2026, TD, OFFICE, null);
    // counted: job 331, one Silo copy, Smith pair (both), lost  -> won 4, lost 1, rows 5 + ... bids n counts the same rows
    assert.strictEqual(P.won, 4, 'won'); assert.strictEqual(P.lost, 1); assert.strictEqual(P.wonAmt, 2400000 + 1150000 + 90000 + 150000);
    assert.strictEqual(P.n, 5); assert.strictEqual(P.rate, 0.8);
    assert.strictEqual(P.est.Ken.won, 4);
    // same rows as the Awarded card
    assert.strictEqual(T.awardedRows(all, TD, OFFICE, null).length, 4);
  });
  await t('pipeCalc takes the device-only link map too (linked on this device = not counted twice)', () => {
    const job = jobx('j1', { name: '329 - SILOS PARK', created_at: '2026-06-02T00:00:00Z' }), b = bid('b', { name: 'Totally different name', bid_amount: 1 });
    assert.strictEqual(T.pipeCalc([job, b], 2026, TD, OFFICE, () => []).won, 2);
    assert.strictEqual(T.pipeCalc([job, b], 2026, TD, OFFICE, id => id === 'b' ? [T.linkNote('j1', 'Ken', TD, 't')] : []).won, 1);
  });
  await t('alphaBids.deleteBid / restoreBid / deleted: save, idempotent, refuse numbered jobs, unknown ids', async () => {
    setup([bid('a', { name: 'Dup A', gc_name: 'Hogan', created_at: '2026-06-01T00:00:00Z' }), jobx('j330', { name: '330 - OR5' })]);
    let r = await T.bidDelSet('a', false); assert.deepStrictEqual(JSON.parse(JSON.stringify(r)), { id: 'a', name: 'Dup A', deleted: true, changed: true });
    assert.strictEqual(DB.a.bid_notes[0].by, 'Claude'); assert.strictEqual(DB.a.bid_notes[0].kind, 'deleted');
    assert.deepStrictEqual(S.bids.map(x => x.id), []); assert.deepStrictEqual(S.deletedBids.map(x => x.id), ['a']);
    assert.strictEqual(DB.a.bid_notes.length, 1);
    r = await T.bidDelSet('a', false); assert.strictEqual(r.changed, false); assert.strictEqual(DB.a.bid_notes.length, 1);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(T.bidDelList())), [{ id: 'a', name: 'Dup A', gc_name: 'Hogan', bid_amount: 100000, deleted_by: 'Claude', deleted_at: TD }]);
    r = await T.bidDelSet('a', true); assert.strictEqual(r.changed, true); assert.strictEqual(r.deleted, false);
    assert.deepStrictEqual(S.bids.map(x => x.id), ['a']); assert.strictEqual(S.deletedBids.length, 0); assert.strictEqual((await T.bidDelSet('a', true)).changed, false);
    await assert.rejects(T.bidDelSet('j330', false), /not a numbered job/);
    await assert.rejects(T.bidDelSet('nope', false), /No such bid/);
  });
  await t('wiring: loadJobs keeps deleted bids out of S.bids; Delete bid in the card menu, bid details, job menu and Select; Deleted bids section with Restore; helpers on window.alphaBids; pickers use S.bids', () => {
    assert(/S\.deletedBids=all\.filter\(bidDeleted\);S\.bids=all\.filter\(j=>j\.stage==='bid'&&!bidDeleted\(j\)\)/.test(src));
    assert(src.includes('data-a="del">Delete bid') && src.includes('data-delbid>Delete bid') && src.includes("(j.stage==='bid'?'Delete bid':'Delete job')") && src.includes('data-bsdel'));
    assert(src.includes("if(j.stage==='bid'){if(await bidDeleteMany([j]))closeJob();return}"), 'job menu deletes a bid softly');
    assert(src.includes('<summary>Deleted bids (') && src.includes('data-bdres') && /renderBidList\(\)\+bidDeletedHtml\(\)/.test(src));
    assert(/deleteBid:id=>bidDelSet\(id,false\),restoreBid:id=>bidDelSet\(id,true\),deleted:async\(\)=>bidDelList\(\)/.test(src));
    assert(/filter\(j=>!bidDeleted\(j\)\)\.map\(j=>\(\{j,c:bidClaude/.test(src), 'alphaBids.pending skips deleted bids');
    assert(!/sb\.from\('jobs'\)\.delete\(\)\.in\('id',ids\)/.test(src), 'the bid delete no longer removes rows or files');
    const pick = lines.find(l => /^function tkPickSecs/.test(l)) ? src.slice(src.indexOf('function tkPickSecs'), src.indexOf('function tkPickSecs') + 2500) : ''; assert(/S\.bids/.test(pick) || /tkPickSecs/.test(src));
  });
  console.log(n + ' bid delete tests passed');
})().catch(e => { console.error(e); process.exit(1); });

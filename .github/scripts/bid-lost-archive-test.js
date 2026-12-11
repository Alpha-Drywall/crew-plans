// Tests for the Lost bids archive: a bid marked lost leaves the Bid list in every filter (Open / In review / Results / All) and both My bids and All bids,
// and is listed instead in "Lost bids (N)" folded under the list, newest result first, using the same scope, estimator chip and search as the list.
// Other results (won, didn't bid, no word) stay on the list.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const src = (fs.readFileSync('index.html', 'utf8').match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
function grab(name) {
  const re = new RegExp('^(?:async )?(?:function ' + name + '\\(|const ' + name + '=)');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found in index.html: ' + name);
  let j = i + 1;
  if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
const names = ['BID_ST', 'dayDiff', 'MON3', 'BID_NOWORD_DAYS', 'bidNoWord', 'bidRes', 'bidStat', 'bidFilt', 'bidPh', 'bidComingGroups', 'bidEstSort', 'bidEstNames', 'bidSecs', 'bidCollOn',
  'bidIsLost', 'bidLostSort', 'bidLostHtml', 'bidListHtml'];
const LS = {};
const PM = { o1: 'Ken', o3: 'Josh' };
const S = { myOfficeId: 'o3', bidQ: '', bids: [] };
const ctx = {
  Math, Date, String, Number, Set, Object, Array, JSON, RegExp, S,
  today: () => '2026-12-11', lsGet: k => LS[k] || '', pmName: id => PM[id] || '', estColor: () => '#000',
  bidInRev: () => false, bidMatch: (j, q) => !String(q || '').trim() || String(j.name).toLowerCase().includes(String(q).toLowerCase()),
  num: x => Number(x) || 0, moneyK: x => '$' + x, money: x => '$' + x, shortDay: d => d, vl: e => e, bidGcs: j => j.bid_gcs || [],
  bidCollSt: () => ({ 'all:res': false, 'mine:res': false }), bidCard: j => '<div class="bidc" data-bid="' + j.id + '"></div>',
  esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
};
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
S.bids = [
  { id: 'open1', name: 'OPEN ONE', pm: 'o3', bid_date: '2026-12-20' },
  { id: 'won1', name: 'WON ONE', pm: 'o1', bid_date: '2026-11-01', bid_status: 'won', result_date: '2026-11-20' },
  { id: 'nb1', name: 'NO BID ONE', pm: 'o3', bid_date: '2026-12-01', bid_status: 'nobid' },
  { id: 'lostA', name: 'LOST OLD', pm: 'o3', bid_date: '2026-10-01', bid_status: 'lost', result_date: '2026-10-20', bid_gcs: [{ name: 'ARCO' }], bid_amount: 5000 },
  { id: 'lostB', name: 'LOST NEW', pm: 'o1', bid_date: '2026-11-01', bid_status: 'lost', result_date: '2026-12-05' }];
const onList = h => [...h.split('id="bidLostA"')[0].matchAll(/class="bidc" data-bid="([^"]+)"/g)].map(m => m[1]);
const inArch = h => [...h.matchAll(/data-blost="([^"]+)"/g)].map(m => m[1]);

t('All bids, every filter: lost bids never on the list; both in Lost bids (2), newest result first', () => {
  LS['crewplans.bidView'] = 'all';
  for (const f of ['open', 'rev', 'res', 'all']) {
    LS['crewplans.bidFilt'] = f;
    const h = T.bidListHtml();
    assert.ok(!onList(h).some(id => id.startsWith('lost')), f + ': no lost bid on the list');
    assert.deepStrictEqual(inArch(h), ['lostB', 'lostA'], f + ': archive');
    assert.ok(h.includes('Lost bids (2)'));
  }
});

t('Results and All filters keep won and didn\'t bid on the list', () => {
  LS['crewplans.bidFilt'] = 'all';
  assert.deepStrictEqual(onList(T.bidListHtml()).sort(), ['nb1', 'open1', 'won1']);
  LS['crewplans.bidFilt'] = 'res';
  assert.deepStrictEqual(onList(T.bidListHtml()).sort(), ['nb1', 'won1']);
});

t('My bids: only my lost bid in the archive; estimator chip and search narrow it too', () => {
  LS['crewplans.bidView'] = 'mine'; LS['crewplans.bidFilt'] = 'all';
  assert.deepStrictEqual(inArch(T.bidListHtml()), ['lostA']);
  LS['crewplans.bidView'] = 'all'; LS['crewplans.bidEst'] = 'Ken';
  assert.deepStrictEqual(inArch(T.bidListHtml()), ['lostB']);
  LS['crewplans.bidEst'] = ''; S.bidQ = 'old';
  const h = T.bidListHtml();
  assert.deepStrictEqual(inArch(h), ['lostA']);
  assert.ok(/id="bidLostA" open/.test(h), 'a search opens the archive so a match is seen');
  S.bidQ = '';
});

t('archive row shows estimator, GC, amount and lost date; folded by default; nothing when no lost bids', () => {
  const h = T.bidLostHtml([S.bids[3]], j => PM[j.pm]);
  assert.ok(h.includes('Josh · ARCO · $5000 · Lost 2026-10-20'));
  assert.ok(!/id="bidLostA" open/.test(h));
  assert.strictEqual(T.bidLostHtml([], () => ''), '');
});

t('an empty list (everything lost) still shows the archive', () => {
  const keep = S.bids; S.bids = keep.filter(j => j.bid_status === 'lost');
  LS['crewplans.bidFilt'] = 'open';
  const h = T.bidListHtml();
  assert.ok(h.includes('class="empty"') && h.includes('Lost bids (2)'));
  S.bids = keep;
});

console.log(n + ' tests passed');

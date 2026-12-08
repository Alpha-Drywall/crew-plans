// What's new lines from merged pull requests (Dec 8, Ken: "this what's new line is a pain"): a PR writes its line in its own description
//   whats-new: all | Receipts | Recibos | English | Español
// and the app reads merged PRs from the GitHub API (cached 3 h on the device), so PRs no longer edit WHATS_NEW or the Help hash and never conflict over them.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const L = src.split('\n');
const grab = name => { const i = L.findIndex(l => new RegExp('^(async )?function ' + name + '\\(').test(l)); if (i < 0) throw new Error(name); let j = i + 1; while (/^\s/.test(L[j])) j++; return L.slice(i, j).join('\n'); };
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
const pr = (num, merged, body, base) => ({ number: num, merged_at: merged, base: { ref: base || 'main' }, body });
(async () => {
  const P = vm.runInNewContext(grab('newRemoteParse') + ';newRemoteParse', {});
  await t('parse: merged PRs to main only, one item per whats-new line, both languages, audience', () => {
    const items = P([
      pr(270, '2026-12-08T01:20:00Z', 'Fix\n\nwhats-new: all | Receipts | Recibos | iPhone photos convert now. | Las fotos de iPhone se convierten. \nwhats-new: office | Takeoff | Takeoff | Office line | Línea oficina'),
      pr(271, null, 'whats-new: all | X | X | not merged | no'),
      pr(272, '2026-12-08T02:00:00Z', 'whats-new: all | X | X | other base | no', 'dev'),
      pr(273, '2026-12-08T03:00:00Z', 'no line here')]);
    assert.strictEqual(items.length, 2);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(items[0])), { n: Math.floor(Date.parse('2026-12-08T01:20:00Z') / 1000) * 10, d: '2026-12-08', aud: 'all', area: ['Receipts', 'Recibos'], t: ['iPhone photos convert now.', 'Las fotos de iPhone se convierten.'], pr: 270 });
    assert.strictEqual(items[1].aud, 'office'); assert.strictEqual(items[1].n, items[0].n + 1);
  });
  await t('parse: drops lines with a dollar amount, empty parts, HTML; ignores junk input', () => {
    const items = P([pr(1, '2026-12-08T01:00:00Z', 'whats-new: all | A | A | Costs $40 now | Cuesta $40\nwhats-new: all | A |  | x | y\nwhats-new: all | <b>A</b> | A | <i>ok</i> | ok')]);
    assert.strictEqual(items.length, 1); assert.deepStrictEqual(JSON.parse(JSON.stringify([items[0].area, items[0].t])), [['A', 'A'], ['ok', 'ok']]);
    assert.strictEqual(P(null).length, 0); assert.strictEqual(P({ message: 'rate limited' }).length, 0);
  });
  await t('merge: PR lines join the frozen list once and the Help topics are redone; newer than every frozen line', () => {
    const ctx = { WHATS_NEW: [{ n: 26, aud: 'all', area: ['A', 'A'], t: ['old', 'viejo'] }], HELP_TOPICS: [{ id: 'whatsnew', s: [] }, { id: 'whatsnewoff', s: [] }] };
    vm.runInNewContext(grab('newFor') + '\nconst newHelpSteps=list=>list.slice(0,7).map(x=>[x.area[0]+": "+x.t[0],(x.area[1]||x.area[0])+": "+(x.t[1]||x.t[0])]);\n' + grab('newRemoteMerge') + ';this.M=newRemoteMerge', ctx);
    const it = P([pr(270, '2026-12-08T01:20:00Z', 'whats-new: all | Receipts | Recibos | New | Nuevo\nwhats-new: office | T | T | Off | Of')]);
    ctx.M(it); ctx.M(it);
    assert.strictEqual(ctx.WHATS_NEW.length, 3, 'no duplicates');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.HELP_TOPICS[0].s[0])), ['Receipts: New', 'Recibos: Nuevo'], 'newest first in Help');
    assert.ok(!ctx.HELP_TOPICS[0].s.some(x => /Off/.test(x[0])), 'office line not in the field topic');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.HELP_TOPICS[1].s[0])), ['T: Off', 'T: Of']);
  });
  await t('source: frozen list note, public API, 3 h cache, card waits for the read; keep-test leaves What\'s new out of the Help hash', () => {
    assert.ok(html.includes('NEW LINES DO NOT GO HERE ANY MORE (Dec 8)'));
    assert.ok(html.includes("NEW_REPO_API='https://api.github.com/repos/Alpha-Drywall/crew-plans/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=60'"));
    assert.ok(html.includes('NEW_REMOTE_MS=3*3600e3'));
    assert.ok(html.includes('S.newT=setTimeout(()=>{newRemoteLoad().catch(()=>{}).then(()=>{try{newShow()}catch(e){}})},1200);'));
    assert.ok(fs.readFileSync('.github/scripts/keep-test.js', 'utf8').includes('H.HELP_TOPICS.filter(t => !/^whatsnew/.test(t.id))'));
  });
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('no Chrome in CI'); console.log('skip - no Chrome'); console.log(n + ' tests passed'); return; }
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8');
  try {
    await t('app: a PR line kept on the device shows on the card (field: all lines only) and in Help → What\'s new', async () => {
      const items = [{ n: 17654e9, d: '2026-12-08', aud: 'all', area: ['Receipts', 'Recibos'], t: ['PR line for everyone', 'Para todos'], pr: 270 }, { n: 17654e9 + 1, d: '2026-12-08', aud: 'office', area: ['Takeoff', 'Takeoff'], t: ['PR office line', 'Oficina'], pr: 270 }];
      const init = BASE_INIT + "localStorage.setItem('acv.wnRemote',JSON.stringify({at:Date.now(),items:" + JSON.stringify(items) + "}));localStorage.setItem('acv.newSeen.field','26');localStorage.setItem('acv.viewAs','viewer');\n";
      const pg = await openApp(B, { width: 390, height: 800, app: html, mock: MOCK, init });
      try {
        await pg.wait("typeof S!=='undefined'&&S.viewAs==='viewer'", 15000);
        const txt = await pg.wait("(()=>{const w=document.getElementById('newBox');return w&&w.textContent})()", 10000);
        assert.ok(/PR line for everyone/.test(txt) && !/PR office line/.test(txt), txt);
        await pg.eval("document.querySelector('[data-newhelp]').click()");
        assert.ok(await pg.wait("document.getElementById('helpSheet')&&/PR line for everyone/.test(document.getElementById('helpSheet').textContent)", 4000));
        assert.strictEqual(await pg.eval("localStorage.getItem('acv.newSeen.field')"), String(17654e9 + 1), 'seen = newest line');
        assert.deepStrictEqual(pg.errors, [], 'no page errors');
      } finally { await pg.close(); }
    });
  } finally { await B.close(); }
  console.log(n + ' What\'s new from PR tests passed');
})().catch(e => { console.error(e); process.exit(1); });

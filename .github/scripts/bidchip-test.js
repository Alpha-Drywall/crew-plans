// The "Claude: Bid sheet ready" tag (and the other badges) on a bid card stays inside the card's name column:
// on a phone it never runs under the bid amount / status on the right (Ken, Dec 1 2026 screenshot).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
(async () => {
  await t('source: the tag is capped to its column', () => {
    assert.ok(html.includes('.brevl .bclaude{max-width:100%;overflow:hidden;text-overflow:ellipsis;vertical-align:bottom}'));
  });
  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); console.log(n + ' tests passed'); return; }
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
  try {
    await t('phone (360 / 390 px) and computer: no Claude tag overlaps anything else in its bid card', async () => {
      for (const w of [360, 390, 1280]) {
        const pg = await openApp(B, { width: w, height: 800, app: html, mock: MOCK, init: BASE_INIT + 'window.__wantBig=1;' + SEED });
        try {
          await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
          await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
          await pg.eval("(S.bids||[]).forEach(b=>{b.bid_amount=b.bid_amount||1957758;b.bid_notes=(Array.isArray(b.bid_notes)?b.bid_notes:[]).concat([{kind:'claude',state:'sheet',by:'Claude',at:'2026-12-01',ts:'2026-12-01T20:00:00Z',text:'x'}])});homeGo('bids')");
          await pg.wait("document.querySelectorAll('.bidc .bclaude').length>2", 10000);
          const bad = await pg.eval(`(()=>{const R=e=>e.getBoundingClientRect();const out=[];document.querySelectorAll('.bidc').forEach(c=>{const ch=c.querySelector('.bclaude');if(!ch||!ch.getClientRects().length)return;const g=c.querySelector(':scope>.grow');const r=R(ch),rg=R(g);if(r.right>rg.right+1)out.push('past column: '+c.getAttribute('aria-label'));
            [...c.children].filter(e=>e!==g&&e.getClientRects().length).forEach(e=>{const q=R(e);if(q.width&&r.left<q.right-1&&r.right>q.left+1&&r.top<q.bottom-1&&r.bottom>q.top+1)out.push('overlaps '+e.className)})});return out.slice(0,5)})()`);
          assert.deepStrictEqual(bad, [], 'at ' + w + ' px');
          assert.deepStrictEqual(pg.errors, [], 'no page errors');
        } finally { await pg.close(); }
      }
    });
  } finally { await B.close(); }
  console.log(n + ' bid chip tests passed');
})().catch(e => { console.error(e); process.exit(1); });

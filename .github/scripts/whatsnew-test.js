// Tests for What's new: the WHATS_NEW list (one line per change, English + Spanish, 'all' or 'office'), the card shown once after an update
// (only lines not seen yet, office lines only to office logins, grouped by area, at most 6 lines, See all in Help opens the What's new topics),
// and Help → What's new / What's new for office built from the same list.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { loadHelp } = require('./build-help-doc.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
const a = html.indexOf('/* ===== Help guide ('), b = html.indexOf('/* ===== end Help guide ===== */');
const W = new Function(html.slice(a, b) + '\n;return {WHATS_NEW,NEW_MAX,newAud,newFor,newTop,newGroups,HELP_TOPICS}')();

(async () => {
  await t('list: numbered in order, known area and audience, English and Spanish, no dollars / pay / banked hours', () => {
    assert.ok(W.WHATS_NEW.length >= 4);
    W.WHATS_NEW.forEach((x, i) => {
      assert.strictEqual(x.n, i + 1, 'n counts up by one, newest last: ' + x.n);
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(x.d), 'date ' + x.n);
      assert.ok(['all', 'office'].includes(x.aud), 'audience ' + x.n);
      for (const v of [x.area, x.t]) { assert.strictEqual(v.length, 2); assert.ok(v[0].trim() && v[1].trim() && v[0] !== v[1], 'English and Spanish ' + x.n); }
      const all = x.t.join(' ') + x.area.join(' ');
      assert.ok(!/\$|\bwage|\bpay rate|banked|banco de horas/i.test(all), 'no dollars / pay / banked hours: ' + x.n);
    });
  });
  await t('who gets what: office gets every line, everyone else only "all" lines; only lines not seen yet, newest first', () => {
    assert.strictEqual(W.newAud({ me: { id: 'd' }, isAdmin: true }), 'office');
    assert.strictEqual(W.newAud({ me: { id: 'c', is_anonymous: false } }), 'field', 'foreman');
    assert.strictEqual(W.newAud({ me: { id: 'a', is_anonymous: true }, myRoles: [{ role: 'viewer' }] }), 'field', 'crew');
    assert.strictEqual(W.newAud({ me: { id: 'd' }, realAdmin: true, viewAs: 'viewer' }), 'field', 'office viewing as crew');
    const top = W.newTop();
    assert.strictEqual(W.newFor('office', 0).length, W.WHATS_NEW.length);
    assert.ok(W.newFor('field', 0).length && W.newFor('field', 0).every(x => x.aud === 'all'), 'field never sees office lines');
    assert.deepStrictEqual(W.newFor('office', 0).map(x => x.n), W.WHATS_NEW.map(x => x.n).reverse(), 'newest first');
    assert.strictEqual(W.newFor('office', top).length, 0, 'nothing once seen');
    assert.deepStrictEqual(W.newFor('office', top - 1).map(x => x.n), [top]);
    assert.ok(W.newFor('field', 0).some(x => x.area[0] === 'Detail links') && W.newFor('field', 0).some(x => x.area[0] === 'Plans'));
    assert.ok(!W.newFor('field', 0).some(x => /takeoff|adding links/i.test(x.area[0])));
  });
  await t('card: grouped by area, at most 6 lines, "more" count', () => {
    const fake = Array.from({ length: 9 }, (_, i) => ({ n: 9 - i, aud: 'all', area: [i < 5 ? 'Plans' : 'Detail links', 'x'], t: ['line ' + i, 'linea ' + i] }));
    const g = W.newGroups(fake, 0, W.NEW_MAX);
    assert.strictEqual(W.NEW_MAX, 6);
    assert.deepStrictEqual(g.groups.map(x => x.area), ['Plans', 'Detail links']);
    assert.strictEqual(g.groups.reduce((s, x) => s + x.lines.length, 0), 6);
    assert.strictEqual(g.more, 3);
    assert.strictEqual(W.newGroups(fake, 1, 6).groups[0].lines[0], 'linea 0', 'Spanish');
  });
  await t('Help: What\'s new (field, first) and What\'s new for office come from the list, newest first, at most 7 steps', () => {
    const H = loadHelp(html).HELP_TOPICS, f = H.find(x => x.id === 'whatsnew'), o = H.find(x => x.id === 'whatsnewoff');
    assert.strictEqual(H[0].id, 'whatsnew'); assert.strictEqual(f.aud, 'field'); assert.strictEqual(o.aud, 'office');
    assert.strictEqual(f.s.length, Math.min(7, W.newFor('field', 0).length));
    assert.ok(f.s.every(s => !/^(Takeoff|Adding links):/.test(s[0])), 'no office lines in the field topic');
    assert.ok(o.s.length && o.s.every(s => s[1]), 'office topic in Spanish too');
    { const top = W.newFor('field', 0)[0]; assert.ok(f.s[0][0].startsWith(top.area[0] + ': '), 'newest first'); }
  });

  const { launch, openApp, BASE_INIT } = require('./browser.js');
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8');
  /* BASE_INIT marks everything seen for the other tests (on every load). Here: first load starts with nothing seen, and reloads keep what the app saved. */
  const FRESH = (extra) => "(()=>{const K=['acv.newSeen.office','acv.newSeen.field'];if(!sessionStorage.getItem('wnT')){sessionStorage.setItem('wnT','1');K.forEach(k=>localStorage.removeItem(k));" + (extra || '') +
    "}else K.forEach(k=>{const v=sessionStorage.getItem('s.'+k);v==null?localStorage.removeItem(k):localStorage.setItem(k,v)});" +
    "addEventListener('pagehide',()=>K.forEach(k=>{const v=localStorage.getItem(k);v==null?sessionStorage.removeItem('s.'+k):sessionStorage.setItem('s.'+k,v)}))})();\n";
  const READY = "typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')";
  const card = "(()=>{const w=document.getElementById('newBox');if(!w)return null;return {areas:[...w.querySelectorAll('.newa')].map(e=>e.textContent),lines:w.querySelectorAll('li').length,text:w.textContent}})()";
  try {
    await t('office: card after update with all 4 lines; Got it saves; reload shows nothing; a newer line shows only that one', async () => {
      const pg = await openApp(B, { width: 1280, height: 800, app: html, mock: MOCK, init: BASE_INIT + FRESH() });
      try {
        await pg.wait(READY, 15000);
        const c = await pg.wait(card, 8000);
        /* newest area first; lines 5 to 7 (move, marker shape and color, size) and 9 (resize) are in Detail links */
        /* newest first; the card shows the newest 6 lines (10 to 15, all Detail links), so Takeoff and Plans are not on the card; they are still in Help */
        assert.deepStrictEqual(c.areas, [...new Set(W.newFor('office', 0).slice(0, 6).map(x => x.area[0]))]);
        assert.strictEqual(c.lines, 6); /* the card shows at most 6 lines (the rest is the "more" count) */
        assert.ok(/See all in Help/.test(c.text) && /Got it/.test(c.text));
        const r = await pg.eval("(()=>{const r=document.getElementById('newBox').getBoundingClientRect();return {l:r.left,r:r.right,b:r.bottom,w:innerWidth,h:innerHeight}})()");
        assert.ok(r.l >= 0 && r.r <= r.w && r.b <= r.h, 'card fits on screen');
        await pg.eval("document.querySelector('[data-newok]').click()");
        assert.strictEqual(await pg.eval("document.getElementById('newBox')"), null);
        assert.strictEqual(await pg.eval("localStorage.getItem('acv.newSeen.office')"), String(W.newTop()));
        await pg.eval('location.reload()'); await pg.sleep(300); await pg.wait(READY, 15000); await pg.sleep(2000);
        assert.strictEqual(await pg.eval(card), null, 'no card once seen');
        await pg.eval("localStorage.setItem('acv.newSeen.office','3');location.reload()"); await pg.sleep(300); await pg.wait(READY, 15000);
        const c2 = await pg.wait(card, 8000);
        assert.deepStrictEqual(c2.areas, [...new Set(W.newFor('office', 3).slice(0, 6).map(x => x.area[0]))], 'only the lines not seen yet (4 to 15, newest first; the card shows six)');
        assert.deepStrictEqual(pg.errors, [], 'no page errors');
      } finally { await pg.close(); }
    });
    await t('office: See all in Help opens the guide with both What\'s new topics open', async () => {
      const pg = await openApp(B, { width: 1280, height: 800, app: html, mock: MOCK, init: BASE_INIT + FRESH() });
      try {
        await pg.wait(READY, 15000); await pg.wait(card, 8000);
        await pg.eval("document.querySelector('[data-newhelp]').click()");
        const open = await pg.wait("document.getElementById('helpSheet')&&[...document.querySelectorAll('#helpSheet .helpc.open')].map(e=>e.dataset.hid)", 4000);
        assert.deepStrictEqual(open, ['whatsnew', 'whatsnewoff']);
        assert.ok(await pg.eval("/Wall tags can be hexagons/.test(document.getElementById('helpSheet').textContent)&&/redoes the automatic links/.test(document.getElementById('helpSheet').textContent)"));
        assert.strictEqual(await pg.eval("document.getElementById('newBox')"), null);
        assert.deepStrictEqual(pg.errors, [], 'no page errors');
      } finally { await pg.close(); }
    });
    await t('field (view-only crew, phone): only the "all" lines (Receipts, Plans, Detail links), never takeoff or office lines; Help shows only the field topic', async () => {
      const pg = await openApp(B, { width: 390, height: 800, app: html, mock: MOCK, init: BASE_INIT + FRESH("localStorage.setItem('acv.viewAs','viewer');") });
      try {
        await pg.wait("typeof S!=='undefined'&&S.viewAs==='viewer'", 15000);
        const c = await pg.wait(card, 10000);
        assert.deepStrictEqual(c.areas, [...new Set(W.newFor('field', 0).slice(0, 6).map(x => x.area[0]))]);
        assert.ok(!/takeoff|record|right-click/i.test(c.text), 'no office lines: ' + c.text);
        const r = await pg.eval("(()=>{const r=document.getElementById('newBox').getBoundingClientRect();return {l:r.left,r:r.right,w:innerWidth}})()");
        assert.ok(r.l >= 0 && r.r <= r.w, 'fits a phone');
        await pg.eval("document.querySelector('[data-newhelp]').click()");
        const open = await pg.wait("document.getElementById('helpSheet')&&[...document.querySelectorAll('#helpSheet .helpc.open')].map(e=>e.dataset.hid)", 4000);
        assert.deepStrictEqual(open, ['whatsnew']);
        assert.ok(await pg.eval("!document.querySelector('#helpSheet [data-hid=whatsnewoff]')"), 'office topic hidden');
        assert.strictEqual(await pg.eval("localStorage.getItem('acv.newSeen.field')"), String(W.newTop()));
        assert.strictEqual(await pg.eval("localStorage.getItem('acv.newSeen.office')"), null, 'office lines stay unseen for the office login');
        assert.deepStrictEqual(pg.errors, [], 'no page errors');
      } finally { await pg.close(); }
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

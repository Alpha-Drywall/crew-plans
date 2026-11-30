// The "Send to Claude" request UI is gone from bids (it never made Claude do anything): no Ask Claude / Send to Claude / Cancel request buttons,
// no Create & send to Claude on New bid, no Waiting on Claude, no Claude status box or step row on the bid panel, no Claude chip on bid rows,
// no Claude tips or Help text about it, no alphaBids.pending / claudeStatus. What stays: plain Status (Open / Submitted / Won / Lost), In for review,
// old {kind:'claude'} bid_notes left untouched in the database (shown only as plain lines in Follow-ups & notes), and the pieces the Claude connector reads.
// Part 1: source. Part 2: headless Chrome on the fake back end (bid panel with old Claude notes, New bid form, bid list) at 390 and 1280.
// SHOTS=dir saves screenshots of the bid panel and New bid form.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

/* ---- part 1: source ---- */
{
  for (const s of ['Ask Claude', 'Send to Claude', 'Create & send to Claude', 'Notes for Claude', 'Cancel request', 'Request to Claude', 'Sent to Claude', 'Claude progress', 'Claude chip', 'La etiqueta Claude', 'Crear y enviar a Claude'])
    assert.ok(!html.includes(s), 'index.html still says "' + s + '"');
  // "Waiting on Claude" is only left in CLAUDE_ST, which the connector bundle reads (supabase/functions/mcp/app_lib.js)
  assert.strictEqual(html.split('Waiting on Claude').length - 1, 1, 'Waiting on Claude only in CLAUDE_ST');
  assert.ok(/^const CLAUDE_ST=\[\['waiting','Waiting on Claude'\]/m.test(src));
  ok('no Ask Claude / Send to Claude / Create & send to Claude / Cancel request / Waiting on Claude text left in the app');

  for (const s of ['bclaude', 'bclbar', 'bclsteps', 'bclsub', '.btn.claude', 'btn sm claude', 'data-clsend', 'data-clcancel', 'data-extra', '_extra', 'claude_notes', 'crewplans.claudeReq'])
    assert.ok(!html.includes(s), 'leftover "' + s + '"');
  for (const f of ['claudePanelHtml', 'claudeChip', 'claudeOf', 'claudeAdd', 'claudeNote', 'claudeKey', 'claudeLocalGet', 'claudeLocalAdd'])
    assert.ok(!new RegExp('\\b' + f + '\\b').test(src), 'removed function ' + f + ' is still defined or called');
  assert.ok(!/pending:async\(\)|claudeStatus:|states:CLAUDE_ST/.test(src), 'alphaBids.pending / claudeStatus / states removed');
  assert.ok(/window\.alphaBids=\{/.test(src) && /setCredit:creditSet/.test(src) && /deleteBid:id=>bidDelSet\(id,false\)/.test(src), 'the other alphaBids helpers stay');
  assert.ok(/^function formBox\(title,fields,okLabel='Save',note\)\{/m.test(src), 'formBox has no second (extra) button any more');
  ok('dead CSS, buttons, helpers and alphaBids.pending / claudeStatus removed; other alphaBids helpers kept');

  // kept: what the connector bundles, the plain notes filter, In for review, the bid status pills
  for (const f of ['CLAUDE_ST', 'claudeLabel', 'bidClaude', 'claudeColErr', 'bidPlainNotes'])
    assert.ok(new RegExp('^(?:const ' + f + '=|function ' + f + '\\()', 'm').test(src), f + ' kept');
  assert.ok(src.includes("n.kind!=='claude'"), 'bidPlainNotes still keeps old Claude entries off the bid list rows');
  assert.ok(src.includes('data-revin') && src.includes('data-revdone') && src.includes('In for review'), 'In for review kept');
  assert.ok(/const BID_ST=/.test(src), 'bid status kept');
  const tips = html.slice(html.indexOf('const TIPS='), html.indexOf('const TIPS=') + 60000);
  assert.ok(tips.includes("['#newBid',\"+ New bid: type the name, GC, bid date and estimator, then Create bid."), 'New bid tip rewritten');
  const help = fs.readFileSync('docs/HELP-GUIDE.md', 'utf8');
  assert.ok(!/send to Claude|Ready for your review/i.test(help), 'docs/HELP-GUIDE.md has no Send to Claude text');
  ok('kept: connector pieces, plain notes filter, In for review, bid status; tips and Help rewritten');
}

/* ---- part 2: browser ---- */
const BID = '22222222-2222-4222-8222-222222222222';
const OLD_NOTES = "bid_notes:[{kind:'claude',state:'waiting',by:'Ken',at:'2026-11-25',ts:'2026-11-25T15:00:00Z',text:'GC contact is Bob',req:true},{kind:'claude',state:'split',by:'Claude',at:'2026-11-26',ts:'2026-11-26T15:00:00Z',text:'12 sheets'},{at:'2026-11-27',by:'Ken',text:'Asked Okland for results'}],";
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8');
const MOCK = MOCK0.replace("{id:BID,name:'POSTINOS',stage:'bid',", "{id:BID,name:'POSTINOS',stage:'bid'," + OLD_NOTES);
assert.notStrictEqual(MOCK, MOCK0, 'mock seeded with old Claude notes');
const SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const CLEAN = "document.querySelectorAll('.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const SHOTS = process.env.SHOTS || '';
const BAD = /Ask Claude|Send to Claude|Waiting on Claude|Cancel request|Plans split|Takeoff done|Bid sheet ready|Ready for your review|Create & send/;

(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  try {
    for (const w of [390, 1280]) {
      const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
      try {
        await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
        await pg.eval("lsSet('crewplans.bidView','all');lsSet('crewplans.bidPane','list');lsSet('crewplans.bidFilt','all');homeGo('bids')");
        await pg.wait("!!document.querySelector('main.hm .bidc')", 10000); await pg.sleep(150); await pg.eval(CLEAN);
        const list = await pg.eval("(()=>{const c=document.querySelector('.bidc[data-bid=\"" + BID + "\"]');return {found:!!c,text:c?c.innerText:'',main:document.querySelector('main').innerText,chip:document.querySelectorAll('.bclaude').length}})()");
        assert.ok(list.found, w + ': POSTINOS row shows'); assert.strictEqual(list.chip, 0, w + ': no Claude chip');
        assert.ok(!/Claude/.test(list.main), w + ': bid list says nothing about Claude');
        ok(w + ' px: bid list rows have no Claude chip (bid with old Claude notes)');

        // bid panel
        await pg.eval("bidPanel(S.bids.find(x=>x.id==='" + BID + "'))"); await pg.wait("!!document.querySelector('.bp h2')", 5000); await pg.sleep(150); await pg.eval(CLEAN);
        const p = await pg.eval("(()=>{const b=document.querySelector('.bp');return {text:b.innerText,box:b.querySelectorAll('.bclbar,.bclsteps,[data-clsend],[data-clcancel]').length,rev:!!b.querySelector('[data-revin]'),st:[...b.querySelectorAll('[data-st]')].map(x=>x.textContent),log:[...b.querySelectorAll('.blog li')].map(x=>x.innerText.replace(/\\s+/g,' '))}})()");
        assert.strictEqual(p.box, 0, w + ': no Claude status box or buttons');
        assert.ok(!BAD.test(p.text), w + ': bid panel has no Claude request text: ' + (p.text.match(BAD) || [])[0]);
        assert.ok(p.rev, w + ': In for review button still there');
        assert.ok(['Open', 'Submitted', 'Won', 'Lost'].every(s => p.st.some(x => x.includes(s))), w + ': plain status pills (' + p.st.join(', ') + ')');
        assert.ok(p.log.some(x => x.includes('Asked Okland for results')), w + ': ordinary follow-up still listed');
        assert.ok(p.log.some(x => x.includes('Old Claude request: GC contact is Bob')) && p.log.some(x => x.includes('Old Claude request: 12 sheets')), w + ': old Claude notes kept as plain lines in the notes history (' + p.log.join(' | ') + ')');
        if (SHOTS) await pg.shot(path.join(SHOTS, 'bid-panel-' + w + '.png'));
        const notes = await pg.eval("JSON.stringify(window.__db.jobs.find(x=>x.id==='" + BID + "').bid_notes)");
        assert.strictEqual(JSON.parse(notes).filter(x => x.kind === 'claude').length, 2, w + ': old Claude entries untouched in the database');
        ok(w + ' px: bid panel has no Claude box, steps or buttons; status pills and In for review stay; old notes kept as plain lines and untouched in the data');
        await pg.eval("document.querySelectorAll('.mwrap').forEach(m=>m.close?m.close():m.remove())"); await pg.sleep(150);
        await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove())");

        // New bid form
        await pg.eval("homeGo('bids')"); await pg.wait("!!document.querySelector('#newBid')", 5000); await pg.eval(CLEAN);
        await pg.eval("document.querySelector('#newBid').click()"); await pg.wait("!!document.querySelector('.mwrap form [name=name]')", 5000); await pg.sleep(150); await pg.eval(CLEAN);
        const f = await pg.eval("(()=>{const m=[...document.querySelectorAll('.mwrap')].pop();return {text:m.innerText,btns:[...m.querySelectorAll('.mbtns button')].map(b=>b.textContent.trim()),ta:m.querySelectorAll('textarea').length}})()");
        assert.deepStrictEqual(f.btns, ['Cancel', 'Create bid'], w + ': New bid has only Cancel and Create bid');
        assert.ok(!/Claude/.test(f.text), w + ': New bid form says nothing about Claude');
        assert.strictEqual(f.ta, 0, w + ': no Notes for Claude box');
        if (SHOTS) await pg.shot(path.join(SHOTS, 'new-bid-' + w + '.png'));
        // Create bid still makes a plain bid with no bid_notes
        await pg.eval("(()=>{const m=[...document.querySelectorAll('.mwrap')].pop();m.querySelector('[name=name]').value='NO CLAUDE TEST';m.querySelector('form').requestSubmit()})()");
        await pg.wait("window.__db.jobs.some(x=>x.name==='NO CLAUDE TEST')", 5000);
        const row = JSON.parse(await pg.eval("JSON.stringify(window.__db.jobs.find(x=>x.name==='NO CLAUDE TEST'))"));
        assert.strictEqual(row.stage, 'bid'); assert.ok(!('bid_notes' in row), w + ': new bid has no bid_notes');
        ok(w + ' px: New bid has only Create bid (no Create & send to Claude, no Notes for Claude) and still creates the bid');
        assert.deepStrictEqual(pg.errors, [], 'no page errors');
      } finally { await pg.close(); }
    }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

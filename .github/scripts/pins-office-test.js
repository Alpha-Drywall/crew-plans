// Pins reach the office (Ken + Josh, Dec 10): Issue / Question / Extra work pins on Plans ping the job's PM on Teams (crew-sync pinping.js),
// anyone who can open a pin replies under it, the Pins card on the job's Plans tab lists every pin ("Needs answer" first for the office),
// and the office Jobs home flags jobs with pins to answer. Notes and Punch never ping. Old pins never ping (docs/pin-replies.sql stamps them).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const P = require('../../supabase/functions/crew-sync/pinping.js');
const { launch, openApp, BASE_INIT } = require('./browser.js');

const html = fs.readFileSync('index.html', 'utf8');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
const sql = fs.readFileSync('docs/pin-replies.sql', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const NOW = Date.parse('2026-12-10T20:00:00Z');
const pin = o => Object.assign({ id: 'p1', job_id: 'j', sheet_id: 's', layer: 'plans', kind: 'question', text: 'Backing at A?', photos: ['a.jpg'], status: 'open', punch: false, created_at: '2026-12-10T19:00:00Z', teams_at: null }, o);

/* ---- part 1: server rules (pinping.js) ---- */
{
  assert.ok(P.due(pin(), NOW) && P.due(pin({ kind: 'issue' }), NOW) && P.due(pin({ kind: 'extra' }), NOW), 'issue / question / extra ping');
  assert.ok(!P.due(pin({ kind: 'note' }), NOW), 'notes never ping');
  assert.ok(!P.due(pin({ punch: true, kind: 'issue' }), NOW), 'punch items never ping');
  assert.ok(!P.due(pin({ teams_at: '2026-12-10T19:01:00Z' }), NOW), 'pinged once only');
  assert.ok(!P.due(pin({ layer: 'progress' }), NOW), 'Progress-layer pins never ping');
  assert.ok(!P.due(pin({ status: 'done' }), NOW), 'done pins never ping');
  assert.ok(!P.due(pin({ created_at: '2026-12-05T19:00:00Z' }), NOW), 'older than 3 days: no late flood');
  const set = P.settings(null);
  assert.deepStrictEqual(set.to, ['josh@alpha-drywall.com']);
  assert.deepStrictEqual(P.recipients('PM@Alpha-Drywall.com', set, 'ken@x.com'), ['pm@alpha-drywall.com'], 'the job PM');
  assert.deepStrictEqual(P.recipients('', set, 'ken@x.com'), ['josh@alpha-drywall.com'], 'no PM: the fallback list');
  assert.deepStrictEqual(P.recipients('ken@x.com', P.settings({ cc: ['rob@x.com'] }), 'KEN@x.com'), ['rob@x.com'], 'never the connected login itself; cc added');
  assert.ok(P.settings({ off: true }).off);
  assert.deepStrictEqual(P.route('Ken@x.com', P.settings({ cc: ['rob@x.com'] }), 'ken@x.com'), { teams: ['rob@x.com'], mail: ['ken@x.com'] }, 'the connected login gets an email to itself, not a Teams chat (Ken, Dec 10)');
  assert.strictEqual(P.subject(pin({ text: 'Backing\nat A?' }), { job: '328 - DALLING', sheet: 'A1.02' }), '📍 Question on 328 - DALLING · A1.02: Backing at A?');
  const h = P.html(pin({ text: 'Backing <here>\nplease' }), { job: '330 - U OF U', sheet: 'A1.02', from: 'Pepe' });
  assert.ok(/📍 Question/.test(h) && /330 - U OF U/.test(h) && /A1\.02/.test(h) && /From Pepe · 1 photo</.test(h) && /&lt;here&gt;<br>please/.test(h) && /\?pin=p1"/.test(h), 'message: kind, job, sheet, note (escaped, line breaks), who, photos, link');
  assert.ok(!/\$/.test(h.replace(/\$\{/g, '')), 'no dollar signs');
  ok('server rules: which pins ping, who gets them, the message');
}
{
  assert.ok(/import '\.\/pinping\.js';/.test(ts) && /const PinPing = \(globalThis as any\)\.PinPing;/.test(ts), 'loaded in crew-sync');
  assert.ok(/\} else if \(action === 'pins'\) \{\n[^\n]*\n\s*const \{ data: w, error \} = await u\.auth\.getUser\(auth\);/.test(ts), 'any signed-in user may nudge it (it only reads saved pins)');
  assert.ok(/if \(action === 'pins' \|\| action === 'all'\) \{/.test(ts), 'runs on the scheduled run too');
  assert.ok(/update\(\{ teams_at: at \}\)\.eq\('id', id\)\.is\('teams_at', null\)/.test(ts), 'claimed before posting');
  assert.ok(/contentType: 'html'/.test(ts.slice(ts.indexOf('export async function pingPins'))), 'html body (line breaks kept)');
  assert.ok(/update public\.pins set teams_at = created_at where teams_at is null/.test(sql) && /add column if not exists replies jsonb/.test(sql), 'SQL: replies, and old pins never ping');
  ok('server wiring and SQL');
}
/* pingPins itself, run with a fake Teams and database (needs the TypeScript compiler to strip types; skipped where it is not installed) */
let tsc = null; try { tsc = require('typescript'); } catch (e) { try { tsc = require('/opt/node22/lib/node_modules/typescript'); } catch (e2) { tsc = null; } }
const pend = [];
if (tsc) {
  const src = ts.slice(ts.indexOf('export async function pingPins'), ts.indexOf('export type RcptDb'));
  const js = tsc.transpileModule(src.replace(/^export /, ''), { compilerOptions: { target: 99 } }).outputText;
  const posts = [];
  const mails = [];
  const g = { req: async (m, u, b) => { if (u.startsWith('/me')) return { mail: 'ken@alpha-drywall.com' }; posts.push([u, b]); return {}; }, sendMail: async (from, to, subj, body) => { mails.push([from, to, subj, body]); } };
  const teamsChat = async (g0, to) => { if (to === 'bad@alpha-drywall.com') throw new Error('Forbidden'); return { id: 'chat-' + to }; };
  const pingPins = new Function('PinPing', 'teamsChat', js + '\nreturn pingPins;')(P, teamsChat);
  const rows = [pin({ id: 'a', job_id: 'j1' }), pin({ id: 'b', job_id: 'j2', kind: 'note' }), pin({ id: 'c', job_id: 'j3', kind: 'extra' }), pin({ id: 'd', job_id: 'j1', kind: 'issue' }), pin({ id: 'e', job_id: 'j4' })];
  const set = {}, claimed = new Set(['d']);
  const db = {
    settings: async () => ({ to: ['bad@alpha-drywall.com'] }), pins: async () => rows,
    claim: async (id) => { if (claimed.has(id)) return false; claimed.add(id); return true; }, setPin: async (id, p) => { set[id] = p; },
    job: async (id) => ({ j1: { name: '330 - U OF U', pm: 'o1' }, j3: { name: '331 - NORDIC', pm: null }, j4: { name: '328 - DALLING', pm: 'oK' } })[id], pmEmail: async (pm) => pm === 'oK' ? 'Ken@alpha-drywall.com' : 'pm@alpha-drywall.com',
    sheet: async () => 'A1.02', who: async () => 'Pepe',
  };
  pend.push(pingPins(g, db, '2026-12-10T20:00:00Z').then(out => {
    assert.deepStrictEqual(out.map(o => o.id), ['a', 'c', 'e'], 'notes skipped, a pin another run claimed skipped');
    assert.strictEqual(mails.length, 1, 'one email'); assert.deepStrictEqual([mails[0][0], mails[0][1]], ['ken@alpha-drywall.com', ['ken@alpha-drywall.com']], 'PM = the connected login: emailed to itself');
    assert.ok(/^📍 Question on 328 - DALLING · A1\.02/.test(mails[0][2]) && /\?pin=e"/.test(mails[0][3].html), 'subject and the same note with the link');
    assert.deepStrictEqual(set.e, { teams_to: 'email ken@alpha-drywall.com', teams_err: null }, 'stamped as sent');
    assert.deepStrictEqual(posts.map(p => p[0]), ['/chats/chat-pm@alpha-drywall.com/messages'], 'one post, to the PM');
    assert.strictEqual(posts[0][1].body.contentType, 'html');
    assert.deepStrictEqual(set.a, { teams_to: 'pm@alpha-drywall.com', teams_err: null });
    assert.ok(/Microsoft connection/.test(set.c.teams_err) && set.c.teams_to === null, 'no PM, fallback refused: the error is kept on the pin');
    ok('pingPins: posts once to the PM, skips notes and claimed pins, keeps the error');
  }));
} else console.log('# skip pingPins run: typescript not installed');

/* ---- part 2: the app ---- */
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
const CLEAN = "document.querySelectorAll('.tipb,.tipw,.tip,.ptip,#toasts > *').forEach(e=>e.remove())";
async function clickEl(pg, sel) { const c = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`); assert.ok(c, 'found ' + sel); await pg.click(c[0], c[1]); }
pend.push((async () => {
  const B = await launch();
  try {
    for (const w of [1366, 390]) {
      const tag = 'office ' + w + ' px';
      const pg = await openApp(B, { width: w, height: 900, app: html, mock: MOCK, init: BASE_INIT + SEED });
      try {
        await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
        // a foreman's question (no reply yet), a note, and a question the office already answered
        await pg.eval(`Promise.all([
          sb.from('pins').insert({id:'pq',job_id:'${J0}',sheet_id:'js2',layer:'plans',x:.4,y:.4,kind:'question',text:'Backing at the TV wall?',photos:[],status:'open',created_by:'u-fm0',created_at:new Date().toISOString()}),
          sb.from('pins').insert({id:'pn',job_id:'${J0}',sheet_id:'js2',layer:'plans',x:.5,y:.5,kind:'note',text:'Ladder left here',photos:[],status:'open',created_by:'u-fm0',created_at:new Date().toISOString()}),
          sb.from('pins').insert({id:'pa',job_id:'${J0}',sheet_id:'js1',layer:'plans',x:.5,y:.5,kind:'extra',text:'Extra soffit',photos:[],status:'open',created_by:'u-fm0',replies:[{by:'o1',n:'Ken',o:true,at:new Date().toISOString(),t:'Do it, CO coming'}],created_at:new Date().toISOString()})]).then(()=>1)`);
        // Jobs home: the job is flagged
        await pg.eval('PINS.askAt=0'); const ask = await pg.eval('pinsAskLoad().then(o=>o)');
        assert.strictEqual(ask[J0], 1, tag + ': one pin waiting on the office');
        assert.ok(/1 pin to answer/.test(await pg.eval("dashFlagsHtml({pins:1})")) && /2 pins to answer/.test(await pg.eval("dashFlagsHtml({pins:2})")), tag + ': Jobs home flag');
        // the Plans tab card
        await pg.eval("PINS.jobs={};S.tab='plans';openJob('" + J0 + "')"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#pinsCard')", 10000);
        await pg.wait("/1 need an answer · 3 open · 3 total/.test(document.querySelector('#pinsCard [data-pns]').textContent)", 5000).catch(async e => { throw new Error(e.message + ' got: ' + await pg.eval("document.querySelector('#pinsCard [data-pns]').textContent+' tab '+S.tab")); });
        await pg.eval(CLEAN); await clickEl(pg, '#pinsList'); await pg.wait("!!document.querySelector('.mwrap [data-pid]')", 5000);
        assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('.mwrap [data-pid]')].map(b=>b.dataset.pid)"), ['pq'], tag + ': office opens on Needs answer');
        await clickEl(pg, '.mwrap [data-f=all]'); assert.strictEqual(await pg.eval("document.querySelectorAll('.mwrap [data-pid]').length"), 3, tag + ': All');
        assert.ok(/Do it, CO coming/.test(await pg.eval("document.querySelector('.mwrap [data-pid=pa]').textContent")), tag + ': last reply shows in the list');
        await clickEl(pg, '.mwrap [data-f=ask]');
        // tap it: its sheet opens and the pin opens
        await clickEl(pg, '.mwrap [data-pid=pq]'); await pg.wait("!!V&&V.id==='js2'&&!!document.querySelector('.mwrap [data-rsend]')", 10000);
        assert.ok(/Going to the office on Teams/.test(await pg.eval("document.querySelector('.mwrap [data-tst]').textContent")), tag + ': Teams status line');
        await pg.eval("document.querySelector('.mwrap [data-rtx]').value='Yes, 2x6 at 48 in.'"); await clickEl(pg, '.mwrap [data-rsend]');
        await pg.wait("/Yes, 2x6 at 48 in\\./.test(document.querySelector('.mwrap [data-rpl]').textContent)", 5000);
        const saved = await pg.eval("sb.from('pins').select('*').eq('id','pq').maybeSingle().then(r=>r.data.replies)");
        assert.strictEqual(saved.length, 1); assert.strictEqual(saved[0].o, true); assert.strictEqual(saved[0].t, 'Yes, 2x6 at 48 in.');
        ok(tag + ': Pins card, list (Needs answer / All), tap to the sheet, office reply saved');
        await pg.eval('loadSheetData()'); await pg.wait("(V.pins||[]).some(p=>p.id==='pq'&&(p.replies||[]).length)", 5000);
        const dot = await pg.eval("(()=>{const a=S.isAdmin;S.isAdmin=false;buildPins();const r=!!document.querySelector('#pinLayer .pin.ans[data-id=pq]');S.isAdmin=a;buildPins();return r})()");
        assert.ok(dot, tag + ': field sees a blue dot on a pin the office answered');
        assert.ok(await pg.eval("!document.querySelector('#pinLayer .pin.ans')"), tag + ': no dot for the office itself');
        await pg.eval("document.querySelectorAll('.mwrap').forEach(m=>m.close&&m.close())"); await pg.sleep(200);
        await pg.eval('PINS.askAt=0'); assert.strictEqual((await pg.eval('pinsAskLoad().then(o=>o)'))[J0] || 0, 0, tag + ': answered: off the Jobs home flag');
        // a new Question pin nudges the server; a Note does not
        await pg.eval("window.__calls.length=0");
        for (const [k, want, f] of [['note', 0, .3], ['question', 1, .65]]) {
          await pg.eval(CLEAN); await clickEl(pg, '#modeRow [data-mode=pin]'); await pg.wait("V.mode==='pin'", 3000);
          const c = await pg.eval(`(()=>{const r=V.stage.getBoundingClientRect();return [r.left+r.width*${f},r.top+r.height*${f}]})()`); await pg.click(c[0], c[1]);
          await pg.wait("!!document.querySelector('.mwrap [data-save]')", 5000);
          { const mt = await pg.eval("[...document.querySelectorAll('.mwrap')].map(m=>m.textContent.slice(0,200)).join(' || ')"); assert.ok(/go to the office on Teams/.test(mt), tag + ': new pin says which kinds go on Teams: ' + mt); }
          await pg.eval(`(()=>{const m=[...document.querySelectorAll('.mwrap')].pop();m.querySelector('[data-k=${k}]').click();m.querySelector('[data-text]').value='t ${k}';m.querySelector('[data-save]').click()})()`);
          await pg.sleep(2200);
          assert.strictEqual(await pg.eval("window.__calls.filter(c=>c==='fn:pins').length"), want, tag + ': ' + k + ' nudges the server ' + want + 'x');
        }
        ok(tag + ': a new Question pin asks the server to ping now; a Note does not');
        assert.deepStrictEqual(pg.errors, [], tag + ': no page errors');
      } finally { await pg.close(); }
    }
  } finally { await B.close(); }
})());
Promise.all(pend).then(() => console.log(n + ' tests passed')).catch(e => { console.error(e); process.exit(1); });

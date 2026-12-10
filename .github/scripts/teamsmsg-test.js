// Tests for 💬 Message on Teams (Ken, Dec 10): a quick Teams message from a job (job menu), a foreman's time card and a receipt, office only.
// Teams opens with the message typed in (sent as whoever presses Send); people without an @alpha-drywall.com login get Email / Copy;
// only Teams people (@alpha-drywall.com logins) are listed (Ken, Dec 10); the typed message says what it is about and never carries a dollar amount (it can go to a foreman).
const fs = require('fs');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const path = require('path');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

/* source: the time card button is office only, the receipt button office only and never on your own receipt */
{
  const tc = html.match(/\(S\.isAdmin\?'<button class="btn sm" id="tcMsg">/g) || [];
  assert.strictEqual(tc.length, 2, 'time card 💬 Teams on both layouts, office only');
  assert.ok(/\(A\.all&&!mine&&r\.user_id\?'<button class="btn" data-msg>/.test(html), 'receipt 💬 Teams: office, someone else\'s receipt');
  assert.ok(/\(isAdminRole\(\)\?'<button id="jmenu"/.test(html), 'the job menu (with Message on Teams) stays office only');
  ok('buttons are office only (job menu, time card being viewed, someone else\'s receipt)');
}

const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8');
const FA = "window.__fa=[{user_id:'u-pepe',name:'Jose Adame',email:'Pepe@Alpha-Drywall.com'},{user_id:'u-hugo',name:'Hugo Agua',email:'hugo@gmail.com'}];";
const RPC = "const __r0=sb.rpc.bind(sb);sb.rpc=(n,a)=>n==='foreman_accounts'?Promise.resolve({data:window.__fa,error:null}):__r0(n,a);";
const OPEN = "(async()=>{const j=(S.jobs||[]).find(x=>x.stage!=='bid')||S.jobs[0];window.__db.members.push({job_id:j.id,user_id:'u-juan',role:'editor',name:'Juan Alvarez',joined_at:'2026-12-01'},{job_id:j.id,user_id:'u-pepe',role:'editor',name:'Jose Adame',joined_at:'2026-12-01'});"+
  "window.__db.admins.push({id:'o3',name:'Josh',email:'josh@alpha-drywall.com',user_id:'u-josh'});await openJob(j.id);for(let i=0;i<40&&!(S.view==='job'&&S.job);i++)await new Promise(r=>setTimeout(r,100));return S.job.name})()";
const BOX = `(()=>{const m=document.querySelector('.mwrap');if(!m||!m.querySelector('[data-to]'))return null;const t=m.querySelector('[data-teams]'),ml=m.querySelector('[data-mail]');
  return {opts:[...m.querySelectorAll('[data-to] option')].map(o=>o.textContent),msg:m.querySelector('[data-msg]').value,teams:!t.hidden,href:t.href,mail:!ml.hidden,mhref:ml.href,hint:m.querySelector('[data-hint]').textContent}})()`;

(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); console.log(n + ' tests passed'); return; }
  try {
    const pg = await openApp(B, { width: 1280, height: 900, app: html, mock: MOCK, init: BASE_INIT + FA });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval(RPC + "document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
      const job = await pg.eval(OPEN);
      // job menu → Message on Teams
      await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove());jobMenu()");
      await pg.wait("!!document.querySelector('.mwrap [data-a=msg]')");
      await pg.eval("document.querySelector('.mwrap [data-a=msg]').click()");
      await pg.wait("!!document.querySelector('.mwrap [data-to]')", 8000);
      const a = await pg.eval(BOX);
      assert.ok(/^Jose Adame \(pepe@alpha-drywall\.com\)$/.test(a.opts[0]) && a.opts.some(o => /Josh \(josh@alpha-drywall\.com\)/.test(o)), 'job foreman first, then the office: ' + a.opts.join(' | '));
      assert.ok(!a.opts.some(o => /Juan Alvarez|Hugo Agua|no email|gmail/.test(o)), 'only Teams people (@alpha-drywall.com) are listed: ' + a.opts.join(' | '));
      assert.strictEqual(a.msg, 'Hi Jose, About ' + job + ': ');
      ok('job menu: Message on Teams lists only Teams people (Alpha logins), the job\'s foremen first; the message says which job');
      const b = await pg.eval("(()=>{const t=document.querySelector('.mwrap [data-msg]');t.value+='rock is coming Monday';t.dispatchEvent(new Event('input'));return 1})()") && await pg.eval(BOX);
      assert.ok(b.teams && b.href.startsWith('https://teams.microsoft.com/l/chat/0/0?users=pepe%40alpha-drywall.com&message=Hi%20Jose%2C%20About%20'), b.href);
      assert.ok(/rock%20is%20coming%20Monday$/.test(b.href), 'Teams carries the typed message');
      const c = await pg.eval("(()=>{const s=document.querySelector('.mwrap [data-to]');s.value=[...s.options].findIndex(o=>/Josh/.test(o.textContent));s.dispatchEvent(new Event('change'));return 1})()") && await pg.eval(BOX);
      assert.ok(c.teams && /^Hi Josh, About /.test(c.msg) && /users=josh%40alpha-drywall\.com/.test(c.href), 'greeting follows the person picked');
      ok('Teams opens with the message typed in; picking someone else changes the greeting');
      // computer: the click opens the Teams app (msteams:), with a toast offering Teams on the web
      const app = await pg.eval("(()=>{window.__tl=[];teamsLaunch=u=>window.__tl.push(u);const a=document.querySelector('.mwrap [data-teams]');const web=a.href;a.click();const t=[...document.querySelectorAll('.toast')].map(x=>x.textContent).join('|');return {web,tl:window.__tl,t}})()");
      assert.deepStrictEqual(app.tl, [app.web.replace('https://teams.microsoft.com/', 'msteams:/')], 'computer: opens the Teams app');
      assert.ok(/^msteams:\/l\/chat\/0\/0\?users=josh%40alpha-drywall\.com&message=Hi%20Josh/.test(app.tl[0]) && /Opening the Teams app/.test(app.t) && /Teams on the web/.test(app.t), JSON.stringify(app));
      ok('Teams button opens the installed Teams app on a computer (Teams on the web if it does not open); phones keep the app link');
      // no Teams account: no box, says so
      await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove());msgBox({first:{uid:'u-hugo',name:'Hugo Agua'},about:'x'})");
      await pg.sleep(800);
      assert.ok(!(await pg.eval("!!document.querySelector('.mwrap [data-to]')")), 'no box for someone without Teams');
      ok('someone without an Alpha login: no Teams box');
      // receipt: office looking at Pepe's receipt
      await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove());expView({id:'e9',user_id:'u-pepe',user_name:'Jose Adame',vendor:'Home Depot',date:'2026-12-08',amount:72.69,paid_with:'own',category:'materials',created_at:'2026-12-08T20:00:00Z',updated_at:'2026-12-08T20:00:00Z'})");
      await pg.wait("!!document.querySelector('.mwrap [data-msg]')");
      await pg.eval("document.querySelector('.mwrap [data-msg]').click()");
      await pg.wait("!!document.querySelector('.mwrap [data-to]')", 8000);
      const r = await pg.eval(BOX);
      assert.ok(/^Jose Adame/.test(r.opts[0]) && /^Hi Jose, About your receipt from Home Depot on 12\/8: $/.test(r.msg), r.msg);
      assert.ok(!/\$|72/.test(r.msg) && !/%2472|72\.69/.test(r.href), 'no dollar amount in the message');
      await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove());expView({id:'e8',user_id:S.me.id,user_name:'Ken',vendor:'Lowes',date:'2026-12-08',amount:5,paid_with:'card',category:'materials',created_at:'2026-12-08T20:00:00Z',updated_at:'2026-12-08T20:00:00Z'})");
      await pg.wait("!!document.querySelector('.mwrap [data-x]')");
      assert.ok(!(await pg.eval("!!document.querySelector('.mwrap [data-msg]')")), 'no Teams button on your own receipt');
      ok('receipt: office gets 💬 Teams to the person who turned it in (store and date, no amount); none on your own receipt');
      // time card text
      const t = await pg.eval("msgAboutTc('2026-11-30')");
      assert.strictEqual(t, 'About your time card for pay period 11/30 – 12/13: ');
      ok('time card message names the pay period');
    } finally { await pg.close(); }
    const ph = await openApp(B, { width: 390, height: 844, app: html, mock: MOCK, init: BASE_INIT });
    try {
      await ph.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      const phone = await ph.eval("(()=>{window.__tl=[];teamsLaunch=u=>window.__tl.push(u);const a=document.createElement('a');a.href='https://teams.microsoft.com/l/chat/0/0?users=x%40alpha-drywall.com';document.body.appendChild(a);let p=null;a.addEventListener('click',e=>{p=e.defaultPrevented;e.preventDefault()});a.click();a.remove();return {p,tl:window.__tl.length}})()");
      assert.deepStrictEqual(phone, { p: false, tl: 0 }, 'phone: the https link is left alone (the phone hands it to the Teams app)');
      ok('phone: Teams links left as app links');
    } finally { await ph.close(); }
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

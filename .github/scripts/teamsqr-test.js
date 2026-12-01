// Tests for Teams buttons and the QR code on invites (Ken, Nov 30): Teams only for @alpha-drywall.com people (office invite, job invite box);
// GC, vendor and crew emails without an Alpha account never get one; on a computer the job invite box shows a QR code that opens a text on the
// phone with the invite typed in (SMSTO:), plus Copy message; phones keep Text it and get no QR.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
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
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const names = ['ALPHA_MAIL', 'isAlphaMail', 'teamsUrl', 'smsQrText'];
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { String, encodeURIComponent });
{
  assert.ok(T.isAlphaMail('ken@alpha-drywall.com') && T.isAlphaMail(' Juan@Alpha-Drywall.com '));
  assert.ok(!T.isAlphaMail('juan@gmail.com') && !T.isAlphaMail('rep@lklassoc.com') && !T.isAlphaMail('x@alpha-drywall.com.evil.net') && !T.isAlphaMail(''));
  const u = T.teamsUrl('juan@alpha-drywall.com', 'Hi Juan, open this: https://x/?invite=1&a=2');
  assert.strictEqual(u, 'https://teams.microsoft.com/l/chat/0/0?users=juan%40alpha-drywall.com&message=Hi%20Juan%2C%20open%20this%3A%20https%3A%2F%2Fx%2F%3Finvite%3D1%26a%3D2');
  assert.ok(T.teamsUrl('a@alpha-drywall.com', 'x'.repeat(3000)).length < 1700, 'long messages are cut so the link still opens');
  assert.strictEqual(T.smsQrText('Hello'), 'SMSTO::Hello');
  assert.ok(/MIT license/.test(fs.readFileSync(path.join('lib', 'qrcode.js'), 'utf8')), 'the QR library keeps its MIT header');
  ok('Teams only for @alpha-drywall.com; the Teams link carries the person and the message; the QR text opens a new text message');
}
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111', BID = '22222222-2222-4222-8222-222222222222';
function mockFor(role) {
  if (role === 'office') return MOCK0;
  let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
  m = m.replace('is_anonymous:false}', role === 'viewer' ? 'is_anonymous:true,user_metadata:{pw_set:true}}' : 'is_anonymous:false,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
const memSeed = role => "window.__seedMembers=['" + J0 + "','j331','j318'].map(j=>({job_id:j,user_id:'u-office',role:'" + (role === 'viewer' ? 'viewer' : 'editor') + "',name:'Ken'}));\n";
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
/** the form under a root: every field and data- control (names only, no values that change by the minute), minus the header bits the page row may hold */
const SIG = root => `(()=>{const r=document.querySelector(${JSON.stringify(root)});if(!r)return null;
  return [...r.querySelectorAll('input,select,textarea,button,[data-fday],label>span,.field>span')].filter(e=>!e.closest('.tchd,.pgrow,[data-tcv],.drvw')).map(e=>e.tagName+(e.name?'[name='+e.name+']':'')+(e.type&&e.tagName==='INPUT'?'['+e.type+']':'')+
    [...e.attributes].filter(a=>a.name.startsWith('data-')).map(a=>'['+a.name+']').join('')+(e.tagName==='SPAN'?':'+e.textContent.trim():'')+(e.tagName==='SELECT'?'#'+e.options.length:''))})()`;
async function withApp(B, app, w, role, fn, extra) {
  const init = (role !== 'office' ? memSeed(role) : '') + BASE_INIT + "if(!sessionStorage.getItem('__kt')){sessionStorage.setItem('__kt','1');localStorage.removeItem('acv.pageWidth');" + (extra || '') + "}" + SEED;
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app, mock: mockFor(role), init });
  const boot = async () => { await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN); };
  pg.reload = async () => { await pg.eval('location.reload()'); await pg.sleep(400); await boot(); };
  try { await boot(); return await fn(pg); } finally { await pg.close(); }
}
const clickEl = async (pg, sel) => { const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`); assert.ok(r, 'on screen: ' + sel); await pg.click(r[0], r[1]); };


const OPEN = "(async()=>{const j=(S.jobs||[]).find(x=>x.stage!=='bid')||S.jobs[0];await openJob(j.id);for(let i=0;i<40&&!(S.view==='job'&&S.job);i++)await new Promise(r=>setTimeout(r,100));return !!S.job})()";
(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); console.log(n + ' tests passed'); return; }
  try {
    const d = await withApp(B, html, 1280, 'office', async pg => {
      assert.ok(await pg.eval(OPEN), 'a job is open');
      await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove());shareLink({token:'tok1',name:'Juan',role:'editor'},'juan@alpha-drywall.com')");
      await pg.wait("!!document.querySelector('.mwrap [data-teams]')");
      await pg.wait("!!document.querySelector('.mwrap [data-qr]:not([hidden]) svg')", 8000);
      const r = await pg.eval(`(()=>{const m=document.querySelector('.mwrap'),t=m.querySelector('[data-teams]');const a={teams:!t.hidden,href:t.href,qr:!!m.querySelector('[data-qr] svg'),copym:!!m.querySelector('[data-copym]'),sms:!!m.querySelector('[data-sms]')};
        const e=m.querySelector('[data-em]');e.value='juan@gmail.com';e.dispatchEvent(new Event('input'));a.gmail=t.hidden;return a})()`);
      return r;
    });
    assert.ok(d.teams && /^https:\/\/teams\.microsoft\.com\/l\/chat\/0\/0\?users=juan%40alpha-drywall\.com&message=Hi%20Juan%2C%20You(%27|')re%20invited/.test(d.href), d.href);
    assert.ok(d.gmail, 'a gmail address hides Teams');
    assert.ok(d.qr && d.copym && d.sms, 'computer: QR code, Copy message and Text it');
    ok('job invite box on a computer: Teams for an Alpha email (hidden for others), QR code to text from the phone, Copy message, Text it');
    const p = await withApp(B, html, 390, 'office', async pg => {
      await pg.eval(OPEN);
      await pg.eval("document.querySelectorAll('.mwrap').forEach(e=>e.remove());shareLink({token:'tok1',name:'Juan',role:'editor'},'')");
      await pg.wait("!!document.querySelector('.mwrap [data-sms]')"); await pg.sleep(300);
      return pg.eval("({qr:!!document.querySelector('.mwrap [data-qr]'),teams:!document.querySelector('.mwrap [data-teams]').hidden})");
    });
    assert.deepStrictEqual(p, { qr: false, teams: false }, 'phone: no QR, no Teams until an Alpha email is typed');
    ok('phone: Text it as before, no QR code');
    const o = await withApp(B, html, 1280, 'office', async pg => {
      await pg.eval("window.__db.admins.push({id:'o9',name:'Tony',email:'tony@alpha-drywall.com',user_id:null},{id:'o8',name:'Pat',email:'pat@gmail.com',user_id:null});officeUsers()");
      await pg.wait("!!document.querySelector('.mwrap [data-mail]')", 8000);
      return pg.eval("[...document.querySelectorAll('.mwrap [data-oteams]')].map(a=>a.href)");
    });
    assert.strictEqual(o.length, 1, 'Teams only on the Alpha office user'); assert.ok(/users=tony%40alpha-drywall\.com&message=Hi%20Tony/.test(o[0]), o[0]);
    ok('office users: Teams next to Email steps for an Alpha email only, with the sign-up steps typed in');
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

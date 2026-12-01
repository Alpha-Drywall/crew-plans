// Tests for PO ticket photos and the vendor shortage email (Materials → a PO → the crew copy):
// the ticket list (office tickets on the PO, foremen's ticket rows on their daily report, photos saved with a delivery, "needs checking" until lines are checked in),
// the email (To = vendor contact email, CC = PM and foremen minus the sender, subject, aligned body, no prices), the PO sheet for the clipboard, the daily report
// form keeping ticket rows hidden, and in headless Chrome: Save ticket only (office and foreman), the ticket list into the photo viewer, Email vendor (mailto, clipboard,
// clipboard fallback, Copy email text) and Log it.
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
  if (!lines[i].startsWith('const ') || /=>\{$|\{$/.test(lines[i]) && !/;$/.test(lines[i])) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
const names = ['esc', 'num', 'MAT_UNITS', 'MAT_SYN', 'MAT_STOP', 'matUnit', 'matQ', 'matPO', 'matPOEq', 'MAT_MON', 'matDay', 'matDays', 'matTok', 'matCat', 'matScore',
  'matParseText', 'matCalc', 'matRowText', 'matClean', 'laborNoPos', 'matPoKey', 'PO_ST', 'poKey', 'poLeft', 'poLineDone', 'poGroups', 'poLen', 'poDelRows', 'poHist', 'poRecvTxt',
  'poSideRow', 'poTickets', 'poEmails', 'poOpenLines', 'VEND_STATES', 'VEND_ST', 'vendArea', 'vendTown', 'VEND_TOWNS', 'VEND_NV_MAIN', 'VEND_ID_NEAR', 'vendRe', 'vendJobPlace', 'vendPick', 'poVendor', 'poVendorMail', 'poMailHtml', 'drRead'];
let LANG = 'en';
const ctx = { Math, Date, String, Number, Set, Map, Object, Array, JSON, encodeURIComponent, LOGO_PNG: 'data:image/png;base64,AAAA', vl: (e, s) => LANG === 'es' ? s : e, readRows: (f, k) => k === 'mat' ? [{ text: 'Mud', qty: 3 }] : [], $: () => null, $$: () => [], today: () => '2026-12-04' };
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const plain = x => JSON.parse(JSON.stringify(x));

const M = { lines: [
  { id: 'a1', po: '330-001', sup: 'FBM', item: '362S162-43 STUD 10\'', unit: 'PCS', qty: 400 },
  { id: 'a3', po: '330-001', sup: 'FBM', item: '5/8" DRYWALL 4x12 12\'', unit: 'SHT', qty: 240, price: 14.25 },
  { id: 'b1', po: '330-002', sup: 'LKL', item: 'R-13 BATTS (WALLS)', unit: 'BDL', qty: 30 }],
  pos: { '330001': { path: 'J/po/x-PO.pdf', name: 'PO.pdf', sup: 'FBM', tickets: [{ path: 'J/po/tickets/o1.jpg', at: '2026-12-01T15:00:00Z', by: 'u-ken', name: 'Ken', status: 'needs check' }], emails: [{ at: '2026-12-03T10:00:00Z', by: 'Ken', text: 'Emailed FBM about short, by Ken, Dec 3' }] } } };
const logs = [
  { date: '2026-12-02', name: 'Juan', user_id: 'u-j', materials: [{ text: '362S162-43 STUD 10\'', qty: 400, unit: 'PCS', po: '330-001', line: 'a1', photo: 'J/photos/d1.jpg', at: '2026-12-02T15:00:00Z' },
    { text: '5/8" DRYWALL 4x12 12\'', qty: 160, unit: 'SHT', po: '330-001', line: 'a3', short: true, note: '80 coming Tue', photo: 'J/photos/d1.jpg', at: '2026-12-02T15:00:00Z' }] },
  { date: '2026-12-03', name: 'Juan', user_id: 'u-j', materials: [{ ticket: true, po: '330-001', photo: 'J/po/tickets/f1.jpg', at: '2026-12-03T16:00:00Z' }, { ticket: 'true', po: '330-002', photo: 'J/po/tickets/f2.jpg', at: '2026-12-03T16:05:00Z' },
    { emailed: 'Emailed FBM about short, by Juan, Dec 3', po: '330-001', at: '2026-12-03T17:00:00Z' }, { text: 'Mud', qty: 10, unit: 'BKT' }] }];
const G = () => T.poGroups(T.matCalc(M, logs, '2026-12-04').lines);
const g1 = () => G().find(g => g.po === '330-001');

t('ticket list per PO: office tickets on the PO, foremen\'s ticket rows, photos saved with a delivery; needs checking until lines are checked in after it', () => {
  const L = T.poTickets('330-001', M, logs);
  assert.deepStrictEqual(plain(L.map(x => [x.path, x.status, x.src, x.name])), [
    ['J/po/tickets/o1.jpg', 'checked', 'office', 'Ken'],       // lines were checked in on Dec 2, after it was saved
    ['J/photos/d1.jpg', 'checked', 'delivery', 'Juan'],        // saved with Save delivery: listed once, checked
    ['J/po/tickets/f1.jpg', 'needs check', 'report', 'Juan']]); // ticket only, nothing checked in since
  assert.deepStrictEqual(plain(T.poTickets('330-002', M, logs).map(x => [x.path, x.status])), [['J/po/tickets/f2.jpg', 'needs check']], 'a form re-save keeps ticket as the string "true"');
  const M2 = JSON.parse(JSON.stringify(M)); M2.pos['330001'].tickets.push({ path: 'J/po/tickets/f1.jpg', status: 'checked', checked_by: 'Ken (Claude)', src: 'report' });
  assert.strictEqual(T.poTickets('330-001', M2, logs).find(x => x.path === 'J/po/tickets/f1.jpg').status, 'checked', 'a checked mark on the PO (the Claude check-in) wins');
  assert.deepStrictEqual(plain(T.poTickets('330-001', { lines: M.lines }, [])), [], 'nothing saved yet');
  assert.deepStrictEqual(plain(T.poEmails('330-001', M, logs).map(e => [e.by, e.text])), [['Ken', 'Emailed FBM about short, by Ken, Dec 3'], ['Juan', 'Emailed FBM about short, by Juan, Dec 3']]);
});

t('ticket and email rows never count as received, never match a line, and read plainly on the daily report', () => {
  const C = T.matCalc(M, logs, '2026-12-04');
  assert.deepStrictEqual(plain(C.lines.map(l => [l.id, l.got])), [['a1', 400], ['a3', 160], ['b1', 0]]);
  assert.deepStrictEqual(plain(C.extra.map(x => x.item)), ['Mud'], 'only the real free-text row is unmatched');
  assert.strictEqual(T.matRowText({ ticket: true, po: '330-001', photo: 'p' }), 'Delivery ticket photo (PO 330-001)');
  assert.strictEqual(T.matRowText({ emailed: 'Emailed FBM about short, by Juan, Dec 3', po: '330-001' }), 'Emailed FBM about short, by Juan, Dec 3 (PO 330-001)');
  assert.strictEqual(T.matRowText({ text: 'Mud', qty: 10, unit: 'BKT' }), '10 BKT Mud', 'other rows unchanged');
  assert.ok(T.poSideRow({ ticket: true, po: 'x', photo: 'p' }) && T.poSideRow({ emailed: 'x' }) && !T.poSideRow({ ticket: true, line: 'a1', qty: 1 }) && !T.poSideRow({ text: 'x' }));
});

t('daily report form: ticket / email rows are kept out of the visible rows and saved back with the form', () => {
  const r = T.drRead({ _side: [{ ticket: true, po: '330-001', photo: 'p' }] });
  assert.deepStrictEqual(plain(r.materials), [{ text: 'Mud', qty: 3 }, { ticket: true, po: '330-001', photo: 'p' }]);
  assert.ok(src.includes("form._side=(e&&Array.isArray(e.materials)?e.materials:[]).filter(poSideRow);setRows('mat',(e&&e.materials&&e.materials.filter(r=>!poSideRow(r)))||"), 'fill keeps them aside');
});

t('foremen get the tickets and email log of a PO, never the PO PDF', () => {
  const L = T.laborNoPos({ materials: M, rate: 30 });
  assert.deepStrictEqual(plain(L.materials.pos), { '330001': { tickets: M.pos['330001'].tickets, emails: M.pos['330001'].emails } });
  assert.ok(!JSON.stringify(L.materials.pos).includes('PO.pdf'), 'no PDF path or name');
  assert.ok(M.pos['330001'].path, 'the office copy is untouched');
  assert.ok(!('pos' in T.laborNoPos({ materials: { lines: [], pos: { k: { path: 'a.pdf' } } } }).materials));
  assert.ok(src.includes("M.pos[k]=Object.assign({},M.pos[k],{path,name:"), 'a new PO PDF keeps the tickets and emails on the PO');
});

const VEND = [{ name: 'FBM', email: 'orders@fbm.example', contact: 'Sam Smith', phone: '801-555-0100' }, { name: 'LKL', contact: 'Desk' }];
const JOB = { name: '330 - U OF U OR5 HYBRID ROOM UPGRADE', addr: '50 N Medical Dr, Salt Lake City' };
const H = () => T.poHist(g1(), logs);
const mail = o => T.poVendorMail(Object.assign({ g: g1(), job: JOB, vendors: VEND, hist: H(), tickets: [{ url: 'https://x/sign/files/J/po/tickets/f1.jpg?token=1' }], today: '2026-12-04' }, o));
const qp = (href, k) => { const m = href.match(new RegExp('[?&]' + k + '=([^&]*)')); return m ? decodeURIComponent(m[1]) : null; };

t('email from a foreman: To the vendor contact, CC the PM and the other foreman, never the sender', () => {
  const m = mail({ pm: { name: 'Ken', email: 'ken@alpha-drywall.com', phone: '801-555-0199' }, foremen: [{ name: 'Juan', email: 'juan@alpha.example' }, { name: 'Dave', email: 'dave@alpha.example' }], me: { name: 'Juan', email: 'JUAN@alpha.example' } });
  assert.strictEqual(m.to, 'orders@fbm.example');
  assert.deepStrictEqual(plain(m.cc), ['ken@alpha-drywall.com', 'dave@alpha.example']);
  assert.ok(m.href.startsWith('mailto:orders@fbm.example?cc='));
  assert.strictEqual(qp(m.href, 'cc'), 'ken@alpha-drywall.com,dave@alpha.example');
  assert.strictEqual(qp(m.href, 'subject'), 'Short delivery and open items – U OF U OR5 HYBRID ROOM UPGRADE – PO 330-001');
  assert.strictEqual(qp(m.href, 'body'), m.body);
  assert.deepStrictEqual(plain(m.warn), []);
  assert.strictEqual(m.log, 'Emailed FBM about short, by Juan, Dec 4');
});

t('email from the PM / office: CC the job\'s foremen (with an email login), the PM left off when the PM sends it', () => {
  const m = mail({ pm: { name: 'Ken', email: 'ken@alpha-drywall.com' }, foremen: [{ name: 'Juan', email: 'juan@alpha.example' }, { name: 'Carl', email: '' }], me: { name: 'Ken', email: 'ken@alpha-drywall.com' } });
  assert.deepStrictEqual(plain(m.cc), ['juan@alpha.example']);
  assert.ok(m.warn.some(w => /Carl \(foreman\)/.test(w)), 'a foreman with no email login is named');
  const o = mail({ pm: { name: 'Ken', email: 'ken@alpha-drywall.com' }, foremen: [{ name: 'Juan', email: 'juan@alpha.example' }], me: { name: 'Josh', email: 'josh@alpha.example' } });
  assert.deepStrictEqual(plain(o.cc), ['ken@alpha-drywall.com', 'juan@alpha.example'], 'another office person sends: PM and foremen both on it');
  const f = mail({ pm: { name: 'Ken' }, foremen: [], me: { name: 'Juan' } });
  assert.ok(f.warn.some(w => /No email for Ken \(PM\)/.test(w)), 'a foreman login that can\'t see the PM email is told to add it');
});

t('no vendor email: To is empty and it says so; vendor matched by name', () => {
  const m = mail({ vendors: [{ name: 'LKL', email: 'x@lkl.example' }], pm: {}, foremen: [], me: { name: 'Ken' } });
  assert.strictEqual(m.to, ''); assert.ok(m.href.startsWith('mailto:?subject='));
  assert.ok(m.warn.some(w => /No email for FBM on the vendors list/.test(w)));
  assert.strictEqual(T.poVendor('fbm', VEND).name, 'FBM'); assert.strictEqual(T.poVendor('FBM Salt Lake', VEND).name, 'FBM'); assert.strictEqual(T.poVendor('', VEND), null);
});

t('body: job, ship-to, PO #, each open line aligned (ordered, received, still owed, short note), deliveries, ticket links (7 days), call the PM; no prices', () => {
  const m = mail({ pm: { name: 'Ken', email: 'k@x.example', phone: '801-555-0199' }, foremen: [], me: { name: 'Juan' } });
  const b = m.body;
  ['Hi Sam,', 'Job:      330 - U OF U OR5 HYBRID ROOM UPGRADE', 'Ship to:  50 N Medical Dr, Salt Lake City', 'PO #:     330-001', 'Vendor:   FBM',
    'Delivered: Dec 2, received by Juan', 'Delivery ticket photos (links expire in 7 days):', '  Ticket 1: https://x/sign/files/J/po/tickets/f1.jpg?token=1',
    'Please let us know when these will be delivered. Call Ken at 801-555-0199 before delivery.', 'Alpha Drywall, LLC'].forEach(x => assert.ok(b.includes(x), 'has ' + x));
  const rows = b.split('\n'), hd = rows.find(r => r.startsWith('Item')), ln = rows.find(r => r.startsWith('5/8" DRYWALL'));
  assert.ok(ln, 'the open line'); assert.strictEqual(ln.indexOf('240 SHT'), hd.indexOf('Ordered')); assert.strictEqual(ln.indexOf('160 SHT'), hd.indexOf('Received')); assert.strictEqual(ln.indexOf('80 SHT'), hd.indexOf('Still owed'));
  assert.ok(b.includes('    Short: 80 coming Tue (marked Dec 2 by Juan)'));
  assert.ok(!b.includes('362S162-43 STUD'), 'lines that came in full are left out');
  assert.ok(!/\$|14\.25|price/i.test(b + m.subj + m.href), 'no prices');
  assert.deepStrictEqual(plain(T.poOpenLines(g1()).map(l => l.id)), ['a3']);
  const none = mail({ g: G().find(g => g.po === '330-002'), pm: {}, foremen: [], me: { name: 'Ken' }, hist: [], tickets: [] });
  assert.ok(none.body.includes('Nothing has been received on this PO yet.') && !none.body.includes('Ticket 1'));
});

t('the PO sheet for the clipboard: crew-copy header and lines, what is still owed highlighted, logo, inline styles, no prices', () => {
  const h = T.poMailHtml(g1(), JOB);
  ['PURCHASE ORDER', 'PO # 330-001', 'U OF U OR5 HYBRID ROOM UPGRADE', '>330<', '50 N Medical Dr', 'FBM', 'Still owed', '80 SHT', 'background:#fff1d0', 'data:image/png;base64,AAAA', 'No prices', 'Short: 80 coming Tue'].forEach(x => assert.ok(h.includes(x), 'has ' + x));
  assert.ok(!/class=/.test(h), 'inline styles only (pastes into Outlook / Gmail)');
  assert.ok(!/\$|14\.25|price:/i.test(h.replace(/No prices/g, '')), 'no prices');
});

t('wiring: tickets to <job>/po/tickets (queued offline and allowed in practice like photos), office on the PO via matSave, foremen on their report via poWrite; Log it like the bid follow-up', () => {
  assert.ok(src.includes("paths.push(await putFile(jid+'/po/tickets/'+uuid()+'.jpg',x.blob||await photoFromFile(x.f)))"), 'the converted photo uploads');
  assert.ok(src.includes("/\\/(photos|reports|po\\/tickets)\\//.test(objPath)") && src.includes("/\\/(photos|reports|po\\/tickets)\\//.test(p)?'practice':'block'"));
  const w = src.slice(src.indexOf('async function poTicketWrite('), src.indexOf('/* clipboard:'));
  assert.ok(/if\(matPdfOk\(\)&&navigator\.onLine!==false\)\{[\s\S]*return matSave\(M=>/.test(w) && /status:'needs check'/.test(w), 'office: on the PO');
  assert.ok(w.includes("return poWrite(paths.map(p=>({ticket:true,po:String(g.po||'').slice(0,30),photo:p})),{name:nm})"), 'foremen: on their report');
  assert.ok(src.includes("label:vl('Log it','Registrar'),noUndo:true,ms:20000,fn:()=>poMailLog(g,mm)"));
  assert.ok(src.includes("e.emails=(Array.isArray(e.emails)?e.emails:[]).concat([{at:new Date().toISOString(),by:meOffice(),text}])"));
  assert.ok(src.includes("navigator.clipboard;if(C&&C.write&&typeof ClipboardItem!=='undefined'){const it=new ClipboardItem({'text/html':"), 'rich HTML and plain text on the clipboard');
  assert.ok(src.includes("const ok=await poWrite(rows,{name:nm,file:PO.file,blob:PO.pblob,more:(PO.files||[]).slice(1)})"), 'Save delivery still saves its ticket photo (extra pages listed as tickets)');
  const ui = src.slice(src.indexOf('/* ===== PO ticket photos'), src.indexOf('/* daily log tab */'));
  assert.ok(!/bank/i.test(ui), 'nothing about banked hours');
});

/* ---------------- in the browser ---------------- */
const J0 = '11111111-1111-4111-8111-111111111111';
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8');
function mockFor(role) {
  let m = MOCK0.replace("rpc:async(n)=>({data:", "rpc:async(n,a)=>({data:n==='labor_budget'?((window.__db.job_budget.find(b=>b.job_id===(a&&a.j))||{}).labor||{}):n==='foreman_accounts'?[{user_id:'u-fm2',name:'Dave',email:'dave@alpha.example'}]:")
    .replace('members:[]', 'members:window.__seedMembers||[]').replace("admins:[]", "admins:[{id:'o1',name:'Ken',email:'ken@alpha-drywall.com',user_id:'u-office'}],office_settings:[{key:'vendors',value:[{name:'FBM',email:'orders@fbm.example',contact:'Sam Smith'}]}]");
  if (role === 'foreman') m = m.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('is_anonymous:false}', 'is_anonymous:false,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
const SEED = role => "window.__seedMembers=[{job_id:'" + J0 + "',user_id:'u-office',role:'" + (role === 'foreman' ? 'editor' : 'editor') + "',name:'" + (role === 'foreman' ? 'Juan' : 'Ken') + "'},{job_id:'" + J0 + "',user_id:'u-fm2',role:'editor',name:'Dave'}];\n" +
  "window.__seedBudget=[{job_id:'" + J0 + "',labor:{rate:40,materials:{updated_at:'2026-12-01T00:00:00Z',lines:" + JSON.stringify(M.lines) + "}}}];\n" +
  "window.__seedLogs=[{id:'lg1',job_id:'" + J0 + "',user_id:'u-j',date:'2026-11-02',name:'Juan',materials:" + JSON.stringify(logs[0].materials.map(r => Object.assign({}, r, { at: '2026-11-02T15:00:00Z' }))) + "}];\n";
async function withApp(B, role, fn) {
  const init = SEED(role) + BASE_INIT;
  const pg = await openApp(B, { width: 1100, height: 900, app: html, mock: mockFor(role), init });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded", 15000);
    await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval("openJob('" + J0 + "')"); await pg.wait("S.view==='job'");
    await pg.eval("S.tab='mat';const a=document.querySelector('#app');if(a)a.dataset.tab='';render();loadMat()");
    await pg.wait("matHere()&&!!document.querySelector('[data-pocopy]')", 10000);
    await pg.eval("poOpen(poGroups(matNow().lines).find(g=>g.po==='330-001').key)"); await pg.wait("!!document.querySelector('#poCopy .poppr')");
    await pg.eval("document.querySelectorAll('.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    return await fn(pg);
  } finally { await pg.close(); }
}
const ADD_PHOTOS = k => `(async()=>{const c=document.createElement('canvas');c.width=40;c.height=30;c.getContext('2d').fillRect(0,0,20,20);const b=await new Promise(r=>c.toBlob(r,'image/png'));
  const dt=new DataTransfer();for(let i=0;i<${k};i++)dt.items.add(new File([b],'ticket'+i+'.png',{type:'image/png'}));const inp=document.querySelector('#poPhoto input');inp.files=dt.files;inp.dispatchEvent(new Event('change'));return (PO.files||[]).length})()`;

(async () => {
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; browser checks not run'); console.log(n + ' tests passed'); return; }
  try {
    const office = await withApp(B, 'office', async pg => {
      const o = {};
      o.noTk = await pg.eval("!document.querySelector('#poTk')");
      o.files = await pg.eval(ADD_PHOTOS(2)); await pg.wait("!PO.pbusy&&PO.files.every(x=>x.blob)");
      o.label = await pg.eval("document.querySelector('#poPhoto').innerText.trim()");
      o.tkBtn = await pg.eval("!!document.querySelector('#poTk')");
      await pg.eval("document.querySelector('#poTk').click()");
      await pg.wait("!PO.busy&&((window.__db.job_budget[0].labor.materials.pos||{})['330001']||{}).tickets", 8000);
      o.pos = await pg.eval("JSON.stringify(window.__db.job_budget[0].labor.materials.pos['330001'].tickets.map(t=>[t.path.split('/').slice(0,-1).join('/')+'/ID.jpg',t.status,t.name]))");
      o.keptLabor = await pg.eval("window.__db.job_budget[0].labor.rate===40&&window.__db.job_budget[0].labor.materials.lines.length===3");
      o.cleared = await pg.eval("(PO.files||[]).length===0&&!document.querySelector('#poTk')");
      await pg.wait("document.querySelectorAll('#poTks [data-ptk]').length===3");
      o.tks = await pg.eval("[...document.querySelectorAll('#poTks [data-ptk]')].map(b=>b.innerText.replace(/\\s+/g,' ').trim())");
      await pg.eval("document.querySelector('#poTks [data-ptk]').click()"); await pg.wait("!!document.querySelector('.photoview img')");
      o.viewer = await pg.eval("document.querySelector('.photoview .pvc')?document.querySelector('.photoview .pvc').textContent:''");
      await pg.eval("document.querySelector('.photoview .pvx').click()");
      // Email vendor: mailto + clipboard + paste toast + Log it
      await pg.eval("if(!navigator.clipboard)Object.defineProperty(navigator,'clipboard',{value:{},configurable:true});window.__href='';window.poGoMail=h=>{window.__href=h};window.__clip=null;if(typeof ClipboardItem==='undefined')window.ClipboardItem=class{constructor(o){this.o=o;this.types=Object.keys(o)}async getType(t){return this.o[t]}};navigator.clipboard.write=async items=>{window.__clip=await Promise.all(items[0].types.map(async t=>[t,await (await items[0].getType(t)).text()]))}");
      await pg.eval("document.querySelector('#poMail').click()"); await pg.wait("!!document.querySelector('.mwrap [data-pmo]')");
      o.modal = await pg.eval("document.querySelector('.mwrap').innerText");
      await pg.eval("document.querySelector('.mwrap [data-pmo]').click()");
      await pg.wait("!!window.__href&&!!window.__clip", 5000); await pg.sleep(500);
      o.href = await pg.eval('window.__href'); o.clip = await pg.eval('window.__clip');
      o.toasts = await pg.eval("[...document.querySelectorAll('#toasts .toast')].map(t=>t.innerText)");
      await pg.eval("[...document.querySelectorAll('#toasts .utoast')].find(t=>/Log it as/.test(t.innerText)).querySelector('.tact').click()");
      await pg.wait("!!(window.__db.job_budget[0].labor.materials.pos['330001'].emails||[]).length", 5000);
      o.emails = await pg.eval("JSON.stringify(window.__db.job_budget[0].labor.materials.pos['330001'].emails.map(e=>e.text))");
      await pg.wait("!!document.querySelector('#poMailBox .poeml')"); o.emailShown = await pg.eval("document.querySelector('#poMailBox .poeml').innerText");
      // clipboard not allowed: the email still opens, the toast says the list is in the text
      await pg.eval("window.__href='';navigator.clipboard.write=async()=>{throw new Error('NotAllowed')};navigator.clipboard.writeText=async()=>{throw new Error('NotAllowed')};document.execCommand=()=>false");
      await pg.eval("document.querySelector('#poMail').click()"); await pg.wait("!!document.querySelector('.mwrap [data-pmo]')");
      await pg.eval("document.querySelector('.mwrap [data-pmo]').click()"); await pg.wait("!!window.__href"); await pg.sleep(400);
      o.fallback = await pg.eval("document.querySelector('#toast')?document.querySelector('#toast').innerText:''");
      // Copy email text (phones with no mail app)
      await pg.eval("window.__txt='';navigator.clipboard.writeText=async t=>{window.__txt=t}");
      await pg.eval("document.querySelector('#poMail').click()"); await pg.wait("!!document.querySelector('.mwrap [data-pmc]')");
      await pg.eval("document.querySelector('.mwrap [data-pmc]').click()"); await pg.wait("!!window.__txt");
      o.copied = await pg.eval('window.__txt');
      o.errors = pg.errors.slice();
      return o;
    });
    t('office: Save ticket only (2 pages) goes on the PO, the list shows needs checking, tickets open in the photo viewer', () => {
      const o = office;
      assert.ok(o.noTk, 'no Save ticket only until a photo is taken'); assert.strictEqual(o.files, 2); assert.ok(/2 pages/.test(o.label), o.label); assert.ok(o.tkBtn);
      assert.deepStrictEqual(JSON.parse(o.pos), [['J/po/tickets/ID.jpg'.replace('J', J0), 'needs check', 'Ken'], ['J/po/tickets/ID.jpg'.replace('J', J0), 'needs check', 'Ken']]);
      assert.ok(o.keptLabor, 'other labor keys and the order lines kept'); assert.ok(o.cleared, 'photos cleared after saving');
      assert.deepStrictEqual(o.tks, ['📷 Ticket 1', '📷 Ticket 2 needs checking', '📷 Ticket 3 needs checking'], 'the delivery photo first (checked), then the two new pages');
      assert.strictEqual(o.viewer, '1 / 3', 'the viewer steps through every ticket');
    });
    t('office: Email vendor opens the mailto (To vendor, CC foreman, not the PM who is sending), puts the PO sheet on the clipboard, Log it records it on the PO', () => {
      const o = office;
      assert.ok(/Sending to\s*FBM · main supplier\s*Sam Smith · orders@fbm\.example/.test(o.modal) && /CC: dave@alpha\.example/.test(o.modal), o.modal);
      assert.ok(o.href.startsWith('mailto:orders@fbm.example?cc=dave@alpha.example&subject=Short%20delivery%20and%20open%20items'), o.href);
      assert.ok(!/ken%40|ken@alpha/i.test(o.href.split('&subject')[0]), 'the sender is not copied');
      assert.ok(!/%24|14\.25|price/i.test(o.href), 'no prices');
      const types = o.clip.map(x => x[0]); assert.deepStrictEqual(types.sort(), ['text/html', 'text/plain']);
      assert.ok(o.clip.find(x => x[0] === 'text/html')[1].includes('PURCHASE ORDER') && !/14\.25/.test(o.clip.find(x => x[0] === 'text/html')[1]));
      assert.ok(o.toasts.some(x => /Press Ctrl\+V \(or Paste\) in the email to drop in the PO sheet/.test(x)), JSON.stringify(o.toasts));
      assert.ok(o.toasts.some(x => /Log it as: Emailed FBM about short, by Ken/.test(x)));
      assert.ok(/^\["Emailed FBM about short, by Ken, \w{3} \d+"\]$/.test(o.emails), o.emails);
      assert.ok(/Emailed FBM about short, by Ken/.test(o.emailShown));
      assert.ok(/couldn’t go on the clipboard here; the list of what is owed is in the email text/.test(o.fallback), o.fallback);
      assert.ok(o.copied.startsWith('To: orders@fbm.example\nCC: dave@alpha.example\nSubject: Short delivery and open items – U OF U OR5 HYBRID ROOM UPGRADE – PO 330-001'), o.copied);
      assert.deepStrictEqual(o.errors, []);
    });
    const fm = await withApp(B, 'foreman', async pg => {
      const o = {};
      o.isAdmin = await pg.eval('isAdminRole()');
      await pg.eval(ADD_PHOTOS(1)); await pg.wait("!PO.pbusy&&PO.files.every(x=>x.blob)");
      await pg.eval("document.querySelector('#poTk').click()");
      await pg.wait("window.__db.logs.some(l=>l.user_id==='u-office'&&(l.materials||[]).some(r=>r.ticket))", 8000);
      o.row = await pg.eval("JSON.stringify(window.__db.logs.find(l=>l.user_id==='u-office').materials.map(r=>Object.keys(r).sort().join(',')+'|'+r.po))");
      o.budget = await pg.eval("JSON.stringify(window.__db.job_budget[0].labor.materials.pos||null)");
      await pg.wait("document.querySelectorAll('#poTks [data-ptk]').length===2");
      o.tks = await pg.eval("[...document.querySelectorAll('#poTks [data-ptk]')].map(b=>b.innerText.replace(/\\s+/g,' ').trim())");
      await pg.eval("window.__href='';window.poGoMail=h=>{window.__href=h}");
      await pg.eval("document.querySelector('#poMail').click()"); await pg.wait("!!document.querySelector('.mwrap [data-pmo]')");
      o.modal = await pg.eval("document.querySelector('.mwrap').innerText");
      o.errors = pg.errors.slice();
      return o;
    });
    t('foreman: Save ticket only goes on his own daily report (no job_budget write), shows needs checking; the email names who could not be copied', () => {
      assert.strictEqual(fm.isAdmin, false);
      assert.deepStrictEqual(JSON.parse(fm.row), ['at,photo,po,ticket|330-001']);
      assert.strictEqual(fm.budget, 'null', 'nothing written to job_budget');
      assert.deepStrictEqual(fm.tks, ['📷 Ticket 1', '📷 Ticket 2 needs checking']);
      assert.ok(/Sending to\s*FBM · main supplier\s*Sam Smith · orders@fbm\.example/.test(fm.modal), fm.modal);
      assert.deepStrictEqual(fm.errors, []);
    });
  } finally { await B.close(); }
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

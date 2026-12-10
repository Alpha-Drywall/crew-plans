// Tests for Draft RFI: numbering per job (RFI 001, 002…) kept in job_budget.labor.rfis (only that key changes, re-read and updated_at checked),
// who it is emailed to (To: the GC PM; CC: the PM when a foreman sends, the job's foremen when the office sends), the email and the pasted RFI form,
// Log it (marks it sent, with Undo), Mark answered with the revised sheet that Scan & fix sheets reads as "RFI n", view-only crew can't,
// and the plan sheet viewer only GAINS a Draft RFI button on pins (its tools, pin buttons and pin save are unchanged).
// Pure parts run in a vm; the screens run in headless Chrome on the fake back end (skipped when there is no Chrome, required in CI).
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
let n = 0;
const ok = m => { n++; console.log('ok - ' + m); };
const J = x => JSON.parse(JSON.stringify(x));

/* ---------------- pure ---------------- */
const names = ['num', 'clamp', 'esc', 'sheetNo', 'DOC_RE', 'docInfo', 'RFI_ST', 'rfiNo', 'rfiClean', 'rfiNext', 'rfiIsOpen', 'rfiMerge', 'rfiTitleOf', 'rfiWhere', 'rfiCrop', 'RFI_MON', 'rfiDay', 'rfiSheetHits', 'rfiWho', 'rfiMail', 'rfiHtml'];
const P = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { vl: en => en, LOGO_PNG: 'data:image/png;base64,LOGO', Math, Date, String, Number, Object, Array, JSON, Map, Set, RegExp, encodeURIComponent });

{
  assert.strictEqual(P.rfiNo(1), 'RFI 001'); assert.strictEqual(P.rfiNo(12), 'RFI 012'); assert.strictEqual(P.rfiNo(1234), 'RFI 1234');
  assert.strictEqual(P.rfiNext([]), 1); assert.strictEqual(P.rfiNext(null), 1);
  assert.strictEqual(P.rfiNext([{ id: 'a', n: 1 }, { id: 'b', n: 4 }, { id: 'c', n: 2 }]), 5, 'highest number + 1 (a gap is not reused)');
  assert.deepStrictEqual(J(P.rfiClean([null, 'x', [], { id: 'a' }, { n: 2 }, { id: 'b', n: 2 }])), [{ id: 'b', n: 2 }], 'junk entries dropped');
  const now = '2026-11-30T17:00:00.000Z';
  const L0 = [{ id: 'a', n: 1, title: 'One', at: '2026-11-01T10:00:00Z', by: 'Ken', by_id: 'u1', status: 'sent' }];
  const a = P.rfiMerge(L0, { id: 'new', title: 'Two', question: 'Q?', by: 'Juan', by_id: 'u2' }, now);
  assert.strictEqual(a.rec.n, 2); assert.strictEqual(a.rec.status, 'draft'); assert.strictEqual(a.rec.at, now); assert.strictEqual(a.list.length, 2);
  assert.strictEqual(L0.length, 1, 'the list passed in is not changed');
  const b = P.rfiMerge(a.list, { id: 'a', n: 9, title: 'One (edited)', at: 'x', by: 'Someone else', status: 'answered' }, now);
  assert.deepStrictEqual([b.rec.n, b.rec.title, b.rec.at, b.rec.by, b.rec.by_id, b.rec.status, b.list.length], [1, 'One (edited)', '2026-11-01T10:00:00Z', 'Ken', 'u1', 'answered', 2], 'an edit keeps its number, start time and who started it');
  assert.strictEqual(P.rfiMerge(b.list, { id: 'c' }, now).rec.n, 3);
  assert.strictEqual(P.rfiIsOpen({ status: 'draft' }) && P.rfiIsOpen({ status: 'sent' }) && !P.rfiIsOpen({ status: 'answered' }) && !P.rfiIsOpen({ status: 'closed' }), true);
  assert.strictEqual(P.rfiTitleOf('Head of wall at corridor? Deflection track not shown.'), 'Head of wall at corridor');
  ok('numbering: RFI 001, 002… per job, next = highest + 1, an edit keeps its number, who and when; the list passed in is never changed');
}
{
  const job = { name: '330 - U OF U OR5 HYBRID ROOM UPGRADE', gc_email: 'pm@bigd.com, super@bigd.com' };
  const members = [{ user_id: 'fm1', role: 'editor', name: 'Juan' }, { user_id: 'fm2', role: 'editor', name: 'Dave' }, { user_id: 'crew', role: 'viewer', name: 'Carl' }, { user_id: 'u-ken', role: 'editor', name: 'Ken' }, { user_id: 'fm3', role: 'editor', name: 'No email' }];
  const accounts = [{ user_id: 'fm1', email: 'juan@alpha.com' }, { user_id: 'fm2', email: 'dave@alpha.com' }, { user_id: 'crew', email: 'carl@alpha.com' }, { user_id: 'u-ken', email: 'ken@alpha.com' }];
  const off = P.rfiWho(job, { office: true, members, accounts, officeIds: ['u-ken'], meEmail: 'ken@alpha.com' });
  assert.deepStrictEqual(J(off.to), ['pm@bigd.com'], 'To: the first GC address');
  assert.deepStrictEqual(J(off.cc), ['juan@alpha.com', 'dave@alpha.com'], 'office sends: CC the foremen (editors with an email), not view-only crew, not office people');
  assert.deepStrictEqual(J(off.notes), []);
  const fm = P.rfiWho(job, { office: false, pmEmail: 'ken@alpha.com', pmName: 'Ken', meEmail: 'juan@alpha.com' });
  assert.deepStrictEqual([J(fm.to), J(fm.cc)], [['pm@bigd.com'], ['ken@alpha.com']], 'foreman sends: CC the job\'s PM');
  const fm2 = P.rfiWho({ name: 'X' }, { office: false, pmName: 'Ken' });
  assert.deepStrictEqual([J(fm2.to), J(fm2.cc)], [[], []]);
  assert.ok(fm2.notes.some(x => /Ken's email/.test(x)) && fm2.notes.some(x => /No GC email/.test(x)), 'no PM email / no GC email: says so, blank To');
  assert.ok(P.rfiWho(job, { office: true, members: [], accounts }).notes.some(x => /No foreman/.test(x)));
  assert.deepStrictEqual(J(P.rfiWho(job, { office: false, pmEmail: 'me@alpha.com', meEmail: 'ME@alpha.com' }).cc), [], 'never CC yourself');
  ok('who: To = GC PM (first GC email, blank with a note when none); CC = the PM when a foreman sends, the job\'s foremen when the office sends');
}
{
  const job = { name: '330 - U OF U OR5' };
  const r = { n: 3, title: 'Head of wall', question: 'Is the deflection track 2" or 3"?\nDetail 5/A501 doesn\'t say.', answer_suggested: '3" slotted track', loc: 'Corridor 210, grid C-4', needed_by: '2026-12-07', at: '2026-11-30T17:00:00Z', sheet_name: 'A1.01 - FIRST FLOOR PLAN' };
  const mm = P.rfiMail(r, job, { to: ['pm@bigd.com'], cc: ['juan@alpha.com', 'dave@alpha.com'], sender: 'Ken VanSickle', links: [{ label: 'Sheet picture', url: 'https://x/s.jpg?token=1' }, { label: 'Photo 1', url: 'https://x/p.jpg?token=2' }] });
  assert.strictEqual(mm.subj, 'RFI 003 – 330 - U OF U OR5 – Head of wall');
  assert.ok(mm.href.startsWith('mailto:pm@bigd.com?cc=juan@alpha.com%2Cdave@alpha.com&subject='), mm.href.slice(0, 90));
  assert.strictEqual(decodeURIComponent(mm.href.split('&body=')[1]), mm.body);
  for (const s of ['Job: 330 - U OF U OR5', 'RFI #: RFI 003', 'Date: Nov 30, 2026', 'Response needed by: Dec 7, 2026', 'Sheet: A1.01 - FIRST FLOOR PLAN', 'Location: Corridor 210, grid C-4', 'Question:\nIs the deflection track 2" or 3"?', 'Suggested answer:\n3" slotted track',
    'Pictures (these links work for 7 days):\nSheet picture: https://x/s.jpg?token=1\nPhoto 1: https://x/p.jpg?token=2', 'Thank you,\nKen VanSickle\nAlpha Drywall, LLC']) assert.ok(mm.body.includes(s), 'body has ' + s);
  assert.ok(!/\n\n\n/.test(mm.body));
  assert.ok(mm.text.startsWith('To: pm@bigd.com\nCC: juan@alpha.com, dave@alpha.com\nSubject: RFI 003 – 330 - U OF U OR5 – Head of wall\n\n'), 'Copy email text');
  assert.strictEqual(mm.log, 'Emailed RFI 003 to pm@bigd.com');
  const bare = P.rfiMail({ n: 1, question: 'Which board in the shaft?' }, job, { to: [], cc: [] });
  assert.ok(bare.href.startsWith('mailto:?subject=RFI%20001') && !/cc=/.test(bare.href) && !/Suggested|Pictures|Sheet:|Location:/.test(bare.body), 'blank To, no CC, optional lines left out');
  assert.strictEqual(bare.subj, 'RFI 001 – 330 - U OF U OR5 – Which board in the shaft');
  const h = P.rfiHtml(r, job, { to: ['pm@bigd.com'], sender: 'Ken VanSickle', snap: 'data:image/jpeg;base64,SNAP', links: [{ label: 'Photo 1', url: 'https://x/p.jpg?a=1&b=2' }] });
  for (const s of ['data:image/png;base64,LOGO', 'REQUEST FOR INFORMATION', 'RFI 003', 'Head of wall', 'Is the deflection track 2&quot; or 3&quot;?', '3&quot; slotted track', 'src="data:image/jpeg;base64,SNAP"', 'Dec 7, 2026', 'Ken VanSickle, Alpha Drywall, LLC', 'href="https://x/p.jpg?a=1&amp;b=2"'])
    assert.ok(h.includes(s), 'RFI form has ' + s);
  assert.ok(!/<script|class=/.test(h), 'inline styles only, no scripts');
  ok('email: subject "RFI 00n – job – title", To / CC in the mailto, plain-text body with sheet, location, question, suggested answer, needed by, 7-day picture links and sender; rich RFI form with logo and sheet picture');
}
{
  const c = P.rfiCrop(3600, 2400, 0.5, 0.5); assert.deepStrictEqual([c.w, c.h, c.sx, c.sy, c.px, c.py], [1080, 810, 1260, 795, 540, 405], 'centred on the pin');
  const e = P.rfiCrop(3600, 2400, 0.99, 0.01); assert.ok(e.sx + e.w <= 3600 && e.sy === 0 && e.px > e.w / 2, 'kept inside the sheet at a corner');
  const s = P.rfiCrop(300, 200, 0.5, 0.5); assert.ok(s.w <= 300 && s.h <= 200 && s.sx === 0);
  assert.strictEqual(P.rfiWhere(0.8, 0.2), 'upper right of the sheet'); assert.strictEqual(P.rfiWhere(0.5, 0.9), 'lower center of the sheet'); assert.strictEqual(P.rfiWhere(null, 1), '');
  const sheets = [{ id: 'a', name: 'RFI 03 - HEAD OF WALL', is_current: true }, { id: 'b', name: 'RFI 3R1 - REVISED', is_current: true }, { id: 'c', name: 'RFI 13', is_current: true }, { id: 'd', name: 'ASI 3', is_current: true }, { id: 'e', name: 'RFI 3', is_current: false }, { id: 'f', name: 'A1.01 - FLOOR PLAN', is_current: true }];
  assert.deepStrictEqual(P.rfiSheetHits({ n: 3 }, sheets).map(x => x.id), ['a', 'b'], 'RFI 3 pages (any revision), current only, not RFI 13 or ASI 3');
  assert.deepStrictEqual(P.rfiSheetHits({ n: 7 }, sheets), []);
  ok('sheet picture crop (centred, inside the sheet), pin spot in words, answer pages Scan & fix sheets reads as RFI n');
}
{
  const calls = [], saved = [];
  const ctx = { vl: en => en, rfiNo: P.rfiNo, rfiMe: () => 'Ken', rfiCardPaint: () => calls.push('paint'), toast: (msg, act) => { calls.push({ msg, act }); return act; },
    rfiPut: async (jid, rec) => { saved.push([jid, J(rec)]); return Object.assign({ n: 4 }, rec); }, Date, Object };
  vm.runInNewContext(grab('rfiLogToast') + ';globalThis.lt=rfiLogToast', Object.assign(ctx, { globalThis: ctx }));
  const act = ctx.lt('j1', { id: 'r4', n: 4, status: 'draft' }, { to: ['pm@gc.com'], cc: ['juan@alpha.com'] });
  assert.strictEqual(act.label, 'Log it'); assert.strictEqual(act.noUndo, true); assert.ok(act.ms >= 15000);
  assert.ok(/Sent it\? Log RFI 004 as sent/.test(calls[0].msg)); assert.strictEqual(saved.length, 0, 'nothing logged until Log it is tapped');
  const send = grab('rfiSend'); assert.ok(send.includes('rfiOpenMail(mm.href)') && send.includes('rfiLogToast(j.id,r,mm)') && !/rfiPut/.test(send), 'Email RFI opens the email and offers Log it; it never marks the RFI sent by itself');
  global.__lt = act.fn().then(() => {
    assert.strictEqual(saved.length, 1); const [jid, rec] = saved[0];
    assert.strictEqual(jid, 'j1'); assert.strictEqual(rec.id, 'r4'); assert.strictEqual(rec.status, 'sent'); assert.strictEqual(rec.sent_by, 'Ken'); assert.deepStrictEqual(rec.emailed_to, ['pm@gc.com', 'juan@alpha.com']); assert.ok(/^\d{4}-\d\d-\d\dT/.test(rec.sent_at));
    const u = calls.find(x => x && x.act && x.act.fn && x.act !== act); assert.ok(u && /Logged: RFI 004 sent/.test(u.msg), 'Logged toast with Undo');
    ok('Log it: one tap marks the RFI sent (sent_at, sent_by, emailed_to) with Undo; ignoring it logs nothing; Email RFI itself never marks it sent');
  });
}
{
  // source checks: the save path changes only labor.rfis, re-reads, and guards updated_at; never upserts the whole row
  const put = grab('rfiPut');
  assert.ok(put.includes("select('labor,updated_at')") && put.includes('Object.assign({},L,{rfis:m.list})') && put.includes(".eq('updated_at',row.updated_at)") && !/upsert/.test(put), 'office save: re-read, only rfis, optimistic updated_at, no upsert');
  assert.ok(put.includes("sb.rpc('rfi_save'"), 'foremen save through rfi_save');
  assert.ok(grab('rfiCan').includes('canWrite()') && grab('rfiCan').includes("stage!=='bid'") && grab('rfiCan').includes('!vwPreview()'), 'office and editors only, on jobs');
  ok('saving: office re-reads job_budget, changes only labor.rfis and writes only if updated_at has not moved; foremen go through rfi_save');
}

/* ---------------- screens ---------------- */
const MOCK0 = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const J0 = '11111111-1111-4111-8111-111111111111';
function mockFor(role) {
  if (role === 'office') return MOCK0;
  let m = MOCK0.replace("n==='claim_office'?true", "n==='claim_office'?false").replace('members:[]', 'members:window.__seedMembers||[]');
  m = m.replace('is_anonymous:false}', role === 'viewer' ? 'is_anonymous:true,user_metadata:{pw_set:true}}' : 'is_anonymous:false,user_metadata:{pw_set:true}}');
  assert.notStrictEqual(m, MOCK0); return m;
}
// the job: GC email; crew on it (two foremen, one view-only); a budget row with other labor keys that must survive
const SETUP = (role) => "window.__seedMembers=" + JSON.stringify(role === 'office'
  ? [] : [{ job_id: J0, user_id: 'u-office', role: role === 'viewer' ? 'viewer' : 'editor', name: 'Juan Perez' }]) + ";\n";
const AFTER = `(()=>{const d=window.__db;const j=d.jobs.find(x=>x.id==='${J0}');j.gc_email='pm@bigd.com, super@bigd.com';(S.jobs||[]).concat(S.job?[S.job]:[]).forEach(x=>{if(x.id==='${J0}')x.gc_email=j.gc_email});
  d.members.push({job_id:'${J0}',user_id:'u-fm0',name:'Juan Perez',role:'editor'},{job_id:'${J0}',user_id:'u-fm1',name:'Dave Miller',role:'editor'},{job_id:'${J0}',user_id:'u-crew',name:'Carl',role:'viewer'});
  d.admins.push({id:'o1',name:'Ken',email:'kenv@alpha-drywall.com',user_id:'u-office'});
  let b=d.job_budget.find(x=>x.job_id==='${J0}');if(!b){b={job_id:'${J0}',labor:{}};d.job_budget.push(b)}b.labor=Object.assign({},b.labor,{materials:{lines:[{id:'m1',po:'330-001',sup:'FBM',item:'5/8 X',qty:10}]},budget:{hours:500}});b.updated_at='2026-11-01T00:00:00Z';
  window.__mail=[];rfiOpenMail=h=>window.__mail.push(h);
  const o=sb.rpc.bind(sb);window.__rpc=[];sb.rpc=(n,a,x)=>{window.__rpc.push(n);
    if(n==='foreman_accounts')return Promise.resolve({data:[{user_id:'u-fm0',name:'Juan Perez',email:'juan@alpha-drywall.com'},{user_id:'u-fm1',name:'Dave Miller',email:'dave@alpha-drywall.com'},{user_id:'u-crew',name:'Carl',email:'carl@x.com'}],error:null});
    if(n==='rfi_pm_email')return Promise.resolve({data:'kenv@alpha-drywall.com',error:null});
    if(n==='rfi_list'||n==='rfi_save'){if(window.__noFn)return Promise.resolve({data:null,error:{code:'PGRST202',message:'Could not find the function public.'+n}});
      const bb=d.job_budget.find(x=>x.job_id===a.j);const L=(bb&&bb.labor&&bb.labor.rfis)||[];if(n==='rfi_list')return Promise.resolve({data:JSON.parse(JSON.stringify(L)),error:null});
      const m=rfiMerge(L,a.r,new Date().toISOString());bb.labor=Object.assign({},bb.labor,{rfis:m.list});return Promise.resolve({data:JSON.parse(JSON.stringify(m.list)),error:null})}
    return o(n,a,x)}})()`;
async function withApp(B, w, role, fn) {
  const init = SETUP(role) + BASE_INIT + SEED;
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: mockFor(role), init });
  try {
    await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
    await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
    await pg.eval(AFTER);
    return await fn(pg);
  } finally { await pg.close(); }
}
const budget = pg => pg.eval(`JSON.parse(JSON.stringify(window.__db.job_budget.find(x=>x.job_id==='${J0}')))`);
const openJob = async pg => { await pg.eval("if(S.view!=='job')openJob('" + J0 + "');S.tab='plans';render()"); await pg.wait("S.view==='job'&&S.loaded.sheets&&!!document.querySelector('#tabBody')"); await pg.sleep(300); };
const fill = (pg, vals) => pg.eval(`(()=>{const f=document.querySelector('.rfif');const v=${JSON.stringify(vals)};for(const k in v){const e=f.elements[k];e.value=v[k];e.dispatchEvent(new Event('input',{bubbles:true}))}return true})()`);
const tap = (pg, sel) => pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error('not on screen: ${sel.replace(/'/g, '')}');e.click();return true})()`);

async function officeRun(B) {
  return withApp(B, 1440, 'office', async pg => {
    await openJob(pg);
    await pg.wait("!!document.querySelector('#rfiCard [data-rfin]')&&/0 open/.test(document.querySelector('#rfiCard [data-rfin]').textContent)");
    // job-level RFI (no sheet), Save draft
    await tap(pg, '#rfiNew'); await pg.wait("!!document.querySelector('.rfif')");
    const form = await pg.eval("[...document.querySelectorAll('.rfif [name]')].map(e=>e.name).join()");
    assert.strictEqual(form, 'question,title,answer_suggested,sheet_id,loc,needed_by');
    assert.ok(await pg.eval("document.querySelector('.rfif textarea[name=question]').rows>=6&&document.querySelectorAll('.rfif .rficam input[type=file]').length===2&&!!document.querySelector('.rfif .rficam input[capture]')"), 'big question box, Take photo + From photos');
    await fill(pg, { question: 'Which board goes in the elevator shaft? Spec says Type X, sheet says shaftliner.', loc: 'Elevator 1, all levels' });
    await tap(pg, '.rfif [data-rfisave]'); await pg.wait("!document.querySelector('.rfif')");
    let b = await budget(pg);
    assert.strictEqual(b.labor.rfis.length, 1); const r1 = b.labor.rfis[0];
    assert.deepStrictEqual([r1.n, r1.status, r1.title, r1.by, r1.sheet_id], [1, 'draft', 'Which board goes in the elevator shaft', 'Ken', null]);
    assert.strictEqual(b.labor.materials.lines.length, 1, 'materials kept');
    assert.deepStrictEqual(b.labor.budget, { hours: 500 }); assert.ok(b.updated_at > '2026-11-01', 'updated_at moved');
    ok('office: + Draft RFI on the Plans tab saves RFI 001 as a draft in job_budget.labor.rfis; materials, budget and the rest of labor kept');

    // a sheet: drop a pin, Draft RFI (the pin flow only gains the button)
    // this device's saved copy of the sheet (a same-origin picture, as the app keeps sheets): the fake storage links can't be read back into a canvas
    await pg.eval(`new Promise(res=>{const c=document.createElement('canvas');c.width=3600;c.height=2400;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,3600,2400);g.strokeStyle='#333';g.lineWidth=14;g.strokeRect(300,300,2400,1700);c.toBlob(b=>{S.urls['${J0}/sheets/js1.jpg']=URL.createObjectURL(b);res(true)},'image/png')})`);
    await pg.eval("openSheet('js1')"); await pg.wait("!!document.querySelector('#vBack')&&V&&V.W>0", 15000); await pg.sleep(300);
    const tools = await pg.eval("({bar:[...document.querySelectorAll('.vbar button[id]')].map(b=>b.id).sort().join(),modes:[...document.querySelectorAll('#modeRow [data-mode]')].map(b=>b.dataset.mode).join(),rfi:!!document.querySelector('#viewer [data-rfipin],#viewer .rfic')})");
    assert.deepStrictEqual(tools, { bar: 'vBack,vHome,vLayers', modes: 'pan,select,straight,line,box,pin,erase', rfi: false }, 'sheet viewer tools unchanged, nothing added to its bars');
    await pg.eval("setMode('pin');pinDialog(null,{x:.62,y:.35})"); await pg.wait("!!document.querySelector('.mwrap [data-rfipin]')");
    const newPin = await pg.eval("[...document.querySelectorAll('.mwrap .mbtns button')].map(b=>b.dataset.rfipin!==undefined?'RFI':b.textContent.trim()).join('|')");
    assert.strictEqual(newPin, 'RFI|Cancel|Save', 'new pin: Draft RFI next to the same Cancel / Save');
    await pg.eval("document.querySelector('.mwrap [data-text]').value='Soffit height at nurse station not dimensioned'"); await tap(pg, '.mwrap [data-rfipin]');
    await pg.wait("!!document.querySelector('.rfif')"); await pg.wait("!!document.querySelector('.rfif [data-rfisnap]:not([hidden])')", 8000);
    assert.strictEqual(await pg.eval("document.querySelector('.rfif [name=question]').value"), 'Soffit height at nurse station not dimensioned', 'the pin note becomes the question');
    assert.ok(/A1\.01/.test(await pg.eval("document.querySelector('.rfisnap').textContent")) && /middle center of the sheet/.test(await pg.eval("document.querySelector('.rfisnap').textContent")), 'sheet and spot shown');
    await fill(pg, { title: 'Soffit height at nurse station', answer_suggested: 'Match the 9\'-0" ceiling', needed_by: '2026-12-07' });
    await tap(pg, '.rfif [data-rfisave]'); await pg.wait("!document.querySelector('.rfif')"); await pg.sleep(400);
    b = await budget(pg); const r2 = b.labor.rfis.find(x => x.n === 2);
    assert.ok(r2 && r2.sheet_id === 'js1' && /A1\.01/.test(r2.sheet_name) && r2.loc === 'middle center of the sheet' && r2.needed_by === '2026-12-07' && r2.pin_id, JSON.stringify(r2));
    assert.ok(new RegExp('^' + J0 + '/rfi/' + r2.id + '_sheet\\.jpg$').test(r2.snapshot_path), 'sheet picture saved under <job>/rfi/: ' + r2.snapshot_path);
    const pin = await pg.eval(`JSON.parse(JSON.stringify(window.__db.pins.find(p=>p.id==='${r2.pin_id}')||null))`);
    assert.ok(pin && pin.kind === 'question' && pin.layer === 'plans' && pin.sheet_id === 'js1' && Math.abs(pin.x - .62) < 1e-9 && /^RFI 002: Soffit height/.test(pin.text), 'pin dropped where tapped: ' + JSON.stringify(pin));
    assert.strictEqual(await pg.eval('V.mode'), 'pan', 'back to Move like a saved pin');
    // the existing pin's dialog: the same buttons as before, plus the RFI number and (office) 📝 Change order
    await pg.wait(`V.pins.some(p=>p.id==='${r2.pin_id}')`); await pg.eval(`pinDialog(V.pins.find(p=>p.id==='${r2.pin_id}'))`); await pg.wait("!!document.querySelector('.mwrap .mbtns')");
    const oldPin = await pg.eval("[...document.querySelectorAll('.mwrap .mbtns button')].map(b=>b.textContent.trim()).join('|')");
    assert.strictEqual(oldPin, 'Delete|Copy to Progress|Move to Progress|Mark done|RFI 002|📝 Change order|Cancel|Save', 'pin dialog keeps Delete, Copy / Move, Mark done, Cancel, Save (office also gets 📝 Change order)');
    assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('.mwrap .chips [data-k]')].map(b=>b.dataset.k)"), ['issue', 'question', 'extra', 'note', 'punch'], 'pin kinds unchanged (Issue, Question, Extra work, Note), plus Punch on plans sheets');
    await tap(pg, '.mwrap [data-rfipin]'); await pg.wait("!!document.querySelector('.mwrap [data-rfisend]')");
    assert.ok(/RFI 002/.test(await pg.eval("document.querySelector('.mwrap h2').textContent")), 'the pin opens its RFI');
    await pg.eval("document.querySelectorAll('.mwrap').forEach(m=>m.close())");
    ok('plan sheet: a pin gets a Draft RFI button (tools, pin kinds and pin buttons unchanged); RFI 002 has the sheet, spot, cropped picture under <job>/rfi/ and its pin');

    // Email RFI (office): To GC PM, CC the foremen; Log it marks it sent
    await tap(pg, '#vBack'); await pg.wait('!V'); await openJob(pg);
    await pg.eval(`rfiSend(RFI.jobs['${J0}'].list.find(x=>x.n===2))`); await pg.wait("!!document.querySelector('.mwrap [data-go]:not([disabled])')", 8000);
    const sheetTxt = await pg.eval("document.querySelector('.mwrap [data-rfiw]').innerText");
    assert.ok(/pm@bigd\.com/.test(sheetTxt) && /juan@alpha-drywall\.com, dave@alpha-drywall\.com/.test(sheetTxt) && !/carl@|super@bigd/.test(sheetTxt), sheetTxt);
    await tap(pg, '.mwrap [data-go]'); await pg.wait('window.__mail.length===1'); await pg.wait("[...document.querySelectorAll('.utoast .tact')].some(b=>b.textContent==='Log it')");
    const href = await pg.eval('window.__mail[0]');
    assert.ok(href.startsWith('mailto:pm@bigd.com?cc=juan@alpha-drywall.com%2Cdave@alpha-drywall.com&subject=' + encodeURIComponent('RFI 002 – 330 - U OF U OR5 HYBRID ROOM UPGRADE – Soffit height at nurse station')), href.slice(0, 200));
    const body = decodeURIComponent(href.split('&body=')[1]);
    assert.ok(body.includes('Pictures (these links work for 7 days):\nSheet picture: https://mock.files/' + J0 + '/rfi/') && body.includes('Thank you,\nKen\nAlpha Drywall, LLC'), body);
    b = await budget(pg); assert.strictEqual(b.labor.rfis.find(x => x.n === 2).status, 'draft', 'not sent until Log it');
    await pg.eval("[...document.querySelectorAll('.utoast .tact')].find(b=>b.textContent==='Log it').click()"); await pg.sleep(500);
    b = await budget(pg); const s2 = b.labor.rfis.find(x => x.n === 2);
    assert.deepStrictEqual([s2.status, s2.sent_by, s2.emailed_to], ['sent', 'Ken', ['pm@bigd.com', 'juan@alpha-drywall.com', 'dave@alpha-drywall.com']]); assert.ok(s2.sent_at);
    assert.ok(/1 open|2 open/.test(await pg.eval("document.querySelector('#rfiCard [data-rfin]').textContent")));
    ok('office Email RFI: own email opens To the GC PM, CC the job\'s foremen (not view-only crew), subject RFI 002 – job – title, 7-day picture links; Log it marks it sent');

    // the answer: an "RFI 02" sheet comes in (Scan & fix sheets names it), offered and linked
    await pg.eval(`S.sheets.push({id:'rfi2sheet',job_id:'${J0}',name:'RFI 02 - NURSE STATION SOFFIT',path:'${J0}/sheets/x.jpg',is_current:true,sort:99})`);
    await pg.eval('rfiListBox()'); await pg.wait("!!document.querySelector('.mwrap .rfirow')");
    assert.ok(/Answer sheet found: RFI 02 - NURSE STATION SOFFIT/.test(await pg.eval("document.querySelector('.mwrap .rfil').innerText")));
    assert.deepStrictEqual(await pg.eval("[...document.querySelectorAll('.mwrap .rfirow .rfino')].map(e=>e.textContent)"), ['RFI 002', 'RFI 001'], 'newest first');
    await pg.eval("[...document.querySelectorAll('.mwrap .rfirow')].find(b=>/RFI 002/.test(b.textContent)).click()"); await pg.wait("!!document.querySelector('.mwrap [data-rfilink]')");
    await tap(pg, '.mwrap [data-rfilink]'); await pg.wait("!!document.querySelector('.mwrap [name=answer_sheet_id]')");
    assert.strictEqual(await pg.eval("document.querySelector('.mwrap [name=answer_sheet_id]').value"), 'rfi2sheet', 'the RFI 02 page is picked');
    await pg.eval("document.querySelector('.mwrap [name=answer]').value='Soffit at 8\\'-0\". See RFI 02 sketch.'"); await tap(pg, '.mwrap form [type=submit]'); await pg.sleep(500);
    b = await budget(pg); const a2 = b.labor.rfis.find(x => x.n === 2);
    assert.deepStrictEqual([a2.status, a2.answer, a2.answer_sheet_id, a2.answered_at], ['answered', 'Soffit at 8\'-0". See RFI 02 sketch.', 'rfi2sheet', await pg.eval('today()')]);
    assert.strictEqual(b.labor.rfis.find(x => x.n === 1).status, 'draft', 'RFI 001 untouched');
    assert.ok(/1 open · 2 total/.test(await pg.eval("document.querySelector('#rfiCard [data-rfin]').textContent")));
    ok('answered: the "RFI 02" sheet is offered (Link it), the answer is pasted, the revised sheet linked, RFI 002 shows Answered; open count goes down');

    // optimistic save: someone else saved in between -> read again, nothing lost
    await pg.eval(`(()=>{const d=window.__db;const orig=d.job_budget;let once=true;const real=sb.from.bind(sb);window.__race=0;sb.from=t=>{const q=real(t);if(t!=='job_budget'||!once)return q;const u=q.update;q.update=v=>{once=false;window.__race++;const b=d.job_budget.find(x=>x.job_id==='${J0}');b.labor=Object.assign({},b.labor,{other:'from another tab'});b.updated_at='2026-11-30T23:59:59Z';return u(v)};return q}})()`);
    const r3 = await pg.eval(`rfiPut('${J0}',{id:'r3',title:'Third',question:'Q3'}).then(r=>r.n)`);
    b = await budget(pg);
    assert.strictEqual(r3, 3); assert.strictEqual(b.labor.other, 'from another tab', 'the other save is kept'); assert.strictEqual(b.labor.rfis.length, 3);
    ok('a save that lands between the read and the write is not lost: updated_at moved, so the RFI save reads again and retries');
    return true;
  });
}

async function foremanRun(B) {
  return withApp(B, 820, 'foreman', async pg => {
    await openJob(pg);
    assert.ok(await pg.eval('!isAdminRole()&&canWrite()&&rfiCan()'), 'foreman (editor) can');
    await pg.wait("!!document.querySelector('#rfiCard')");
    await tap(pg, '#rfiNew'); await pg.wait("!!document.querySelector('.rfif')");
    await fill(pg, { question: 'Do we fire tape above the ceiling in corridor 2?' });
    await tap(pg, '.rfif [data-rfisend]'); await pg.wait("!!document.querySelector('.mwrap [data-go]:not([disabled])')", 8000);
    let b = await budget(pg);
    assert.deepStrictEqual(b.labor.rfis.map(x => [x.n, x.status]), [[1, 'draft']]);
    assert.ok(await pg.eval("window.__rpc.includes('rfi_save')"), 'saved through rfi_save');
    assert.ok(!(await pg.eval("window.__calls.some(c=>c==='job_budget:update'||c==='job_budget:upsert'||c==='job_budget:insert')")), 'a foreman never writes job_budget directly');
    const txt = await pg.eval("document.querySelector('.mwrap [data-rfiw]').innerText");
    assert.ok(/pm@bigd\.com/.test(txt) && /CC\s*kenv@alpha-drywall\.com/.test(txt) && !/juan@|dave@/.test(txt), 'foreman: CC the PM: ' + txt);
    assert.ok(await pg.eval("window.__rpc.includes('rfi_pm_email')"), 'the PM\'s email comes from rfi_pm_email');
    await tap(pg, '.mwrap [data-go]'); await pg.wait('window.__mail.length===1');
    assert.ok((await pg.eval('window.__mail[0]')).startsWith('mailto:pm@bigd.com?cc=kenv@alpha-drywall.com&subject=' + encodeURIComponent('RFI 001 – 330 - U OF U OR5 HYBRID ROOM UPGRADE – Do we fire tape above the ceiling in corridor 2')));
    await pg.wait("[...document.querySelectorAll('.utoast .tact')].some(b=>b.textContent==='Log it')");
    await pg.eval("[...document.querySelectorAll('.utoast .tact')].find(b=>b.textContent==='Log it').click()"); await pg.sleep(400);
    b = await budget(pg); assert.strictEqual(b.labor.rfis[0].status, 'sent');
    // Copy email text (no mail app)
    await pg.eval(`rfiSend(RFI.jobs['${J0}'].list[0],{copyOnly:true})`); await pg.wait("!!document.querySelector('.mwrap [data-go]:not([disabled])')", 8000);
    await tap(pg, '.mwrap [data-go]'); await pg.wait("!!document.querySelector('.rficopyt')||!document.querySelector('.mwrap [data-go]')", 5000);
    const copied = await pg.eval("(document.querySelector('.rficopyt')||{}).value||'clipboard'");
    assert.ok(copied === 'clipboard' || /^To: pm@bigd\.com\nCC: kenv@alpha-drywall\.com\nSubject: RFI 001/.test(copied), copied.slice(0, 80));
    await pg.eval("document.querySelectorAll('.mwrap').forEach(m=>m.close())");
    // the database function not set up yet: a plain message, nothing half-saved
    await pg.eval('window.__noFn=true');
    await tap(pg, '#rfiNew'); await pg.wait("!!document.querySelector('.rfif')"); await fill(pg, { question: 'Another one' }); await tap(pg, '.rfif [data-rfisave]'); await pg.sleep(500);
    assert.ok(await pg.eval("!!document.querySelector('.rfif')&&/one-time setup/.test(document.querySelector('#toast').textContent)"), 'setup message, form stays open');
    ok('foreman (iPad): + Draft RFI and Save and email save through rfi_save (never job_budget directly), CC the PM, Log it, Copy email text; a plain message when the database function is not set up');
    return true;
  });
}

async function viewerRun(B) {
  return withApp(B, 390, 'viewer', async pg => {
    await openJob(pg);
    assert.ok(await pg.eval("S.role==='viewer'&&!rfiCan()&&!document.querySelector('#rfiCard')"), 'no RFIs card');
    await pg.eval("openSheet('js1')"); await pg.wait("!!document.querySelector('#vBack')&&V&&V.W>0", 15000);
    await pg.eval("pinDialog(null,{x:.5,y:.5})"); await pg.wait("!!document.querySelector('.mwrap .mbtns')");
    assert.strictEqual(await pg.eval("[...document.querySelectorAll('.mwrap .mbtns button')].map(b=>b.textContent.trim()).join('|')"), 'Cancel|Save', 'view-only crew still drop a plain pin, with no Draft RFI');
    await pg.eval("document.querySelectorAll('.mwrap').forEach(m=>m.close());rfiForm({});rfiListBox()"); await pg.sleep(300);
    assert.ok(await pg.eval("!document.querySelector('.rfif')&&!document.querySelector('.rfil')"), 'the RFI form and list never open');
    ok('view-only crew: no RFIs card, no Draft RFI on pins, the form and list never open');
    return true;
  });
}

(async () => {
  await global.__lt;
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here; screen checks not run'); console.log(n + ' RFI tests passed'); return; }
  try { await officeRun(B); await foremanRun(B); await viewerRun(B); }
  finally { await B.close(); }
  console.log(n + ' RFI tests passed');
})().catch(e => { console.error(e); process.exit(1); });

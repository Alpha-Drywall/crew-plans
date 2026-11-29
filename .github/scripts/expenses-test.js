// Tests for Expenses (receipts): amount parsing, month grouping and totals, QuickBooks CSV, the 7-day edit window, role gating, photo checks,
// the missing-table (needs setup) detection and practice / view-as staying read-only. Pulls the pure helpers out of index.html by name.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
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
const names = ['num', 'isoAddD', 'csvCell', 'toCsv', 'isHeic', 'isImgFile',
  'EXP_CATS', 'EXP_CAT_ES', 'EXP_PAID', 'EXP_EDIT_DAYS', 'EXP_MAX_BYTES', 'EXP_MAX_AMT', 'EXP_MON', 'EXP_QB_HEAD',
  'expAccess', 'expAmt', 'expCents', 'expMoney', 'expMonth', 'expMonthLabel', 'expPaidLabel', 'expCatLabel', 'expJobLabel', 'expTotals', 'expGroup',
  'expEditable', 'expFileErr', 'expPhotoState', 'expRemovePhoto', 'expReceiptPath', 'expHasPhoto', 'expHasDraft', 'expClearDraft', 'EXP', 'expFlags', 'expCheck', 'expFilter', 'expUs', 'expTxt', 'expQbRows', 'expCsv', 'expPdfGroups', 'expSetupErr',
  'OFF_TABLES', 'PR_TABLES', 'isPractice', 'roKind'];
const code = names.map(grab).join('\n') + '\n;({' + names.join(',') + '})';
let revoked = [];
const ctx = { S: { asUser: null }, vl: (en) => en, URL: { revokeObjectURL: u => revoked.push(u) }, lsGet: () => null, Math, Date, String, Number, Set, Object, Array, JSON, isFinite, parseFloat, RegExp };
const T = vm.runInNewContext(code, ctx);
const J = x => JSON.parse(JSON.stringify(x));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

t('amount parsing: dollars, cents, $ sign, thousands commas, comma decimals', () => {
  const v = s => T.expAmt(s).v;
  assert.strictEqual(v('42.17'), 42.17); assert.strictEqual(v('$42.17'), 42.17); assert.strictEqual(v(' $ 42.1 '), 42.1);
  assert.strictEqual(v('42'), 42); assert.strictEqual(v('42.'), 42); assert.strictEqual(v('.99'), 0.99);
  assert.strictEqual(v('1,234.56'), 1234.56); assert.strictEqual(v('12,345'), 12345); assert.strictEqual(v('12,50'), 12.5);
  assert.strictEqual(v(19.999), null, 'three decimals is not cents');
  assert.strictEqual(v(42.5), 42.5);
});
t('amount validation: blank, zero, negative, text, too big', () => {
  for (const bad of ['', null, undefined, '0', '0.00', '-5', 'abc', '4O.00', '1.234', '12,3456', '1e3', '50000.01', '999999'])
    assert.strictEqual(T.expAmt(bad).ok, false, 'should reject ' + JSON.stringify(bad));
  assert.ok(/Enter the amount/.test(T.expAmt('').err));
  assert.ok(/more than \$0/.test(T.expAmt('0').err));
  assert.ok(/too big/.test(T.expAmt('60000').err));
  assert.strictEqual(T.expAmt('50000').ok, true);
});
t('money and cents', () => {
  assert.strictEqual(T.expMoney(1234.5), '$1,234.50'); assert.strictEqual(T.expMoney(0), '$0.00'); assert.strictEqual(T.expMoney('3.1'), '$3.10');
  assert.strictEqual(T.expCents(0.1) + T.expCents(0.2), 30);
});

const R = [
  { id: 'a', user_id: 'u1', user_name: 'Ana', date: '2026-11-28', amount: 42.17, vendor: 'Maverik', category: 'Gas', paid_with: 'card', job_id: 'j1', job_name: '330-U OF U OR5', receipt_path: 'expenses/u1/a.jpg', created_at: '2026-11-28T15:00:00Z' },
  { id: 'b', user_id: 'u1', user_name: 'Ana', date: '2026-11-03', amount: 0.1, vendor: 'Subway', category: 'Meals', paid_with: 'own', job_id: null, receipt_path: 'expenses/u1/b.jpg', created_at: '2026-11-03T15:00:00Z' },
  { id: 'c', user_id: 'u1', user_name: 'Ana', date: '2026-11-03', amount: 0.2, vendor: 'Chevron', category: 'Gas', paid_with: 'own', job_id: 'j1', job_name: '330-U OF U OR5', receipt_path: null, created_at: '2026-11-04T15:00:00Z' },
  { id: 'd', user_id: 'u2', user_name: 'Mike', date: '2026-10-31', amount: 120, vendor: 'Home Depot', category: 'Tools', paid_with: 'card', job_id: 'j2', job_name: '331-NORDIC', receipt_path: 'expenses/u2/d.jpg', created_at: '2026-10-31T15:00:00Z' },
  { id: 'e', user_id: 'u2', user_name: 'Mike', date: '2026-11-15', amount: null, vendor: 'Hotel', category: 'Lodging', paid_with: 'own', job_id: 'j2', job_name: '331-NORDIC', receipt_path: 'expenses/u2/e.jpg', created_at: '2026-11-15T15:00:00Z' },
  { id: 'x', user_id: 'u1', user_name: 'Ana', date: '2026-11-20', amount: 999, vendor: 'Deleted', category: 'Other', paid_with: 'card', deleted_at: '2026-11-21T00:00:00Z' },
];
t('month grouping: newest month first, newest receipt first, deleted left out', () => {
  const G = T.expGroup(R);
  assert.deepStrictEqual(J(G.map(g => g.month)), ['2026-11', '2026-10']);
  assert.deepStrictEqual(J(G.map(g => g.label)), ['November 2026', 'October 2026']);
  assert.deepStrictEqual(J(G[0].rows.map(r => r.id)), ['a', 'e', 'c', 'b'], 'by date, then the later turned in first');
  assert.ok(!G.some(g => g.rows.some(r => r.id === 'x')));
});
t('totals per month and per paid-with add up to the cent', () => {
  const G = T.expGroup(R);
  assert.deepStrictEqual(J({ n: G[0].n, total: G[0].total, card: G[0].card, own: G[0].own }), { n: 4, total: 42.47, card: 42.17, own: 0.3 });
  assert.deepStrictEqual(J({ n: G[1].n, total: G[1].total, card: G[1].card, own: G[1].own }), { n: 1, total: 120, card: 120, own: 0 });
  assert.strictEqual(T.expTotals(R).total, 162.47);
  assert.strictEqual(T.expTotals([]).total, 0);
});
t('7-day edit window: own receipts only, locked after 7 days, deleted locked, waiting-to-upload editable', () => {
  const now = Date.parse('2026-11-29T12:00:00Z');
  assert.strictEqual(T.expEditable(R[0], 'u1', now), true);
  assert.strictEqual(T.expEditable(R[0], 'u2', now), false, 'not yours');
  assert.strictEqual(T.expEditable(R[1], 'u1', now), false, '26 days old');
  assert.strictEqual(T.expEditable({ user_id: 'u1', created_at: '2026-11-22T12:00:01Z' }, 'u1', now), true, 'just under 7 days');
  assert.strictEqual(T.expEditable({ user_id: 'u1', created_at: '2026-11-22T12:00:00Z' }, 'u1', now), false, 'exactly 7 days: locked');
  assert.strictEqual(T.expEditable({ user_id: 'u1', created_at: null }, 'u1', now), true, 'still in the outbox');
  assert.strictEqual(T.expEditable(R[5], 'u1', now), false, 'deleted');
  assert.strictEqual(T.expEditable(R[0], null, now), false);
  assert.strictEqual(T.EXP_EDIT_DAYS, 7);
  assert.ok(/created_at > now\(\) - interval '7 days'/.test(fs.readFileSync('docs/expenses.sql', 'utf8')), 'the database enforces the same 7 days');
});
t('role gating: crew and foremen can turn in, only office sees all, practice / view as / field view are read-only', () => {
  const A = s => J(T.expAccess(s));
  assert.deepStrictEqual(A({ me: { id: 'c', is_anonymous: true }, isAdmin: false }), { submit: true, mine: true, all: false, ro: false }, 'crew invite login');
  assert.deepStrictEqual(A({ me: { id: 'f' }, isAdmin: false }), { submit: true, mine: true, all: false, ro: false }, 'foreman');
  assert.deepStrictEqual(A({ me: { id: 'o' }, isAdmin: true }), { submit: true, mine: true, all: true, ro: false }, 'office');
  assert.deepStrictEqual(A({ me: { id: 'p' }, isAdmin: false, asUser: { practice: true } }), { submit: false, mine: true, all: false, ro: true }, 'practice');
  assert.deepStrictEqual(A({ me: { id: 'p' }, isAdmin: false, asUser: { practice: false } }), { submit: false, mine: true, all: false, ro: true }, 'view as');
  assert.deepStrictEqual(A({ me: { id: 'o' }, isAdmin: false, viewAs: 'field' }), { submit: false, mine: true, all: false, ro: true }, 'office in field view');
  assert.deepStrictEqual(A({ me: null }), { submit: false, mine: false, all: false, ro: false }, 'signed out');
  assert.ok(html.includes("[['new',vl('Turn in','Entregar')],['mine',vl('My receipts','Mis recibos')]].concat(A.all?[['all',"), 'All receipts tab only for office');
  assert.ok(html.includes("async function expExport(kind,rows){if(!expAccess(S).all)return;"), 'export is office only');
  assert.ok(html.includes("const all=EXP.pane==='all'&&A.all,"), 'the All pane needs office');
  assert.ok(/if\(A\.all\)\{const all=await q\(sb\.from\('expenses'\)/.test(html), 'only office loads everyone\'s receipts');
  assert.ok(html.includes("if(expAccess(S).mine)h+='<button class=\"btn block\" id=\"expOpen\""), 'Expenses button on the field home');
  assert.ok(html.includes("H(vl('Expenses','Gastos'))+'<button class=\"btn\" data-exp>"), 'Expenses in the ☰ menu');
  assert.ok(html.includes("['exp','Expenses']") && html.includes("(s==='exp'&&expAccess(S).mine)"), 'Expenses section on the office home bar');
});
t('practice mode never writes expenses; offline outbox takes them on a real login', () => {
  assert.ok(T.OFF_TABLES.includes('expenses'), 'queued offline like daily reports');
  assert.ok(!T.PR_TABLES.includes('expenses'), 'not a practice table');
  ctx.S.asUser = { practice: true };
  const k = (p, m) => T.roKind(new URL('https://x.supabase.co' + p), m);
  assert.strictEqual(k('/rest/v1/expenses', 'POST'), 'block');
  assert.strictEqual(k('/rest/v1/expenses', 'PATCH'), 'block');
  assert.strictEqual(k('/rest/v1/expenses', 'GET'), 'read');
  assert.strictEqual(k('/storage/v1/object/files/expenses/u/a.jpg', 'POST'), 'block');
  ctx.S.asUser = { practice: false };
  assert.strictEqual(k('/rest/v1/expenses', 'POST'), 'block', 'view as');
  ctx.S.asUser = null;
  assert.ok(html.includes("||(!isPractice()&&/^expenses\\//.test(objPath))"), 'receipt photos queue offline (not in practice)');
});
t('QuickBooks CSV: header, MM/DD/YYYY, plain amounts, quotes and commas escaped, formulas defused, links', () => {
  const rows = [R[0], Object.assign({}, R[1], { vendor: 'Joe\'s "Best" Tacos, Inc', note: 'lunch\nfor crew' }), Object.assign({}, R[3], { vendor: '=HYPERLINK("x")', user_name: '+Mike' }), R[5]];
  const csv = T.expCsv(rows, { 'expenses/u1/a.jpg': 'https://s/sign/a?token=1' });
  assert.ok(csv.startsWith('﻿'), 'BOM so Excel reads UTF-8');
  const L = csv.slice(1).split('\r\n');
  assert.strictEqual(L[0], 'Date,Vendor,Amount,Category/Account,Job (class),Paid with,Person,Memo,Receipt link');
  assert.strictEqual(L.length, 4, 'deleted row left out');
  assert.strictEqual(L[1], `10/31/2026,"'=HYPERLINK(""x"")",120.00,Tools,331-NORDIC,Alpha card,'+Mike,,`);
  assert.strictEqual(L[2], '11/03/2026,"Joe\'s ""Best"" Tacos, Inc",0.10,Meals,No job / shop,Own money - reimburse,Ana,lunch for crew,');
  assert.strictEqual(L[3], '11/28/2026,Maverik,42.17,Gas,330-U OF U OR5,Alpha card,Ana,,https://s/sign/a?token=1');
  assert.strictEqual(T.expQbRows([R[4]], {})[0][2], '', 'missing amount stays blank, not 0.00');
  assert.deepStrictEqual(J(T.EXP_QB_HEAD), ['Date', 'Vendor', 'Amount', 'Category/Account', 'Job (class)', 'Paid with', 'Person', 'Memo', 'Receipt link']);
  assert.strictEqual(T.expTxt('-5 refund'), '\'-5 refund'); assert.strictEqual(T.expTxt('@x'), '\'@x'); assert.strictEqual(T.expTxt('Maverik'), 'Maverik');
  assert.strictEqual(T.expUs('2026-01-05'), '01/05/2026'); assert.strictEqual(T.expUs(''), '');
});
t('filters (person, job incl. no job, month, category, paid with, needs a look) and flags', () => {
  const ids = f => T.expFilter(R, f).map(r => r.id).join('');
  assert.strictEqual(ids({}), 'abcde');
  assert.strictEqual(ids({ user: 'u2' }), 'de');
  assert.strictEqual(ids({ job: 'none' }), 'b');
  assert.strictEqual(ids({ job: 'j1' }), 'ac');
  assert.strictEqual(ids({ month: '2026-10' }), 'd');
  assert.strictEqual(ids({ cat: 'Gas', paid: 'own' }), 'c');
  assert.strictEqual(ids({ flag: true }), 'ce');
  assert.deepStrictEqual(J(T.expFlags(R[2])), ['No photo']);
  assert.deepStrictEqual(J(T.expFlags(R[4])), ['No amount']);
  assert.deepStrictEqual(J(T.expFlags({ amount: 0 })), ['No photo', 'No amount']);
});
t('PDF pages: one per month per person, newest month first, rows by date, totals', () => {
  const P = T.expPdfGroups(R);
  assert.deepStrictEqual(J(P.map(p => p.label + ' ' + p.person + ' ' + p.n)), ['November 2026 Ana 3', 'November 2026 Mike 1', 'October 2026 Mike 1']);
  assert.deepStrictEqual(J(P[0].rows.map(r => r.id)), ['b', 'c', 'a']);
  assert.strictEqual(P[0].total, 42.47); assert.strictEqual(P[0].own, 0.3);
  assert.ok(html.includes("const {jsPDF}=window.jspdf;const doc=new jsPDF({unit:'pt',format:'letter'});const W=612,L=36,R=576,B=756"), 'PDF uses the app\'s jsPDF');
  assert.ok(/await loadExcel\(\);const wb=new ExcelJS\.Workbook\(\),ws=wb\.addWorksheet\('Expenses'\)/.test(html), 'Excel uses the app\'s ExcelJS (same as Export To Excel)');
});
t('form check: amount, date not in the future, vendor, category, paid with, name', () => {
  const ok = { amount: '42.17', date: '2026-11-29', vendor: 'Maverik', category: 'Gas', paid_with: 'card', name: 'Ana' };
  const c = o => T.expCheck(Object.assign({}, ok, o), '2026-11-29');
  assert.strictEqual(c({}), '');
  assert.ok(/amount/.test(c({ amount: '' })));
  assert.ok(/future/.test(c({ date: '2026-12-01' })));
  assert.strictEqual(c({ date: '2026-11-30' }), '', 'a day ahead is OK (time zones)');
  assert.ok(/2 years/.test(c({ date: '2024-01-01' })));
  assert.ok(/date/.test(c({ date: '' })));
  assert.ok(/vendor/.test(c({ vendor: '  ' })));
  assert.ok(/category/.test(c({ category: 'Beer' })));
  assert.ok(/paid/.test(c({ paid_with: 'venmo' })));
  assert.ok(/name/.test(c({ name: '' })));
});
t('receipt photo: images only (HEIC ok), 8 MB max before shrinking, camera input, ~1600px JPEG 0.7', () => {
  assert.strictEqual(T.expFileErr({ type: 'image/jpeg', size: 3e6 }), '');
  assert.strictEqual(T.expFileErr({ type: '', name: 'IMG_1.HEIC', size: 3e6 }), '');
  assert.ok(/isn't a photo/.test(T.expFileErr({ type: 'application/pdf', name: 'a.pdf', size: 1000 })));
  assert.ok(/too big/.test(T.expFileErr({ type: 'image/png', size: 8 * 1024 * 1024 + 1 })));
  assert.strictEqual(T.expFileErr({ type: 'image/png', size: 8 * 1024 * 1024 }), '');
  assert.ok(html.includes('<input type="file" accept="image/*" capture="environment" data-expcam hidden>'), 'camera input');
  assert.ok(html.includes("const c=scaledCanvas(img,img.naturalWidth,img.naturalHeight,1600);URL.revokeObjectURL(img.src);const b=await toBlob(c,.7)"), 'compressed before upload');
  assert.ok(html.includes("expReceiptPath(old,st,'expenses/'+S.me.id+'/'+id+"), 'stored under files/expenses/<user>/<id>');
  assert.ok(!/getPublicUrl/.test(html), 'never a public URL');
  assert.ok(html.includes('createSignedUrls(ps.slice(i,i+100),7*86400)'), 'export links are signed and expire');
});
t('missing table is detected (needs setup), other errors are not', () => {
  assert.ok(T.expSetupErr({ code: 'PGRST205', message: "Could not find the table 'public.expenses' in the schema cache" }));
  assert.ok(T.expSetupErr({ code: '42P01', message: 'relation "public.expenses" does not exist' }));
  assert.ok(!T.expSetupErr({ code: '42501', message: 'permission denied for table expenses' }));
  assert.ok(!T.expSetupErr(new Error('Failed to fetch')));
  assert.ok(html.includes("function expSetupNote(){if(lsGet('crewplans.expSetupSeen'))return;"), 'the pop-up shows once');
  assert.ok(html.includes("vl('Expenses needs setup (tell Ken)'"), 'the screen keeps saying it');
});
t('remove the picked photo: clears the picked file, shows Take photo again; saved photo is kept until removed', () => {
  const st = { file: { name: 'a.jpg' }, url: 'blob:1' };
  assert.deepStrictEqual(J(T.expPhotoState(st, null, {})), { url: 'blob:1', has: true, label: 'Retake' });
  revoked = [];
  assert.strictEqual(T.expRemovePhoto(st, null), 'picked');
  assert.deepStrictEqual(J(st), { file: null, url: '' });
  assert.deepStrictEqual(revoked, ['blob:1'], 'object URL released');
  assert.deepStrictEqual(J(T.expPhotoState(st, null, {})), { url: '', has: false, label: 'Take photo' });
  assert.strictEqual(T.expRemovePhoto(st, null), '', 'nothing left to remove');
  assert.strictEqual(T.expHasPhoto(null, st), false);
  // editing: a picked photo goes first, then the saved one
  const old = { receipt_path: 'expenses/u1/a.jpg' }, urls = { 'expenses/u1/a.jpg': 'https://s/a' };
  const e = { file: { name: 'b.jpg' }, url: 'blob:2' };
  assert.strictEqual(T.expRemovePhoto(e, old), 'picked');
  assert.deepStrictEqual(J(T.expPhotoState(e, old, urls)), { url: 'https://s/a', has: true, label: 'Retake' }, 'back to the saved photo');
  assert.strictEqual(T.expRemovePhoto(e, old), 'saved');
  assert.strictEqual(e.rm, true);
  assert.deepStrictEqual(J(T.expPhotoState(e, old, urls)), { url: '', has: false, label: 'Take photo' });
  assert.ok(html.includes('data-exprm hidden>🗑 \'+vl(\'Remove photo\',\'Quitar foto\')'), 'Remove photo button on the form, Spanish pair');
});
t('edit: removing the saved photo saves receipt_path null (flags No photo); a new photo or no change keeps a path', () => {
  const old = { id: 'a', receipt_path: 'expenses/u1/a.jpg' };
  assert.strictEqual(T.expReceiptPath(old, { file: null, url: '', rm: true }, null), null);
  assert.strictEqual(T.expReceiptPath(old, { file: null, url: '' }, null), 'expenses/u1/a.jpg', 'untouched');
  assert.strictEqual(T.expReceiptPath(old, { file: {}, url: 'b', rm: true }, 'expenses/u1/a-x.jpg'), 'expenses/u1/a-x.jpg', 'removed then replaced');
  assert.strictEqual(T.expReceiptPath(null, { file: {}, url: 'b' }, 'expenses/u1/n.jpg'), 'expenses/u1/n.jpg');
  assert.strictEqual(T.expReceiptPath(null, { file: null, url: '' }, null), null, 'new receipt with no photo');
  assert.strictEqual(T.expHasPhoto(old, { rm: true }), false, 'no-photo confirm applies after removing');
  assert.strictEqual(T.expHasPhoto(old, {}), true);
  assert.deepStrictEqual(J(T.expFlags({ amount: 5, receipt_path: T.expReceiptPath(old, { rm: true }, null) })), ['No photo']);
  assert.ok(html.includes('let path=expReceiptPath(old,st,null);'), 'save uses the helper');
  assert.ok(html.includes('!expHasPhoto(old,st)&&!await confirmBox(vl(\'No photo of the receipt.'), 'no-photo confirmation stays');
  assert.ok(/if\(!st\.rm\)return;st\.rm=false/.test(html) && html.includes("toast(vl('Photo removed.','Foto quitada.'),{fn:"), 'Undo toast puts the photo back');
});
t('cancel / back: asks Throw away only when something was typed or a photo picked; clears draft and photo', () => {
  const none = { amount: '', date: '2026-11-29', vendor: ' ', category: 'Fuel', paid_with: 'own', job_id: 'j1', note: '', name: 'Ana' };
  assert.strictEqual(T.expHasDraft(none, { file: null, url: '' }), false, 'dates, category, job, name are only defaults');
  assert.strictEqual(T.expHasDraft(Object.assign({}, none, { amount: '4' }), { file: null, url: '' }), true);
  assert.strictEqual(T.expHasDraft(Object.assign({}, none, { vendor: 'Maverik' }), null), true);
  assert.strictEqual(T.expHasDraft(Object.assign({}, none, { note: 'x' }), null), true);
  assert.strictEqual(T.expHasDraft(none, { file: { name: 'a' }, url: 'blob:3' }), true, 'photo only');
  const st = { file: { name: 'a' }, url: 'blob:3', rm: true }; revoked = [];
  T.EXP.draftV = { amount: '4' };
  T.expClearDraft(st);
  assert.deepStrictEqual(J(st), { file: null, url: '', rm: false });
  assert.strictEqual(T.EXP.draftV, null);
  assert.deepStrictEqual(revoked, ['blob:3']);
  assert.ok(html.includes("vl('Throw away this receipt?','¿Tirar este recibo?')"), 'Spanish pair');
  assert.ok(html.includes("if(expHasDraft(expRead(fm),EXP.draft)&&!await confirmBox("), 'no question for an empty form');
  assert.ok(html.includes("data-expcancel>'+vl('Cancel','Cancelar')"), 'Cancel on the Turn in pane');
  assert.ok(html.includes("$('#exBack').onclick=()=>expLeave(false)"), 'top Back goes through the same check');
  assert.ok(html.includes("window.addEventListener('hashchange',()=>{if(!expHash||location.hash==='#receipt')return;"), 'phone / browser back handled');
  assert.ok(html.includes("window.scrollTo(0,0);expHashPush();render();expLoad()}"), 'history entry added on opening Expenses');
  assert.ok(/data-expcancel>'\+vl\('Cancel','Cancelar'\)\+'<\/button>'\)\+'<\/form>'/.test(html) || html.includes("(r?'':'<button type=\"button\" class=\"btn block expcancel\""), 'only the Turn in form, not Edit');
});
t('edit box: Cancel just closes (no save); delete still confirms; practice / view-as get no form to cancel', () => {
  assert.ok(html.includes("<div class=\"mbtns\"><button class=\"btn\" data-x>'+vl('Cancel','Cancelar')+'</button></div>',()=>{if(st.url)URL.revokeObjectURL(st.url)});"), 'Cancel closes and releases the picked photo');
  assert.ok(html.includes("if(!await confirmBox(vl('Delete this receipt (',"), 'delete still confirms');
  assert.ok(html.includes("if(!expAccess(S).submit||!expEditable(r,S.me&&S.me.id)){toast(expRoMsg());return}"), 'delete stays read-only in practice / view-as');
  assert.ok(html.includes("if(EXP.busy)return;if(!expAccess(S).submit){toast(expRoMsg());return}"), 'saving stays read-only in practice / view-as');
  assert.ok(html.includes("if(!A.submit)h+='<div class=\"card\">'+esc(expRoMsg())+'</div>';"), 'no Turn in form when read-only');
});
console.log(n + ' expenses tests passed');

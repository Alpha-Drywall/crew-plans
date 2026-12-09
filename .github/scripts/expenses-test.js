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
  'expForOther', 'expEnteredBy', 'expPersonKey', 'expWho', 'expCrewNames', 'expNeedsSetupOnBehalf', 'nameKey', 'isOfficeName',
  'TC_CODES', 'EXP_CC', 'EXP_CC_ES', 'expCcOpts', 'expCcName', 'expCcLabel', 'expCcOk', 'expCcCol', 'expNeedsSetupCostCode', 'expNewCols', 'expSeeCols', 'expColsReady',
  'OFF_TABLES', 'PR_TABLES', 'isPractice', 'roKind'];
const code = names.map(grab).join('\n') + '\n;({' + names.join(',') + '})';
let revoked = [];
let LANG = 'en', probe = null;
const ctx = { S: { asUser: null, office: [{ name: 'Ken VanSickle' }] }, vl: (en, es) => LANG === 'es' ? es : en,
  sb: { from: () => ({ select: cols => ({ limit: () => probe(cols) }) }) }, q: async p => { const r = await p; if (r.error) throw r.error; return r.data; }, URL: { revokeObjectURL: u => revoked.push(u) }, lsGet: () => null, Math, Date, String, Number, Set, Object, Array, JSON, isFinite, parseFloat, RegExp };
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
  assert.ok(html.includes("||(!isPractice()&&/^(?:[0-9a-f-]{36}\\/)?expenses\\//.test(objPath))"), 'receipt photos queue offline (not in practice)');
});
t('QuickBooks CSV: header, MM/DD/YYYY, plain amounts, quotes and commas escaped, formulas defused, links', () => {
  const rows = [R[0], Object.assign({}, R[1], { vendor: 'Joe\'s "Best" Tacos, Inc', note: 'lunch\nfor crew' }), Object.assign({}, R[3], { vendor: '=HYPERLINK("x")', user_name: '+Mike' }), R[5]];
  const csv = T.expCsv(rows, { 'expenses/u1/a.jpg': 'https://s/sign/a?token=1' });
  assert.ok(csv.startsWith('﻿'), 'BOM so Excel reads UTF-8');
  const L = csv.slice(1).split('\r\n');
  assert.strictEqual(L[0], 'Date,Vendor,Amount,Category/Account,Job (class),Paid with,Person,Memo,Receipt link,Entered by,Cost code');
  assert.strictEqual(L.length, 4, 'deleted row left out');
  assert.strictEqual(L[1], `10/31/2026,"'=HYPERLINK(""x"")",120.00,Tools,331-NORDIC,Alpha card,'+Mike,,,,`);
  assert.strictEqual(L[2], '11/03/2026,"Joe\'s ""Best"" Tacos, Inc",0.10,Meals,No job / shop,Own money - reimburse,Ana,lunch for crew,,,');
  assert.strictEqual(L[3], '11/28/2026,Maverik,42.17,Gas,330-U OF U OR5,Alpha card,Ana,,https://s/sign/a?token=1,,');
  assert.strictEqual(T.expQbRows([R[4]], {})[0][2], '', 'missing amount stays blank, not 0.00');
  assert.deepStrictEqual(J(T.EXP_QB_HEAD), ['Date', 'Vendor', 'Amount', 'Category/Account', 'Job (class)', 'Paid with', 'Person', 'Memo', 'Receipt link', 'Entered by', 'Cost code']);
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
  const ok = { amount: '42.17', date: '2026-11-29', vendor: 'Maverik', category: 'Gas', paid_with: 'card', name: 'Ana', job_id: 'j1', cost_code: '111' };
  const c = o => T.expCheck(Object.assign({}, ok, o), '2026-11-29');
  assert.strictEqual(c({}), '');
  assert.ok(/amount/.test(c({ amount: '' })));
  assert.ok(/future/.test(c({ date: '2026-12-01' })));
  assert.strictEqual(c({ date: '2026-11-30' }), '', 'a day ahead is OK (time zones)');
  assert.ok(/2 years/.test(c({ date: '2024-01-01' })));
  assert.ok(/date/.test(c({ date: '' })));
  assert.ok(/vendor/.test(c({ vendor: '  ' })));
  assert.ok(/category/.test(c({ category: 'Beer' })));
  assert.ok(/category/.test(c({ category: '' })), 'no photo: category needed');
  assert.ok(/paid/.test(c({ paid_with: 'venmo' })));
  assert.ok(/name/.test(c({ name: '' })));
});
t('with a receipt photo, Amount and Store / vendor are optional (saved as null and blank); without a photo both are still needed', () => {
  const ok = { amount: '42.17', date: '2026-11-29', vendor: 'Maverik', category: 'Gas', paid_with: 'card', name: 'Ana', job_id: 'j1', cost_code: '111' };
  const c = (o, ph) => T.expCheck(Object.assign({}, ok, o), '2026-11-29', ph);
  assert.strictEqual(c({ amount: '', vendor: '' }, true), '', 'photo: both blank is OK');
  assert.strictEqual(c({ amount: '', vendor: '', category: '' }, true), '', 'photo: category blank is OK too (saved as Other, the database default)');
  assert.ok(html.includes("category:v.category||'Other',"), 'blank category saves as Other');
  assert.ok(html.includes("opt('',vl('– from the photo','– de la foto'),!cat)"), 'blank category choice');
  assert.strictEqual(c({ amount: '  ' }, true), '');
  assert.ok(/amount/.test(c({ amount: '' }, false)) && /vendor/.test(c({ vendor: '' }, false)), 'no photo: still required');
  assert.ok(/dollars and cents/.test(c({ amount: 'abc' }, true)) && /more than \$0/.test(c({ amount: '0' }, true)) && /too big/.test(c({ amount: '60000' }, true)), 'a typed amount is still checked');
  assert.ok(/date/.test(c({ amount: '', date: '' }, true)), 'the date is still needed');
  assert.ok(html.includes("const er=expCheck(v,today(),expHasPhoto(old,st),{noCc:"), "the photo decides");
  assert.ok(html.includes("amount:String(v.amount||'').trim()?expAmt(v.amount).v:null,vendor:String(v.vendor||'').trim(),"), 'blank amount saves null, blank vendor saves an empty string');
  assert.ok(html.includes("No photo of the receipt. Turn it in anyway?"), 'the no-photo confirm stays');
  assert.strictEqual((html.match(/<small class="muted exphint">'\+vl\('Optional with a photo','Opcional con foto'\)/g) || []).length, 2, 'grey hint under Amount and Store / vendor');
  const blank = { id: 'z', user_id: 'u1', user_name: 'Ana', date: '2026-11-20', amount: null, vendor: '', category: 'Other', paid_with: 'card', receipt_path: 'expenses/u1/z.jpg' };
  const q = T.expQbRows([blank], {})[0];
  assert.strictEqual(q[1], ''); assert.strictEqual(q[2], '', 'blank, not 0.00');
  assert.ok(!/NaN|\$0\.00/.test(T.expCsv([blank], {})), 'CSV: no NaN or $0');
  const t0 = T.expTotals([blank, R[0]]); assert.strictEqual(t0.total, 42.17); assert.strictEqual(t0.n, 2);
  assert.deepStrictEqual(J(T.expFlags(blank)), ['No amount'], 'All receipts flags it (needs a look)');
  assert.ok(T.expFilter([blank], { flag: true }).length === 1);
  assert.strictEqual(T.expPdfGroups([blank])[0].total, 0);
  assert.ok(html.includes("num(r.amount)>0?expMoney(r.amount):''];"), 'PDF amount blank');
});
t('receipt photo: images only (HEIC ok), 8 MB max before shrinking, camera input, ~1600px JPEG 0.7', () => {
  assert.strictEqual(T.expFileErr({ type: 'image/jpeg', size: 3e6 }), '');
  assert.strictEqual(T.expFileErr({ type: '', name: 'IMG_1.HEIC', size: 3e6 }), '');
  assert.ok(/isn't a photo/.test(T.expFileErr({ type: 'application/pdf', name: 'a.pdf', size: 1000 })));
  assert.ok(/too big/.test(T.expFileErr({ type: 'image/png', size: 8 * 1024 * 1024 + 1 })));
  assert.strictEqual(T.expFileErr({ type: 'image/png', size: 8 * 1024 * 1024 }), '');
  assert.ok(html.includes('<input type="file" accept="image/*,.heic,.heif" capture="environment" data-expcam hidden>'), 'camera input');
  assert.ok(html.includes("const c=scaledCanvas(img,img.naturalWidth,img.naturalHeight,1600);URL.revokeObjectURL(img.src);const b=await toBlob(c,.7)"), 'compressed before upload');
  assert.ok(html.includes("expReceiptPath(old,st,S.me.id+'/expenses/'+id+"), 'stored under files/<user>/expenses/<id> (the bucket rule reads the first folder as the user id)');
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

/* ---------- Turn in for (a foreman enters a receipt for a crew member) ---------- */
const FM = 'f1';
t('Turn in for: default is himself, nothing extra is saved (works before the migration is run)', () => {
  assert.deepStrictEqual(J(T.expWho({ name: 'Ken', for: '' }, FM, 'Ken')), { user_name: 'Ken' });
  assert.deepStrictEqual(J(T.expWho({ name: ' Ken ' }, FM, 'Ken')), { user_name: 'Ken' }, 'no for field at all');
  assert.deepStrictEqual(J(T.expWho({ name: 'Ken', for: '' }, FM, 'Ken', { id: 'x', user_name: 'Ken' })), { user_name: 'Ken' }, 'editing an own receipt does not touch the new columns');
});
t('Turn in for: a crew member is the person, the foreman is who entered it', () => {
  assert.deepStrictEqual(J(T.expWho({ name: 'Ken', for: 'Mike Lopez' }, FM, 'Ken Foreman')), { user_name: 'Mike Lopez', payee_name: 'Mike Lopez', entered_by: 'f1', entered_by_name: 'Ken Foreman' });
  assert.strictEqual(T.expWho({ name: 'Ken', for: 'Mike' }, FM, '').entered_by_name, 'Ken', 'falls back to the typed name when the login has no saved name');
  assert.strictEqual(T.expWho({ name: 'K', for: 'x'.repeat(90) }, FM, 'K').payee_name.length, 60);
  assert.deepStrictEqual(J(T.expWho({ name: 'Ken', for: '' }, FM, 'Ken', { payee_name: 'Mike', entered_by: 'f1' })), { user_name: 'Ken', payee_name: null, entered_by: null, entered_by_name: null }, 'switching an entered-for receipt back to himself clears the three columns');
  assert.deepStrictEqual(J(T.expWho({ name: 'Ken', for: 'Dan' }, FM, 'Ken', { payee_name: 'Mike', entered_by: 'f1', entered_by_name: 'Ken' })), { user_name: 'Dan', payee_name: 'Dan', entered_by: 'f1', entered_by_name: 'Ken' }, 'edit can change who it is for');
});
const OB = { id: 'o', user_id: 'f1', user_name: 'Mike Lopez', payee_name: 'Mike Lopez', entered_by: 'f1', entered_by_name: 'Ken Foreman', date: '2026-11-27', amount: 55.5, vendor: 'Maverik', category: 'Gas', paid_with: 'own', job_id: null, receipt_path: 'expenses/f1/o.jpg', created_at: '2026-11-27T15:00:00Z' };
t('Turn in for: shows as Entered by in the list helpers; own receipts show nothing', () => {
  assert.strictEqual(T.expForOther(OB), true); assert.strictEqual(T.expForOther(R[0]), false);
  assert.strictEqual(T.expEnteredBy(OB), 'Ken Foreman'); assert.strictEqual(T.expEnteredBy(R[0]), '');
  assert.strictEqual(T.expEnteredBy(Object.assign({}, OB, { entered_by_name: null })), 'someone');
  assert.strictEqual(T.expForOther({ payee_name: 'x' }), false, 'a payee without entered_by is not shown as entered for');
  assert.ok(html.includes("(expEnteredBy(r)?'<i> · </i>'+esc(vl('Entered by ','Ingresado por '))+esc(expEnteredBy(r)):'')"), 'office / my list row says Entered by (Spanish pair)');
  assert.ok(html.includes("[vl('Entered by','Ingresado por'),expEnteredBy(r)]"), 'receipt details say Entered by');
});
t('Turn in for: exports list the receipt under the crew member and add Entered by (CSV, Excel use the same rows)', () => {
  const rows = T.expQbRows([OB, R[0]], {});
  const ob = rows.find(r => r[1] === 'Maverik' && r[6] === 'Mike Lopez');
  assert.strictEqual(ob[6], 'Mike Lopez', 'Person = the crew member');
  assert.strictEqual(ob[9], 'Ken Foreman', 'Entered by = the foreman');
  assert.strictEqual(rows.find(r => r[6] === 'Ana')[9], '', 'own receipts leave Entered by blank');
  assert.strictEqual(ob.length, T.EXP_QB_HEAD.length);
  assert.ok(T.expCsv([OB], {}).includes('Mike Lopez,,,Ken Foreman,'));
  const P = T.expPdfGroups([OB, R[0]]);
  const g = P.find(p => p.person === 'Mike Lopez');
  assert.strictEqual(g.by, 'Ken Foreman'); assert.strictEqual(P.find(p => p.person === 'Ana').by, '');
  assert.ok(html.includes("g.person+'  ·  '+g.label+(g.by?'  ·  Entered by '+g.by:'')"), 'PDF page header says Entered by');
  assert.ok(html.includes('[12,26,12,16,30,22,20,36,12,20,18].forEach'), 'Excel has the extra columns');
  assert.strictEqual(T.expTotals([OB]).own, 55.5, 'reimburse total counts it for the crew member');
});
t('Turn in for: person filter and PDF pages separate the crew member from the foreman', () => {
  const all = R.concat([OB]);
  assert.strictEqual(T.expFilter(all, { user: 'n:mike lopez' }).map(r => r.id).join(''), 'o');
  assert.strictEqual(T.expFilter(all, { user: 'u1' }).map(r => r.id).join(''), 'abc', 'the foreman (user f1) is not mixed in');
  assert.strictEqual(T.expPersonKey(OB), 'n:mike lopez'); assert.strictEqual(T.expPersonKey(R[0]), 'u1');
});
t('Turn in for: picker lists the shared crew list, no office names, not himself; keeps the saved name when editing', () => {
  const crew = [{ name: 'Mike Lopez' }, { name: 'dan' }, { name: 'Ken VanSickle' }, { name: ' Mike Lopez ' }, { name: 'Ken Foreman' }, { name: '' }];
  assert.deepStrictEqual(J(T.expCrewNames(crew, 'Ken Foreman')), ['dan', 'Mike Lopez']);
  assert.deepStrictEqual(J(T.expCrewNames([], 'Ken')), []);
  assert.deepStrictEqual(J(T.expCrewNames(null, 'Ken')), []);
  assert.deepStrictEqual(J(T.expCrewNames(crew, 'Ken Foreman', 'Gone Guy')), ['dan', 'Gone Guy', 'Mike Lopez'], 'someone taken off the list stays on the receipt being edited');
  assert.ok(html.includes("EXP.crew=crewOnly(await q(sb.from('crew_roster').select('name').eq('active',true).order('name')))"), 'same crew_roster list the time cards use');
  assert.ok(html.includes("vl('Turn in for','Entregar para')+'</span><select name=\"for\">'"), 'picker with Spanish label');
  assert.ok(html.includes("vl('Myself','Yo mismo')"), 'default is himself');
  assert.ok(html.includes("for:g('for').slice(0,60),"), 'draft keeps the choice when switching panes');
});
t('Turn in for: own-expense, edit window, remove photo and cancel flows are untouched', () => {
  assert.strictEqual(T.expEditable(OB, 'f1', Date.parse('2026-11-29T12:00:00Z')), true, 'the foreman who entered it can edit for 7 days');
  assert.strictEqual(T.expEditable(OB, 'u9', Date.parse('2026-11-29T12:00:00Z')), false, 'nobody else');
  assert.strictEqual(T.expEditable(OB, 'f1', Date.parse('2026-12-05T15:00:00Z')), false, 'locked after 7 days');
  const ok = { amount: '42.17', date: '2026-11-29', vendor: 'Maverik', category: 'Gas', paid_with: 'card', name: 'Ken', for: 'Mike', job_id: 'none', cost_code: '001' };
  assert.strictEqual(T.expCheck(ok, '2026-11-29'), '');
  assert.ok(/too long/.test(T.expCheck(Object.assign({}, ok, { for: 'y'.repeat(61) }), '2026-11-29')));
  const nd = { amount: '', vendor: '', note: '', for: 'Mike' };
  assert.strictEqual(T.expHasDraft(nd, { file: null, url: '' }), false, 'picking a person alone is not a draft to throw away');
  assert.ok(html.includes("receipt_path:path},expWho(v,S.me.id,myName(),old),"), 'save builds the person columns from the form');
  assert.ok(html.includes("else await q(sb.from('expenses').insert(Object.assign({id,user_id:S.me.id},row)));"), 'user_id stays the logged-in user (RLS own / office, photo folder)');
  assert.ok(html.includes("path=expReceiptPath(old,st,S.me.id+'/expenses/'+id"), 'photo stays in the foreman\'s own folder');
  assert.ok(T.expNeedsSetupOnBehalf({ message: "Could not find the 'payee_name' column of 'expenses' in the schema cache", code: 'PGRST204' }));
  assert.ok(!T.expNeedsSetupOnBehalf({ message: 'network down' }));
  assert.ok(html.includes('docs/expenses-on-behalf.sql'), 'friendly setup message names the SQL file');
});
t('Turn in for: the migration is idempotent, adds the columns and keeps RLS on own rows', () => {
  const sql = fs.readFileSync('docs/expenses-on-behalf.sql', 'utf8');
  for (const c of ['payee_name text', 'entered_by uuid', 'entered_by_name text']) assert.ok(sql.includes('add column if not exists ' + c), c);
  assert.ok(sql.includes('with check (user_id = auth.uid() and (entered_by is null or entered_by = auth.uid()))'), 'insert: entered_by must be yourself');
  assert.ok(/for update[\s\S]*using \(user_id = auth\.uid\(\) and created_at > now\(\) - interval '7 days'\)/.test(sql), '7-day window kept');
  assert.ok(!/disable row level security|grant all|to anon/i.test(sql));
  assert.ok(/drop policy if exists "expenses add own"[\s\S]*create policy "expenses add own"/.test(sql));
});

/* ---------- Cost code (optional, on the same row as Job) ---------- */
t('Cost code: the MATERIAL codes (labor code minus 1), blank first, Spanish labels; time cards keep the labor codes', () => {
  assert.deepStrictEqual(J(T.expCcOpts().map(o => o[0])), ['001', '111', '121', '124', '131', '141', '151', '161', '171']);
  assert.deepStrictEqual(J(T.expCcOpts().map(o => o[1])), ['001 Office', '111 Framing', '121 Hanging / Board', '124 Travel (gas/hotel)', '131 Finishing', '141 Misc / Clean / Sup', '151 Acoustical', '161 Insulation', '171 Extra work']);
  assert.deepStrictEqual(J(T.TC_CODES.map(o => o[0])), ['001', '112', '122', '124', '132', '142', '152', '162', '172'], 'time cards still use the labor codes');
  T.TC_CODES.forEach(o => { if (o[0] !== '001' && o[0] !== '124') assert.ok(T.expCcOpts().some(x => +x[0] === +o[0] - 1), o[0] + ' has its material code (minus 1) on receipts'); });
  T.expCcOpts().forEach(o => assert.ok(o[0] === '001' || o[0] === '124' || !T.TC_CODES.some(x => x[0] === o[0]), o[0] + ' is not a labor code (124 Travel is shared, Ken Dec 9)'));
  assert.ok(!html.includes('expCcOpts=()=>TC_CODES'), 'receipts do not reuse the time card list');
  assert.strictEqual(T.expCcName('141'), '141 Misc / Clean / Sup');
  assert.strictEqual(T.expCcName('111'), '111 Framing');
  assert.strictEqual(T.expCcName(''), ''); assert.strictEqual(T.expCcName(null), '');
  assert.strictEqual(T.expCcName('999'), '999', 'an unknown code still shows');
  assert.strictEqual(T.expCcName('112'), '112', 'an older receipt saved with a labor code still shows its code');
  assert.strictEqual(T.expCcLabel('112'), '112');
  LANG = 'es'; assert.strictEqual(T.expCcLabel('141'), '141 Varios / Limpieza / Sup'); assert.strictEqual(T.expCcLabel('121'), '121 Colgar panel'); assert.strictEqual(T.expCcLabel('112'), '112'); LANG = 'en';
  assert.strictEqual(T.expCcLabel('141'), '141 Misc / Clean / Sup');
  assert.deepStrictEqual(J(Object.keys(T.EXP_CC_ES).sort()), J(T.EXP_CC.map(o => o[0]).sort()), 'Spanish label for every code');
  assert.ok(html.includes("(cc&&!expCcOk(cc)?opt(cc,cc,true):'')"), 'editing an older receipt keeps its saved code as an option');
  assert.ok(html.includes("<select name=\"cost_code\" aria-label=\"'+esc(vl('Cost code','Código de costo'))+'\">'+opt('',vl('Pick a code','Escoge el código'),!cc)"), 'nothing picked at first: the person picks it');
  assert.ok(html.includes("vl('Cost code','Código')"), 'Spanish label on the form');
});
t('Job and cost code: always picked on new saves and edits (No job / shop + 001 Office for non-job spending); only a listed code passes', () => {
  const ok = { amount: '42.17', date: '2026-11-29', vendor: 'Maverik', category: 'Gas', paid_with: 'card', name: 'Ana', job_id: 'j1', cost_code: '111' };
  assert.strictEqual(T.expCheck(ok, '2026-11-29'), '');
  assert.strictEqual(T.expCheck(Object.assign({}, ok, { cost_code: '' }), '2026-11-29'), 'Pick a cost code.');
  assert.strictEqual(T.expCheck(Object.assign({}, ok, { cost_code: undefined }), '2026-11-29', true), 'Pick a cost code.', 'a photo does not make it optional');
  assert.strictEqual(T.expCheck(Object.assign({}, ok, { cost_code: '' }), '2026-11-29', false, { noCc: true }), '', 'cost code column not set up yet: the existing setup path lets it go blank');
  assert.strictEqual(T.expCheck(Object.assign({}, ok, { job_id: '' }), '2026-11-29'), 'Pick the job.');
  assert.strictEqual(T.expCheck(Object.assign({}, ok, { job_id: '' }), '2026-11-29', true), 'Pick the job.', 'a photo does not make it optional');
  assert.strictEqual(T.expCheck(Object.assign({}, ok, { job_id: 'none', cost_code: '001' }), '2026-11-29'), '', 'no job: No job / shop and 001 Office');
  assert.ok(html.includes("opt('',vl('Pick the job','Escoge el trabajo'),!job)+opt('none',vl('No job / shop','Sin trabajo / taller'),job==='none')"), 'Pick the job first, No job / shop is an explicit choice');
  assert.ok(html.includes("job=r?(r.job_id||'none'):(d.job_id!=null?d.job_id:''),"), 'an old receipt with no job edits as No job / shop; a new one starts unpicked');
  assert.ok(html.includes("{noCc:EXP.cols.cost_code==='missing'}") && html.includes("EXP.cols.cost_code='missing';return 'cost_code'"), 'setup message path kept');
  assert.strictEqual(T.expCheck(Object.assign({}, ok, { cost_code: '141' }), '2026-11-29'), '');
  assert.ok(/cost code/.test(T.expCheck(Object.assign({}, ok, { cost_code: '999' }), '2026-11-29')));
  assert.deepStrictEqual(J(T.EXP_CATS), ['Gas', 'Materials', 'Meals', 'Lodging', 'Tools', 'Other'], 'Category unchanged');
  assert.strictEqual(T.expHasDraft({ amount: '', vendor: '', note: '', cost_code: '111' }, { file: null, url: '' }), false, 'picking a code alone is not a draft to throw away');
});
t('Cost code: on the same row as Job (Job wide, cost code narrow), wraps only on very narrow screens', () => {
  assert.ok(html.includes('.expjr{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.6fr) 112px;gap:8px}'));
  assert.ok(html.includes('@media(max-width:359px){.expjr{grid-template-columns:1fr 1fr}.expjr .expcc{grid-column:1/-1}}'));
  const i = html.indexOf('<div class="expjr">'), j = html.indexOf('name="job_id"'), k = html.indexOf('name="cost_code"');
  assert.ok(i > 0 && i < j && j < k, 'Category, Job, Cost code in one row');
  assert.ok(!html.includes(`<div class="two"><label class="field"><span>'+vl('Category'`), 'the old two-column row is gone');
  assert.ok(html.includes("cost_code:g('cost_code').slice(0,8)}}"), 'draft keeps the cost code when switching panes');
});
t('Cost code: saved only when picked (works before the migration), cleared on edit, kept on unrelated edits', () => {
  assert.deepStrictEqual(J(T.expCcCol({ cost_code: '' }, null)), {}, 'nothing sent without a code');
  assert.deepStrictEqual(J(T.expCcCol({}, { id: 'a' })), {}, 'editing a receipt that never had one');
  assert.deepStrictEqual(J(T.expCcCol({ cost_code: '111' }, null)), { cost_code: '111' });
  assert.deepStrictEqual(J(T.expCcCol({ cost_code: '' }, { cost_code: '111' })), { cost_code: null }, 'blanked on edit');
  assert.deepStrictEqual(J(T.expCcCol({ cost_code: '141' }, { cost_code: '111' })), { cost_code: '141' });
  assert.ok(html.includes("receipt_path:path},expWho(v,S.me.id,myName(),old),expCcCol(v,old));"), 'save adds it to the row (own and Turn in for)');
});
// needs-setup check before saving: saves go through the offline outbox (no error comes back), so the app asks for the column first
(async () => {
  // which new columns a save needs
  assert.deepStrictEqual(J(T.expNewCols({ cost_code: '' }, null)), []);
  assert.deepStrictEqual(J(T.expNewCols({ cost_code: '111' }, null)), ['cost_code']);
  assert.deepStrictEqual(J(T.expNewCols({ cost_code: '111' }, { cost_code: '131' })), [], 'the receipt already has the column');
  assert.deepStrictEqual(J(T.expNewCols({ for: 'Mike' }, null)), ['payee_name', 'entered_by', 'entered_by_name']);
  assert.deepStrictEqual(J(T.expNewCols({ for: 'Mike', cost_code: '141' }, null)), ['cost_code', 'payee_name', 'entered_by', 'entered_by_name']);
  // before the migration: the probe gets the missing-column error -> setup message, nothing saved
  T.EXP.cols = {};
  probe = async () => ({ error: { code: '42703', message: 'column expenses.cost_code does not exist' } });
  assert.strictEqual(await T.expColsReady(['cost_code']), 'cost_code');
  probe = async () => ({ error: { code: 'PGRST204', message: "Could not find the 'payee_name' column of 'expenses' in the schema cache" } });
  assert.strictEqual(await T.expColsReady(['payee_name', 'entered_by', 'entered_by_name']), 'for');
  // no signal: not blocked, the outbox takes it
  probe = async () => { throw new TypeError('Failed to fetch'); };
  assert.strictEqual(await T.expColsReady(['cost_code']), '');
  // after the migration: OK and remembered (no second ask)
  let asked = 0; probe = async cols => { asked++; return { data: [], error: null }; };
  assert.strictEqual(await T.expColsReady(['cost_code']), ''); assert.strictEqual(await T.expColsReady(['cost_code']), ''); assert.strictEqual(asked, 1);
  // a loaded receipt with the key means the column is there; an outbox row without it doesn't mean missing
  T.EXP.cols = {}; T.expSeeCols([{ id: 'w' }, { id: 'a', cost_code: null }]); assert.strictEqual(T.EXP.cols.cost_code, true);
  T.EXP.cols = {}; T.expSeeCols([{ id: 'w' }]); assert.strictEqual(T.EXP.cols.cost_code, undefined);
  assert.strictEqual(await T.expColsReady([]), '');
  assert.ok(T.expNeedsSetupCostCode({ code: 'PGRST204', message: "Could not find the 'cost_code' column of 'expenses' in the schema cache" }));
  assert.ok(!T.expNeedsSetupCostCode({ message: 'Failed to fetch' }));
  assert.ok(T.expNeedsSetupCostCode({ code: '23514', message: 'new row for relation "expenses" violates check constraint "expenses_cost_code_ok"' }), 'the old labor-code check turning down a material code means setup');
  assert.ok(html.includes("const nc=expNewCols(v,old);if(nc.length){const k=await expColsReady(nc);if(k){toast(k==='cost_code'?expCcSetupMsg():expForSetupMsg());return}}"), 'checked before the photo upload and the save');
  assert.ok(html.includes("vl('Cost code needs setup (tell Ken: docs/expenses-cost-code.sql). Nothing saved."), 'clear message names the SQL file');
  assert.ok(/expCcSetupMsg=\(\)=>vl\('[^']+','El código de costo necesita configuración \(avísale a Ken: docs\/expenses-cost-code\.sql\)/.test(html), 'Spanish pair');
  assert.ok(html.includes('docs/expenses-on-behalf.sql'), 'Turn in for message kept');
  console.log('ok - Cost code: needs-setup probe (async)'); n++;
  rest();
})().catch(e => { console.error(e); process.exit(1); });
function rest() {
t('Cost code: list row, receipt details, CSV / Excel last column, PDF column next to Job', () => {
  const r = Object.assign({}, R[0], { cost_code: '111' });
  const row = T.expQbRows([r], {})[0];
  assert.strictEqual(row.length, T.EXP_QB_HEAD.length);
  assert.strictEqual(T.EXP_QB_HEAD[T.EXP_QB_HEAD.length - 1], 'Cost code', 'new last column');
  assert.strictEqual(row[row.length - 1], '111 Framing');
  assert.strictEqual(T.expQbRows([Object.assign({}, R[0], { cost_code: '141' })], {})[0][10], '141 Misc / Clean / Sup');
  assert.strictEqual(T.expQbRows([R[0]], {})[0][10], '', 'blank when none');
  assert.ok(T.expCsv([r], {}).split('\r\n')[1].endsWith(',,111 Framing'));
  assert.strictEqual(row[8], '', 'Receipt link column (Excel hyperlink r[8]) did not move');
  assert.ok(html.includes("+(r.cost_code?' · '+esc(expCcLabel(r.cost_code)):'')"), 'list row shows it');
  assert.ok(html.includes("[[vl('Cost code','Código de costo'),expCcLabel(r.cost_code)]]"), 'receipt details show it');
  assert.ok(html.includes("['Job',112],['Cost code',72],['Paid with',64],['Amount',70]]"), 'PDF column next to Job');
  assert.ok(html.includes("expJobLabel(r),expCcName(r.cost_code),r.paid_with==='own'"), 'PDF row value');
  assert.ok(html.includes("if(c[0]==='Amount')doc.text("), 'PDF amount still right-aligned');
  const w = html.match(/const cols=\[\['Date',(\d+)\],\['Vendor',(\d+)\],\['Category',(\d+)\],\['Job',(\d+)\],\['Cost code',(\d+)\],\['Paid with',(\d+)\],\['Amount',(\d+)\]\]/);
  assert.strictEqual(w.slice(1).map(Number).reduce((a, b) => a + b, 0), 540, 'PDF table still fits the page');
});
t('Cost code: the migration is idempotent, nullable, checks the codes, leaves RLS alone', () => {
  const sql = fs.readFileSync('docs/expenses-cost-code.sql', 'utf8');
  assert.ok(sql.includes('alter table public.expenses add column if not exists cost_code text;'));
  assert.ok(sql.includes('alter table public.expenses drop constraint if exists expenses_cost_code_ok;'), 'running it again swaps the old labor-code check');
  assert.ok(sql.includes("check (cost_code is null or cost_code in ('001','111','121','124','131','141','151','161','171')) not valid;"), 'material codes; older rows left alone');
  for (const o of T.EXP_CC) assert.ok(sql.includes("'" + o[0] + "'"), 'SQL allows ' + o[0]);
  assert.ok(!/'112'|'122'|'132'|'142'/.test(sql.replace(/^--.*$/mg, '')), 'no labor codes allowed on receipts');
  assert.ok(!/policy|row level security|grant /i.test(sql.replace(/^--.*$/mg, '')), 'RLS not touched');
  assert.ok(/Ken runs this ONCE[\s\S]*paste the SQL text/.test(sql), 'header: Ken pastes the text in the SQL Editor');
  assert.ok(!/not null/i.test(sql.replace(/^--.*$/mg, '')), 'nullable');
});
console.log(n + ' expenses tests passed');
}

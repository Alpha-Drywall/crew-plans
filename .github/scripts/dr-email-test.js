// Daily report GC email (Dec 8): a report on a job with no SharePoint folder ("Chase Bank - Lehi UT Project", no job number) was never
// emailed, because crew-sync stopped at the folder before the email; it used up its 6 tries and a re-save never reset them.
// Checks: fileReports (index.ts, type marks taken out) emails the GC even when filing fails; errors say which part failed;
// re-saving a report resets file_tries; the report and toolbox talk status lines show each part. Made-up jobs only.
const fs = require('fs');
const assert = require('assert');
require('../../supabase/functions/crew-sync/mailsig.js'); // globalThis.MailSig, as index.ts loads it
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

const a = ts.indexOf('export async function fileReports'), b = ts.indexOf('/** Toolbox talks: file each');
assert.ok(a > 0 && b > a, 'fileReports in index.ts');
const code = ts.slice(a, b).replace(/^export /, '')
  .replace(/\(g: Graph, db: Db, from: string\)/, '(g, db, from)')
  .replace(/\(e as Error\)/g, 'e').replace(/new Map<string, any>\(\)/, 'new Map()').replace(/const cache: \{ list\?: any\[\] \} = \{\}/, 'const cache = {}')
  .replace(/const results: any\[\] = \[\]/, 'const results = []').replace(/const patch: Record<string, unknown> =/, 'const patch =');
assert.ok(!/: (string|any|Record)/.test(code.replace(/'[^']*'|`[^`]*`/g, '')), 'no type marks left');
const num = v => { const x = Number(v); return isFinite(x) ? x : 0; };
const emailsOf = s => String(s || '').split(/[,;\s]+/).map(x => x.trim()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
const jobFolder = async (g, j) => { if (j.sp_folder) return j.sp_folder; const no = (String(j.name).match(/^\s*(\d{3,})/) || [])[1]; if (!no) throw new Error('Job name has no job number at the start'); return no + '-FOLDER'; };
const reportTitle = (log, job) => ({ file: 'DR ' + log.date + '.pdf', subject: 'Daily Report ' + log.date, jobT: job.name, dateUS: log.date, who: log.name });
const fileReports = new Function('num', 'emailsOf', 'jobFolder', 'reportTitle', code + ';return fileReports;')(num, emailsOf, jobFolder, reportTitle);

function fakes(logs, jobs, opt = {}) {
  const puts = [], mails = [];
  const g = { put: async p => { if (opt.putFail) throw new Error(opt.putFail); puts.push(p); },
    sendMail: async (from, to, subj) => { if (opt.mailFail) throw new Error(opt.mailFail); mails.push({ from, to, subj }); } };
  const db = { pendingReports: async () => logs, setLog: async (id, p) => { Object.assign(logs.find(x => x.id === id), p); },
    jobs: async () => jobs, setJob: async () => { }, pdf: async () => new Uint8Array([1]) };
  return { g, db, puts, mails };
}
const chase = { id: 'j1', name: 'Chase Bank - Lehi UT Project', gc_email: 'josh@x.test tony@x.test', sp_folder: null };
const numbered = { id: 'j2', name: '905 - TEST SHOP', gc_email: 'super@gc.test', sp_folder: '905-TEST SHOP' };
const log = (id, job, x) => Object.assign({ id, job_id: job, date: '2026-12-08', name: 'Hugo', pdf_path: job + '/r.pdf', send_gc: true, filed_at: null, sent_at: null, file_tries: 0 }, x);

(async () => {
  // the Dec 8 case: no job number -> not filed, but the GC email still goes out once
  let L = [log('l1', 'j1')]; let F = fakes(L, [chase]);
  let r = await fileReports(F.g, F.db, 'daily@x.test');
  assert.deepStrictEqual(F.mails, [{ from: 'daily@x.test', to: ['josh@x.test', 'tony@x.test'], subj: 'Daily Report 2026-12-08' }]);
  assert.deepStrictEqual(F.puts, []);
  assert.ok(L[0].sent_at && !L[0].filed_at && L[0].file_tries === 1 && /^Not filed: Job name has no job number/.test(L[0].file_error), JSON.stringify(L[0]));
  assert.ok(r[0].error && r[0].sent_at);
  // next run (still not filed): the email is not sent again
  F = fakes(L, [chase]); await fileReports(F.g, F.db, 'daily@x.test');
  assert.strictEqual(F.mails.length, 0, 'not emailed twice'); assert.strictEqual(L[0].file_tries, 2);
  ok('no job folder: GC still emailed (once), "Not filed" reason kept, tries counted');

  // normal job: filed and emailed, no error
  L = [log('l2', 'j2')]; F = fakes(L, [numbered]); r = await fileReports(F.g, F.db, 'd@x.test');
  assert.ok(r[0].ok && L[0].filed_at && L[0].sent_at && L[0].file_error === null);
  assert.deepStrictEqual(F.puts, ['905-TEST SHOP/Daily Reports/DR 2026-12-08.pdf']);
  ok('numbered job: filed in Daily Reports and emailed');

  // email fails: still filed, "Not emailed" reason; filed run twice -> not filed again, email retried
  L = [log('l3', 'j2')]; F = fakes(L, [numbered], { mailFail: 'Graph POST -> 403 Forbidden' }); await fileReports(F.g, F.db, 'd@x.test');
  assert.ok(L[0].filed_at && !L[0].sent_at && /^Not emailed: Graph POST -> 403/.test(L[0].file_error), L[0].file_error);
  F = fakes(L, [numbered]); await fileReports(F.g, F.db, 'd@x.test');
  assert.deepStrictEqual(F.puts, [], 'not filed twice'); assert.strictEqual(F.mails.length, 1); assert.ok(L[0].sent_at && L[0].file_error === null);
  ok('email failure: filed anyway, "Not emailed" reason, email retried next run without filing twice');

  // both fail; no GC email; Send to GC off
  L = [log('l4', 'j1')]; F = fakes(L, [{ ...chase, gc_email: '' }]); await fileReports(F.g, F.db, 'd@x.test');
  assert.strictEqual(L[0].file_error, 'Not filed: Job name has no job number at the start · Not emailed: No GC email on the job');
  L = [log('l5', 'j2', { send_gc: false })]; F = fakes(L, [numbered]); await fileReports(F.g, F.db, 'd@x.test');
  assert.strictEqual(F.mails.length, 0); assert.ok(L[0].filed_at);
  L = [log('l6', 'jX')]; F = fakes(L, []); r = await fileReports(F.g, F.db, 'd@x.test'); assert.ok(/Job not found/.test(L[0].file_error));
  ok('both reasons shown together; Send to GC off never emails; missing job still an error');

  // ---- app side ----
  const sub = html.slice(html.indexOf('function renderLogForm('), html.indexOf('let pdfP=null;'));
  assert.ok(/o\.file_tries=0;/.test(sub) && sub.indexOf('o.file_tries=0') < sub.indexOf("sb.from('logs').upsert(o"), 're-save resets file_tries before the upsert');
  ok('re-saving a report starts filing and the GC email over (file_tries back to 0)');

  const grab = name => { const i = html.indexOf('function ' + name + '('); assert.ok(i > 0, name); let d = 0, j = html.indexOf('{', i); for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}' && !--d) break; } return html.slice(i, j + 1); };
  const ctx = new Function('S', 'num', 'esc', 'isPractice', 'vl', grab('fileErrs') + ';' + grab('reportStatus') + ';return {fileErrs,reportStatus};')(
    {}, num, s => String(s), () => false, (en) => en);
  assert.deepStrictEqual(ctx.fileErrs({ file_error: 'Not filed: A · Not emailed: B' }), { file: 'A', mail: 'B' });
  assert.deepStrictEqual(ctx.fileErrs({ file_error: 'Job not found' }), { file: 'Job not found', mail: 'Job not found' });
  const st = x => ctx.reportStatus(Object.assign({ id: 'x', pdf_path: 'p', send_gc: true, file_tries: 1 }, x));
  assert.ok(/⚠ Not filed: Job name has no job number/.test(st({ sent_at: 't', file_error: 'Not filed: Job name has no job number at the start' })) && /✓ Sent to GC/.test(st({ sent_at: 't', file_error: 'Not filed: x' })));
  assert.ok(/✓ In job folder · ⚠ Not emailed: 403/.test(st({ filed_at: 't', file_error: 'Not emailed: 403' })));
  assert.ok(/Filing to job folder… · Sending to GC…/.test(st({})));
  assert.ok(/Save the report again/.test(st({ file_tries: 6, file_error: 'Not filed: x' })) && !/Save the report again/.test(st({ file_tries: 6, filed_at: 't', sent_at: 't' })));
  ok('report status shows each part: filed / not filed, sent / not emailed, and "save again" when it gave up');
  console.log(n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

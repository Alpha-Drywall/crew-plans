// Toolbox talks filing (crew-sync): talks.js names the file and email, and fileTalks (index.ts) files each saved talk's PDF to
// <job folder>/Safety/Toolbox Talks, emails the GC when asked, records filed / sent / errors on the row, and stops after 6 tries.
// crew-sync is TypeScript and CI runs Node 20, so fileTalks is run here with its type marks taken out. Made-up jobs only.
const fs = require('fs');
const assert = require('assert');
require('../../supabase/functions/crew-sync/mailsig.js'); // globalThis.MailSig, as index.ts loads it
const Talks = require('../../supabase/functions/crew-sync/talks.js');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

const job = { id: 'j1', name: '905 - TEST SHOP', gc_email: 'super@gc.test; pm@gc.test', sp_folder: '905-TEST SHOP' };
const t1 = { id: 't1', job_id: 'j1', date: '2026-12-09', topic: 'ladders', leader: 'Pepe', crew: [{ name: 'A', sig: 'data:x' }, { name: 'B', sig: null }], pdf_path: 'j1/talks/a.pdf', send_gc: true, file_tries: 0 };
const N = Talks.talkNames(t1, job);
assert.strictEqual(N.file, 'Toolbox Talk – 12-9-2026 – Ladders – 905 TEST SHOP – Pepe.pdf');
assert.strictEqual(N.subject, 'Toolbox Talk – 12/9/2026 – Ladders – 905 TEST SHOP');
assert.ok(/1 of 2 crew members signed/.test(N.body) && /given by Pepe/.test(N.body), N.body);
assert.strictEqual(N.folder, 'Safety/Toolbox Talks');
assert.ok(!/[\\/:*?"<>|#%]/.test(Talks.talkNames({ ...t1, leader: 'A/B: "x"?' }, { name: '9 - A|B#C' }).file), 'no characters SharePoint refuses');
assert.strictEqual(Talks.talkNames({ ...t1, topic: 'nope', title: '' }, job).title, 'Toolbox talk');
ok('file name, subject and email text (English title, job, date, who; how many signed)');

// every talk in the app has an English title here, the same as the app's
const lib = html.match(/const TT_TALKS=(\[[\s\S]*?\n\]);/);
assert.ok(lib, 'TT_TALKS in index.html');
const TT = new Function('return ' + lib[1])();
assert.deepStrictEqual(TT.map(x => x.id).sort(), Object.keys(Talks.TITLES).sort(), 'same talks in the app and in crew-sync');
TT.forEach(x => assert.strictEqual(Talks.TITLES[x.id], x.en.t, x.id + ' title'));
ok('every app talk has the same English title in crew-sync (' + TT.length + ' talks)');

assert.strictEqual(Talks.talkTodo(t1), true);
assert.strictEqual(Talks.talkTodo({ ...t1, filed_at: 'x', sent_at: 'y' }), false);
assert.strictEqual(Talks.talkTodo({ ...t1, filed_at: 'x', send_gc: false }), false);
assert.strictEqual(Talks.talkTodo({ ...t1, pdf_path: null }), false);
assert.strictEqual(Talks.talkTodo({ ...t1, file_tries: 6 }), false);
ok('what still needs filing or the GC email; gives up after 6 tries');

// ---- fileTalks from index.ts, type marks taken out ----
const a = ts.indexOf('export async function fileTalks'), b = ts.indexOf('// ---------------- Time cards');
assert.ok(a > 0 && b > a, 'fileTalks in index.ts');
const code = ts.slice(a, b).replace(/^export /, '')
  .replace(/\(g: Graph, db: Db, from: string\)/, '(g, db, from)').replace(/let talks: any\[\];/, 'let talks;')
  .replace(/\(e as Error\)/g, 'e').replace(/new Map<string, any>\(\)/, 'new Map()').replace(/const cache: \{ list\?: any\[\] \} = \{\}/, 'const cache = {}')
  .replace(/const results: any\[\] = \[\]/, 'const results = []').replace(/const patch: Record<string, unknown> =/, 'const patch =');
const num = v => { const x = Number(v); return isFinite(x) ? x : 0; };
const emailsOf = s => String(s || '').split(/[,;\s]+/).map(x => x.trim()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
const fileTalks = new Function('Talks', 'num', 'emailsOf', 'jobFolder', code + ';return fileTalks;')(Talks, num, emailsOf, async (g, j) => j.sp_folder);
assert.ok(/out\.talks = await fileTalks\(g, db,/.test(ts) && /action === 'reports' \|\| action === 'all'\) \{ try \{ out\.talks/.test(ts), 'runs with the daily reports (app nudge and nightly)');
assert.ok(/import '\.\/talks\.js';/.test(ts), 'index.ts loads talks.js');

function fakes(talks, jobs) {
  const puts = [], mails = [], sets = [];
  const g = { put: async (p, bytes) => { puts.push(p); }, sendMail: async (from, to, subj, body, att) => { mails.push({ from, to, subj, att: att.name }); } };
  const db = { pendingTalks: async () => talks, setTalk: async (id, p) => { sets.push([id, p]); const t = talks.find(x => x.id === id); Object.assign(t, p); },
    jobs: async () => jobs, setJob: async () => { }, pdf: async p => new Uint8Array([1, 2, 3]) };
  return { g, db, puts, mails, sets };
}
(async () => {
  let F = fakes([{ ...t1 }], [job]);
  let r = await fileTalks(F.g, F.db, 'daily@x.test');
  assert.deepStrictEqual(F.puts, ['905-TEST SHOP/Safety/Toolbox Talks/' + N.file]);
  assert.deepStrictEqual(F.mails, [{ from: 'daily@x.test', to: ['super@gc.test', 'pm@gc.test'], subj: N.subject, att: N.file }]);
  assert.ok(r[0].ok && r[0].filed_at && r[0].sent_at && r[0].file_tries === 1);
  ok('files the PDF in Safety/Toolbox Talks and emails every GC address on the job');

  // run twice: already filed and sent -> the server's query leaves it out; if it is handed in anyway nothing is filed again
  const done = F.db.pendingTalks ? (await F.db.pendingTalks())[0] : null;
  F = fakes([done], [job]); r = await fileTalks(F.g, F.db, 'daily@x.test');
  assert.deepStrictEqual(F.puts, [], 'not filed twice'); assert.deepStrictEqual(F.mails, [], 'not emailed twice');
  ok('run twice: not filed or emailed again');

  F = fakes([{ ...t1, send_gc: false }], [job]); await fileTalks(F.g, F.db, 'd@x.test');
  assert.strictEqual(F.puts.length, 1); assert.strictEqual(F.mails.length, 0);
  F = fakes([{ ...t1 }], [{ ...job, gc_email: '' }]); r = await fileTalks(F.g, F.db, 'd@x.test');
  assert.strictEqual(F.puts.length, 1, 'still filed'); assert.ok(/No GC email/.test(r[0].error));
  const t = (await F.db.pendingTalks())[0]; assert.ok(t.filed_at && !t.sent_at && t.file_tries === 1 && /No GC email/.test(t.file_error));
  ok('Send to GC off: filed only; no GC email on the job: filed, error shown on the talk, tries counted');

  F = fakes([{ ...t1 }], []); r = await fileTalks(F.g, F.db, 'd@x.test'); assert.ok(/Job not found/.test(r[0].error));
  F = fakes([], [job]); F.db.pendingTalks = async () => { throw new Error('relation "public.safety_talks" does not exist'); };
  assert.deepStrictEqual(await fileTalks(F.g, F.db, 'd@x.test'), [], 'before the SQL is run: nothing, no error');
  ok('missing job -> error on the talk; before the one-time setup -> quietly nothing');
  console.log(n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

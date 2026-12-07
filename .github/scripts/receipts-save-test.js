// Receipts really save (Dec 7): a receipt waits for the server before it says "Turned in", and a refusal shows why instead of looking saved.
// Cause found Dec 7: the app saves photos at <user id>/expenses/<id>.jpg, but the live expenses table only allowed expenses/<user id>/...
// and no upload rule let foremen use that folder, so every receipt with a photo was refused after the outbox had already said OK.
// The database side is docs/expenses-photo-path.sql.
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
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

(async () => {
  const names = ['opKey', 'EXP_SETTLE_MS', 'expRefusedMsg', 'expSettled'];
  const ctx = { vl: (en) => en, isPractice: () => false, navigator: { onLine: true }, OFF: { ops: [], online: true, failed: [] }, S: { me: { id: 'u1' } },
    setTimeout, Promise, Date, String, Error, Array, Object };
  vm.runInNewContext('var myOps=()=>OFF.ops.filter(o=>o.sub===S.me.id);', ctx);
  const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);

  await t('opKey: a photo by its path, an insert by its row id, an update by its id filter', () => {
    assert.strictEqual(T.opKey({ kind: 'file', path: 'u1/expenses/r1.jpg' }), 'u1/expenses/r1.jpg');
    assert.strictEqual(T.opKey({ kind: 'insert', rows: [{ id: 'r1' }] }), 'r1');
    assert.strictEqual(T.opKey({ kind: 'update', filters: [['id', 'r1']] }), 'r1');
    assert.strictEqual(T.opKey({ kind: 'update', filters: [['user_id', 'u1']] }), '');
    assert.strictEqual(T.opKey(null), '');
  });

  await t('refused: the check / permission refusal says the database needs its update and nothing was turned in; other errors show the reason', () => {
    const m = T.expRefusedMsg({ status: 400, reason: '23514: new row for relation "expenses" violates check constraint "expenses_check"' });
    assert.ok(/one-time update/.test(m) && /expenses-photo-path\.sql/.test(m) && /Nothing was turned in/.test(m), m);
    assert.ok(/one-time update/.test(T.expRefusedMsg({ status: 403, reason: 'new row violates row-level security policy' })));
    const o = T.expRefusedMsg({ status: 400, reason: 'something else' });
    assert.ok(/wasn’t saved/.test(o) && /something else/.test(o) && /Try again/.test(o), o);
  });

  await t('settled: waits while its own change is queued, then OK; a refusal of that change throws; an old refusal of it is ignored', async () => {
    ctx.OFF.failed = [{ key: 'r1', status: 400, reason: 'old' }];
    const op = { sub: 'u1', kind: 'insert', rows: [{ id: 'r1' }] };
    ctx.OFF.ops = [op];
    setTimeout(() => { ctx.OFF.ops = []; }, 400);
    assert.strictEqual(await T.expSettled('r1'), '', 'sent: saved');
    ctx.OFF.ops = [op];
    setTimeout(() => { ctx.OFF.failed = ctx.OFF.failed.concat([{ key: 'r1', status: 400, reason: 'violates check constraint "expenses_check"' }]); ctx.OFF.ops = []; }, 400);
    await assert.rejects(T.expSettled('r1'), e => e.expRefused === true && /one-time update/.test(e.message));
    ctx.OFF.ops = [{ sub: 'u1', kind: 'file', path: 'u1/expenses/r2.jpg' }];
    setTimeout(() => { ctx.OFF.failed = ctx.OFF.failed.concat([{ key: 'other', status: 400, reason: 'x' }]); ctx.OFF.ops = []; }, 300);
    assert.strictEqual(await T.expSettled('u1/expenses/r2.jpg'), '', 'someone else\'s refusal is not this receipt');
  });

  await t('settled: no signal or still queued after the wait = pending ("Saved on this phone"), never an error', async () => {
    ctx.OFF.ops = [{ sub: 'u1', kind: 'insert', rows: [{ id: 'r3' }] }];
    assert.strictEqual(await T.expSettled('r3', 350), 'pending');
    ctx.navigator.onLine = false;
    assert.strictEqual(await T.expSettled('r3'), 'pending');
    ctx.navigator.onLine = true; ctx.OFF.ops = [];
  });

  await t('save: the photo is confirmed before the row is sent, the row before "Turned in"; a refusal shows its own message', () => {
    assert.ok(html.includes("await putFile(path,blob);await expSettled(path);"), 'photo waits for the server first (a refused photo sends no row)');
    const i = html.indexOf("else await q(sb.from('expenses').insert(Object.assign({id,user_id:S.me.id},row)));");
    assert.ok(i > 0 && html.indexOf('const late=await expSettled(id);', i) - i < 200, 'row waits for the server');
    assert.ok(html.includes("||late==='pending';"), 'still queued = the "Saved on this phone" note');
    assert.ok(html.includes('toast(e&&e.expRefused?e.message:'), 'refusal message shown, done screen not');
    assert.ok(/fails\.push\(\{label:failLabel\(op\),status:res\.status,reason:failReason\(t\),at:Date\.now\(\),key:opKey\(op\)\}\)/.test(html), 'outbox remembers which change was refused');
    assert.ok(html.includes('OFF.failed=(OFF.failed||[]).concat(fails).slice(-40);'), 'kept in memory only (last 40)');
  });

  await t('setup SQL: new check allows both paths, upload own <id>/expenses/ .jpg, read own or office, no data deleted', () => {
    const sql = fs.readFileSync('docs/expenses-photo-path.sql', 'utf8');
    assert.ok(/drop constraint if exists expenses_check;/.test(sql));
    assert.ok(/receipt_path like 'expenses\/' \|\| user_id::text \|\| '\/%'/.test(sql) && /receipt_path like user_id::text \|\| '\/expenses\/%'/.test(sql));
    assert.ok(/for insert to authenticated[\s\S]*\(storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text[\s\S]*\[2\] = 'expenses'[\s\S]*= 'jpg'/.test(sql));
    assert.ok(/for select to authenticated[\s\S]*\[2\] = 'expenses'[\s\S]*expenses_is_office\(\)/.test(sql));
    const code = sql.split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
    assert.ok(!/\bdelete\b|\btruncate\b|\bupdate\b/i.test(code), 'changes no rows');
    assert.ok(html.includes("S.me.id+'/expenses/'+id"), 'the app path matches the SQL');
  });

  console.log(n + ' receipt save tests passed');
})().catch(e => { console.error(e); process.exit(1); });

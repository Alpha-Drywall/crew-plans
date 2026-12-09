// Outbox photo uploads keep the picture as bytes, not a Blob (Dec 9: iPhone Safari sent Josh's receipt photo with no file, HTTP 400 "No content provided").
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
  return lines[i];
}
const names = ['opFile', 'opMem', 'opHasFile'];
/* the same shape offlineFetch stores (written out there, since the protected viewas-test loads offlineFetch alone) */
const opBytes = async b => ({ bytes: await b.arrayBuffer(), type: b.type || 'image/jpeg', name: 'blob' });
const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', { Blob, ArrayBuffer });
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
(async () => {
  await t('a photo Blob becomes plain bytes (clonable everywhere) and back into the same file', async () => {
    const b = new Blob([Buffer.from('JPEGDATA')], { type: 'image/jpeg' });
    const x = await opBytes(b);
    assert.ok(x.bytes instanceof ArrayBuffer && !(x instanceof Blob), 'stored as an ArrayBuffer');
    assert.strictEqual(x.type, 'image/jpeg'); assert.strictEqual(x.name, 'blob');
    const f = T.opFile(structuredClone(x));
    assert.ok(f instanceof Blob); assert.strictEqual(f.size, 8); assert.strictEqual(f.type, 'image/jpeg');
    assert.strictEqual(Buffer.from(await f.arrayBuffer()).toString(), 'JPEGDATA');
  });
  await t('old queued ops that still hold a Blob are sent as before; strings are not files', async () => {
    const b = new Blob(['x']); assert.strictEqual(T.opFile(b), b);
    assert.strictEqual(T.opFile('31536000'), null); assert.strictEqual(T.opFile(null), null);
  });
  await t('what is sent is a fresh in-memory copy of the bytes (also for old ops holding a stored Blob)', async () => {
    const old = new Blob(['OLD'], { type: 'image/jpeg' });
    const m = await T.opMem(old);
    assert.ok(m instanceof Blob && m !== old, 'a new Blob, not the stored one');
    assert.strictEqual(Buffer.from(await m.arrayBuffer()).toString(), 'OLD'); assert.strictEqual(m.type, 'image/jpeg');
    const m2 = await T.opMem(await opBytes(new Blob(['NEW'])));
    assert.strictEqual(Buffer.from(await m2.arrayBuffer()).toString(), 'NEW');
    assert.strictEqual(await T.opMem('31536000'), null);
  });
  await t('a file op with no picture (or an empty one) is caught before sending', async () => {
    const good = { kind: 'file', body: { form: [['cacheControl', '31536000'], ['', await opBytes(new Blob(['abc']))]] } };
    assert.ok(T.opHasFile(good));
    assert.ok(!T.opHasFile({ kind: 'file', body: { form: [['cacheControl', '31536000'], ['', {}]] } }), 'a lost Blob (plain object) is caught');
    assert.ok(!T.opHasFile({ kind: 'file', body: { form: [['cacheControl', '31536000'], ['', new Blob([])]] } }), 'an empty Blob is caught');
    assert.ok(!T.opHasFile({ kind: 'file', body: { form: [['cacheControl', '31536000']] } }), 'no file part is caught');
    assert.ok(T.opHasFile({ kind: 'file', body: await opBytes(new Blob(['abc'])) }), 'a plain (non-form) upload');
  });
  await t('offlineFetch stores bytes; flushOutbox rebuilds the file and stops a photo-less upload with a clear message', async () => {
    assert.ok(html.includes("for(const x of form)if(x[1] instanceof Blob)x[1]={bytes:await x[1].arrayBuffer(),type:x[1].type||'image/jpeg',name:'blob'};op.body={form}"));
    assert.ok(html.includes("else if(body instanceof Blob){op.body={bytes:await body.arrayBuffer(),type:body.type||'image/jpeg',name:'blob'};"));
    assert.ok(html.includes("for(const [k,v] of body.form){const f=await opMem(v);if(f)fd.append(k,f,'blob');else fd.append(k,v)}"));
    assert.ok(/if\(op\.kind==='file'&&!opHasFile\(op\)\)\{fails\.push\(\{[^}]*pick the photo again/.test(html));
  });
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

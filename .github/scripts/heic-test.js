// iPhone HEIC photos (Dec 8): a library HEIC picked in Chrome / Edge (computer or Android) is converted with heic-to (current libheif) first and the
// old heic2any only as a fallback. heic2any (2020) couldn't read many current iPhone photos, so the receipt said "Couldn't read that photo" until
// it was re-sent as a screenshot.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
const lines = src.split('\n');
const grab = name => { const i = lines.findIndex(l => l.startsWith('async function ' + name + '(')); let j = i + 1; while (/^\s/.test(lines[j])) j++; return lines.slice(i, j).join('\n'); };
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
(async () => {
  await t('pinned converter URLs: heic-to first, heic2any fallback', () => {
    assert.ok(html.includes("HEIC_TO_URL='https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/iife/heic-to.js'"));
    assert.ok(html.includes("HEIC2ANY_URL='https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js'"));
    assert.ok(html.includes('try{return await loadImg0(await heicToJpeg(file))}'), 'loadImageFile uses it (receipts, PO tickets, RFI photos)');
    assert.ok(html.includes('try{loadHeic().catch(()=>{})}catch(e){}'), 'still preloaded when the receipt form opens');
  });
  const run = async (win) => {
    const calls = [];
    const ctx = { window: win, loadHeic: async () => { calls.push('new'); if (win.failNewLoad) throw new Error('blocked'); }, loadHeicOld: async () => { calls.push('old'); } };
    const f = vm.runInNewContext(grab('heicToJpeg') + '\n;heicToJpeg', ctx);
    return { f, calls };
  };
  await t('heic-to converts: heic2any never loaded', async () => {
    const { f, calls } = await run({ HeicTo: async o => ({ jpg: o.type, q: o.quality }) });
    assert.deepStrictEqual(await f({}), { jpg: 'image/jpeg', q: 0.85 }); assert.deepStrictEqual(calls, ['new']);
  });
  await t('heic-to fails or won\'t load: heic2any is tried', async () => {
    let r = await run({ HeicTo: async () => { throw new Error('ERR_LIBHEIF'); }, heic2any: async () => ['old-jpg'] });
    assert.strictEqual(await r.f({}), 'old-jpg'); assert.deepStrictEqual(r.calls, ['new', 'old']);
    r = await run({ failNewLoad: true, heic2any: async () => 'old-jpg' });
    assert.strictEqual(await r.f({}), 'old-jpg');
  });
  await t('both fail: throws (the photo box then shows "Couldn\'t read that photo")', async () => {
    const r = await run({ HeicTo: async () => { throw new Error('new failed'); }, heic2any: async () => { throw new Error('old failed'); } });
    await assert.rejects(r.f({}), /new failed/);
  });
  console.log(n + ' HEIC tests passed');
})().catch(e => { console.error(e); process.exit(1); });

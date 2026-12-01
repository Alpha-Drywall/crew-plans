// Tests for photos: every photo input offers 📷 Take photo AND 🖼 From photos (no camera-only input), the picked receipt / delivery ticket photo
// shows in its box after converting (HEIC / big photos), and tapping a small photo opens the shared full-screen viewer that zooms (pinch, wheel,
// double-click, + / - / 0) so a receipt total can be read.
// Pure parts run in a vm; the Expenses screen runs in headless Chrome on the fake back end (skipped when there is no Chrome, required in CI).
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
  while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
  return lines.slice(i, j).join('\n');
}
let n = 0;
const ok = m => { console.log('ok - ' + m); n++; };
const J = x => JSON.parse(JSON.stringify(x));

/* ---- no camera-only photo input ---- */
{
  const ins = html.match(/<input type="file"[^>]*>/g) || [];
  const cam = ins.filter(s => /capture=/.test(s));
  assert.ok(cam.length >= 2, 'the camera inputs are there');
  cam.forEach(s => assert.ok(/accept="image\/\*,\.heic,\.heif"/.test(s), 'camera input takes HEIC too: ' + s));
  // Expenses: 📷 Take photo + 🖼 From photos side by side
  const ex = html.slice(html.indexOf('<div class="expcam">'), html.indexOf('data-exprm hidden>'));
  assert.ok(ex.includes('<input type="file" accept="image/*,.heic,.heif" capture="environment" data-expcam hidden>📷'), 'Expenses: Take photo (camera)');
  assert.ok(ex.includes('<input type="file" accept="image/*,.heic,.heif" data-expcam hidden>🖼 \'+vl(\'From photos\',\'De fotos\')'), 'Expenses: From photos (library, no capture)');
  // PO delivery ticket: the same two
  const po = html.slice(html.indexOf('<div class="pophs">'), html.indexOf('<input id="poWho"'));
  assert.ok(/id="poPhoto"[\s\S]*capture="environment"/.test(po) && po.includes("vl('Take photo','Tomar foto')"), 'PO: 📷 Take photo (camera), still #poPhoto');
  assert.ok(/id="poPhotoLib"[^]*?🖼<span>'\+esc\(vl\('From photos','De fotos'\)\)\+'<\/span><input type="file" accept="image\/\*,\.heic,\.heif" hidden>/.test(po), 'PO: 🖼 From photos without capture');
  assert.ok(html.includes("$$('#poPhoto input,#poPhotoLib input',w).forEach(ph=>ph.onchange="), 'both PO inputs go to the same handler');
  // Draft RFI: the same two, side by side
  const rf = html.slice(html.indexOf('<div class="rficam">'), html.indexOf('</div></div>', html.indexOf('<div class="rficam">')));
  assert.ok(rf.includes('<input type="file" accept="image/*,.heic,.heif" capture="environment" data-rficam hidden>📷 \'+vl(\'Take photo\',\'Tomar foto\')') && rf.includes('<input type="file" accept="image/*,.heic,.heif" multiple data-rficam hidden>🖼 \'+vl(\'From photos\',\'De fotos\')'), 'Draft RFI: Take photo and From photos');
  // every capture input sits next to a library input in the same group
  for (const grp of [ex, po, rf]) { const a = grp.match(/<input type="file"[^>]*>/g) || []; assert.ok(a.some(s => /capture=/.test(s)) && a.some(s => !/capture=/.test(s)), 'group has camera and library'); }
  assert.strictEqual(cam.length, 3, 'no other camera-only input (a new one needs its From photos button and a line here)');
  ok('every photo input offers 📷 Take photo and 🖼 From photos (Expenses, PO ticket, Draft RFI); HEIC accepted; no camera-only input left');
}

/* ---- pure: zoom math, receipt pick, PO pick ---- */
function pureTests() {
  const names = ['pvZoomAt', 'pvClamp', 'expPickPhoto', 'expRemovePhoto', 'expClearDraft', 'poPickPhoto'];
  const toasts = [], made = [], revoked = [];
  let draws = 0;
  const ctx = { vl: (en) => en, toast: m => toasts.push(m), URL: { createObjectURL: b => { made.push(b); return 'blob:' + made.length; }, revokeObjectURL: u => revoked.push(u) },
    EXP: {}, PO: { el: {} }, poDraw: () => { draws++; }, photoFromFile: async f => { if (f.bad) throw new Error('no'); return { jpeg: f.name }; }, Math, Object, Promise };
  const T = vm.runInNewContext(names.map(grab).join('\n') + '\n;({' + names.join(',') + '})', ctx);
  // zoom about a point keeps that spot still; 1x clamps to center
  const t = T.pvZoomAt({ x: 0, y: 0 }, 1, 2, { x: 100, y: 50 });
  assert.deepStrictEqual(J(t), { x: -100, y: -50 }, 'zoom 2x at (100,50) from the center');
  assert.deepStrictEqual(J(T.pvZoomAt(t, 2, 1, { x: 100, y: 50 })), { x: 0, y: 0 }, 'and back');
  assert.deepStrictEqual(J(T.pvClamp({ x: 900, y: -900 }, 2, 400, 300, 400, 800)), { x: 200, y: 0 }, 'pan stops at the photo edge; no vertical pan when it fits');
  assert.deepStrictEqual(J(T.pvClamp({ x: 50, y: 50 }, 1, 400, 300, 400, 800)), { x: 0, y: 0 });
  assert.ok(html.includes("const PV_MAX=6;"), 'up to 6x');
  return (async () => {
    // receipt: Loading photo… while converting, then the shrunk JPEG is the preview and the upload
    const st = { file: null, url: '' }, seen = [];
    let res; const p = T.expPickPhoto(st, { name: 'IMG_1.HEIC' }, () => new Promise(r => { res = r; }), () => seen.push(!!st.busy + ':' + st.url));
    assert.strictEqual(st.busy, true); assert.deepStrictEqual(seen, ['true:'], 'redraw shows Loading');
    res({ jpeg: 1 }); assert.strictEqual(await p, true);
    assert.strictEqual(st.url, 'blob:1'); assert.deepStrictEqual(J(st.blob), { jpeg: 1 }, 'the converted JPEG is kept for the upload'); assert.ok(!st.busy);
    assert.deepStrictEqual(seen, ['true:', 'false:blob:1']);
    assert.ok(html.includes('if(st.file){const blob=st.blob||await expShrink(st.file);'), 'save uploads the converted photo');
    // a photo that can't be read: toast, still added, no preview
    const st2 = { file: null, url: 'blob:old' };
    assert.strictEqual(await T.expPickPhoto(st2, { name: 'x.heic' }, async () => { throw new Error('bad'); }, () => { }), false);
    assert.ok(st2.file && st2.url === '' && !st2.busy && /still added/.test(toasts.pop()), 'kept with a toast');
    assert.ok(revoked.includes('blob:old'), 'old preview released');
    // a slow photo replaced by a newer pick is dropped
    const st3 = { file: null, url: '' }; let r1;
    const p1 = T.expPickPhoto(st3, { name: 'a' }, () => new Promise(r => { r1 = r; }), () => { });
    await T.expPickPhoto(st3, { name: 'b' }, async () => ({ jpeg: 'b' }), () => { });
    r1({ jpeg: 'a' }); assert.strictEqual(await p1, false); assert.deepStrictEqual(J(st3.blob), { jpeg: 'b' }, 'newest pick wins');
    T.expRemovePhoto(st3, null); assert.deepStrictEqual(J(st3), { file: null, url: '' }, 'Remove clears the converted copy');
    // a photo that never finishes converting gives up with a clear message instead of hanging on "Loading photo…"
    const T2 = vm.runInNewContext(grab('expTimed') + ';expTimed', { Promise, setTimeout, clearTimeout, Error });
    await assert.rejects(T2(new Promise(() => { }), 20, 'gave up'), /gave up/, 'times out');
    assert.strictEqual(await T2(Promise.resolve(7), 1000, 'x'), 7, 'a quick photo passes through');
    assert.ok(/const EXP_PHOTO_MS=\d+;/.test(html) && html.includes('const img=await expTimed(loadImageFile(file),EXP_PHOTO_MS,'), 'receipt photo conversion has a time limit');
    assert.ok(html.includes("Converting HEIC photo…"), 'HEIC photos say Converting, not just Loading');
    assert.ok(html.includes('turn off “High efficiency pictures”'), 'HEIC failure tells them how to fix it');
    assert.ok(html.includes("root.addEventListener('drop',") && html.includes('expPickPhoto(st,fl,expShrink,()=>(st.show||show)())})}'), 'receipt form takes a dropped photo');
    assert.ok(html.includes('try{loadHeic().catch(()=>{})}catch(e){}'), 'HEIC converter preloads when the receipt form opens');
    // PO ticket: same
    ctx.PO.file = null; ctx.PO.purl = 'blob:po0';
    const f = { name: 't.heic' }; const q = T.poPickPhoto(f);
    assert.strictEqual(ctx.PO.pbusy, true); assert.strictEqual(ctx.PO.purl, '', 'old thumbnail dropped');
    await q; assert.ok(!ctx.PO.pbusy && /^blob:/.test(ctx.PO.purl) && ctx.PO.pblob.jpeg === 't.heic', 'thumbnail from the converted photo');
    await T.poPickPhoto({ name: 'bad', bad: true }); assert.ok(ctx.PO.file && !ctx.PO.purl && /still added/.test(toasts.pop()), 'PO: kept with a toast');
    assert.ok(html.includes("putFile(jid+'/photos/'+uuid()+'.jpg',o.blob||await photoFromFile(o.file))"), 'PO save uploads the converted photo');
    assert.ok(html.includes("PO.pbusy?vl('Loading photo…','Cargando foto…')"), 'PO Loading photo…');
    ok('zoom math; picked receipt / ticket photo converted first with Loading photo…, kept with a toast when unreadable, newest pick wins');
  })();
}

/* ---- screens ---- */
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const EXTRA = "window.__seedExtraExp=[{id:'ph1',user_id:'u-office',user_name:'Ken VanSickle',date:new Date().toISOString().slice(0,10),amount:'42.10',vendor:'Photo Test Depot',category:'Materials',paid_with:'card',job_id:null,job_name:'',note:'',receipt_path:'expenses/u-office/ph1.jpg',created_at:new Date().toISOString()}];\n";
const PICK = (name, type, good) => `(async()=>{const c=document.createElement('canvas');c.width=600;c.height=900;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,600,900);x.fillStyle='#000';x.font='40px Arial';x.fillText('TOTAL 42.10',100,800);
  const b=${good ? "await new Promise(r=>c.toBlob(r,'image/jpeg',.8))" : "new Blob([new Uint8Array([0,1,2,3,4,5,6,7])])"};const f=new File([b],'${name}',{type:'${type}'});
  const inp=document.querySelectorAll('#expForm [data-expcam]')[1];const dt=new DataTransfer();dt.items.add(f);inp.files=dt.files;inp.dispatchEvent(new Event('change'));return true})()`;
async function screens(B) {
  for (const w of [390, 1440]) {
    const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK, init: BASE_INIT + EXTRA + SEED });
    try {
      await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000);
      await pg.eval("document.querySelectorAll('.mwrap,.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())");
      await pg.eval('openExp()'); await pg.wait("!!document.querySelector('#expForm [data-exprev]')");
      const btn = await pg.eval("[...document.querySelectorAll('#expForm .expcam label')].map(l=>l.textContent.trim()+'|'+!!l.querySelector('input[capture]'))");
      assert.deepStrictEqual(btn, ['📷 Take photo|true', '🖼 From photos|false'], w + ': both buttons on the receipt form');
      // a JPEG from the library shows in the "Take a photo of the receipt" box
      await pg.eval(PICK('receipt.jpg', 'image/jpeg', true));
      await pg.wait("(()=>{const i=document.querySelector('#expForm [data-exprev]');return !i.hidden&&/^blob:/.test(i.src)&&i.complete&&i.naturalWidth>0})()", 8000);
      assert.strictEqual(await pg.eval("document.querySelector('#expForm [data-exp0]').hidden"), true, w + ': placeholder hidden');
      assert.ok(await pg.eval("document.querySelector('#expForm [data-exprev]').naturalWidth<=1600"), 'shrunk preview');
      // tap the preview: zoom viewer; wheel zooms, Esc closes
      await pg.eval("document.querySelector('#expForm [data-exprev]').click()"); await pg.wait("!!document.querySelector('.photoview img')");
      assert.strictEqual(await pg.eval("document.querySelector('.photoview img').src===document.querySelector('#expForm [data-exprev]').src"), true, w + ': the picked photo opens big');
      await pg.eval("(()=>{const v=document.querySelector('.photoview'),r=v.getBoundingClientRect();v.dispatchEvent(new WheelEvent('wheel',{deltaY:-400,clientX:r.width/2+40,clientY:r.height/2,bubbles:true,cancelable:true}))})()");
      const tr = await pg.eval("document.querySelector('.photoview img').style.transform");
      assert.ok(/scale\(([2-6](\.\d+)?|1\.[2-9]\d*)\)/.test(tr), w + ': wheel zooms in: ' + tr);
      assert.ok(await pg.eval("document.querySelector('.photoview').classList.contains('zoomed')&&getComputedStyle(document.querySelector('.photoview')).touchAction==='none'"), 'own pinch (page viewport turns browser pinch off)');
      await pg.eval("document.dispatchEvent(new KeyboardEvent('keydown',{key:'0',bubbles:true}))");
      assert.strictEqual(await pg.eval("document.querySelector('.photoview img').style.transform"), 'translate(0px, 0px) scale(1)', '0 resets');
      await pg.key('Escape'); await pg.wait("!document.querySelector('.photoview')");
      // a file the browser can't decode (HEIC offline): toast, still added, Photo added (no preview)
      await pg.eval(PICK('IMG_9.HEIC', 'image/heic', false));
      await pg.wait("!!document.querySelector('#expForm [data-exp0]')&&!document.querySelector('#expForm [data-exp0]').hidden&&/Photo added/.test(document.querySelector('#expForm [data-exp0t]').textContent)", 15000);
      assert.ok(await pg.eval("!document.querySelector('#expForm [data-exprm]').hidden"), w + ': unreadable photo stays added (Remove shown)');
      // My receipts: tapping the thumbnail opens the viewer, the rest of the row opens the receipt
      await pg.eval("expClearDraft(EXP.draft);openExp('mine')"); await pg.wait("!!document.querySelector('[data-exo=ph1] img[data-path]')", 8000);
      await pg.eval("document.querySelector('[data-exo=ph1] img[data-path]').click()"); await pg.wait("!!document.querySelector('.photoview img')", 8000);
      assert.ok(!(await pg.eval("!!document.querySelector('.expbig')")), w + ': thumbnail goes straight to the viewer');
      await pg.eval("document.querySelector('.photoview .pvx').click()"); await pg.wait("!document.querySelector('.photoview')");
      await pg.eval("document.querySelector('[data-exo=ph1] .exv').click()"); await pg.wait("!!document.querySelector('.expbig')", 8000);
      await pg.eval("document.querySelector('.expbig').click()"); await pg.wait("!!document.querySelector('.photoview img')", 8000);
      await pg.key('Escape'); await pg.wait("!document.querySelector('.photoview')");
      assert.deepStrictEqual(pg.errors, [], 'no page errors');
    } finally { await pg.close(); }
  }
  ok('Expenses in the browser (390 / 1440): both buttons, picked JPEG previews, unreadable HEIC kept with Photo added, preview / My receipts thumbnail / receipt photo open the zoom viewer (wheel, 0, Esc)');
}

(async () => {
  await pureTests();
  const B = await launch();
  if (!B) { if (process.env.CI) throw new Error('no Chrome in CI'); console.log('skip - no Chrome: browser part not run'); console.log(n + ' photo tests passed'); return; }
  try { await screens(B); } finally { await B.close(); }
  console.log(n + ' photo tests passed');
})().catch(e => { console.error(e); process.exit(1); });

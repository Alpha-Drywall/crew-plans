// Dark mode (Ken, Dec 8): ☰ → Display → Theme: Auto follows the device, Light, Dark. Checks the main screens on a phone and a computer:
// the dark copy of the CSS is in, text is readable (contrast audit), plan sheets stay white, picked colors (takeoff items) never change,
// High contrast keeps the app light, Light / Auto switch back cleanly, meta color-scheme tells the browser not to force-darken.
// SHOTS=<dir> also saves screenshots.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { launch, openApp, BASE_INIT } = require('./browser.js');
const html = fs.readFileSync('index.html', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-supabase.js'), 'utf8'), SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'seed-office.js'), 'utf8');
const BID = '22222222-2222-4222-8222-222222222222', SHOTS = process.env.SHOTS;
const CLEAN = "document.querySelectorAll('.mwrap:not(.tcshw),.tipb,.tipw,.tip,.ptip').forEach(e=>e.remove())";
const clickEl = async (pg, sel) => { const r = await pg.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return b.width?[b.left+b.width/2,b.top+b.height/2]:null})()`); assert.ok(r, 'on screen: ' + sel); await pg.click(r[0], r[1]); };
const DARK = "localStorage.setItem('acv.view.app',JSON.stringify({theme:'dark'}));";
// every visible bit of text: its color against the first solid background behind it. Returns the ones under 3:1 (WCAG large-text floor).
const AUDIT = `(()=>{const P=s=>{const m=/rgba?\\(([^)]+)\\)/.exec(s);if(!m)return null;const p=m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number);return [p[0],p[1],p[2],p[3]==null?1:p[3]]};
  const L=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2])};
  const bgOf=e=>{for(let x=e;x;x=x.parentElement){const cs=getComputedStyle(x);if(cs.backgroundImage!=='none'&&!/gradient/.test(cs.backgroundImage))return null;const c=P(cs.backgroundColor);if(c&&c[3]>.6)return c}return [255,255,255,1]};
  const bad=[];const seen=new Set();const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let t;
  while((t=w.nextNode())){if(!t.textContent.trim())continue;const e=t.parentElement;if(!e||seen.has(e)||e.closest('svg,canvas,[aria-hidden=true],.sr-only'))continue;seen.add(e);
    const r=e.getBoundingClientRect();if(!r.width||!r.height||r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)continue;const cs=getComputedStyle(e);if(cs.visibility==='hidden'||+cs.opacity<.5)continue;
    if(e.closest('button:disabled,[disabled],.dis'))continue;let o=1;for(let x=e;x;x=x.parentElement)o*=+getComputedStyle(x).opacity;if(o<.5)continue;
    const fg=P(cs.color),bg=bgOf(e);if(!fg||!bg)continue;const a=fg[3];const mix=[0,1,2].map(i=>fg[i]*a+bg[i]*(1-a));const l1=L(mix),l2=L(bg);const cr=(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);
    if(cr<3)bad.push(cr.toFixed(2)+' '+e.tagName.toLowerCase()+(e.className&&typeof e.className==='string'?'.'+e.className.trim().split(/\\s+/).join('.'):'')+' "'+t.textContent.trim().slice(0,30)+'" '+cs.color+' on rgb('+bg.slice(0,3).join(',')+')')}
  return bad})()`;

async function open(B, w, pre) {
  const init = BASE_INIT + "if(!sessionStorage.getItem('__kt')){sessionStorage.setItem('__kt','1');localStorage.removeItem('acv.pageWidth');" + (pre || '') + "}" + SEED;
  const pg = await openApp(B, { width: w, height: w < 700 ? 844 : 900, app: html, mock: MOCK, init });
  await pg.wait("typeof S!=='undefined'&&S.jobsLoaded&&!!document.querySelector('#app main')", 15000); await pg.eval(CLEAN);
  return pg;
}
const shot = async (pg, name) => { if (SHOTS) await pg.shotV(path.join(SHOTS, name + '.png')); };
const audit = async (pg, where, allow) => { await pg.sleep(250); const b = (await pg.eval(AUDIT)).filter(x => !(allow || []).some(a => x.includes(a))); if (b.length) console.log('  ' + where + ' low contrast:\n    ' + b.slice(0, 40).join('\n    ')); return b; };

(async () => {
  const fails = [];
  for (const w of [1440, 390]) {
    const B = await launch(); // own browser per width: localStorage (last open takeoff) must not carry over
    if (!B) { if (process.env.CI) throw new Error('Chrome not found (set CHROME=...)'); console.log('skip - no Chrome here'); return; }
    try {
      const tag = w < 700 ? 'phone' : 'computer';
      const pg = await open(B, w, DARK);
      try {
        const st = await pg.eval("({dk:document.documentElement.classList.contains('dk'),css:!!document.querySelector('#dkCss'),meta:document.querySelector('meta[name=color-scheme]').content,bg:getComputedStyle(document.body).backgroundColor})");
        assert.ok(st.dk && st.css, tag + ': dark on'); assert.strictEqual(st.meta, 'dark', tag + ': browser told the page is dark (no forced darkening)');
        for (const v of ['jobs', 'bids', 'tc', 'dash']) {
          await pg.eval("homeGo('" + v + "')"); await pg.sleep(600); await pg.eval(CLEAN);
          await shot(pg, tag + '-' + v); fails.push(...(await audit(pg, tag + ' ' + v)).map(x => tag + ' ' + v + ': ' + x));
        }
        const J0 = '11111111-1111-4111-8111-111111111111';
        for (const tb of ['plans', 'log', 'labor', 'billing', 'progress', 'mat']) {
          await pg.eval("S.tab='" + tb + "';openJob('" + J0 + "')"); await pg.wait("S.view==='job'", 10000); await pg.eval("S.tab='" + tb + "';render()"); await pg.sleep(700); await pg.eval(CLEAN);
          await shot(pg, tag + '-job-' + tb); fails.push(...(await audit(pg, tag + ' job ' + tb)).map(x => tag + ' job ' + tb + ': ' + x));
        }
        await pg.eval("homeGo('jobs')"); await pg.sleep(300); await pg.eval('displayBox()'); await pg.sleep(300);
        await shot(pg, tag + '-display'); fails.push(...(await audit(pg, tag + ' display')).map(x => tag + ' display: ' + x));
        await pg.eval(CLEAN);
        await pg.eval("homeGo('bids')"); await pg.sleep(300); await clickEl(pg, '.hsec [data-bpane=tk]'); await pg.wait("!!document.querySelector('[data-tkp=\"" + BID + "\"]')");
        await clickEl(pg, '[data-tkp="' + BID + '"]'); await pg.wait("!!document.querySelector('#tkv')&&TKV&&TKV.W>0&&TK&&TK.loaded", 10000); await pg.sleep(600); await pg.eval(CLEAN);
        await shot(pg, tag + '-takeoff'); fails.push(...(await audit(pg, tag + ' takeoff')).map(x => tag + ' takeoff: ' + x));
      } finally { await pg.close(); }
    } finally { await B.close(); }
  }
  console.log(fails.length + ' low-contrast spots');
  assert.deepStrictEqual(fails, [], 'every bit of text readable in dark mode'); ok('dark mode on phone + computer: jobs, bids, time cards, dashboard, job tabs, Display box, takeoff: all text readable');

  // device setting, switch, restore, picked colors, high contrast (one computer page; the device's dark setting is faked through matchMedia)
  const FAKE = "(()=>{const real=matchMedia.bind(window);window.__dev={dark:true,fns:[]};window.matchMedia=q=>{if(!/prefers-color-scheme: *dark/.test(q))return real(q);return {get matches(){return __dev.dark},media:q,addEventListener:(t,f)=>__dev.fns.push(f),removeEventListener(){},addListener:f=>__dev.fns.push(f),removeListener(){}}};window.__flip=d=>{__dev.dark=d;__dev.fns.forEach(f=>f({matches:d}))}})();";
  const B = await launch();
  try {
    const pg = await open(B, 1280, FAKE);
    try {
      const st = () => pg.eval("({dk:document.documentElement.classList.contains('dk'),css:!!document.querySelector('#dkCss'),meta:document.querySelector('meta[name=color-scheme]').content,bg:getComputedStyle(document.body).backgroundColor,left:document.querySelectorAll('[data-dk]').length})");
      let s = await st(); assert.ok(s.dk && s.css && s.meta === 'dark', 'Auto + device dark = dark ' + JSON.stringify(s));
      await pg.eval('__flip(false)'); s = await st(); assert.ok(!s.dk && !s.css && s.meta === 'light dark' && s.bg === 'rgb(241, 242, 244)', 'device turns light: app turns light right away ' + JSON.stringify(s));
      await pg.eval('__flip(true)'); s = await st(); assert.ok(s.dk, 'and back to dark');
      ok('Auto follows the device setting, live');
      // inline colors: a literal the code writes swaps, a picked color (takeoff item, estimator) never does
      const r = await pg.eval("(()=>{const a=document.createElement('div');a.id='__a';a.setAttribute('style','background:#fff;color:#555;border:1px solid #dde1e6');const b=document.createElement('div');b.id='__b';b.setAttribute('style','background:#fdf1b7;color:#123456');document.body.append(a,b);return new Promise(ok=>setTimeout(()=>ok({a:a.style.backgroundColor,ac:a.style.color,b:b.style.backgroundColor,bc:b.style.color}),50))})()");
      assert.ok(!/255, 255, 255/.test(r.a) && r.a, 'code-written white background goes dark: ' + r.a); assert.ok(r.ac && r.ac !== 'rgb(85, 85, 85)', 'code-written dark text goes light');
      assert.strictEqual(r.b, 'rgb(253, 241, 183)', 'picked color untouched'); assert.strictEqual(r.bc, 'rgb(18, 52, 86)', 'picked text color untouched');
      ok('inline colors written by the code swap; picked colors (takeoff items, estimators, progress) never change');
      // Display box: Theme row, Light restores everything
      await pg.eval('displayBox()'); await pg.sleep(200);
      assert.ok(await pg.eval("['auto','light','dark'].every(t=>!!document.querySelector('[data-thm='+t+']'))&&document.querySelector('[data-thm=auto]').classList.contains('on')"), 'Theme: Auto / Light / Dark, Auto picked');
      await clickEl(pg, '[data-thm=light]'); await pg.sleep(100); s = await st();
      assert.ok(!s.dk && !s.css && s.left === 0 && s.meta === 'only light', 'Light: off, browser told not to darken ' + JSON.stringify(s));
      assert.strictEqual(await pg.eval("document.getElementById('__a').style.backgroundColor"), 'rgb(255, 255, 255)', 'inline color restored');
      assert.strictEqual(await pg.eval("JSON.parse(localStorage.getItem('acv.view.app')).theme"), 'light', 'saved on this device');
      await clickEl(pg, '[data-thm=dark]'); await pg.sleep(100); await pg.eval('__flip(false)'); s = await st(); assert.ok(s.dk, 'Dark stays dark when the device is light');
      await clickEl(pg, '[data-hc=true]'); await pg.sleep(100); s = await st(); assert.ok(!s.dk && !s.css && s.meta === 'only light', 'High contrast keeps the app light');
      assert.ok(await pg.eval("/stays light/.test(document.querySelector('#dispRows').textContent)"), 'Display says why');
      await clickEl(pg, '[data-hc=false]'); await pg.sleep(100); s = await st(); assert.ok(s.dk, 'High contrast off: dark again');
      ok('Display → Theme: Light / Dark / Auto, saved per device, Light restores every color, High contrast stays light');
      // plan sheets stay white
      await pg.eval(CLEAN); await pg.eval("S.tab='plans';openJob('11111111-1111-4111-8111-111111111111')"); await pg.wait("S.view==='job'", 10000); await pg.sleep(600);
      const th = await pg.eval("(()=>{const i=[...document.querySelectorAll('img')].find(x=>x.getBoundingClientRect().width>60);return i?getComputedStyle(i).filter:null})()");
      assert.ok(th === 'none' || th === null, 'sheet thumbnails not filtered');
      ok('plan sheets stay white (canvas / pictures untouched)');
    } finally { await pg.close(); }
  } finally { await B.close(); }
  // first paint: the head script sets dark before the app runs (no white flash)
  assert.ok(/<meta name="color-scheme" content="light dark">/.test(html), 'meta color-scheme'); assert.ok(html.indexOf("classList.add('dk')") - html.indexOf('<div id="viewer" hidden></div>\n<script>') < 300, 'dark class set first thing in the app script (nothing paints before it)');
  ok('dark before first paint; meta color-scheme in the page');
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });

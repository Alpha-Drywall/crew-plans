// A tiny headless Chrome driver for the layout tests: no npm packages. Talks to Chrome over --remote-debugging-pipe (DevTools protocol on fds 3/4),
// serves the app from http://app.test/ with the supabase-js CDN script swapped for the in-memory fake in fixtures/mock-supabase.js,
// sets an exact viewport width per run, runs a script in the page and can save a full-page screenshot.
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

function findChrome() {
  const c = [process.env.CHROME, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].filter(Boolean);
  for (const x of c) { try { cp.execFileSync(x, ['--version'], { stdio: 'ignore' }); return x; } catch (e) { } }
  return null;
}

async function launch() {
  const exe = findChrome();
  if (!exe) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acv-chrome-'));
  const p = cp.spawn(exe, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--remote-debugging-pipe', '--user-data-dir=' + dir, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let err = ''; p.stderr.on('data', d => { err += d; if (err.length > 4000) err = err.slice(-4000); });
  const out = p.stdio[3], inp = p.stdio[4];
  let id = 0, buf = '';
  const waits = new Map(), handlers = [];
  inp.on('data', d => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\0')) >= 0) {
      const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
      if (m.id && waits.has(m.id)) { const w = waits.get(m.id); waits.delete(m.id); m.error ? w.rej(new Error(w.method + ': ' + m.error.message)) : w.res(m.result); }
      else if (m.method) handlers.forEach(h => h(m));
    }
  });
  const send = (method, params, sessionId) => new Promise((res, rej) => {
    const m = { id: ++id, method, params: params || {} }; if (sessionId) m.sessionId = sessionId;
    waits.set(m.id, { res, rej, method }); out.write(JSON.stringify(m) + '\0');
  });
  const closed = new Promise(r => p.on('exit', r));
  return {
    send, on: h => handlers.push(h), off: h => { const i = handlers.indexOf(h); if (i >= 0) handlers.splice(i, 1); },
    stderr: () => err,
    async close() { try { await Promise.race([send('Browser.close'), new Promise(r => setTimeout(r, 2000))]); } catch (e) { } try { p.kill('SIGKILL'); } catch (e) { } await Promise.race([closed, new Promise(r => setTimeout(r, 2000))]); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { } }
  };
}

/** Open the app at one viewport. opts: {width,height,app (html), mock (js), init (js run before the app on every load)}. Returns a page with eval / shot / close. */
async function openApp(B, opts) {
  const { targetId } = await B.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId: s } = await B.send('Target.attachToTarget', { targetId, flatten: true });
  const errors = [];
  const onMsg = async m => {
    if (m.sessionId !== s) return;
    if (m.method === 'Fetch.requestPaused') {
      const u = m.params.request.url; let body = null, type = 'text/html', status = 200;
      if (/^http:\/\/app\.test\/(index\.html)?(\?.*)?(#.*)?$/.test(u)) body = opts.app;
      else if (/supabase-js/.test(u)) { body = opts.mock; type = 'application/javascript'; }
      else { status = 404; body = ''; type = 'text/plain'; }
      B.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: type }], body: Buffer.from(body, 'utf8').toString('base64') }, s).catch(() => { });
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails; errors.push((d.exception && d.exception.description) || d.text);
    }
  };
  B.on(onMsg);
  await B.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, s);
  await B.send('Runtime.enable', {}, s);
  await B.send('Page.enable', {}, s);
  const w = opts.width, h = opts.height || 900, mobile = w < 700;
  await B.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile }, s);
  await B.send('Emulation.setTouchEmulationEnabled', w < 1100 ? { enabled: true, maxTouchPoints: 5 } : { enabled: false }, s);
  if (opts.init) await B.send('Page.addScriptToEvaluateOnNewDocument', { source: opts.init }, s);
  await B.send('Page.navigate', { url: 'http://app.test/' }, s);
  const page = {
    errors,
    async eval(expr) {
      const r = await B.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, s);
      if (r.exceptionDetails) throw new Error('page: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
      return r.result.value;
    },
    async wait(expr, ms) { const t0 = Date.now(); for (; ;) { let v = false; try { v = await page.eval(expr); } catch (e) { } if (v) return v; if (Date.now() - t0 > (ms || 10000)) throw new Error('timed out waiting for: ' + expr); await new Promise(r => setTimeout(r, 100)); } },
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    async shot(file) {
      const r = await B.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, s);
      fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    },
    async close() { B.off(onMsg); try { await B.send('Target.closeTarget', { targetId }); } catch (e) { } }
  };
  return page;
}

/** Inline script run before the app: skip the splash and tips, no service worker. */
const BASE_INIT = "try{localStorage.setItem('acv.splashDay',new Date().toDateString());localStorage.setItem('acv.tipsOff','1');Object.defineProperty(navigator,'serviceWorker',{value:undefined})}catch(e){}\n";

/** Overflow check run in the page: the page must not scroll sideways. Returns {sw, cw, wide:[elements wider than the viewport that are not inside a scroller]}. */
const OVERFLOW_JS = `(()=>{const cw=document.documentElement.clientWidth,sw=document.documentElement.scrollWidth,wide=[];
  const scroller=e=>{for(let p=e.parentElement;p;p=p.parentElement){const o=getComputedStyle(p).overflowX;if(o==='auto'||o==='scroll'||o==='hidden')return true}return false};
  document.querySelectorAll('#app *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>cw+1&&!scroller(e)&&getComputedStyle(e).position!=='fixed')wide.push((e.id?'#'+e.id:e.tagName.toLowerCase()+'.'+String(e.className).split(' ').join('.'))+' '+Math.round(r.right))});
  return {sw,cw,wide:wide.slice(0,8)}})()`;

module.exports = { launch, openApp, findChrome, BASE_INIT, OVERFLOW_JS };

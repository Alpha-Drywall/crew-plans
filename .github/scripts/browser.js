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

/** opts.scrollbars: true = real classic 15 px scrollbars (like Windows), 'overlay' = overlay scrollbars (like a Mac); default hidden. For tests that measure what a scrollbar moves. */
async function launch(opts) {
  const exe = findChrome();
  if (!exe) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acv-chrome-'));
  const p = cp.spawn(exe, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check',
    ...(opts && opts.scrollbars ? [opts.scrollbars === 'overlay' ? '--enable-features=OverlayScrollbar' : '--disable-features=OverlayScrollbar'] : ['--hide-scrollbars']), '--remote-debugging-pipe', '--user-data-dir=' + dir, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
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
      else if (/^http:\/\/app\.test\/lib\/[a-z0-9-]+\.js$/.test(u)) { body = fs.readFileSync(path.join(__dirname, '..', '..', 'lib', u.split('/').pop()), 'utf8'); type = 'application/javascript'; }
      else if (/^https:\/\/mock\.files\//.test(u)) { body = SHEET_SVG; type = 'image/svg+xml'; }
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
    /** viewport screenshot (what is on screen, no scrolling) */
    async shotV(file) { const r = await B.send('Page.captureScreenshot', { format: 'png' }, s); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); },
    /** a real mouse click (trusted pointer / mouse events) at viewport x, y */
    async click(x, y, o) { const b = { x, y, button: 'left', clickCount: 1, ...(o || {}) }; await B.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, s); await B.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...b }, s); await B.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...b }, s); },
    /** a real mouse drag (press at x0,y0, move in steps, release at x1,y1) */
    async drag(x0, y0, x1, y1, steps, hold) { const k = steps || 8; await B.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y: y0 }, s); await B.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', clickCount: 1 }, s); if (hold) await new Promise(r => setTimeout(r, hold)); /* hold = press and hold first (ms) */
      for (let i = 1; i <= k; i++) await B.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + (x1 - x0) * i / k, y: y0 + (y1 - y0) * i / k, button: 'left', buttons: 1 }, s);
      await B.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y: y1, button: 'left', clickCount: 1 }, s); },
    /** a real key press (e.g. 'Enter', 'Escape') */
    async key(key) { const code = { Enter: 13, Escape: 27 }[key] || 0; for (const type of ['rawKeyDown', 'keyUp']) await B.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code }, s); },
    async close() { B.off(onMsg); try { await B.send('Target.closeTarget', { targetId }); } catch (e) { } }
  };
  return page;
}

/** Stand-in plan sheet for every stored file (thumbnails and sheets): a 3600 x 2400 drawing with rooms and a title block. */
const SHEET_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="3600" height="2400" viewBox="0 0 3600 2400"><rect width="3600" height="2400" fill="#fff"/><rect x="60" y="60" width="3480" height="2280" fill="none" stroke="#222" stroke-width="8"/>' +
  '<rect x="3000" y="60" width="540" height="2280" fill="none" stroke="#222" stroke-width="6"/><g fill="none" stroke="#333" stroke-width="14"><rect x="300" y="300" width="2400" height="1700"/><path d="M300 1000h2400M1100 300v700M1900 300v700M1100 1000v1000M1900 1000v1000"/></g>' +
  '<g font-family="Arial" font-size="70" fill="#333"><text x="550" y="680">OFFICE</text><text x="1350" y="680">CONF</text><text x="2150" y="680">STORAGE</text><text x="550" y="1550">CORRIDOR</text><text x="1350" y="1550">OR</text><text x="2150" y="1550">MECH</text><text x="3060" y="2250">A1.01</text></g></svg>';

/** Inline script run before the app: skip the splash and tips, no service worker. */
const BASE_INIT = "try{localStorage.setItem('acv.splashDay',new Date().toDateString());localStorage.setItem('acv.tipsOff','1');localStorage.setItem('acv.newSeen.office','9999');localStorage.setItem('acv.newSeen.field','9999');Object.defineProperty(navigator,'serviceWorker',{value:undefined})}catch(e){}\n";

/** Overflow check run in the page: the page must not scroll sideways. Returns {sw, cw, wide:[elements wider than the viewport that are not inside a scroller]}. */
const OVERFLOW_JS = `(()=>{const cw=document.documentElement.clientWidth,sw=document.documentElement.scrollWidth,wide=[];
  const scroller=e=>{for(let p=e.parentElement;p;p=p.parentElement){const o=getComputedStyle(p).overflowX;if(o==='auto'||o==='scroll'||o==='hidden')return true}return false};
  document.querySelectorAll('#app *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>cw+1&&!scroller(e)&&getComputedStyle(e).position!=='fixed')wide.push((e.id?'#'+e.id:e.tagName.toLowerCase()+'.'+String(e.className).split(' ').join('.'))+' '+Math.round(r.right))});
  return {sw,cw,wide:wide.slice(0,8)}})()`;

module.exports = { launch, openApp, findChrome, BASE_INIT, OVERFLOW_JS };

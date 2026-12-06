// Plan sheet pictures: sharpest copy an iPad can still draw, and slow pages still get their names and detail bubbles read.
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
const m = /function planPx\(w,h\)\{[^\n]*\}/.exec(html); assert(m, 'planPx is in index.html');
const planPx = new Function(m[0] + ';return planPx')();
let n = 0; const ok = (c, msg) => { assert(c, msg); n++; console.log('ok - ' + msg); };
const pt = i => i * 72;
const a = planPx(pt(36), pt(24)), b = planPx(pt(24), pt(36)), c = planPx(pt(42), pt(30)), d = planPx(pt(11), pt(17)), e = planPx(pt(48), pt(12));
ok(a > 4800 && a <= 6000, '36x24 sheet: long side ' + a + ' px (was 3600)');
ok(a === b, 'portrait and landscape get the same size');
ok(a * a * 24 / 36 <= 16e6 && c * c * 30 / 42 <= 16e6, 'under 16 MP so iPad Safari can draw it in a canvas');
ok(e === 6000, 'long thin sheets stop at 6000 px');
ok(d >= 3600, '11x17 sheets are at least as sharp as before');
const add = html.slice(html.indexOf('async function addPlans('), html.indexOf('async function storeSheet('));
ok(!/slow\?\{\}|slow\?null|if\(!slow\)try\{const lk/.test(add), 'slow pages still read the sheet name, revision, scale and detail bubbles');
ok(/drawAt\(3600,45000\)/.test(add) && /drawAt\(1800,45000\)/.test(add), 'a slow page steps down to 3600, then 1800 px');
ok(/saved smaller/.test(html) && /still reading its name and detail bubbles/.test(add), 'the upload says when a page is heavy and lists the sheets saved smaller');
console.log(n + ' plan quality tests passed');

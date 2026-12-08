// Door numbers 1 to 99 and the right door table (tag library, Dec 8): Maverik numbers its doors 9..16 in pills and Elite 01..28 in circles;
// Haven A4.1 and Corestates A-102 have a room finish or hardware schedule beside the door schedule, and its numbers were taken as door numbers.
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
const names = ['clamp', 'lnkKey', 'lnkR4', 'lnkDoorCode', 'lnkTxtMid', 'lnkDoorSched', 'lnkShapeOf', 'lnkShapeAt', 'lnkDoorRaw', 'lnkDoorMatch'];
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(names.map(grab).join('\n') + '\n;globalThis.f={' + names.join(',') + '}', ctx);
const f = ctx.f; let n = 0; const ok = s => { n++; console.log('ok - ' + s) };
const J = x => JSON.parse(JSON.stringify(x));
const T = (s, x, y, size) => ({ s, x, y, w: String(s).length * (size || 9) * 0.6, size: size || 9, dx: 1, dy: 0 });
const tag = (d, x, y, k, more) => Object.assign({ d, x, y, k, sh: k, boxed: true, split: false, bot: false, rr: .005, ww: .01, hh: .006 }, more || {});

/* 1. short numbers drawn once each in pills / circles link; grid bubbles (twice) and keynote numbers in boxes (repeated) do not */
const sched = { codes: ['1A', '2', '3', '9', '10', '12', '13', '14', '15', '16'], anc: [] };
const raw = [tag('9', .59, .34, 'o'), tag('10', .56, .23, 'c'), tag('12', .21, .37, 'o'), tag('15', .25, .33, 'c'),
  tag('2', .15, .24, 'c'), tag('2', .81, .24, 'c'), tag('3', .40, .29, 'r'), tag('3', .60, .56, 'r'), tag('3', .82, .48, 'c')];
let m = J(f.lnkDoorMatch(raw, sched, 'A1.02', 'A6.01', null));
assert.deepStrictEqual(m.map(r => r.d).sort(), ['10', '12', '15', '9']);
assert.ok(m.every(r => r.dt === 1 && r.s === 'A6.01'));
ok('door numbers 9..16 drawn once each link to the door schedule; grid bubbles and repeated numbers do not');

/* fewer than three such numbers on the page: not a door series */
m = J(f.lnkDoorMatch([tag('9', .5, .5, 'o'), tag('10', .6, .5, 'c')], sched, 'A1.02', 'A6.01', null));
assert.strictEqual(m.length, 0);
ok('two lone numbers are not enough to call them doors');

/* zero padded (Elite 01..28) */
const se = { codes: ['01', '03', '04', '05'], anc: [] };
m = J(f.lnkDoorMatch([tag('01', .1, .1, 'c'), tag('03', .2, .1, 'o'), tag('04', .3, .1, 'c'), tag('05', .4, .1, 'h')], se, 'A101', 'A601', null));
assert.deepStrictEqual(m.map(r => r.d), ['01', '03', '04', '05']);
ok('zero-padded door numbers 01..28 link');

/* diamonds are wall tags (Haven 1A), also when the leader makes the outline read as a box; a legend that draws doors as diamonds allows them */
const sh = { codes: ['1A', '1E'], anc: [] };
const rh = [tag('1E', .14, .62, 'o'), tag('1A', .25, .56, 'd'), tag('1A', .12, .65, 'r')];
const dia = [{ d: '1A', x: .121, y: .652 }, { d: '1A', x: .25, y: .56 }];
assert.deepStrictEqual(J(f.lnkDoorMatch(rh, sh, 'A1.3A', 'A4.1', null, dia)).map(r => r.d), ['1E']);
assert.deepStrictEqual(J(f.lnkDoorMatch(rh, sh, 'A1.3A', 'A4.1', { k: 'd' }, dia)).map(r => r.d).sort(), ['1A', '1A', '1E']);
ok('wall-tag diamonds are not doors unless the legend draws doors as diamonds');

/* a room number box over its name is not a door */
m = J(f.lnkDoorMatch([tag('101', .3, .78, 'r', { room: true }), tag('100', .17, .65, 'c')], { codes: ['100', '101'], anc: [] }, 'A-101', 'A-102', null));
assert.deepStrictEqual(m.map(r => r.d), ['100']);
ok('a boxed room number over the room name is not a door');
const rr = J(f.lnkDoorRaw([T('101', 500, 500), T('STORAGE AREA', 480, 512), T('100', 900, 500)], [], 2000, 1400));
assert.deepStrictEqual(rr.map(x => x.d + ':' + x.room), ['101:true', '100:false']);
ok('the reader marks a number with the room name centred under it as a room');

/* 2. the door table: a room finish schedule beside the door schedule (Haven A4.1) */
const W = 2600, H = 1700;
const hv = [T('DOOR SCHEDULE', 379, 90, 15), T('TYPE MARK', 85, 128), ...['1A', '1B', '1C', '1E'].map((c, i) => T(c, 95, 150 + i * 16)),
  T('ROOM FINISH SCHEDULE', 1447, 90, 15), T('ROOM', 1252, 112), T('NUMBER', 1186, 128), ...['101', '102', '103', '105', '106'].map((c, i) => T(c, 1190, 150 + i * 16))];
let s = f.lnkDoorSched(hv, W, H);
assert.deepStrictEqual(J(s.codes), ['1A', '1B', '1C', '1E']);
ok('the room finish NUMBER column is not read as door numbers; the door TYPE MARK column is');

/* Corestates A-102: an empty door table and a HARDWARE SCHEDULE with model numbers */
const cs = [T('DOOR HARDWARE SCHEDULES', 2348, 1499, 18.6), T('DOOR', 405, 77), T('NO.', 409, 88), T('100', 410, 110), T('101', 410, 126),
  T('HARDWARE SCHEDULE', 1436, 244, 18.6), T('NUMBER', 1641, 311), T('446', 1642, 377), T('608-RKW', 1642, 399), T('790', 1642, 421)];
s = f.lnkDoorSched(cs, W, H);
assert.deepStrictEqual(J(s.codes), ['100', '101']);
ok('hardware model numbers are not door numbers');

/* a door schedule with no title near it still reads as before */
s = f.lnkDoorSched([T('DOOR SCHEDULE', 300, 60, 14), T('DOOR NO.', 100, 100), T('101', 105, 120), T('102', 105, 136), T('103', 105, 152)], W, H);
assert.deepStrictEqual(J(s.codes), ['101', '102', '103']);
ok('a plain door schedule still reads');
console.log('1..' + n);

// Gyp ceilings (Ken, Dec 10): a gyp ceiling is always framed, so it gets Framing + board / tape / finish even when the bid line has no framing code,
// and Billing weights its framing by the bid's ceiling framing $ per SF (INTERIOR "GYP CEILINGS" box: ceiling $/SF x FRM share), read by the labor sync.
// Made-up codes and numbers only.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const lines = html.split('\n');
const grab = name => { const re = new RegExp('^(async )?function ' + name + '\\(|^const ' + name + '='); const i = lines.findIndex(l => re.test(l)); if (i < 0) throw new Error(name);
  let j = i + 1; if (!lines[i].startsWith('const ')) while (j < lines.length && /^(\s|\})/.test(lines[j])) j++; return lines.slice(i, j).join('\n'); };
const names = ['tpItemStages', 'tpGypClg', 'TP_CLG_FR', 'tpClgFr', 'TP_KNOWN', 'tpPert', 'TP_FR_ST', 'tpRate'];
const ctx = { tpLevel: () => 4, S: {} }; vm.createContext(ctx); vm.runInContext(names.map(grab).join('\n') + '\n;this.X={' + names.join(',') + '}', ctx); const X = ctx.X;
let n = 0; const ok = m => { n++; console.log('ok - ' + m); };
const st = (code, unit = 'SF', desc = '') => X.tpItemStages({ code, unit, desc }) || [];
const fr = (code, unit = 'SF', desc = '') => X.tpRate({ code, unit, desc }, 'framing');
for (const c of ['GYP CEILINGS', 'GYP CLG', '5/8 GYP SOFFIT LID', 'G1 CEILING', 'SUSPENDED GYP', 'SUS GYP', 'SUSP GYP G1']) { assert.ok(st(c).includes('framing'), c + ' framed'); assert.ok(st(c).includes('board') && st(c).includes('finish'), c + ' board + finish'); }
assert.ok(st('GYP', 'SF', 'Restroom ceilings').includes('framing'), 'ceiling in the description counts');
ok('gyp ceilings get Framing plus board / tape / finish');
assert.ok(!st('GYP CEILINGS BY OTHERS').includes('framing') && st('GYP CEILINGS BY OTHERS').includes('board'), 'by others: board only');
assert.ok(!st('GYP CLG GYP ONLY').includes('framing'), 'GYP ONLY: no framing');
assert.ok(!st("GYPX8'", 'LF').includes('framing'), 'a gyp-only wall line is not a ceiling');
assert.deepStrictEqual(Array.from(st('ACT 2X4')), ['act'], 'ACT stays ACT');
assert.ok(!st("WOOD SUBS-2 1/2'' 16OC/7/8'' HAT 16 OC/FRM 5.8").includes('board'), 'wood subs stays framing only');
ok('GYP ONLY / BY OTHERS, gyp walls, ACT and wood subs unchanged');
assert.strictEqual(fr('GYP CEILINGS'), 1.56, 'default: CEILING CALC suspension frame labor x burden');
assert.strictEqual(fr('GYP CEILINGS/FRM 2.1'), 2.1, 'a framing $ in the name wins');
assert.strictEqual(fr('GYP CEILINGS BY OTHERS'), null, 'by others: no framing weight');
assert.strictEqual(fr("GYPX8'", 'LF'), null, 'walls unchanged');
ctx.S.labor = { cost_dollars: { mq: { clg: { mat: .4, frm: .3, hang: .15, fin: .15, psf: 6 } } } };
assert.strictEqual(fr('GYP CEILINGS'), 1.8, "the job's bid: $6/SF x 30% framing");
ctx.S.labor = { cost_dollars: { mq: { clg: { frm: 0, psf: 6 } } } }; assert.strictEqual(fr('GYP CEILINGS'), 1.56, 'bad split: default');
ok("ceiling framing weight: name's FRM, else the job's bid split, else the default");
assert.ok(st("EXT-6\"X16GX30' DENS34' G26'", 'LF').includes('sheathing'), 'DENS = sheathing'); assert.ok(st('DENSGLASS').includes('sheathing')); assert.ok(st('DENS X 20', 'LF').includes('sheathing'));
assert.ok(!st("MINUS DENSX24' ADD GYPX24'", 'LF').includes('sheathing'), 'MINUS DENS is a swap, not sheathing');
assert.deepStrictEqual(Array.from(st('ACOUSTIC GRID')), ['act'], 'ACOUSTIC GRID = ACT'); assert.ok(st('BACKING', 'LF').includes('blocking'), 'BACKING = blocking');
ok("Ken's names: DENS, ACOUSTIC GRID, BACKING");
// ---- crew-sync reads the INTERIOR box ----
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
let js = ts.slice(ts.indexOf('export type ClgSplit'), ts.indexOf('/** "Daily Report'));
js = js.replace(/export type ClgSplit[^\n]*\n/, '').replace(/^export /gm, '').replace(/\(values: unknown\[\]\[\]\): ClgSplit \| null/, '(values)')
  .replace(/\(v: unknown\)/g, '(v)').replace(/ as unknown\[\]/g, '').replace(/let out: ClgSplit \| null/, 'let out').replace(/\(k: string\)/g, '(k)');
const num = v => { const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[$,\s]/g, '')); return isFinite(x) ? x : 0; };
const P = vm.runInNewContext(js + '\n;parseCeilingSplit', { num });
const rows = [];
rows[0] = ['CLEAN UP', 1000, '', '', 0.1];
rows[2] = ['', 'PATCH', '', '', '', '', '', '', '', '', '', '', 'GYP CEILINGS'];
rows[3] = ['', 'TRAVEL', '', 'PER DAY', 100, '', '', '', '', '', '', '', 'MAT', 'FRM', 'HANG', 'FINISH'];
rows[4] = ['', 'LAYOUT', 100, 'PER L/F', 1.5, 150, '', '', '', '', '', '', 0.35, 0.3, 0.2, 0.15, 1];
rows[5] = ['CEILINGS', '', 200, '', 6, 1200, 'XXX'];
rows[6] = ['WOOD SUBST', '', 1000, '', 7, 7000];
rows[7] = ['CEILINGS', '', '', '', 5.2, '', 'XXX'];
const fill = a => Array.from(a, x => x || []);
const r = P(fill(rows));
assert.deepStrictEqual(JSON.parse(JSON.stringify(r)), { mat: .35, frm: .3, hang: .2, fin: .15, psf: 6 }, 'split and $/SF read');
assert.strictEqual(P([['A', 'B'], [1, 2]]), null, 'no box: null');
const r2 = P(fill(rows.slice(0, 5))); assert.strictEqual(r2.psf, 0, 'no CEILINGS row: split only');
assert.ok(/clg = parseCeilingSplit\(await g\.used\(f\.id, it\)\)/.test(ts) && /\.\.\.\(clg \? \{ clg \} : \{\}\)/.test(ts), 'stored with the MASTER QUOTES read');
ok('labor sync reads the INTERIOR GYP CEILINGS box into cost_dollars.mq.clg');
console.log(n + ' checks passed');

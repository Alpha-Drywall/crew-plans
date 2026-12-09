// Excel time card JOB NAME (column C): crew-sync writes the app's job name over the card's lookup formula.
// Ken's card (Dec 8, job 328) looked names up in its own Codes tab (=VLOOKUP(B6,Codes!A$2:B$29,2,FALSE)) and showed #N/A for every job not on that old list.
const fs = require('fs');
const assert = require('assert');
const ts = fs.readFileSync('supabase/functions/crew-sync/index.ts', 'utf8');
let n = 0; const ok = name => { n++; console.log('ok - ' + name); };

// pull the two small helpers out of index.ts and drop their TypeScript types
const grab = (re) => { const m = ts.match(re); if (!m) throw new Error('not found: ' + re); return m[0]; };
const isF = grab(/const isF = [^\n]*\n/).replace(/\(v: unknown\)/, '(v)');
const cell = grab(/export function tcJobNameCell[^\n]*\n/).replace(/^export /, '').replace(/\(cur: unknown, name: unknown\)/, '(cur, name)');
const T = new Function(isF + cell + 'return { tcJobNameCell };')();

const F = '=IF(B60="","",(VLOOKUP(B60,Codes!A$2:B$29,2,FALSE)))';
assert.strictEqual(T.tcJobNameCell(F, 'Darlene Elko'), 'Darlene Elko', 'app name replaces the lookup formula');
assert.strictEqual(T.tcJobNameCell('', ' Trona Valley '), 'Trona Valley', 'plain cell gets the name, trimmed');
assert.strictEqual(T.tcJobNameCell(F, ''), F, 'no name in the app: the formula stays');
assert.strictEqual(T.tcJobNameCell('Old name', ''), '', 'no name, plain cell: cleared');
assert.strictEqual(T.tcJobNameCell(F, undefined), F);
assert.strictEqual(T.tcJobNameCell('Darlene Elko', 'Darlene Elko'), 'Darlene Elko', 'running twice gives the same cell');
ok('tcJobNameCell: app name over a formula, formula kept when there is no name');

// tcPatches uses it for job lines and vacation lines (not setIfPlain, which skipped formula cells)
const body = ts.slice(ts.indexOf('export function tcPatches'), ts.indexOf('return [...patches, ...extra];'));
assert.ok(/setName\(r, l\.name\)/.test(body), 'job line name goes through setName');
assert.ok(/setName\(r, 'Vacation day'\)/.test(body), 'vacation line goes through setName');
assert.ok(!/setIfPlain\(r, 2, String\(l\.name/.test(body), 'old setIfPlain name write is gone');
assert.ok(/const setName = [^\n]*tcJobNameCell\(g\[r - base\]\[2\], v\)/.test(body), 'setName writes column C via tcJobNameCell');
ok('tcPatches writes JOB NAME for job and vacation lines');

console.log(n + ' passed');

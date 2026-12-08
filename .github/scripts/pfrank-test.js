// Links from job folder: the PDF list is ranked by name (architectural, then structural and general, then other) with
// files picked before for the job at the top. Checks pfGroup and pfRank with the same loader as the other link tests.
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
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(['PF_GROUPS', 'pfGroup', 'pfRank'].map(grab).join('\n') + '\n;globalThis.f={pfGroup,pfRank}', ctx);
const { pfGroup, pfRank } = ctx.f;
let n = 0; const ok = name => { n++; console.log('ok - ' + name) };
const file = (name, lastModified = '2026-01-01T00:00:00Z', folder = '') => ({ name, path: (folder ? folder + '/' : '') + name, folder, lastModified });

/* each kind of file name lands in the right group */
{
  const cases = [
    ['A1.0 - FLOOR PLAN.pdf', 'arch'], ['A10.1 - DOOR AND FRAME SCHEDULE.pdf', 'arch'],
    ['Shane Co_Midvale TI_Permit_261102 - full set.pdf', 'arch'], ['ARCH - LEVEL 2 PLAN.pdf', 'arch'],
    ['S5.01 - FOUNDATION DETAILS.pdf', 'struct'], ['G0.0 - COVER SHEET.pdf', 'struct'], ['Full Set.pdf', 'struct'],
    ['E6.01 - PANEL SCHEDULES.pdf', 'other'], ['P1.01 - PLUMBING.pdf', 'other'], ['C101 - SITE PLAN.pdf', 'other'],
    ['ADDENDUM 2 - A101.pdf', 'other'], ['A-ADDENDUM 3.pdf', 'other'], ['Project specifications.pdf', 'other'],
    ['Bid form.pdf', 'other'], ['Site photo 01.pdf', 'other'], ['Mechanical schedules.pdf', 'other'],
    /* MSA Elko (Dec 8): the sheet number decides, not the words after it */
    ['S1.2 - ROOF FRAMING PLAN.pdf', 'struct'], ['S1.0 - FOUNDATION PLAN.pdf', 'struct'], ['G1.0 - EXITING PLAN, CODE ANALYSIS.pdf', 'struct'],
    ['G1.0 - SHEET SPECIFICATIONS.pdf', 'struct'], ['A2.5 - ENLARGED RESTROOM PLANS, ACCESSORIES SCHEDULE.pdf', 'arch'], ['A5.2 - ENLARGED REFLECTED CEILING PLAN - AREA B.pdf', 'arch'],
  ];
  for (const [name, want] of cases) assert.strictEqual(pfGroup(file(name)), want, name);
  ok('file names land in architectural, structural and general, or other');
}

/* groups come in order, empty groups are left out, and newest first inside a group */
{
  const files = [
    file('E1.0 power.pdf', '2026-03-01T00:00:00Z'),
    file('A2.0 plan.pdf', '2026-01-01T00:00:00Z', 'old'),
    file('A1.0 plan.pdf', '2026-02-01T00:00:00Z', 'new'),
    file('S1.0 framing.pdf', '2026-02-15T00:00:00Z'),
  ];
  const r = pfRank(files, []);
  assert.strictEqual(JSON.stringify(r.map(g => g.k)), JSON.stringify(['arch', 'struct', 'other']));
  assert.strictEqual(JSON.stringify(r[0].f.map(f => f.name)), JSON.stringify(['A1.0 plan.pdf', 'A2.0 plan.pdf']));
  ok('groups in order, newest first inside each group, empty groups left out');
}

/* files picked before for this job go to the top, above the architectural group */
{
  const files = [file('A1.0 plan.pdf', '2026-02-01T00:00:00Z'), file('E1.0 power.pdf', '2026-01-01T00:00:00Z')];
  const r = pfRank(files, ['E1.0 power.pdf']);
  assert.strictEqual(JSON.stringify(r.map(g => g.k)), JSON.stringify(['used', 'arch']));
  assert.strictEqual(r[0].f[0].name, 'E1.0 power.pdf');
  ok('files picked before for this job go to the top');
}

/* a folder with no files gives an empty list, and no picks gives the three groups */
{
  assert.strictEqual(JSON.stringify(pfRank([], [])), '[]');
  ok('empty folder gives an empty list');
}

console.log(n + ' pfrank tests passed');
/* the folder dialog has one Select all, not two (MSA Elko screenshot, Dec 8) */
{
  const fs2 = require('fs');const h = fs2.readFileSync('index.html', 'utf8');const i = h.indexOf('async function lnkFromFolder(');const body = h.slice(i, h.indexOf('\nasync function ', i + 10));
  assert.strictEqual((body.match(/<input type="checkbox" data-all>/g) || []).length, 1, 'one Select all box');
  console.log('ok - the folder dialog has one Select all');
}

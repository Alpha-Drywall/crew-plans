// Builds the two generated files of the Claude connector (the "mcp" edge function):
//   supabase/functions/mcp/app_lib.js       the app's own pure math (takeoff rows, bid status, awarded scoreboard, time card hours) copied out of
//                                           index.html, so the connector gives the same numbers as the app
//   supabase/functions/mcp/matorder_lib.js  lib/matorder.js (material orders from the takeoff) as an ES module, byte for byte inside a small wrapper.
//                                           A function deploy only bundles files under supabase/functions/<name>/, so the module is copied in here.
//   node .github/scripts/build-mcp-lib.js          write both files (run this before every deploy of the mcp function)
//   node .github/scripts/build-mcp-lib.js --check  only report whether the committed files match (exit 0 either way; prints a warning)
// .github/scripts/mcp-test.js FAILS when the committed matorder_lib.js differs from lib/matorder.js, so the two cannot drift.
// Takes each needed top-level function / const from the app's main <script>, plus everything they call, the same way the other tests here pull code out.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', '..');
const OUT = path.join(root, 'supabase', 'functions', 'mcp', 'app_lib.js');
const MO_SRC = path.join(root, 'lib', 'matorder.js');
const MO_OUT = path.join(root, 'supabase', 'functions', 'mcp', 'matorder_lib.js');

// what the connector uses (exported). Names declared on another name's line are mapped here (TC_OFF lives on the TC_ANCHOR line).
const EXPORTS = ['tkApply', 'tkRows', 'tkTotals', 'TK_SECS', 'tkScaleTag',
  'BID_ST', 'bidStat', 'bidDeleted', 'bidClaude', 'bidGcs', 'bidPlainNotes', 'bidLink', 'creditLines', 'awardAmt', 'awardedAll', 'awardedView', 'bidDay',
  'tcHrs', 'tcPeriodOf', 'isoAddD', 'TC_OFF', 'tcLineNo', 'tcJobNo', 'tcJobShort', 'tcIsJob', 'tcLabCode', 'tcKey', 'tcOfficeCode',
  'rfiNo', 'rfiClean', 'rfiNext', 'rfiMerge', 'rfiIsOpen',
  'matClean', 'matCalc', 'matPO', 'matPoKey', 'matQ', 'poGroups', 'poLeft', 'poLineDone', 'poOpenLines', 'poTickets', 'poSideRow'];
const DECLARED_ON = { TC_OFF: 'TC_ANCHOR' };
// app runtime (state, DOM, database, UI) and short names that only show up as local variables: never copied
const DENY = new Set(['S', '$', '$$', 'q', 'sb', 'toast', 'render', 'modal', 'cl', 'seg', 'lerp', 'phase', 'V', 'TK', 'TKV', 'TC', 'PR', 'OFF', 'document', 'window']);

// names a definition uses: calls (name(), UPPER_CASE constants, and functions passed by name (.map(tcHrs), a||b). String literals are skipped,
// so words inside messages don't pull in UI code.
function refs(text) {
  const t = text.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''").replace(/\.\.\./g, ' ');
  const out = new Set();
  for (const m of t.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) out.add(m[1]);
  for (const m of t.matchAll(/(?<![\w$.])([A-Z][A-Z0-9_]{2,})(?![\w$])/g)) out.add(m[1]);
  for (const m of t.matchAll(/[(,|&?:]\s*([a-z][\w$]{2,})\s*(?=[,)])/g)) out.add(m[1]);
  return out;
}
function extract(html) {
  const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
  if (!src) throw new Error('No inline <script> in index.html');
  const lines = src.split('\n');
  const defs = new Map();
  lines.forEach((l, i) => {
    const m = /^(?:async )?function ([A-Za-z_$][\w$]*)\(|^const ([A-Za-z_$][\w$]*)\s*=/.exec(l);
    if (!m) return;
    const n = m[1] || m[2];
    let j = i + 1;
    while (j < lines.length && /^(\s|\})/.test(lines[j])) j++;
    defs.set(n, { i, text: lines.slice(i, j).join('\n') }); // a name declared twice: the later one (earlier copies sit inside unindented IIFEs, like the splash)
  });
  const need = new Set();
  const stack = EXPORTS.map(n => DECLARED_ON[n] || n);
  while (stack.length) {
    const n = stack.pop();
    if (need.has(n)) continue;
    if (!defs.has(n)) throw new Error('not found in index.html: ' + n + ' (the connector needs it; update EXPORTS in .github/scripts/build-mcp-lib.js)');
    need.add(n);
    for (const x of refs(defs.get(n).text)) if (x !== n && !DENY.has(x) && defs.has(x) && !need.has(x)) stack.push(x);
  }
  const body = [...need].sort((a, b) => defs.get(a).i - defs.get(b).i).map(n => defs.get(n).text).join('\n');
  return '// GENERATED from index.html by .github/scripts/build-mcp-lib.js. Do not edit by hand: change the app, then run\n' +
    '//   node .github/scripts/build-mcp-lib.js\n' +
    '// The app\'s own pure functions, so the connector\'s numbers match the app exactly.\n' +
    '/* eslint-disable */\n' + body + '\n\nexport { ' + EXPORTS.join(', ') + ' };\n';
}
// lib/matorder.js is a UMD file: with a `module` object in scope it fills module.exports and touches no global. The wrapper hands it one.
function moModule(src) {
  if (!/module\.exports = M/.test(src) || !/function moBuild\(/.test(src)) throw new Error('lib/matorder.js does not look like the material order module');
  return '// GENERATED from lib/matorder.js by .github/scripts/build-mcp-lib.js. Do not edit by hand: change lib/matorder.js, then run\n' +
    '//   node .github/scripts/build-mcp-lib.js\n' +
    '// The same material order rules as the app (window.MatOrder) and the tests, as an ES module for the edge function.\n' +
    '/* eslint-disable */\n' +
    'const __mo = { exports: {} };\n' +
    '(function (module) {\n' + src + (src.endsWith('\n') ? '' : '\n') + '})(__mo);\n' +
    'export const MatOrder = __mo.exports;\n';
}
module.exports = { extract, OUT, EXPORTS, moModule, MO_SRC, MO_OUT };
if (require.main === module) {
  const out = extract(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
  const mo = moModule(fs.readFileSync(MO_SRC, 'utf8'));
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur === out) console.log('OK: supabase/functions/mcp/app_lib.js matches index.html.');
    else console.log('WARNING: supabase/functions/mcp/app_lib.js is out of date with index.html. Run node .github/scripts/build-mcp-lib.js before the next deploy of the mcp function.');
    const curMo = fs.existsSync(MO_OUT) ? fs.readFileSync(MO_OUT, 'utf8') : '';
    if (curMo === mo) console.log('OK: supabase/functions/mcp/matorder_lib.js matches lib/matorder.js.');
    else console.log('WARNING: supabase/functions/mcp/matorder_lib.js is out of date with lib/matorder.js. Run node .github/scripts/build-mcp-lib.js (mcp-test.js fails until you do).');
  } else {
    fs.writeFileSync(OUT, out); console.log('Wrote ' + path.relative(root, OUT) + ' (' + out.length + ' bytes).');
    fs.writeFileSync(MO_OUT, mo); console.log('Wrote ' + path.relative(root, MO_OUT) + ' (' + mo.length + ' bytes).');
  }
}

// Runs every .github/scripts/*-test.js, so a new test needs no line in the workflow (parallel PRs no longer edit one shared list).
// A test can opt out with the line "// ci: skip" in its first 5 lines.
// Every test runs even after a failure; the list of failures is printed at the end and the run fails if any did.
// TEST_JOBS=<n> runs n tests at once (default 1). Pass file names to run only those: node run-tests.js scale-test.js tkbulb-test.js
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const dir = __dirname;
const only = process.argv.slice(2).map(a => path.basename(a));
let files = fs.readdirSync(dir).filter(f => /-test\.js$/.test(f)).sort();
if (only.length) {
  const missing = only.filter(f => !files.includes(f));
  if (missing.length) { console.error('No such test: ' + missing.join(', ')); process.exit(1); }
  files = only;
}
const skipped = files.filter(f => /^\s*\/\/\s*ci:\s*skip\b/m.test(fs.readFileSync(path.join(dir, f), 'utf8').split('\n').slice(0, 5).join('\n')));
files = files.filter(f => !skipped.includes(f));
if (!files.length) { console.error('No tests found in ' + dir); process.exit(1); }

const gh = !!process.env.GITHUB_ACTIONS;
const jobs = Math.max(1, parseInt(process.env.TEST_JOBS || '1', 10) || 1);
const failed = [];
let next = 0, done = 0;
const t0 = Date.now();

function runOne(f) {
  return new Promise(res => {
    const s = Date.now();
    const p = cp.spawn(process.execPath, [path.join(dir, f)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { out += d; });
    p.on('close', (code, sig) => {
      const ok = code === 0;
      const secs = ((Date.now() - s) / 1000).toFixed(1);
      done++;
      const head = (ok ? 'PASS ' : 'FAIL ') + f + ' (' + secs + 's)' + (sig ? ' killed by ' + sig : '') + '  [' + done + '/' + files.length + ']';
      if (gh) console.log('::group::' + head); else console.log(head);
      if (gh || !ok) process.stdout.write(out.endsWith('\n') || !out ? out : out + '\n');
      if (gh) console.log('::endgroup::');
      if (!ok) { failed.push(f); if (gh) console.log('::error title=' + f + ' failed::' + f + ' failed. Open its group above for the output. Run it alone: node .github/scripts/' + f); }
      res();
    });
  });
}

async function worker() { while (next < files.length) await runOne(files[next++]); }

Promise.all(Array.from({ length: Math.min(jobs, files.length) }, worker)).then(() => {
  const mins = ((Date.now() - t0) / 60000).toFixed(1);
  console.log('\n' + (files.length - failed.length) + ' of ' + files.length + ' test files passed in ' + mins + ' min' + (skipped.length ? '; skipped (ci: skip): ' + skipped.join(', ') : '') + '.');
  if (failed.length) { console.log('Failed:\n  ' + failed.join('\n  ')); process.exit(1); }
});

// CI runs every *-test.js through run-tests.js, so parallel PRs never edit one shared list of tests in the workflow.
// This guards that: no workflow lists single test files again, and the runner finds every test file.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.join(__dirname, '..', '..');
const wfDir = path.join(root, '.github', 'workflows');
const yml = fs.readdirSync(wfDir).filter(f => /\.ya?ml$/.test(f)).map(f => fs.readFileSync(path.join(wfDir, f), 'utf8')).join('\n');
assert.ok(/node \.github\/scripts\/run-tests\.js/.test(yml), 'check.yml runs run-tests.js');
assert.ok(/node \.github\/scripts\/check\.js/.test(yml), 'check.yml still runs the syntax check');
const listed = yml.match(/node \.github\/scripts\/[\w.-]+-test\.js/g) || [];
assert.deepStrictEqual(listed, [], 'no single test files listed in a workflow (run-tests.js already runs them; a list here is what made parallel PRs conflict)');
const tests = fs.readdirSync(__dirname).filter(f => /-test\.js$/.test(f));
assert.ok(tests.length > 100 && tests.includes('ci-runner-test.js'), 'run-tests.js pattern finds the test files (' + tests.length + ')');
const odd = fs.readdirSync(__dirname).filter(f => /[._]test\.js$|^test-.*\.js$|[._-]tests\.js$/.test(f) && !/-test\.js$/.test(f) && f !== 'run-tests.js');
assert.deepStrictEqual(odd, [], 'test files must end in -test.js or CI will not run them');
console.log('ok   CI runs every *-test.js (' + tests.length + ' files), no hand list in the workflow');

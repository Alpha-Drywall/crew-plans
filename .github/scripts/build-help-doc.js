// Builds docs/HELP-GUIDE.md (English) from HELP_TOPICS in index.html, the same list the in-app Help guide shows.
// Run after changing the topics:  node .github/scripts/build-help-doc.js
// help-test.js fails if the file is out of date.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const START = '/* ===== Help guide (', END = '/* ===== end Help guide ===== */';

/** The Help guide block of index.html, run on its own: {HELP_UPDATED, HELP_AUD, HELP_TOPICS, helpAudience, helpTopicsFor, helpText, helpFilter}. */
function loadHelp(html) {
  html = html || fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error('Help guide block not found in index.html');
  const code = html.slice(a, b) + '\n;({HELP_UPDATED,HELP_AUD,HELP_TOPICS,helpAudience,helpTopicsFor,helpText,helpFilter})';
  return vm.runInNewContext(code, {});
}

function buildDoc(H) {
  const out = ['# Alpha Operations Help guide', '',
    'The same short how-to topics the app shows under ☰ → Help → Help guide (English). Generated from HELP_TOPICS in index.html by .github/scripts/build-help-doc.js; do not edit by hand.', '',
    'Last updated: ' + H.HELP_UPDATED, '',
    'Who sees what in the app: view-only crew see Field topics; foremen see Field and Foreman topics; office sees all.', ''];
  for (const aud of Object.keys(H.HELP_AUD)) {
    const list = H.HELP_TOPICS.filter(t => t.aud === aud);
    if (!list.length) continue;
    out.push('## ' + H.HELP_AUD[aud][0] + ' topics', '');
    for (const t of list) {
      const x = H.helpText(t, 0);
      out.push('### ' + x.title + ' {#' + t.id + '}', '');
      if (t.noViewOnly) out.push('Foremen and office only: view-only crew don\'t see this topic.', '');
      // What's new changes with every merged PR (the app reads the lines from the merged pull requests), so this file only points to it
      if (/^whatsnew/.test(t.id)) out.push('The newest changes, listed in the app under ☰ → Help → What\'s new.');
      else x.steps.forEach((s, i) => out.push((i + 1) + '. ' + s));
      out.push('');
    }
  }
  out.push('Still stuck? Ask your office.', '');
  return out.join('\n');
}

module.exports = { loadHelp, buildDoc, DOC: path.join(ROOT, 'docs', 'HELP-GUIDE.md') };
if (require.main === module) {
  fs.writeFileSync(module.exports.DOC, buildDoc(loadHelp()));
  console.log('Wrote docs/HELP-GUIDE.md');
}

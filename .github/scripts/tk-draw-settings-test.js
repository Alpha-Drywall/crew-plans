// Takeoff drawing settings added Dec 2026: Layout labels (off by default) and Selected outline (Thin by default).
const assert = require('assert'), fs = require('fs'), path = require('path');
const h = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
t('Layout labels: off by default, a setting turns the count label on (sheet and Markup PDF)', () => {
  assert.ok(h.includes("lyTag:'off'") && h.includes("lyTag:vpick(o.lyTag,['off','on'],'off')"));
  assert.ok(h.includes("if(tkdrGet().lyTag==='on'){const lp=tkFrLabelAt(p,W,H,M*.009);tags.push([tkLayTag(it,r)"));
  assert.ok(h.includes("if(tkdrGet().lyTag==='on')lab+=' '+tkLayTag(it,r)"));
  assert.ok(h.includes("{label:'Layout labels',v:d.lyTag,"));
});
t('Selected outline: Thin by default (light, narrow dark edge), Bold (the old look) or None', () => {
  assert.ok(h.includes("selEdge:'thin'}") && h.includes("selEdge:vpick(o.selEdge,['thin','bold','none'],'thin')"));
  assert.ok(h.includes('thin:\' data-hi="case" stroke="#111" stroke-opacity=".4" stroke-width="3.8"/>\''));
  assert.ok(h.includes('bold:\' data-hi="case" stroke="#111" stroke-opacity=".85" stroke-width="5.6"/>\''));
  assert.strictEqual((h.match(/return \(CS\?a\+CS:''\)\+a\+' data-hi="red"/g) || []).length, 2, 'lines and arcs both use it');
  assert.ok(h.includes("{label:'Selected outline',v:d.selEdge,opts:[['thin','Thin'],['bold','Bold'],['none','None']]"));
});
console.log(n + ' tests passed');

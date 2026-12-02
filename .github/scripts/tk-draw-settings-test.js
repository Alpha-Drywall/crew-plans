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
t('a selected area keeps its own color on a thin edge (no black edge sized to the sheet that gets fat when zoomed in); the red and white line shows it is selected', () => {
  assert.ok(h.includes(`fill-opacity="'+(op*.4).toFixed(2)+'" stroke="'+c+'" stroke-width="'+(sw*.2).toFixed(1)+'" data-selnoblk="1"`));
  assert.ok(!h.includes(`stroke="'+(sel?'#000':c)+'" stroke-width="'+(sw*(sel?.8:.5))`));
});
console.log(n + ' tests passed');

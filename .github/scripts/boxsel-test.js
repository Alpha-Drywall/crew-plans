// Tests the PlanSwift-style box select in the takeoff viewer: with the Take off tool armed (not recording) a mouse drag on empty plan draws a select box; recording, Move and touch keep their behavior; Esc cancels the box.
const fs = require('fs');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
t('armed Take off (not recording) box-selects on a mouse drag over empty plan', () => {
  assert.ok(/const bs=tkvArmedTool\(\)&&!TKV\.space&&e\.button===0/.test(src));
  assert.ok(/box:\(sm\|\|bs\)&&ci<0&&ai<0&&\(bs&&!sm\?\(e\.pointerType==='mouse'&&\(e\.shiftKey\|\|e\.metaKey\|\|e\.ctrlKey\|\|!tkvHit\(/.test(src));
});
t('recording and Move are untouched: bs needs the armed tool, rect (Area drag-rectangle) still keys off tkvRec', () => {
  assert.ok(/const tkvArmedTool=\(\)=>!!TKV&&TKV\.mode==='draw'&&!!TKV\.arm/.test(src));
  assert.ok(/rect:!TKV\.space&&e\.button===0&&!e\.ctrlKey&&tkvRec\(\)&&tkPolyIt\(it\)/.test(src));
  assert.ok(!/bs=[^;]*TKV\.mode==='pan'/.test(src), 'Move stays pan');
});
t('a box in a drag selects like Select (same tkvBoxSel); Shift / Ctrl / Cmd adds; a plain tap still unselects / selects', () => {
  assert.ok(/const ad=g\.shift\|\|e\.shiftKey\|\|\(tkMac\(\)\?e\.metaKey:e\.ctrlKey\);if\(b\.l\)tkvLassoSel\(b\.l,ad\);else tkvBoxSel\(b,ad\)/.test(src));
  assert.ok(/g\.type==='pan'&&!g\.moved&&!g\.long&&e\.type!=='pointercancel'&&g\.btn!==2&&g\.btn!==1\)tkvTap/.test(src));
});
t('Esc cancels a box in progress and the release then selects nothing', () => {
  assert.ok(/e\.key==='Escape'&&TKV\.g&&TKV\.g\.type==='box'\)\{e\.preventDefault\(\);TKV\.g\.cancel=true;TKV\.box=null/.test(src));
  assert.ok(/g\.box&&!g\.cancel&&\(g\.type==='box'/.test(src));
  assert.ok(/if\(b&&!g\.cancel&&e\.type!=='pointercancel'\)/.test(src));
});
t('the box is dashed with a light fill and the cursor stays a crosshair', () => {
  assert.ok(/data-box="1"[^`]*fill="#1e88e5" fill-opacity="\.08"[^`]*stroke-dasharray="'\+o\.d/.test(src));
  assert.ok(/#tkStage\[data-g=box\]\{cursor:crosshair!important\}/.test(html));
});
console.log(n + ' passed');

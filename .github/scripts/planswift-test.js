// Tests that the takeoff plan mouse behavior follows PlanSwift: arrow / pointer cursors for selecting (grab only while really panning), box-select by dragging empty plan with a mouse, Ctrl/Cmd-click adds to the selection, double-click finishes, right-click menu has Stop / Undo last point / Finish / Cancel, Esc cancels, wheel zoom, middle-button pan, Delete removes (with Undo).
const fs = require('fs');
const assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const src = (html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/) || [])[1];
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
const css = sel => { const m = html.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}')); return m && m[1]; };
t('Move and Select show an arrow, a pointer over a mark; the grab hand is only for really panning', () => {
  assert.strictEqual(css('#tkStage[data-m=pan]'), 'cursor:default');
  assert.strictEqual(css('#tkStage[data-m=pan][data-h=mark]'), 'cursor:pointer');
  assert.strictEqual(css('#tkStage[data-m=select]'), 'cursor:default');
  assert.strictEqual(css('#tkStage[data-m=select][data-h=mark]'), 'cursor:pointer');
  assert.ok(/#tkStage\[data-g=grab\]:not\(\.tkxh\)\{cursor:grabbing!important\}/.test(html), 'dragging the sheet');
  assert.ok(/#tkStage\.tkspace\{cursor:grab!important\}/.test(html), 'space held = pan hand');
  assert.ok(/tkvEM\(\)==='pan'\)\{const id=tkvHit\(p\)/.test(src) || /TKV\.mode==='select'\|\|tkvEM\(\)==='pan'\)\{const id=tkvHit\(p\)/.test(src), 'hover finds marks in Move too');
  assert.ok(!/\[data-m=pan\]\{cursor:grab\}/.test(html));
});
t('the Take off tool (armed or recording) keeps its crosshair', () => {
  assert.ok(/#tkStage\.tkarm\[data-m=pan\]/.test(html) && /#tkStage\.tkxh\{cursor:none\}/.test(html));
});
t('mouse drag on empty plan in Select draws a selection box (touch still pans); a drag that starts on a mark does not', () => {
  assert.ok(/e\.pointerType==='mouse'&&!tkvHit\(tkvImg\(e\.clientX,e\.clientY\)\)\)\)/.test(src));
});
t('Ctrl (Cmd on Mac) click adds / removes a mark from the selection in Move and Select; Shift too', () => {
  assert.ok(/\(tkvEM\(\)==='select'\|\|tkvEM\(\)==='pan'\)&&\(tkMac\(\)\?e\.metaKey:e\.ctrlKey\)/.test(src));
  assert.ok(/if\(shift\)\{if\(!h\)return;const l=TKV\.msel\.slice\(\)/.test(src), 'shift toggles in Select');
});
t('double-click finishes the line / area; Esc cancels the draft; Enter finishes; Backspace undoes the last point', () => {
  assert.ok(/addEventListener\('dblclick',e=>\{e\.preventDefault\(\);if\(!TKV\)return;if\(TKV\.draft\.length&&TKV\.mode!=='select'\)\{tkvFinish\(\)/.test(src));
  assert.ok(/else if\(e\.key==='Escape'\)\{if\(TKV\.draft\.length\)tkvCancel\(\)/.test(src));
  assert.ok(/if\(e\.key==='Enter'\)\{e\.preventDefault\(\);tkvFinish\(\)\}/.test(src));
  assert.ok(/e\.key==='Backspace'\|\|e\.key==='Delete'\)\{if\(TKV\.draft\.length\)\{e\.preventDefault\(\);tkvUndoPt\(\)\}else if\(tkvSelIds\(\)\.length\)\{e\.preventDefault\(\);tkvDelMarks\(tkvSelIds\(\)\)\}/.test(src), 'Delete removes the selection');
  assert.ok(/function tkvDelMarks\(ids\)\{[^\n]*tkUndoToast\(/.test(src), 'delete goes through the app Undo');
});
t('right-click menu: Stop, Undo last point, Finish line, Close area, Cancel drawing', () => {
  for (const k of ["add('stop'", "add('undo'", "add('fin'", "add('close'", "add('cancel'"]) assert.ok(src.includes(k), k);
});
t('wheel zooms at the pointer; middle button drags the sheet', () => {
  assert.ok(/st\.addEventListener\('wheel',e=>\{if\(!TKV\|\|!TKV\.W\)return;e\.preventDefault\(\);tkvZoomAt\(/.test(src));
  assert.ok(/g\.btn!==2&&g\.btn!==1\)tkvTap/.test(src), 'middle / right never tap-select');
  assert.ok(/btn=TKV\.space\?1:/.test(src));
});
t('selecting never records: the tap handlers do not arm or set recording', () => {
  const m = src.match(/function tkvSelTap\(p0,shift\)\{[\s\S]*?\n\}/)[0];
  assert.ok(!/tkvArmItem|TKV\.arm=|tkvMode\(/.test(m));
});
t('cursor map: select over mark pointer, selected mark 4-way move, vertex handle resize, dragging a mark move, dragging the sheet grabbing', () => {
  assert.strictEqual(css('#tkStage[data-m=select][data-h=sel]'), 'cursor:move');
  assert.strictEqual(css('#tkStage[data-m=select][data-h=corner],#tkStage[data-m=pan][data-h=corner]'), 'cursor:nwse-resize');
  assert.strictEqual(css('#tkStage[data-g=corner]'), 'cursor:nwse-resize!important');
  assert.strictEqual(css('#tkStage[data-g=move]'), 'cursor:move!important');
  assert.strictEqual(css('#tkStage[data-g=box]'), 'cursor:crosshair!important');
  assert.ok(/g\.type==='move'\?'move':g\.type==='pan'&&g\.moved\?'grab'/.test(src));
  assert.ok(/#tkStage\.tkarm\[data-m=pan\],#tkStage\.tkarm\[data-m=pan\]\[data-h=mark\]\{cursor:crosshair\}/.test(html), 'Take off armed keeps the crosshair');
  assert.ok(/#tkStage\{[^}]*cursor:crosshair\}/.test(html) && /#tkStage\.tkxh\{cursor:none\}/.test(html), 'drawing / recording crosshair');
});
t('hovering a mark with a mouse outlines it (display only; touch has no hover; cleared on leave)', () => {
  assert.ok(/function tkvHovSvg\(/.test(src) && /data-hovmk/.test(src));
  assert.ok(/const e0Mouse=e\.pointerType==='mouse'/.test(src) && /TKV\.hov=hv\|\|null;tkvLive\(\)/.test(src));
  assert.ok(/if\(TKV\.hov\)\{TKV\.hov=null;tkvLive\(\)\}/.test(src), 'pointerleave clears');
  assert.ok(/!tkvSelIds\(\)\.includes\(TKV\.hov\)/.test(src), 'not drawn on an already selected mark');
});
console.log(n + ' tests passed');

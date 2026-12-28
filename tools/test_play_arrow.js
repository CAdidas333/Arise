'use strict';

// Checks what the edge-of-screen arrow, the minimap and the wall glow do on phones and tablets. Run: node tools/test_play_arrow.js
//  1. The edge arrow and its distance never sit under the touch buttons, the joystick or the minimap: eight screen sizes, all 360 directions,
//     after a turn of the phone too, and on a computer nothing has moved.
//  2. The minimap never sits under the touch buttons, the pause button or the boss's health bar, nor the warning below it under a button.
//  3. On a phone held sideways the standing-still warning beside the map stays above the boss's name.
//  4. Each glowing wall in the 2D view is its own stroke, so the blur never has to cover the whole screen, and no wall is left out.

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

let fails = 0;
const check = (ok, what) => { if (!ok) { fails++; console.log('FAIL ' + what); } };

// The real boxes, measured in the page with tools/playtest/play.js: [left, top, right, bottom]
const SCREENS = {
  'phone':       { w:390,  h:664,  btns:[247, 392, 375, 634],    stick:[35, 509, 145, 619],  pause:[340, 10, 380, 50] },
  'phone-side':  { w:750,  h:342,  btns:[634, 124, 740, 332],    stick:[25, 227, 115, 317],  pause:[700, 10, 740, 50],  bar:[225, 60, 525, 94] },
  'small':       { w:360,  h:560,  btns:[217, 288, 345, 530],    stick:[35, 405, 145, 515],  pause:[310, 10, 350, 50] },
  'tiny':        { w:300,  h:640,  btns:[157, 368, 285, 610],    stick:[35, 485, 145, 595],  pause:[250, 10, 290, 50] }, // a small phone just turned upright
  'small-side':  { w:640,  h:300,  btns:[524, 82, 630, 290],     stick:[25, 185, 115, 275],  pause:[590, 10, 630, 50],  bar:[170, 60, 470, 94] },
  'shortest':    { w:568,  h:232,  btns:[452, 14, 558, 222],     stick:[25, 117, 115, 207],  pause:[518, 10, 558, 50],   bar:[134, 60, 434, 94] }, // a very small phone sideways with the browser's bars showing
  'tablet':      { w:820,  h:1106, btns:[672, 844, 810, 1096],   stick:[30, 961, 140, 1071], pause:[770, 10, 810, 50] },
  'notch':       { w:390,  h:844,  btns:[247, 538, 375, 780],    stick:[35, 655, 145, 765],  pause:[340, 57, 380, 97],   bar:[10, 50, 380, 111] }, // opened from the home screen: the page runs up under the clock
  'tablet-home': { w:820,  h:1180, btns:[672, 898, 810, 1150],   stick:[30, 1015, 140, 1125], pause:[770, 34, 810, 74] }, // the same on an iPad, under its status bar
  'tablet-side': { w:1180, h:746,  btns:[1032, 484, 1170, 736],  stick:[30, 601, 140, 711],  pause:[1130, 10, 1170, 50] },
};
let now = null; // the screen in use
const rect = k => ({ getBoundingClientRect: () => { const b = now[k]; return { left:b[0], top:b[1], right:b[2], bottom:b[3], width:b[2]-b[0], height:b[3]-b[1] }; } });
// The 3D page is the one that can be loaded with the touch layout on; both pages share the arrow and the minimap
function game(search) {
  const g = createGame({ view3d:true, search }), byId = { 'joystick-base':rect('stick'), 'pause-btn':rect('pause') };
  const real = { getElementById: id => byId[id] || g.el(id), querySelector: q => (q === '.touch-btn-zone' ? rect('btns') : g.soak) };
  g.ctx.document = new Proxy(real, { get: (t, k) => (k in t ? t[k] : g.soak), set: () => true });
  g.run = s => vm.runInContext(s, g.ctx);
  g.run(`player = createPlayer('T'); startDungeon(GATE_DEFS[0]);`);
  g.turn = k => { now = SCREENS[k]; g.run(`W = ${now.w}; H = ${now.h};`); };
  return g;
}
const way = (g, deg) => g.run(`(() => { const a = ${deg}*Math.PI/180, m = 70, k = Math.min((W/2-m)/Math.abs(Math.cos(a) || 1e-6), (H/2-m)/Math.abs(Math.sin(a) || 1e-6)), x = W/2 + Math.cos(a)*k, y = H/2 + Math.sin(a)*k; return [x, y, ...edgeClear(x, y)]; })()`);
const hits = (b, x0, y0, x1, y1) => x1 > b[0] && x0 < b[2] && y1 > b[1] && y0 < b[3];
const onBox = (b, x, y) => hits(b, x-14, y-14, x+14, y+14) || hits(b, x-18, y-31, x+18, y-21); // the arrow, or the number above it

const touch = game('?touch=1'), desk = game('');
check(touch.run('isMobile') === true && desk.run('isMobile') === false, 'the test pages are one touch page and one mouse page');
for (const k of Object.keys(SCREENS)) { // one game, turned from screen to screen without a second passing: the boxes must be measured again
  touch.turn(k);
  const s = now, mb = touch.run('(() => { const b = minimapBox(); return [b.x0, b.y0, b.x1, b.y1]; })()');
  for (const [n, b] of [['touch buttons', s.btns], ['pause button', s.pause], ['boss bar', s.bar]]) if (b) check(!hits(b, mb[0], mb[1], mb[2], mb[3] - (n === 'boss bar' ? 18 : 0)), `${k}: the minimap is under the ${n}`);
  check(mb[0] >= 0 && mb[1] >= 0 && mb[2] <= s.w && mb[2]-mb[0] >= 50, `${k}: the minimap is off the screen or too small to read`);
  const bad = { buttons:0, joystick:0, minimap:0, pause:0, edge:0 }, m = touch.run('(() => { const b = minimapBox(); return [b.x0, b.y0, b.x1, b.y1 - 18]; })()');
  for (let d = 0; d < 360; d++) {
    const [, , x, y] = way(touch, d);
    if (onBox(s.btns, x, y)) bad.buttons++; if (onBox(s.stick, x, y)) bad.joystick++; if (onBox(m, x, y)) bad.minimap++; if (onBox(s.pause, x, y)) bad.pause++;
    if (!(x >= 20 && x <= s.w-20 && y >= 32 && y <= s.h-16)) bad.edge++;
  }
  for (const n of Object.keys(bad)) check(bad[n] === 0, `${k}: in ${bad[n]} of 360 directions the arrow or its distance is ${n === 'edge' ? 'off the screen' : 'under the ' + n}`);
}
now = SCREENS['small-side']; desk.run('W = 1280; H = 800;');
for (let d = 0; d < 360; d++) { // with a mouse: only the old nudge from the minimap
  const [x0, y0, x, y] = way(desk, d), b = desk.run('minimapBox()'), out = x0 < b.x0-34 || x0 > b.x1 || y0 < b.y0 || y0 > b.y1+34;
  if (d === 0) check(b.x0 === 1130 && b.y0 === 60 && b.x1 === 1260, 'on a computer the minimap moved');
  if (x !== (out ? x0 : Math.min(x0, 1210)) || y !== (out ? y0 : b.y1+40)) { check(false, 'on a computer the arrow moved, at ' + d + ' degrees'); break; }
}

// The real drawMinimap() with a pen that notes where the standing-still warning goes: its letters reach 10px up from that line
const warnAt = k => { touch.turn(k); return touch.run(`(() => { let at = null; lastMoveTime = gameTime - 5; dungeon.state = 'fight'; enemies = [{ alive:true, x:0, y:0 }];
  const pen = new Proxy({}, { get: (t, k) => k === 'fillText' ? (s, x, y) => { if (/MOVE/.test(s)) at = [x, y]; } : () => {}, set: () => true });
  (new Function('ctx', 'dot2', 'return ' + drawMinimap))(pen, () => {})(); return at; })()`); };
for (const k of Object.keys(SCREENS)) {
  const at = warnAt(k), s = now; check(!!at, `${k}: no standing-still warning was drawn`); if (!at) continue;
  if (s.h <= 500) check(at[1] <= s.bar[1] - 8 && at[1] >= 40 && at[0] < s.btns[0] && at[0] < s.pause[0], `${k}: the standing-still warning, at ${at.map(Math.round)}, is on the boss's name or under a button`);
  else check(at[1] > s.pause[3] && at[1] < s.btns[1], `${k}: the standing-still warning is not under the map`);
}

// The real drawLayout() with a pen that writes down every glowing stroke in the walls' colour
const flat = createGame();
const strokes = vm.runInContext(`(() => {
  player = createPlayer('T'); startDungeon(GATE_DEFS[0]); layout.lock = -1; layout.doors = [];
  const log = [], state = { shadowBlur:0 }, stack = []; let lines = [];
  const pen = new Proxy(state, { get: (t, k) => k === 'beginPath' ? () => { lines = []; } : k === 'moveTo' ? (x, y) => { lines.push([x, y]); } : k === 'lineTo' ? (x, y) => { lines[lines.length-1].push(x, y); }
      : k === 'stroke' ? () => { if (t.shadowBlur > 0 && t.lineWidth === 3) log.push(lines.map(l => l.join())); }
      : k === 'save' ? () => { stack.push(Object.assign({}, t)); } : k === 'restore' ? () => { Object.assign(t, stack.pop()); } : k in t ? t[k] : () => ({ addColorStop() {} }), set: (t, k, v) => { t[k] = v; return true; } });
  (new Function('ctx', 'drawWallFurniture', 'drawRoomDetail', 'return ' + drawLayout))(pen, () => {}, () => {})(-1e5, -1e5, 1e5, 1e5);
  return { log, walls:layout.walls.map(w => [w.x0, w.y0, w.x1, w.y1].join()) };
})()`, flat.ctx);
check(strokes.walls.length > 20, 'the gate has walls to draw');
check(strokes.log.every(s => s.length === 1), `the walls glow as one stroke of ${Math.max(...strokes.log.map(s => s.length))} lines: its blur covers the whole screen`);
check(strokes.log.flat().sort().join('|') === strokes.walls.slice().sort().join('|'), 'every wall is drawn once');

console.log(fails ? `FAIL: ${fails} check(s)` : 'PASS: the edge arrow stays clear of the buttons, the joystick and the minimap, and the minimap clear of the buttons; each wall glows by itself');
process.exit(fails ? 1 : 0);

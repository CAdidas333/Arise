'use strict';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.domElement.id = 'gl';
renderer.domElement.style.cssText = 'position:fixed; top:0; left:0; z-index:1; display:block;';
document.body.appendChild(renderer.domElement);

const _gameCanvas = document.getElementById('gameCanvas');
if (_gameCanvas) { _gameCanvas.style.display = 'block'; _gameCanvas.style.background = 'transparent'; _gameCanvas.style.zIndex = '2'; }

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06060c);
scene.fog = new THREE.Fog(0x06060c, 900, 2600);
renderer.outputEncoding = THREE.sRGBEncoding; renderer.shadowMap.type = THREE.PCFSoftShadowMap; // the film curve is set with the graphics level (setGraphics3D)

const ambientLight = new THREE.AmbientLight(0xffffff, 0.4); scene.add(ambientLight);
const dirLight = new THREE.DirectionalLight(0xffffff, 0.8); scene.add(dirLight); Light3D.setup(scene, dirLight);
const hunterLight = new THREE.PointLight((typeof COLORS !== 'undefined' && COLORS.primary) ? COLORS.primary : 0x00d4ff, LOOK3D.all.hunter.power, LOOK3D.all.hunter.reach); scene.add(hunterLight);
const camera3D = new THREE.PerspectiveCamera(50, 1, 10, 6000); scene.add(camera3D);
const hubImg3D = new Image(); hubImg3D.src = 'assets/bg/hub.webp';

// Orbit camera. The defaults reproduce the old fixed view exactly: 500 units away, 36.87 degrees up, looking along -z.
// Both cameras share the yaw. The shoulder camera (settings.view) keeps the player's own pitch and zoom in tilt and zoom, so nothing done there changes the high view's.
const view3D = window.view3D = { yaw: 0, pitch: Math.atan2(300, 400), dist: 500, drag: null,
  mix: 0, shown: 'high',      // 0 the high camera, 1 the shoulder camera, between the two on the way; the setting it was last drawn for
  tilt: 0, zoom: 1, pull: 1,  // added to the shoulder camera's pitch, and times its distance; pull brings it closer when his back is to a wall
  vel: 0, handT: 9,           // how fast it is turning by itself, and the seconds since the player last turned it
  swing: null, settle: false, // the yaw that V or a switch swings it to; V also lets tilt and zoom run back to normal
  px: 0, py: 0, side: 0, near: 40, aspect: 1, shape: null }; // the smoothed hunter, the smoothed side step and near plane, and the shape of the screen
const VIEW_DEFAULT = { yaw: 0, pitch: Math.atan2(300, 400), dist: 500 };

// ---------------------------------------------------------------- The shoulder camera: the maths. No THREE and no DOM up to stepView, so a test can call it all in node.
// It depends on the shape of the screen: an upright phone is narrow, so there it stands further back and higher
const SHOULDER = { wide: { fov: 66, dist: 230, pitch: 0.30, side: 0.16 }, tall: { fov: 74, dist: 390, pitch: 0.50, side: 0.08 }, head: 62 };
const smooth01 = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
// aspect 1.2 and wider is wide, 0.6 and narrower is tall, a straight mix between. zone: how far off the middle the enemy may be before the camera turns
function shoulderShape(aspect) {
  const t = clamp((aspect - 0.6) / 0.6, 0, 1), a = SHOULDER.tall, b = SHOULDER.wide, fov = lerp(a.fov, b.fov, t);
  return { fov, dist: lerp(a.dist, b.dist, t), pitch: lerp(a.pitch, b.pitch, t), side: lerp(a.side, b.side, t), zone: 0.6 * Math.atan(Math.tan(fov * Math.PI / 360) * aspect) };
}
view3D.shape = shoulderShape(view3D.aspect);

const yawFacing = (x, y) => Math.atan2(-x, -y); // the yaw that looks along (x, y)

// How fast the camera wants to turn by itself, radians a second. s: { yaw, zone, target, aim, run }, each of the last three null or [dx, dy]; a target that is a boss has true after them
function followTurn(s) {
  if (s.target) { // turn only while he is outside the middle zone; gently when he is close, so circling an enemy does not spin the view. Not for a boss: one beside the camera fills half the screen
    const off = angDiff(yawFacing(s.target[0], s.target[1]), s.yaw), over = Math.abs(off) - s.zone, d = Math.hypot(s.target[0], s.target[1]);
    return over > 0 ? Math.sign(off) * Math.min(over * 3.2, 2.4) * (s.target[2] ? 1 : 0.25 + 0.75 * smooth01((d - 40) / 120)) : 0;
  }
  if (s.aim) { // the mouse aims: turn towards the side he faces, never when the pointer is behind him (that would spin for ever)
    const off = angDiff(yawFacing(s.aim[0], s.aim[1]), s.yaw), a = Math.abs(off);
    return Math.sign(off) * 1.6 * smooth01((a - 0.5) / 0.7) * (1 - smooth01((a - 2.2) / 0.6));
  }
  if (s.run) return 1.3 * Math.sin(angDiff(yawFacing(s.run[0], s.run[1]), s.yaw)); // full when he runs sideways, none straight ahead or straight back
  return 0;
}

// Where the camera stands (ex, eh, ey) and the point it looks at (lx, lh, ly). side and dist in world units
function shoulderRig(px, py, yaw, pitch, dist, side) {
  const lx = px + Math.cos(yaw) * side, ly = py - Math.sin(yaw) * side, hd = dist * Math.cos(pitch);
  return { ex: lx + Math.sin(yaw) * hd, eh: SHOULDER.head + dist * Math.sin(pitch), ey: ly + Math.cos(yaw) * hd, lx, lh: SHOULDER.head, ly };
}

// How far the floor goes on from (x, y) along the unit vector (bx, by): steps of 10, then the last one halved 4 times; `far` when it does not end before that
function floorBehind(x, y, bx, by, far) {
  let a = 0, b = Math.min(10, far);
  while (inMap(x + bx * b, y + by * b)) { if (b >= far) return far; a = b; b = Math.min(b + 10, far); }
  for (let i = 0; i < 4; i++) { const m = (a + b) / 2; if (inMap(x + bx * m, y + by * m)) a = m; else b = m; }
  return a;
}

// Does the line from (ax, ay) to (bx, by) pass through the box x ± hw, y ± hh
function lineMeetsBox(ax, ay, bx, by, x, y, hw, hh) {
  const dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  if (Math.abs(dx) < 1e-6) { if (Math.abs(ax - x) > hw) return false; }
  else { const p = (x - hw - ax) / dx, q = (x + hw - ax) / dx; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
  if (Math.abs(dy) < 1e-6) { if (Math.abs(ay - y) > hh) return false; }
  else { const p = (y - hh - ay) / dy, q = (y + hh - ay) / dy; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
  return t0 <= t1;
}

// The player turned the view himself: it stops at once and leaves itself alone for a while (stepView)
function turnedByHand() { view3D.handT = 0; view3D.vel = 0; view3D.swing = null; view3D.settle = false; }

let viewRun = null; // the dungeon the view was set up for: a different one means a new run has started
function enterView() {
  const v = view3D, d = layout && layout.doors[0];
  viewRun = dungeon;
  Object.assign(v, { mix: 0, shown: settings.view, vel: 0, handT: 9, swing: null, settle: false, px: player.x, py: player.y, side: 0, near: 40, pull: 1 });
  if (settings.view === 'shoulder') v.yaw = d ? yawFacing((d.x0 + d.x1) / 2 - player.x, (d.y0 + d.y1) / 2 - player.y) : 0; // face the first door, so the view swoops down behind him; the high view starts as it always has
}

// Moves the view one frame: the mix of the two cameras, every turn it makes by itself, and where the shoulder camera wants its side step and near plane
function stepView(dt) {
  const v = view3D, on = settings.view === 'shoulder', f = camera.focus, ease = r => 1 - Math.exp(-r * dt);
  if (v.shown !== settings.view) { // he has just switched: swing round behind the hunter, or back to where the high view looks
    v.shown = settings.view; v.vel = 0; v.handT = 9; v.settle = false;
    v.swing = on ? yawFacing(player.facing.x, player.facing.y) : 0;
  }
  v.mix = clamp(v.mix + (on && !f ? dt : -dt) / 0.9, 0, 1); // a boss's entrance, its death and the ARISE question are shown from above
  if (!on && v.mix === 0) { v.px = player.x; v.py = player.y; }
  else {
    const gx = player.x - v.px, gy = player.y - v.py, gap = Math.hypot(gx, gy), e = gap > 600 ? 1 : ease(12 + 0.16 * gap); // over 600 is a new arena: jump
    v.px += gx * e; v.py += gy * e;
  }

  // Turning. A swing comes first, then the boss being shown, then the fight
  v.handT += dt;
  if ((v.drag && v.drag.moved >= 6) || viewTouch.turn) v.handT = 0; // a held button or finger is still his turn, even when it rests
  if (on && f) v.swing = null;
  const alone = clamp((v.handT - 1.2) / 0.6, 0, 1); // after he has turned it: nothing for 1.2 s, then back to full strength over 0.6 s
  if (v.swing !== null) {
    const off = angDiff(v.swing, v.yaw);
    v.yaw += off * ease(7); v.vel = 0;
    if (Math.abs(off) < (on ? 0.02 : 0.0005)) { v.swing = null; if (!on) v.yaw = 0; } // the high view ends exactly where it always looks
  } else if (!on || paused) v.vel = 0;
  else if (f) { // turn to what is being shown, so a boss is straight ahead when the view drops back behind him
    const dx = f.x - player.x, dy = f.y - player.y;
    v.vel = 0; if (Math.hypot(dx, dy) > 1) v.yaw += clamp(angDiff(yawFacing(dx, dy), v.yaw) * 3, -2.4, 2.4) * alone * dt;
  } else if (v.mix > 0 && dungeon.state === 'fight') {
    const t = player.target, want = followTurn({ yaw: v.yaw, zone: v.shape.zone, target: t && t.alive ? [t.x - player.x, t.y - player.y, t.isBoss] : null,
      aim: mouseAiming() ? [player.facing.x, player.facing.y] : null, run: player.moving ? [moveDir.x, moveDir.y] : null });
    v.vel += (want * alone - v.vel) * ease(8); v.yaw += v.vel * dt;
  } else v.vel = 0;
  if (v.settle) {
    v.tilt -= v.tilt * ease(7); v.zoom += (1 - v.zoom) * ease(7);
    if (Math.abs(v.tilt) < 0.002 && Math.abs(v.zoom - 1) < 0.002) { v.tilt = 0; v.zoom = 1; v.settle = false; }
  }
  if (!on && v.mix === 0) return; // the high camera needs nothing below

  const sh = v.shape, d = sh.dist * v.zoom * v.pull, rx = Math.cos(v.yaw), ry = -Math.sin(v.yaw);
  v.tilt = clamp(v.tilt, 0.08 - sh.pitch, 0.9 - sh.pitch); // never flat along the floor, never straight down
  let side = sh.side * d * Math.tan(sh.fov * Math.PI / 360) * v.aspect;
  while (side > 0 && !inMap(v.px + rx * side, v.py + ry * side, 8)) side -= 4; // no room beside him: step in behind him
  v.side += (Math.max(0, side) - v.side) * ease(8);
  // At a wall the camera comes in by a third at most, and what still stands behind him is cut away: the near plane moves out to just inside the wall.
  // Coming in all the way would fill the screen with his back; not at all left the bottom quarter of the picture black
  const pitch = sh.pitch + v.tilt, cp = Math.cos(pitch), sp = Math.sin(pitch), r = shoulderRig(v.px, v.py, v.yaw, pitch, d, v.side);
  const bx = r.ex - player.x, by = r.ey - player.y, far = Math.hypot(bx, by) || 1, full = far / v.pull, end = floorBehind(player.x, player.y, bx / far, by / far, full);
  const back = -bx * ry + by * rx; // how far behind him the camera is, along the view: d * cp once the smoothed point has caught him up
  const most = Math.max(10, back * cp + d * sp * sp - 22); // so he himself is never cut: dist - 22 when he stands still, less while he dashes at the camera
  const want = end < far ? clamp((back * (1 - end / far) + 8) * cp + r.eh * sp, 40, most) : 40;
  v.near = Math.min(v.near + (want - v.near) * ease(10), most);
  v.pull += (lerp(0.66, 1, end / full) - v.pull) * ease(4);
}

function canControlCamera() {
  return typeof gameState !== 'undefined' && gameState === 'DUNGEON' && (typeof paused === 'undefined' || !paused);
}

window.addEventListener('keydown', e => {
  if (e.key && e.key.toLowerCase() === 'v' && canControlCamera()) {
    if (settings.view === 'shoulder') { view3D.swing = yawFacing(player.facing.x, player.facing.y); view3D.settle = true; view3D.handT = 9; return; } // swing round behind him, with the usual pitch and zoom
    view3D.swing = null;
    view3D.yaw = VIEW_DEFAULT.yaw;
    view3D.pitch = VIEW_DEFAULT.pitch;
    view3D.dist = VIEW_DEFAULT.dist;
  }
});

window.addEventListener('mousedown', e => {
  if (e.button === 2 && canControlCamera()) {
    view3D.drag = { x: e.clientX, y: e.clientY, moved: 0 };
  }
});

window.addEventListener('mousemove', e => {
  if (view3D.drag) {
    if (!canControlCamera()) { view3D.drag = null; return; }
    const dx = e.clientX - view3D.drag.x, dy = e.clientY - view3D.drag.y;
    view3D.drag.x = e.clientX;
    view3D.drag.y = e.clientY;
    view3D.drag.moved += Math.hypot(dx, dy);
    if (settings.view === 'shoulder') { // drag right to look right, down to look down from higher up. Under 6 pixels it may still be a right click, the dodge, and turns nothing
      if (view3D.drag.moved >= 6) {
        turnedByHand(); view3D.yaw -= dx * 0.0045; view3D.tilt += dy * 0.003;
        mouse.lastMove = -99; // turning the view is not aiming: with AIM: AUTO he would face the pointer where the drag left it, and the view would go on turning after him
      }
      return;
    }
    turnedByHand();
    view3D.yaw += dx * 0.006;
    view3D.pitch = Math.max(0.35, Math.min(1.25, view3D.pitch - dy * 0.004));
  }
});

window.addEventListener('mouseup', e => {
  if (e.button === 2 && view3D.drag) {
    const wasDodge = view3D.drag.moved < 6;
    view3D.drag = null;
    if (wasDodge && canControlCamera() && typeof dodge === 'function') dodge();
  }
});

window.addEventListener('wheel', e => {
  if (e.target === renderer.domElement || e.target === _gameCanvas) e.preventDefault();
  if (canControlCamera()) {
    if (settings.view === 'shoulder') { view3D.zoom = clamp(view3D.zoom * Math.exp(e.deltaY * 0.0012), 0.6, 1.6); view3D.settle = false; return; }
    view3D.dist *= Math.exp(e.deltaY * 0.0012);
    view3D.dist = Math.max(260, Math.min(900, view3D.dist));
  }
}, { passive: false });

// Touch: two fingers on the game view turn the camera (drag sideways) and zoom it (pinch).
// Only touches that began on the canvas count, so the joystick and the action buttons are never read as part of a gesture,
// and the hunter can keep moving on the joystick while two other fingers turn the view. In the shoulder view one finger turns it too.
const viewTouch = { ids: null, x: 0, d: 0, told: false, one: null, x0: 0, y0: 0, fx: 0, fy: 0, turn: false };
const onGameView = t => t.target === _gameCanvas || t.target === renderer.domElement;
// Shoulder view: a finger that began on the game view turns it once it has gone 8 pixels, so a tap stays a tap
function viewFinger(t, e) {
  const v = viewTouch, x = t.clientX, y = t.clientY;
  if (v.one !== t.identifier) { v.one = t.identifier; v.x0 = x; v.y0 = y; v.turn = false; }
  else if (v.turn || Math.hypot(x - v.x0, y - v.y0) > 8) {
    v.turn = true; turnedByHand();
    view3D.yaw -= (x - v.fx) * 0.006; view3D.tilt += (y - v.fy) * 0.004;
    if (e.cancelable) e.preventDefault();
  }
  v.fx = x; v.fy = y;
}
function viewTouchUpdate(e) {
  let a = null, b = null, n = 0;
  for (let i = 0; i < e.touches.length; i++) {
    const t = e.touches[i];
    if (!onGameView(t)) continue;
    if (n === 0) a = t; else if (n === 1) b = t;
    n++;
  }
  const close = settings.view === 'shoulder';
  if (close && n === 1 && canControlCamera()) viewFinger(a, e); else { viewTouch.one = null; viewTouch.turn = false; }
  if (n !== 2 || !canControlCamera()) { viewTouch.ids = null; return; }
  const x = (a.clientX + b.clientX) / 2, d = Math.max(24, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
  const ids = a.identifier + ':' + b.identifier;
  if (viewTouch.ids === ids) { // the same two fingers as last time: apply what changed
    turnedByHand();
    view3D.yaw += (x - viewTouch.x) * (close ? -0.008 : 0.008); // the shoulder view turns the way one finger turns it
    if (Math.abs(d - viewTouch.d) > 3) { // a few pixels of slack, so a plain sideways drag does not also zoom
      if (close) view3D.zoom = clamp(view3D.zoom * viewTouch.d / d, 0.6, 1.6);
      else view3D.dist = Math.max(260, Math.min(900, view3D.dist * viewTouch.d / d));
      viewTouch.d = d;
    }
    if (e.cancelable) e.preventDefault();
  } else { viewTouch.ids = ids; viewTouch.d = d; }
  viewTouch.x = x;
}
for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) window.addEventListener(type, viewTouchUpdate, { passive: false });

const hintEl = document.querySelector('.hud-hint');
if (hintEl) hintEl.innerHTML += ' &nbsp;·&nbsp; Z / C TURN CAMERA &nbsp;·&nbsp; V RESET &nbsp;·&nbsp; B CAMERA'
  + ((typeof isMobile !== 'undefined' && isMobile) ? ' &nbsp;·&nbsp; TWO FINGERS: TURN, PINCH: ZOOM' : '');


// Floor and walls
let currentGate = null, floorTexture = null, floorMesh = null;
let torchGlowTex3D = null, ventGlowMat3D = null, shaftMat3D = null;
const glowTex3D = () => torchGlowTex3D || (torchGlowTex3D = (() => { // a soft round falloff, made once; additive, so the black edge adds nothing
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.4, '#555555'); gr.addColorStop(1, '#000000'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})());
function contactTex3D() { // where a figure touches the floor: dark under the feet, gone at the rim
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, '#d8d8d8'); gr.addColorStop(0.65, '#4a4a4a'); gr.addColorStop(1, '#000000'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const floorMaterial = Stone3D.patch(new THREE.MeshStandardMaterial({ color: 0x111118, roughness: 0.85 }), 'floor');
const wallMeshes = [], floorGroup = new THREE.Group();
scene.add(floorGroup);
let lastArenaW = 0, lastArenaH = 0, lastLine = '';
let lastStructKey = '', lastStateKey = '', lastLayoutRef = null, waitKey3D = '', waitStart3D = 0;
let vignette3D = 0.15; // the dark at the screen edge in 3D, eased like the 2D view
const layoutMeshes = []; // floor pieces, columns, props and rubble of a layout
const doorMeshes = []; // dim overlay, door bars and exit curtain (rebuilt on lock/wave/clear without touching stone)
let hallRects3D = [];

// A shader program dies with the last material that uses it, and making it again stops the page for a moment. So a material that is done with waits here until the next picture is drawn
// (the new room's materials have taken over its programs by then) and is freed after that, except the last user of a program: that one is kept, without its textures, until another material uses the program again.
const retired3D = new Set();
const retire3D = m => { retired3D.add(m); };
const noRoom3D = new THREE.Scene(); noRoom3D.background = scene.background; // what is drawn outside a dungeon
let retireAll3D = false; // after a change of graphics level every old program is of no more use
let trim3D = false; // a room was built: textures of older gates may be freed
function freeRetired3D() {
  const all = retireAll3D; retireAll3D = false; if (all) { if (shaderRun3D) shaderRun3D.return(); shaderRun3D = null; shadersWarm3D = ''; warm3DJob = null; } // return(): what the half-done warm-up made is retired, and freed below
  if (all || trim3D) { Stone3D.trim(isHigh()); if (!isHigh()) Air3D.freeHalls(); warmed3D.clear(); trim3D = false; }
  if (!retired3D.size) return;
  const used = new Map(), of = m => { const p = renderer.properties.get(m).programs; return p ? [...p.values()] : []; };
  for (const m of retired3D) for (const p of of(m)) used.set(p, (used.get(p) || p.usedTimes));
  for (const m of retired3D) {
    const ps = of(m);
    if (!all && ps.some(p => used.get(p) < 2)) { if (m.map) m.map = null; if (m.normalMap) m.normalMap = m.roughnessMap = null; continue; }
    for (const p of ps) used.set(p, used.get(p) - 1);
    retired3D.delete(m); m.dispose();
  }
}

// Made ahead of time, while the hub is on screen: the stone of the gate he is likely to enter and every shader a room needs, one small piece a frame. Without this the page stood still when a gate opened.
// The gate is the one under the pointer or, until he points at one, the highest he may enter.
const warmed3D = new Set(); let warm3DJob = null, warm3DGate = null, shadersWarm3D = '', shaderRun3D = null, shaderGate3D = ''; // shaderRun3D: the shader warm-up under way, carried on by whichever gate's job comes next, with that gate's stone (shaderGate3D): an older gate's may have been freed
for (const type of ['pointerover', 'pointerdown', 'focusin']) document.addEventListener(type, e => { const el = e.target && e.target.closest && e.target.closest('[data-act="gate"]'), g = el && GATE_DEFS.find(x => x.id === el.dataset.v); if (g) warm3DGate = g; });
function* warmShaders3D() {
  const s = new THREE.Scene(), made = [], look = Light3D.look, high = isHigh(), G = new THREE.PlaneGeometry(1, 1), M = new THREE.Matrix4();
  s.fog = scene.fog; s.background = scene.background;
  scene.traverse(o => { if (o.isLight && o.visible) { const l = o.clone(); if (l.shadow && l.castShadow) { l.shadow.mapSize.set(16, 16); s.add(l.target); } s.add(l); } }); // the same number of lights, or the shaders would be others
  const one = (m, mine = true) => { if (mine) made.push(m); const o = new THREE.Mesh(G, m); o.castShadow = o.receiveShadow = true; return o; };
  const many = (m, mine = true) => { if (mine) made.push(m); const o = new THREE.InstancedMesh(G, m, 1); o.setMatrixAt(0, M); o.castShadow = o.receiveShadow = true; return o; };
  const B = THREE.MeshBasicMaterial, add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
  const list = [() => one(Stone3D.material(shaderGate3D, look, high, 'wall')), () => many(Stone3D.material(shaderGate3D, look, high, 'column')), () => many(Stone3D.material(shaderGate3D, look, high, 'rubble')), () => one(floorMaterial, false),
    () => many(new THREE.MeshLambertMaterial()), () => many(Air3D.flameMat(look.torch)), () => many(Air3D.haloMat(look.torch, 1)), () => one(Air3D.gateMat(look.torch, 1)), () => many(new B({ transparent: true })), () => one(new B({ transparent: true })), () => many(new B()),
    () => many(new B({ ...add, map: glowTex3D(), fog: false })), () => one(new B({ transparent: true, side: THREE.DoubleSide, depthWrite: false })), () => one(new B())];
  if (high) list.push(() => { const t = Air3D.shafts([[0, 0, 1, 1]], look.shaft), o = many(t.material); t.geometry.dispose(); t.dispose(); return o; }); // shafts builds a temporary instanced mesh; free its geometry and buffer once many keeps the material
  for (const o of scene.children) if (o.material && o !== floorMesh) list.push(() => { const c = o.clone(); c.visible = true; if (c.isInstancedMesh) c.count = 1; return c; });
  list.push(() => one(Fig.sample(''), false), () => one(Fig.sample('g'), false), () => many(new THREE.MeshStandardMaterial()));
  try {
    for (const f of list) {
      yield;
      const o = f(); o.frustumCulled = false; s.add(o);
      if (!high) renderer.render(s, camera3D); // the hub's own picture is drawn over it in the same frame
      else if (!Post3D.render(s, camera3D, look, 1, Math.round(lastW * renderer.getPixelRatio()), Math.round(lastH * renderer.getPixelRatio()))) { Gfx.broken = 'glow'; break; }
      s.remove(o); if (o.isInstancedMesh) o.dispose();
    }
  } finally { // also when a change of graphics level ends it early
    for (const m of made) retire3D(m); // they wait there until a room's own materials take over their shaders
    s.traverse(o => { if (o.isLight) o.dispose(); }); G.dispose();
  }
}
function* warmGate3D(g) {
  const id = Stone3D.KINDS[g.id] ? g.id : g.floor, url = 'assets/floors/' + (g.floor || g.id) + '.webp', high = isHigh();
  while (!Stone3D.some(id, high)) yield;
  const t = Stone3D.walls(id, high); for (const k in t) if (t[k]) { yield; renderer.initTexture(t[k]); }
  while (!floorTexCache[url]) yield;
  yield; buildFloor(g); // the floor's own depth, and the gate's light for the shaders below
  for (const k of ['map', 'normalMap', 'roughnessMap']) if (floorMaterial[k]) { yield; renderer.initTexture(floorMaterial[k]); }
  if (shadersWarm3D !== Gfx.level) {
    shaderGate3D = id; if (!shaderRun3D) shaderRun3D = warmShaders3D();
    while (shaderRun3D && !shaderRun3D.next().done) yield;
    shaderRun3D = null; shadersWarm3D = Gfx.level; // only now: a job dropped part-way leaves it to the next one
  }
  Stone3D.trim(high);
}
// One piece of the work for gate g. False when nothing is left to do
function warm3D(g) {
  const key = g.id + Gfx.level;
  if (warmed3D.has(key)) { if (warm3DJob && warm3DJob.key !== key) warm3DJob = null; return false; }
  if (!warm3DJob || warm3DJob.key !== key) warm3DJob = { key, run: warmGate3D(g) };
  if (warm3DJob.run.next().done) { warm3DJob = null; for (const k of [...warmed3D].slice(0, -1)) warmed3D.delete(k); warmed3D.add(key); } // HIGH holds two gates
  return true;
}

function clearDoors3D() {
  while (doorMeshes.length) { const m = doorMeshes.pop(); floorGroup.remove(m); m.geometry.dispose(); retire3D(m.material); if (m.isInstancedMesh) m.dispose(); }
}

function clearFloorAndWalls() {
  trim3D = true;
  if (floorMesh) { floorGroup.remove(floorMesh); floorMesh.geometry.dispose(); floorMesh = null; }
  while (wallMeshes.length) { const wm = wallMeshes.pop(); floorGroup.remove(wm); wm.geometry.dispose(); retire3D(wm.material); }
  while (layoutMeshes.length) { const m = layoutMeshes.pop(); floorGroup.remove(m); m.geometry.dispose(); if (m.material !== floorMaterial) retire3D(m.material); if (m.isInstancedMesh) m.dispose(); }
  clearDoors3D(); hallRects3D = [];
  shaftMat3D = null;
  ventGlowMat3D = null;
  pilMesh3D = null; shafts3D = null; pilSpots.length = 0; pilsOff = 0; wallRise = 0; Light3D.clear(); // new walls are built low, with every pilaster showing
}

// Seen from behind the hunter a 70 high wall reads as a garden fence, so the walls grow with the eased mix k: 70 in the high view, 170 in the shoulder view.
// The open arena's glowing border has no nx and stays as it is
let pilMesh3D = null, wallRise = 0; // the pilasters, and the k the walls were last sized for
const pilSpots = []; // one entry per pilaster: where it stands, and its place in each instanced mesh (itself, and the bracket, flame and glow of its torch)
let pilsOff = 0; // how many are hidden now
function raiseWalls(k) {
  if (k === wallRise) return;
  wallRise = k;
  const h = lerp(70, 170, k);
  for (const wm of wallMeshes) if (wm.userData.nx !== undefined) { wm.scale.y = h / 70; wm.position.y = h / 2; wm.userData.top.position.y = h + 1; }
  if (pilMesh3D) pilMesh3D.scale.y = h / 70; // they stand on y = 0, so they grow upwards
  Stone3D.U.uWallH.value = h;
}

// A pilaster cannot fade (they share one solid material), so it is taken away: its instances shrink to nothing, and come back from the copy made when they were built
function hidePilaster(s, off) {
  s.off = off; pilsOff += off ? 1 : -1;
  for (let i = 0; i < s.meshes.length; i++) {
    const im = s.meshes[i].instanceMatrix, base = s.meshes[i].userData.base, at = s.at[i] * 16;
    for (let j = at; j < at + 16; j++) im.array[j] = off ? 0 : base[j];
    im.needsUpdate = true;
  }
}

// Solid walls are drawn the nearest first, so the stone they hide is never worked out; one that is fading comes after them, over what it shows
function sortWalls3D() {
  const cx = camera3D.position.x, cz = camera3D.position.z;
  for (const wm of wallMeshes) {
    const u = wm.userData; if (u.nx === undefined) continue;
    const dx = Math.max(0, Math.abs(cx - wm.position.x) - u.hw), dz = Math.max(0, Math.abs(cz - wm.position.z) - u.hd);
    wm.renderOrder = u.top.renderOrder = u.off || wm.material.opacity < 0.9 ? 0 : -6 + Math.min(1, Math.hypot(dx, dz) / 6000);
  }
}
// Cutaway so tall walls never hide the hunter. step: how much of the way each wall fades this frame
function fadeWalls3D(step) {
  const cx = camera3D.position.x, cz = camera3D.position.z, tcx = cx - player.x, tcz = cz - player.y;
  // From behind him a wall fades only when it stands between: the camera on its outer side and the hunter on its inner side, or the line of sight through it
  // (a wall runs 30 past a doorway into the corridor mouth, where he can stand behind or inside its end). 6: his shoulders, under the 8 the side step keeps
  // clear, so the wall he walks along stays solid. A pilaster goes with the north wall it stands on.
  if (view3D.mix > 0.5) {
    for (let i = 0; i < wallMeshes.length; i++) {
      const wm = wallMeshes[i], u = wm.userData;
      if (u.nx === undefined) continue;
      const between = u.nx ? (cx - u.face) * u.nx > 0 && (player.x - u.face) * u.nx < 0 : (cz - u.face) * u.nz > 0 && (player.y - u.face) * u.nz < 0;
      const off = between || lineMeetsBox(cx, cz, player.x, player.y, wm.position.x, wm.position.z, u.hw + 6, u.hd + 6);
      wm.material.opacity += ((off ? 0.18 : 0.95) - wm.material.opacity) * step; u.off = off; wm.material.depthWrite = !off;
    }
    for (let i = 0; i < pilSpots.length; i++) {
      const s = pilSpots[i], off = s.wall ? s.wall.userData.off || lineMeetsBox(cx, cz, player.x, player.y, s.x, s.y, s.hw, s.hh) : (cz < s.y && player.y > s.y) || lineMeetsBox(cx, cz, player.x, player.y, s.x, s.y + 4, 15, 10);
      if (off !== s.off) hidePilaster(s, off);
    }
    return;
  }
  const tlen = Math.hypot(tcx, tcz);
  if (tlen > 0.0001) {
    const toCamX = tcx / tlen, toCamZ = tcz / tlen;
    for (let i = 0; i < wallMeshes.length; i++) {
      const wm = wallMeshes[i];
      if (wm.userData && wm.userData.nx !== undefined) {
        const target = (wm.userData.nx * toCamX + wm.userData.nz * toCamZ > 0.35) ? 0.18 : 0.95;
        wm.material.opacity += (target - wm.material.opacity) * step; wm.userData.off = target < 0.5; wm.material.depthWrite = target > 0.5;
      }
    }
    for (let i = 0; i < pilSpots.length; i++) { const s = pilSpots[i], off = !!(s.wall && s.wall.userData.off); if (off !== s.off) hidePilaster(s, off); } // a column goes with the wall it stands on
  }
}

const WALL_T = 30, WALL_H = 70;
const gateId3D = () => { const g = dungeon && dungeon.gate; return !g ? 'c_gate' : Stone3D.KINDS[g.id] ? g.id : g.floor && Stone3D.KINDS[g.floor] ? g.floor : 'c_gate'; };

// The boss's hall: one open floor, stone walls round it with columns and torches, and shafts of light from the broken roof to hunt him by
function rebuildFloorAndWalls(w, h, line) {
  lastArenaW = w; lastArenaH = h; lastLine = line;
  clearFloorAndWalls();
  const hw = w / 2, hh = h / 2, T = WALL_T;
  const segs = [[0, -hh - T / 2, w + 2 * T, T, 0, -1, -hh], [0, hh + T / 2, w + 2 * T, T, 0, 1, hh], [-hw - T / 2, 0, T, h, -1, 0, -hw], [hw + T / 2, 0, T, h, 1, 0, hw]]
    .map(([x, z, bw, bd, nx, nz, face]) => ({ x, z, bw, bd, nx, nz, face, a: -(nx ? hh : hw), b: nx ? hh : hw }));
  const cols = sideColumns(segs, null, true), roof = [], r = Stone3D.rng(17);
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) roof.push([i * w / 5 + (r() - 0.5) * 220, j * h / 3 + (r() - 0.5) * 180, 90 + r() * 70]);
  planLights(cols, roof, null);

  const fg = new THREE.PlaneGeometry(w, h, Math.ceil(w / 50), Math.ceil(h / 50)); fg.rotateX(-Math.PI / 2);
  floorMesh = new THREE.Mesh(Light3D.bakeGeometry(fg, 0, 0, 0), floorMaterial); floorMesh.receiveShadow = true; floorGroup.add(floorMesh);
  if (floorTexture) floorTexture.repeat.set(w / 384, h / 384);

  const wallMat = new THREE.MeshBasicMaterial({ color: line, transparent: true, opacity: 0.3 }), wallH = 3, t = 3; // the line of light at the foot of the walls marks the edge of the floor
  for (const [bw, bh, bd, px, py, pz] of [[w, wallH, t, 0, wallH / 2, -hh], [w, wallH, t, 0, wallH / 2, hh], [t, wallH, h, -hw, wallH / 2, 0], [t, wallH, h, hw, wallH / 2, 0]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wallMat);
    m.position.set(px, py, pz); floorGroup.add(m); wallMeshes.push(m);
  }
  buildStoneWalls(segs);
  buildColumns(cols); buildShafts(roof);
}

// A flat floor piece over the world rectangle (x0,y0)-(x1,y1), textured in world units so neighbouring pieces line up. Cut into squares of about 45, each corner knowing how the torches light it
function floorPiece(x0, y0, x1, y1) {
  const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0, Math.max(1, Math.ceil((x1 - x0) / 45)), Math.max(1, Math.ceil((y1 - y0) / 45))); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (y0 + y1) / 2);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 384, -pos.getZ(i) / 384);
  uv.needsUpdate = true;
  floorParts.push(Light3D.bakeGeometry(g, 0, 0, 0));
}
const floorParts = []; // the pieces of the floor being built, joined into one shape by laidFloor
function laidFloor() {
  const out = new THREE.BufferGeometry(), index = []; let n = 0;
  for (const g of floorParts) { const ix = g.index.array; for (let i = 0; i < ix.length; i++) index.push(ix[i] + n); n += g.attributes.position.count; }
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['aGlow', 2]]) { const a = new Float32Array(n * size); let o = 0; for (const g of floorParts) { a.set(g.attributes[name].array, o); o += g.attributes[name].array.length; } out.setAttribute(name, new THREE.BufferAttribute(a, size)); }
  out.setIndex(index); for (const g of floorParts) g.dispose(); floorParts.length = 0;
  const m = new THREE.Mesh(out, floorMaterial); m.receiveShadow = true; floorGroup.add(m); layoutMeshes.push(m);
}

// Columns for the walls the layout leaves bare (it dresses only the ones that face south): one every 230 to 300 along a wall, every second one with a torch.
// Drawing only: they stand flat against the wall and nothing in the game knows of them. segs: { x, z, bw, bd, nx, nz, face, a, b (its ends on the floor side) }
function sideColumns(segs, L, all) {
  const out = [], r = Stone3D.rng(L ? L.seed * 13 + 7 : 5); let k = 0;
  for (const s of segs) {
    if (s.nz === -1 && !all) continue;
    for (let u = s.a + 70 + r() * 60; u < s.b - 60; u += 230 + r() * 70) {
      const horiz = s.nz !== 0, x = horiz ? u : s.face, z = horiz ? s.face : u;
      if (L && L.doors.some(d => Math.hypot((d.x0 + d.x1) / 2 - x, (d.y0 + d.y1) / 2 - z) < 90)) continue;
      out.push({ x, z, ix: -s.nx, iz: -s.nz, torch: k++ % 2 === 0, seg: s });
    }
  }
  return out;
}

// Everything that gives light here, for the real lights and for the light painted into the stone. It must run before any stone is built
function planLights(cols, roof, dc) {
  const A = LOOK3D.all, k = Light3D.look;
  for (const c of cols) if (c.torch) Light3D.add({ x: c.x + c.ix * 24, y: A.torchHigh + 6, z: c.z + c.iz * 24, power: k.torchPower, reach: A.torchReach * (k.reach || 1), colour: k.torch, torch: true, nx: c.ix, nz: c.iz, fx: c.x, fz: c.z });
  for (const [x, z, rad] of roof) Light3D.add({ x, y: 170, z, power: A.roofPower, reach: rad * 3.4, colour: k.shaft, roof: true });
  if (dc) for (const rd of dc.rooms) for (const p of rd.props) {
    const c = { shroom: ['#5dff9a', 0.9, 150], vent: ['#ff5a1e', 1.5, 190], gold: ['#ffc24a', 0.7, 130] }[p.t];
    if (c) Light3D.add({ x: p.x, y: 22, z: p.y, power: c[1], reach: c[2] * p.s, colour: c[0] });
  }
}

// A wall: its blocks with a plinth on the floor and a coping that overhangs. Seen from the floor its top fades into the dark (stone3d.js); seen from above the coping closes it
function buildStoneWalls(segs) {
  const id = gateId3D(), look = Light3D.look, WH = WALL_H;
  for (const s of segs) {
    const { x, z, bw, bd, nx, nz } = s, along = nx ? bd : bw, n = Math.max(1, Math.ceil(along / 55)), sx = nx ? 1 : n, sz = nx ? n : 1, way = nx ? 2 : 1;
    const g = Stone3D.blocks([...(along > 80 ? [-1, 1].map(e => [nx ? 0 : e * (along / 2 - 15), -WH / 2, nx ? e * (along / 2 - 15) : 0, nx ? bw + 5 : 32, WH, nx ? 32 : bd + 5, 0, 0, [1, 3, 1], 3]) : []),
      [0, -WH / 2, 0, bw + 12, 7, bd + 12, 0, 0, true, way], [0, -WH / 2 + 7, 0, bw + 12, 3, bd + 12, 4, 4, true, way], [0, -WH / 2, 0, bw, WH, bd, 0, 0, true]], sx, 3, sz); // each end is a pier of dressed blocks: at a doorway the wall's own picture was cut to a strip there, and in gate E that strip was one black joint
    { const n = g.attributes.normal, l = g.attributes.aLedge; for (let i = 0; i < l.count; i++) if (!l.getX(i) && Math.abs(nx ? n.getZ(i) : n.getX(i)) > 0.9) l.setX(i, 3); }
    g.parameters = { width: bw, height: WH, depth: bd }; Light3D.bakeGeometry(g, x, WH / 2 + 8, z);
    const mat = Stone3D.material(id, look, isHigh(), 'wall'), wm = new THREE.Mesh(g, mat);
    wm.position.set(x, WH / 2, z); wm.receiveShadow = true;
    Object.assign(wm.userData, { nx, nz, face: s.face, hw: bw / 2, hd: bd / 2, off: false }); // face: where its inner side stands
    floorGroup.add(wm); wallMeshes.push(wm);
    const cap = new THREE.Mesh(Light3D.bakeGeometry(Stone3D.blocks([[0, -9, 0, bw + 5, 3, bd + 5, -3, -3, true, way], [0, -6, 0, bw + 11, 7, bd + 11, 1.5, 1.5, true, way]], sx, 1, sz), x, WH, z), mat); // it fades with its wall
    cap.position.set(x, WH + 1, z); cap.receiveShadow = true; wm.userData.top = cap; floorGroup.add(cap); layoutMeshes.push(cap); s.mesh = wm;
  }
}

// The columns against the walls, each a base, a shaft and a head, and the torches on them: one mesh each for all columns, brackets, flames and halos
const colGeo3D = Stone3D.blocks([[0, 0, 0, 1, 0.09, 1], [0, 0.09, 0, 1, 0.035, 1, 0.11, 0.11], [0, 0.125, 0, 0.78, 0.755, 0.78], [0, 0.88, 0, 0.78, 0.05, 0.78, -0.12, -0.12], [0, 0.93, 0, 1.02, 0.07, 1.02]]).translate(0, -0.5, 0);
// A torch is a plain round bowl against the column with the flame standing in it: no arms, no stem, nothing that could draw a cross with the flame
const torchBowl3D = new THREE.CylinderGeometry(6.6, 3.4, 7.5, 14).translate(0, 0.5, -1.5);
function buildColumns(cols) {
  if (!cols.length) return;
  const A = LOOK3D.all, look = Light3D.look, H = WALL_H - 4, geo = colGeo3D.clone(), glow = new Float32Array(cols.length * 2), M = new THREE.Matrix4();
  const pm = new THREE.InstancedMesh(geo, Stone3D.material(gateId3D(), look, isHigh(), 'column'), cols.length);
  cols.forEach((c, i) => {
    const w = c.ix ? 11 : 20, d = c.ix ? 20 : 11, x = c.x + c.ix * 5, z = c.z + c.iz * 5;
    M.makeScale(w, H, d).setPosition(x, H / 2, z); pm.setMatrixAt(i, M);
    const b = Light3D.bake(x, 48, z, c.ix, 0, c.iz); glow[i * 2] = b[0]; glow[i * 2 + 1] = b[1];
  });
  geo.setAttribute('aGlow', new THREE.InstancedBufferAttribute(glow, 2));
  pm.frustumCulled = false; pm.receiveShadow = true; /* no shadow of its own: the walls cast none, so a column's lay on the floor as a black bar */ pm.userData.base = pm.instanceMatrix.array.slice(); pilMesh3D = pm; floorGroup.add(pm); layoutMeshes.push(pm);
  for (let i = 0; i < cols.length; i++) { const c = cols[i]; pilSpots.push(c.seg ? { x: c.x + c.ix * 4, y: c.z + c.iz * 4, hw: c.ix ? 10 : 15, hh: c.ix ? 15 : 10, wall: c.seg.mesh, off: false, meshes: [pm], at: [i] } : { x: c.x, y: c.z, off: false, meshes: [pm], at: [i] }); }

  const lit = cols.filter(c => c.torch); if (!lit.length) return;
  const bkt = new THREE.InstancedMesh(torchBowl3D.clone(), new THREE.MeshLambertMaterial({ color: 0x4a443e, emissive: look.torch, emissiveIntensity: 0.05 }), lit.length), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
  const at = c => [c.x + c.ix * 16, c.z + c.iz * 16];
  lit.forEach((c, i) => { const [x, z] = at(c); bkt.setMatrixAt(i, M.compose(P.set(x, A.torchHigh - 6, z), Q.setFromAxisAngle(UP, Math.atan2(c.ix, c.iz)), S1)); });
  bkt.frustumCulled = false;
  const flame = Air3D.cards(lit.map(c => { const [x, z] = at(c); return [x, A.torchHigh + 9, z, 19, 27]; }), Air3D.flameMat(look.torch));
  const halo = Air3D.cards(lit.map(c => { const [x, z] = at(c); return [x, A.torchHigh + 5, z, 170, 170]; }), Air3D.haloMat(look.torch, A.halo)); halo.renderOrder = 4;
  const lamps = [bkt, flame, halo];
  for (const m of lamps) { m.userData.base = m.instanceMatrix.array.slice(); floorGroup.add(m); layoutMeshes.push(m); }
  for (let i = 0, j = 0; i < cols.length; i++) if (cols[i].torch) { pilSpots[i].meshes.push(...lamps); pilSpots[i].at.push(...lamps.map(() => j)); j++; } // the torches were built in the columns' order
}
let shafts3D = null; // the shafts of light, and the chamber each one stands in (none in the boss's hall)
function buildShafts(roof, rooms) {
  if (!roof.length || !isHigh()) return; // LOW keeps their light on the floor and leaves out the shafts: they cover half the screen, and on a phone every pixel costs
  const m = Air3D.shafts(roof.map(([x, z, r]) => [x, z, r, 520]), Light3D.look.shaft); shaftMat3D = m.material; floorGroup.add(m); layoutMeshes.push(m); shafts3D = { m, rooms };
  if (rooms) stepShafts3D(9); // lit at once in a room that is built anew
}

// Only the chamber the hunter is in shows its shaft: one next door would be cut off by the wall between
function stepShafts3D(dt) {
  if (!shafts3D || !shafts3D.rooms || !player) return;
  const a = shafts3D.m.geometry.attributes.aOn;
  for (let i = 0; i < shafts3D.rooms.length; i++) { const r = shafts3D.rooms[i], on = player.x > r.x0 && player.x < r.x1 && player.y > r.y0 && player.y < r.y1 ? 1 : 0, v = a.array[i] + clamp(on - a.array[i], -1.6 * dt, 1.6 * dt); if (v !== a.array[i]) { a.array[i] = v; a.needsUpdate = true; } }
}

// Gate props (kinds are chosen in buildLayoutDecor): unit-size geometry made once, sized per instance. Every solid shape stands on y = 0.
const propGeo3D = (() => {
  const up = g => g.translate(0, 0.5, 0), stump = up(new THREE.CylinderGeometry(1, 1, 1, 10)), q = stump.attributes.position;
  for (let i = 0; i < q.count; i++) if (q.getY(i) > 0.5) q.setY(i, q.getY(i) + q.getX(i) * 0.32); // the top slants, like a column that snapped
  stump.computeVertexNormals();
  return { box: up(new THREE.BoxGeometry(1, 1, 1)), cyl: up(new THREE.CylinderGeometry(1, 1, 1, 10)), stump,
    cap: new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), blob: new THREE.SphereGeometry(1, 8, 6), flat: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    ring: new THREE.RingGeometry(0.68, 1, 18).rotateX(-Math.PI / 2), hole: new THREE.CircleGeometry(0.68, 18).rotateX(-Math.PI / 2) };
})();

// Builds the props of one layout: a few instanced meshes per kind, pushed into layoutMeshes so clearFloorAndWalls frees them
function buildGateProps3D(dc, ember) {
  const G = propGeo3D, TAU2 = Math.PI * 2, dummy = new THREE.Object3D(), L = {}; // L: flat [x, y, z, sx, sy, sz, turn] lists, one per mesh
  const put = (k, x, y, z, sx, sy, sz, ry) => (L[k] || (L[k] = [])).push(x, y, z, sx, sy, sz, ry);
  const flush = (k, geo, mat) => { // mat: a function that makes the material, so a kind that is not here costs nothing
    const a = L[k];
    if (!a) return;
    const m = new THREE.InstancedMesh(geo, mat(), a.length / 7);
    for (let i = 0, j = 0; i < a.length; i += 7, j++) { dummy.position.set(a[i], a[i + 1], a[i + 2]); dummy.scale.set(a[i + 3], a[i + 4], a[i + 5]); dummy.rotation.set(0, a[i + 6], 0); dummy.updateMatrix(); m.setMatrixAt(j, dummy.matrix); }
    m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; // three r149 culls an instanced mesh by its unit geometry at the origin, so it would vanish with the origin off screen
    if (m.material.isMeshLambertMaterial || m.material.isMeshStandardMaterial) m.castShadow = m.receiveShadow = true;
    floorGroup.add(m); layoutMeshes.push(m);
  };
  const lit = (op) => new THREE.MeshBasicMaterial({ color: ember, map: glowTex3D(), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const lam = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 });
  const glowing = (c, e, k) => { const m = lam(c, e); m.emissiveIntensity = k; return m; };
  const web = [];
  for (const rd of dc.rooms) for (const p of rd.props) {
    const x = p.x, z = p.y, s = p.s, ph = p.ph;
    if (p.t === 'shroom') { // a huddle of three small pale-green mushrooms with softly lit caps and a green glow on the floor
      for (let i = 0; i < 3; i++) {
        const a = ph + i * 2.1, k = 1 - i * 0.22, px = x + Math.cos(a) * (6 + 3 * i) * s, pz = z + Math.sin(a) * (6 + 3 * i) * s * 0.8, h = 8 * k * s;
        put('stem', px, 0, pz, 1.4 * k * s, h, 1.4 * k * s, 0); put('cap', px, h, pz, 6.5 * k * s, 4 * k * s, 6.5 * k * s, 0);
      }
      put('glow', x, 0.6, z, 36 * s, 1, 36 * s, 0);
    } else if (p.t === 'crate') { // one wooden crate, two stacked, or a banded barrel
      const v = (ph / TAU2 * 3) | 0;
      if (v === 0) put('box', x, 0, z, 24 * s, 16 * s, 22 * s, ph);
      else if (v === 1) { put('box', x, 0, z, 26 * s, 16 * s, 24 * s, ph); put('box', x + 1.5 * s, 16 * s, z, 21 * s, 14 * s, 20 * s, ph + 0.35); }
      else { put('barrel', x, 0, z, 8 * s, 18 * s, 8 * s, 0); put('band', x, 4 * s, z, 8.5 * s, 1.6 * s, 8.5 * s, 0); put('band', x, 12 * s, z, 8.5 * s, 1.6 * s, 8.5 * s, 0); }
    } else if (p.t === 'web') { // a cobweb across a room corner: five spokes and three rings of thread, hung 30 to 40 up and drooping a little
      const sx = p.q === 0 || p.q === 3 ? 1 : -1, sy = p.q < 2 ? 1 : -1, hy = 30 + 10 * (s - 0.8) / 0.5, len = 34 * s;
      const at = (k, f) => { const a = k * Math.PI / 8, l = len * f * (0.86 + 0.14 * Math.sin(ph * 3 + k * 2)); return [x + sx * Math.cos(a) * l, hy - 5 * f, z + sy * Math.sin(a) * l]; };
      for (let k = 0; k < 5; k++) web.push(x, hy, z, ...at(k, 1));
      for (let j = 1; j <= 3; j++) for (let k = 0; k < 4; k++) web.push(...at(k, 0.12 + 0.26 * j), ...at(k + 1, 0.12 + 0.26 * j));
    } else if (p.t === 'vent') { // a round floor vent: a dark rim over a black hole with an orange-red glow that breathes
      put('rim', x, 0.5, z, 16 * s, 1, 16 * s, 0); put('hole', x, 0.45, z, 16 * s, 1, 16 * s, 0); put('vglow', x, 1.2, z, 50 * s, 1, 50 * s, 0);
      for (let k = -1; k <= 1; k++) put('slit', x, 0.6, z + k * 4.5 * s, (k ? 14 : 20) * s, 0.8, 1.6 * s, 0); // parallel slits in the grate, no crossing bars
    } else if (p.t === 'gold') { // a low heap of gold coins: three flattened lumps of gold and a warm glow
      put('gold', x, 3 * s, z, 14 * s, 5 * s, 12 * s, ph); put('gold', x - 3 * s, 6 * s, z + 2 * s, 9 * s, 4 * s, 8 * s, ph + 1); put('gold', x + 4 * s, 7.5 * s, z - 2 * s, 6 * s, 3 * s, 6 * s, ph + 2);
      put('gglow', x, 0.6, z, 40 * s, 1, 40 * s, 0);
    } else if (p.t === 'column') { // the stump of a broken stone column: a drum with a slanted top and two fallen chips
      put('stump', x, 0, z, 11 * s, (17 + 8 * ((ph * 7) % 1)) * s, 11 * s, ph); put('chip', x + 15 * s, 0, z + 2 * s, 6 * s, 3 * s, 5 * s, ph); put('chip', x - 13 * s, 0, z + 3 * s, 5 * s, 2.5 * s, 4 * s, ph + 1);
    }
  }
  flush('stem', G.cyl, () => lam(0xc4d6b4)); flush('cap', G.cap, () => glowing(0x8fdca0, 0x66ffa0, 1.5)); flush('glow', G.flat, () => lit(0.2));
  flush('box', G.box, () => lam(0x6a4b2c)); flush('barrel', G.cyl, () => lam(0x5a3d22)); flush('band', G.cyl, () => lam(0x25201c));
  flush('rim', G.ring, () => new THREE.MeshBasicMaterial({ color: 0x2d1a16 })); flush('hole', G.hole, () => new THREE.MeshBasicMaterial({ color: 0x050303 }));
  flush('slit', G.box, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(ember).multiplyScalar(4) })); flush('vglow', G.flat, () => ventGlowMat3D = lit(0.5)); // the one material the vents share: its opacity breathes each frame
  flush('gold', G.blob, () => new THREE.MeshStandardMaterial({ color: 0xc58f1c, metalness: 0.35, roughness: 0.32, emissive: 0x6a4400 })); flush('gglow', G.flat, () => lit(0.1));
  flush('stump', G.stump, () => lam(0x6a7384)); flush('chip', G.box, () => lam(0x434956));
  if (web.length) {
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(web, 3));
    const wm = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0xe6ecf6, transparent: true, opacity: 0.5, depthWrite: false }));
    floorGroup.add(wm); layoutMeshes.push(wm);
  }
}

// State-dependent layout meshes: the dim overlay over unreached rooms, door bars and the exit curtain
function buildDoors3D() {
  const L = layout;
  const dummy = new THREE.Object3D(), dim = hallRects3D.map(h => ({ x0: h[0], y0: h[1], x1: h[2], y1: h[3] })).concat(...L.rooms.filter(r => r.i > L.cleared && r.i !== L.lock).map(r => r.parts));
  if (dim.length) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, dim.length); mesh.frustumCulled = false;
    dim.forEach((r, i) => { dummy.position.set((r.x0 + r.x1) / 2, 0.2, (r.y0 + r.y1) / 2); dummy.scale.set(r.x1 - r.x0, 1, r.y1 - r.y0); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
    floorGroup.add(mesh); doorMeshes.push(mesh);
  }

  const danger = (typeof COLORS !== 'undefined' && COLORS.danger) ? COLORS.danger : '#ff3344';
  const primary = (typeof COLORS !== 'undefined' && COLORS.primary) ? COLORS.primary : '#00d4ff';
  const next = L.lock < 0 ? L.doors[2 * (dungeon.wave - 1)] : null; // the door the hunter should go through next
  for (const d of L.doors) {
    const shut = d.room === L.lock;
    if (!shut && d !== next) continue;
    const horiz = d.y0 === d.y1, len = horiz ? Math.abs(d.x1 - d.x0) : Math.abs(d.y1 - d.y0), hgt = shut ? 78 : 34;
    const g = new THREE.PlaneGeometry(len, 1), m = new THREE.Mesh(g, Air3D.gateMat(shut ? danger : primary, shut ? 0.72 : 0.7)); if (!horiz) m.rotation.y = Math.PI / 2; m.scale.y = hgt; m.renderOrder = 3;
    m.position.set((d.x0 + d.x1) / 2, hgt / 2 + 0.5, (d.y0 + d.y1) / 2); floorGroup.add(m); doorMeshes.push(m);
  }

  const open = dungeon.wave >= dungeon.maxWaves;
  const ember = (dungeon.gate && dungeon.gate.theme && dungeon.gate.theme.ember) ? dungeon.gate.theme.ember : '#ffcc66';
  const sd = L.doors[L.doors.length - 1], eastward = sd.x0 === sd.x1; // the stub's door is a north-south segment when the stub runs east
  const em = new THREE.Mesh(new THREE.PlaneGeometry(84, 1), Air3D.gateMat(ember, open ? 1.3 : 0.8, open ? 1 : 0.3)); if (eastward) em.rotation.y = Math.PI / 2; // the way to the boss: a tall curtain of light, faint until it opens
  em.scale.y = 150; em.renderOrder = 3;
  em.position.set(L.exit.x, 75, L.exit.y); floorGroup.add(em); doorMeshes.push(em);
}

// Rooms and corridors: a floor piece per rectangle, a wall box per outline segment, a bar across each shut door, a slab of light at the exit
function rebuildLayout3D(line) {
  clearFloorAndWalls();
  const L = layout, WT = WALL_T;
  if (floorTexture) floorTexture.repeat.set(1, 1);
  const dc = L.decor || (L.decor = buildLayoutDecor(L));

  const reflex = [].concat(...L.rooms.map(r => r.cuts.map(c => [c.x0 === r.x0 ? c.x1 : c.x0, c.y0 === r.y0 ? c.y1 : c.y0]))); // the inner corner of each cut corner
  const atReflex = (x, y) => reflex.some(p => p[0] === x && p[1] === y);
  const onFloor = (x, y) => L.rects.some(r => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1); // the whole floor. inMap knows only the locked chamber while one is locked, so the other walls jumped 30 sideways each time
  const segs = L.walls.map(s => {
    const horiz = s.y0 === s.y1, len = horiz ? Math.abs(s.x1 - s.x0) : Math.abs(s.y1 - s.y0);
    const e0 = atReflex(s.x0, s.y0) ? 0 : WT, e1 = atReflex(s.x1, s.y1) ? 0 : WT; // how far the wall box runs past each end; at an inner corner it stops, so no stub pokes into the floor
    const nz = horiz ? (!onFloor((s.x0 + s.x1) / 2, s.y0 - 6) ? -1 : 1) : 0, nx = horiz ? 0 : (!onFloor(s.x0 - 6, (s.y0 + s.y1) / 2) ? -1 : 1);
    return { nx, nz, x: (s.x0 + s.x1) / 2 + nx * (WT / 2) + (horiz ? (e1 - e0) / 2 : 0), z: (s.y0 + s.y1) / 2 + nz * (WT / 2) + (horiz ? 0 : (e1 - e0) / 2),
      bw: horiz ? len + e0 + e1 : WT, bd: horiz ? WT : len + e0 + e1, face: horiz ? s.y0 : s.x0, a: horiz ? Math.min(s.x0, s.x1) : Math.min(s.y0, s.y1), b: horiz ? Math.max(s.x0, s.x1) : Math.max(s.y0, s.y1) };
  });
  const cols = dc.pil.map(p => ({ x: p.x, z: p.y, ix: 0, iz: 1, torch: p.torch })).concat(sideColumns(segs, L, false));
  const roof = L.rooms.map(r => { const c = r.cover[0], q = Stone3D.rng(L.seed * 5 + r.i); return [(c.x0 + c.x1) / 2 + (q() - 0.5) * 160, (c.y0 + c.y1) / 2 + (q() - 0.5) * 140, 80 + q() * 45]; }); // one shaft of light a chamber, off the middle
  planLights(cols, roof, dc);

  for (const r of L.rooms) for (const p of r.parts) floorPiece(p.x0, p.y0, p.x1, p.y1); // a chamber with a cut corner is two or three pieces; the cut is left bare
  const hallRects = [];
  for (const h of L.halls) { // only the part of a hall that lies outside the rooms (a cut stays 60 clear of every hall, so the hall's overlap with a room's bounding box is all floor), so two floors never share the same spot
    let x0 = h.x0, y0 = h.y0, x1 = h.x1, y1 = h.y1;
    for (const r of L.rooms) {
      if (r.x1 <= x0 || r.x0 >= x1 || r.y1 <= y0 || r.y0 >= y1) continue;
      if (r.x0 <= h.x0 && r.x1 >= h.x1) { if (r.y0 <= y0) y0 = Math.max(y0, r.y1); else y1 = Math.min(y1, r.y0); } // the hall runs north-south
      else { if (r.x0 <= x0) x0 = Math.max(x0, r.x1); else x1 = Math.min(x1, r.x0); }                               // the hall runs east-west
    }
    if (x1 > x0 && y1 > y0) { floorPiece(x0, y0, x1, y1); hallRects.push([x0, y0, x1, y1]); }
  }

  laidFloor();
  hallRects3D = hallRects;
  buildDoors3D();
  buildStoneWalls(segs);

  const ember = (dungeon.gate && dungeon.gate.theme && dungeon.gate.theme.ember) ? dungeon.gate.theme.ember : '#ffcc66';

  buildColumns(cols); buildShafts(roof, L.rooms);

  // Rubble
  let totalStones = 0;
  for (const rd of dc.rooms) {
    if (rd.rubble) totalStones += (rd.rubble.length / 8) | 0;
  }
  if (totalStones > 0) {
    const rubGeo = new THREE.BoxGeometry(1, 1, 1);
    const rubMat = Stone3D.material(gateId3D(), Light3D.look, isHigh(), 'rubble');
    const rubMesh = new THREE.InstancedMesh(rubGeo, rubMat, totalStones); rubMesh.frustumCulled = false;
    const dummy = new THREE.Object3D();
    let idx = 0; const rubGlow = new Float32Array(totalStones * 2);
    for (const rd of dc.rooms) {
      const rb = rd.rubble;
      if (!rb) continue;
      for (let i = 0; i < rb.length; i += 8) {
        const x0 = rb[i], y0 = rb[i + 1], x1 = rb[i + 2], y1 = rb[i + 3];
        const x2 = rb[i + 4], y2 = rb[i + 5], x3 = rb[i + 6], y3 = rb[i + 7];
        const cx = (x0 + x1 + x2 + x3) / 4;
        const cz = (y0 + y1 + y2 + y3) / 4;
        const spreadX = Math.max(x0, x1, x2, x3) - Math.min(x0, x1, x2, x3);
        const spreadZ = Math.max(y0, y1, y2, y3) - Math.min(y0, y1, y2, y3);
        const w = Math.max(spreadX, spreadZ);
        const h = 3 + w * 0.35;
        const ang = Math.atan2(y1 - y0, x1 - x0);
        dummy.position.set(cx, h / 2, cz);
        dummy.scale.set(w, h, w);
        dummy.rotation.set(0, ang, 0);
        dummy.updateMatrix();
        const gl = Light3D.bake(cx, h, cz, 0, 1, 0); rubGlow[idx * 2] = gl[0]; rubGlow[idx * 2 + 1] = gl[1];
        rubMesh.setMatrixAt(idx++, dummy.matrix);
      }
    }
    rubMesh.instanceMatrix.needsUpdate = true; rubMesh.castShadow = rubMesh.receiveShadow = true;
    rubGeo.setAttribute('aGlow', new THREE.InstancedBufferAttribute(rubGlow, 2));
    floorGroup.add(rubMesh);
    layoutMeshes.push(rubMesh);
  }

  buildGateProps3D(dc, ember);

  // The layout's inlays, corridor lines and cracks (rd.inlay, dc.runners, rd.cracks) are drawn on the 2D page only: laid over stone with a grain and a light of its own they read as faults in the picture, and where they met, as signs
}

const gateKey3D = k => Object.keys(LOOK3D).find(id => LOOK3D[id] === k);
// The gate's own light: every number comes from LOOK3D
function setLook3D(g) {
  const k = lookOf(g), A = LOOK3D.all, high = isHigh(), U = Stone3D.U;
  Light3D.look = k;
  scene.fog.color.set(k.fog); scene.background.set(k.fog);
  dirLight.color.set(k.key); dirLight.intensity = k.keyPower * (high ? 1 : A.lowKey); ambientLight.color.set(k.ambient); ambientLight.intensity = k.ambientPower;
  Stone3D.plain(gateKey3D(k)); U.uHot.value = k.hot; U.uSky.value.set(k.sky[0]); U.uLift.value.set(k.ambient).multiplyScalar(k.wallLift || 0); U.uGilt.value.set(k.gilt || 0); U.uGlint.value = k.glint || 0; U.uFoot.value = k.foot || 0.3; Fig.rim.uRim.value.set(k.rim).multiplyScalar(A.rim);
  Fig.mirror(high ? Air3D.hall(k, gateKey3D(k)) : null, A.mirror);
  renderer.toneMappingExposure = k.exposure;
  const s = Air3D.sky.material.uniforms; s.uLow.value.set(k.sky[0]); s.uTop.value.set(k.sky[1]); s.uFog.value.set(k.fog);
  const d = Air3D.dust.material.uniforms; d.uC.value.set(k.torch); d.uA.value.set(k.shaft);
}

// HIGH or LOW. The only place where the number of lights, the shadows or the film curve change, so shaders are made again here and never during play
function setGraphics3D(level) {
  if (level === 'high' && !Post3D.able()) { Gfx.broken = 'missing'; level = 'low'; }
  if (level === Gfx.level) return;
  Gfx.level = level; Gfx.sum = Gfx.n = 0; Gfx.wait = 1000;
  const high = isHigh();
  Light3D.level(high); renderer.shadowMap.enabled = high;
  renderer.toneMapping = high ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; // on HIGH the last pass (post3d.js) does it, after the glow
  Air3D.dust.visible = high; groundShadows3D.material.opacity = high ? LOOK3D.all.blob.high : LOOK3D.all.blob.low;
  if (!high) Post3D.free();
  scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); }); // the film curve is part of every shader
  if (currentGate) buildFloor(currentGate);
  retireAll3D = true; lastStructKey = ''; lastStateKey = ''; // the walls are built again with or without their depth maps
}

const floorTexCache = {};
function warmFloor(url) {
  if (floorTexCache[url]) return;
  new THREE.TextureLoader().load(url, (tex) => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.encoding = THREE.sRGBEncoding; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    floorTexCache[url] = tex;
  });
}
if (typeof GATE_DEFS !== 'undefined') {
  GATE_DEFS.forEach(g => warmFloor('assets/floors/' + (g.floor || g.id) + '.webp'));
}

// The floor's look: how light it is, and on HIGH its depth and its wet patches, worked out from the picture itself
function dressFloor3D(url) {
  const k = Light3D.look, tex = floorTexCache[url], d = isHigh() && tex && tex.image ? Stone3D.floor(url, tex.image) : null;
  floorMaterial.color.set(k.floor || '#ffffff').multiplyScalar(k.floorGain * (isHigh() ? 1 : LOOK3D.all.lowFloor)); floorMaterial.roughness = d ? k.rough[1] : 0.85;
  floorMaterial.normalMap = d ? d.normalMap : null; floorMaterial.roughnessMap = d ? d.roughnessMap : null; floorMaterial.normalScale.set(k.relief[1], k.relief[1]);
  floorMaterial.dithering = !isHigh(); floorMaterial.needsUpdate = true;
}

function buildFloor(g) {
  currentGate = g; setLook3D(g);
  floorMaterial.map = floorMaterial.normalMap = floorMaterial.roughnessMap = null; floorMaterial.color.set(0x111118); floorMaterial.needsUpdate = true;
  const url = 'assets/floors/' + (g.floor || g.id) + '.webp';
  if (floorTexCache[url]) {
    const tex = floorTexCache[url];
    floorTexture = tex;
    const w = typeof arenaW !== 'undefined' ? arenaW : 1400;
    const h = typeof arenaH !== 'undefined' ? arenaH : 1000;
    if (typeof layout !== 'undefined' && layout) tex.repeat.set(1, 1); else tex.repeat.set(w / 384, h / 384);
    tex.needsUpdate = true;
    floorMaterial.map = tex; dressFloor3D(url);
    return;
  }
  new THREE.TextureLoader().load(url, (tex) => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.encoding = THREE.sRGBEncoding; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    floorTexCache[url] = tex;
    floorTexture = tex;
    const w = typeof arenaW !== 'undefined' ? arenaW : 1400;
    const h = typeof arenaH !== 'undefined' ? arenaH : 1000;
    if (typeof layout !== 'undefined' && layout) tex.repeat.set(1, 1); else tex.repeat.set(w / 384, h / 384);
    floorMaterial.map = tex; dressFloor3D(url);
  }, undefined, () => {
    floorTexture = null; floorMaterial.map = floorMaterial.normalMap = floorMaterial.roughnessMap = null; floorMaterial.color.set(0x111118); floorMaterial.needsUpdate = true;
  });
}

// ================================================================
//  FIGURES — the hunter, the six enemy kinds, the six bosses and the shadow soldiers, all built from primitives
// ================================================================
// A figure type is built once as a template: named bones (Groups) carrying unit primitives, each placed, scaled and tagged with
// a material role. The parts on a bone are then merged into one geometry per role, and every instance is a clone that shares
// those geometries. Materials come from palettes (role -> material) cached by colour, so a hit flash, an enraged boss or a
// shadow soldier is a palette swap and never an allocation.
// Unit space: 1 = the 2D radius (e.size); feet on y = 0; a figure faces +z and its left hand is on +x.
// Everything sits inside one function so its short helper names (B, P, S...) stay out of the scope the game scripts share.
// Art rule: plain bodies, armour, blades and flame only. No star shapes, no runes or glyph-like marks, no crosses, no halos,
// nothing occult or religious. Keep it that way when adding to a figure.
const hunterGroup = new THREE.Group(); scene.add(hunterGroup);
// 8. The pool of light on the floor under the hunter: cyan, violet while Awakened (one plane, tinted per frame)
const hunterGlow3D = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ map: glowTex3D(), color: 0x00d4ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
scene.add(hunterGlow3D);

const Fig = (function () {
  const geo = {}, mats = {}, pals = {}, templates = {};
  const PI = Math.PI, UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), WHITE = new THREE.Color(0xffffff), BLACK = new THREE.Color(0x000000);
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const ease = (dt, rate) => dt > 0 ? Math.min(1, dt * rate) : 1; // how far a smoothed value moves this frame

  // ---- Unit primitives (diameter 1, height 1), made on first use ----
  const G = (k, make) => geo[k] || (geo[k] = make());
  const box = () => G('box', () => new THREE.BoxGeometry(1, 1, 1));
  const sph = () => G('sph', () => new THREE.SphereGeometry(0.5, 12, 8));
  const dome = () => G('dome', () => new THREE.SphereGeometry(0.5, 12, 4, 0, PI * 2, 0, PI / 2));
  const cyl = (top = 1, seg = 10) => G('cyl' + top + ':' + seg, () => new THREE.CylinderGeometry(0.5 * top, 0.5, 1, seg)); // top: the upper radius as a share of the lower
  const cone = (seg = 8) => G('cone' + seg, () => new THREE.ConeGeometry(0.5, 1, seg));
  const slab = top => G('slab' + top, () => new THREE.CylinderGeometry(0.7071 * top, 0.7071, 1, 4).rotateY(PI / 4)); // square in section, side 1 at the base
  const torus = (tube = 0.04, arc = PI * 2) => G('tor' + tube + ':' + arc, () => new THREE.TorusGeometry(0.5, tube, 5, 18, arc));
  // A dragon's wing as a flat fan: four ribs, the skin scalloped between them. s = 1 for the left wing, -1 for the right
  const WING_RIBS = [[-0.45, 1.5], [0.17, 1.6], [0.79, 1.4], [1.41, 1.05]]; // [angle back from straight out, length]
  const wingSkin = s => G('wing' + s, () => {
    const edge = [], v = [];
    WING_RIBS.forEach(([a, len], i) => {
      if (i) { const p = WING_RIBS[i - 1], am = (p[0] + a) / 2, lm = (p[1] + len) / 2 * 0.76; edge.push([Math.cos(am) * lm * s, -Math.sin(am) * lm]); }
      edge.push([Math.cos(a) * len * s, -Math.sin(a) * len]);
    });
    for (let i = 0; i + 1 < edge.length; i++) v.push(0, 0, 0, edge[i][0], 0, edge[i][1], edge[i + 1][0], 0, edge[i + 1][1]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); g.computeVertexNormals();
    return g;
  });

  // ---- Building: bones and parts ----
  function B(parent, name, x, y, z) {
    const g = new THREE.Group(); g.name = name || ''; g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g;
  }
  // One primitive on a bone: size, then position, then an optional turn (radians about x, y, z)
  function P(bone, geometry, role, sx, sy, sz, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(geometry, null);
    m.userData.role = role; m.scale.set(sx, sy, sz); m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    bone.add(m); return m;
  }
  // A limb section from a to b; top < 1 tapers it towards b
  function seg(bone, role, ax, ay, az, bx, by, bz, thick, top) {
    const m = P(bone, cyl(top || 1, 8), role, thick, 1, thick, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    dir.set(bx - ax, by - ay, bz - az); m.scale.y = dir.length(); m.quaternion.setFromUnitVectors(UP, dir.normalize());
    return m;
  }
  function merge(parts) {
    const list = []; let n = 0;
    for (const m of parts) {
      m.updateMatrix();
      let g = m.geometry.clone().applyMatrix4(m.matrix);
      if (g.index) g = g.toNonIndexed();
      list.push(g); n += g.attributes.position.count;
    }
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
    for (const g of list) { pos.set(g.attributes.position.array, o); nor.set(g.attributes.normal.array, o); o += g.attributes.position.count * 3; }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    return out;
  }
  // Merge the parts on every bone into one mesh per material role
  function bake(root) {
    const bones = [];
    root.traverse(o => { if (!o.isMesh) bones.push(o); });
    for (const bone of bones) {
      const byRole = {};
      for (const c of bone.children.slice()) if (c.isMesh) { (byRole[c.userData.role] || (byRole[c.userData.role] = [])).push(c); bone.remove(c); }
      for (const role in byRole) { const m = new THREE.Mesh(merge(byRole[role]), null); m.userData.role = role; bone.add(m); }
    }
    return root;
  }
  // Like Object3D.clone(), without a throwaway geometry and material for every mesh
  function copy(src) {
    const dst = src.isMesh ? new THREE.Mesh(src.geometry, null) : new THREE.Group();
    if (src.isMesh) dst.userData.role = src.userData.role;
    else { dst.name = src.name; dst.rotation.order = src.rotation.order; dst.position.copy(src.position); dst.quaternion.copy(src.quaternion); dst.scale.copy(src.scale); }
    for (const c of src.children) dst.add(copy(c));
    return dst;
  }

  // ---- Materials and palettes ----
  // flags: 'g' = ghostly (a little see-through, for shadow soldiers), 'd' = both faces drawn (wing skin)
  // A thin edge of the gate's light round every figure, so it stands clear of the dark behind it
  const rim = { uRim: { value: new THREE.Color(0) }, uFrom: { value: new THREE.Vector3(...LOOK3D.all.keyDir).setY(0.55).normalize() } };
  const all = []; let env = null, envK = 1;
  // What the figures mirror (null on LOW): called when the gate or the graphics level changes
  function mirror(tex, k) { env = tex; envK = k; for (const m of all) { m.envMap = env; m.envMapIntensity = m.userData.matt ? 0 : k; m.needsUpdate = true; } }
  function edged(m) {
    all.push(m); m.envMap = env; m.envMapIntensity = m.userData.matt ? 0 : envK;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, rim, { uRimK: { value: m.userData.matt ? 0 : 1 } });
      // Big bodies (brutes, elites, bosses: told by their size) have a surface on HIGH: hide with folds and pores, or beaten and scratched metal. Darker towards the feet and in the joints
      // (every limb hangs from the zero point of its bone), worn paler where it faces up. It fades out while a body is lit from inside, so the hit flash and the wind-up blink stay flat and bright
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBone; varying float vBig, vTall, vTop;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          { float k = length(modelMatrix[1].xyz); vBone = position; vBig = smoothstep(19.0, 25.0, k); vTall = (modelMatrix * vec4(position, 1.0)).y / max(k, 0.01); vTop = normalize(mat3(modelMatrix) * normal).y; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          uniform vec3 uRim, uFrom; uniform float uRimK; varying vec3 vBone; varying float vBig, vTall, vTop;
          float bHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
          float bNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 o = vec2(0, 1);
            return mix(mix(mix(bHash(i), bHash(i + o.yxx), f.x), mix(bHash(i + o.xyx), bHash(i + o.yyx), f.x), f.y), mix(mix(bHash(i + o.xxy), bHash(i + o.yxy), f.x), mix(bHash(i + o.xyy), bHash(i + o.yyy), f.x), f.y), f.z); }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          #ifdef USE_ENVMAP
          float bodyK = vBig * (1.0 - smoothstep(0.2, 0.4, dot(emissive, vec3(0.2126, 0.7152, 0.0722))));
          if (bodyK > 0.01) {
            vec3 q = vBone + 11.0; float steel = step(0.3, metalness), broad = bNoise(q * 2.2), fine = bNoise(q * 9.0) * 0.6 + bNoise(q * 21.0) * 0.4; // hide: broad patches of shade under a fine grain. Metal: shallow beaten dents. No lines, folds or scratches: at this size they read as noise
            float worn = smoothstep(0.35, 0.95, vTop) * (0.4 + 0.6 * broad), deep = mix(0.55, 1.0, smoothstep(0.0, 1.5, vTall)) * mix(0.72, 1.0, smoothstep(0.08, 0.42, length(vBone)));
            float shade = mix((0.58 + 0.55 * broad) * (0.68 + 0.64 * fine), 0.42 + 0.42 * broad + 0.16 * fine, steel) * deep * (1.0 + 0.3 * worn);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * shade + vec3(0.02) * worn, bodyK); if (max(emissive.r, max(emissive.g, emissive.b)) <= 0.3) totalEmissiveRadiance *= mix(1.0, 0.45 + 0.55 * min(shade, 1.2), bodyK); // an enraged glow is not dimmed
            roughnessFactor = clamp(roughnessFactor + bodyK * mix(0.2 + 0.1 * fine, 0.12 + 0.14 * broad, steel), 0.05, 1.0);
            float hgt = bodyK * mix(0.3 * bNoise(q * 6.0), 0.4 * bNoise(q * 6.0), steel), far = 1.0 - smoothstep(350.0, 800.0, length(vViewPosition));
            vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1);
            normal = normalize(abs(dt) * normal - sign(dt) * far * (dFdx(hgt) * r1 + dFdy(hgt) * r2));
          }
          #endif`)
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
          { float e = 1.0 - saturate(dot(geometryNormal, normalize(vViewPosition))); float sideK = dot(geometryNormal, normalize((viewMatrix * vec4(uFrom, 0.0)).xyz)); totalEmissiveRadiance += uRim * uRimK * e * e * e * e * smoothstep(0.15, 0.75, sideK); } // the edge towards the light only, never a line all round each part`);
    };
    m.customProgramCacheKey = () => 'edged'; return m;
  }
  function mat(color, glow, power, rough, flags) {
    const key = color + '|' + (glow || 0) + '|' + (power || 0) + '|' + (rough || 0) + '|' + (flags || '');
    let m = mats[key];
    if (!m) {
      m = mats[key] = edged(new THREE.MeshStandardMaterial({ color, emissive: glow || 0, emissiveIntensity: power || 0, roughness: rough || 0.65, metalness: rough === 0.4 ? 0.7 : 0 })); // 0.4 is the palettes' number for steel and gold
      if (flags && flags.indexOf('g') >= 0) { m.transparent = true; m.opacity = 0.86; }
      if (flags && flags.indexOf('d') >= 0) m.side = THREE.DoubleSide;
      m.userData.shared = true;
    }
    return m;
  }
  // Light laid on the floor under elites, bosses and shadows; soft = fading to nothing at the rim
  let glowMap = null;
  function auraMat(color, opacity, soft) {
    const key = 'aura|' + color + '|' + opacity + '|' + (soft ? 1 : 0);
    if (!mats[key]) {
      if (soft && !glowMap) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 64;
        const c2 = cv.getContext('2d'), gr = c2.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.45, '#666666'); gr.addColorStop(1, '#000000');
        c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64);
        glowMap = new THREE.CanvasTexture(cv);
      }
      mats[key] = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, map: soft ? glowMap : null });
      mats[key].userData.shared = true;
    }
    return mats[key];
  }
  const lighten = (hex, k) => new THREE.Color(hex).lerp(WHITE, k).getHex();
  const darken = (hex, k) => new THREE.Color(hex).lerp(BLACK, k).getHex();
  // A body colour for lit surfaces: very bright colours are held back, or the lit faces burn out and the shape goes flat
  const tone = hex => { const c = new THREE.Color(hex), m = Math.max(c.r, c.g, c.b); return m > 0.76 ? c.multiplyScalar(0.76 / m).getHex() : c.getHex(); };
  function enemyPal(color, elite, wind) { // wind: the pale blink of a wind-up
    const key = 'e' + color + (elite ? 'E' : '') + (wind ? 'W' : '');
    if (pals[key]) return pals[key];
    const c = tone(color), lt = lighten(c, 0.4), leg = darken(c, 0.4), b = wind ? 0xffe0cc : c, eye = elite ? 0xffdd66 : 0xff8844;
    return (pals[key] = {
      body: mat(b, b, wind ? 0.6 : 0.14), limb: mat(leg, leg, 0.16), dark: mat(0x15151f), light: mat(lt, lt, 0.12), trim: mat(lt, lt, 0.12), eye: mat(eye, eye, 1.2),
      elite: mat(0xffcc55, 0xcc8800, 0.5, 0.4), steel: mat(0xc0c5d6, 0x30364a, 0.3, 0.4), glow: mat(lt, c, 1.4), fuse: mat(0xffd27a, 0xff7a11, wind ? 2.2 : 1.3),
      aura: auraMat(0xffcc66, 0.5),
    });
  }
  function bossPal(color, mode) { // mode: '' | 'W' wind-up blink | 'R' enraged
    const key = 'b' + color + mode;
    if (pals[key]) return pals[key];
    const c = tone(color), lt = lighten(c, 0.4), leg = darken(c, 0.4), hot = mode === 'R';
    const trim = mat(lt, hot ? 0xff6633 : lt, hot ? 0.35 : 0.12);
    return (pals[key] = {
      body: mode === 'W' ? mat(0xffe0cc, 0xffe0cc, 0.6) : mat(c, hot ? 0xff3311 : c, hot ? 0.5 : 0.12),
      limb: mat(leg, hot ? 0xff3311 : leg, hot ? 0.4 : 0.16), dark: mat(0x0e0e16), light: trim, trim, steel: trim, elite: trim, eye: mat(hot ? 0xffee66 : 0xff3344, hot ? 0xffee66 : 0xff3344, 1.4),
      flame: mat(0xff5510, 0xff4400, hot ? 1.5 : 1.0), glow: mat(0xff5510, 0xff4400, 1.0), fuse: mat(0xff5510, 0xff4400, 1.0),
      wing: mat(darken(c, 0.3), hot ? 0xff3311 : c, hot ? 0.4 : 0.1, 0.7, 'd'), aura: auraMat(hot ? 0xff2222 : 0xff4455, 0.6),
    });
  }
  function shadowPal(berserk) { // dark violet, glowing softly, a little see-through; brighter while the legion is unleashed
    const key = berserk ? 's1' : 's0';
    if (pals[key]) return pals[key];
    const edge = mat(berserk ? 0xdd77ff : 0x8855dd, berserk ? 0xdd77ff : 0x8855dd, 0.7, 0.5, 'g'), lit = mat(0xbb88ff, 0xbb66ff, 1.3, 0.5, 'g');
    return (pals[key] = {
      body: mat(berserk ? 0x2a0a3e : 0x1a0a2e, 0x8844ff, berserk ? 0.85 : 0.42, 0.6, 'g'), limb: mat(0x140822, 0x6633cc, berserk ? 0.7 : 0.36, 0.6, 'g'), dark: mat(0x0a0414, 0x5522aa, 0.25, 0.6, 'g'),
      light: edge, trim: edge, steel: edge, elite: edge, eye: mat(berserk ? 0xff66ff : 0xcc99ff, berserk ? 0xff66ff : 0xcc99ff, 1.4),
      glow: lit, fuse: lit, flame: lit, wing: mat(berserk ? 0x2a0a3e : 0x1a0a2e, 0x8844ff, berserk ? 0.85 : 0.42, 0.6, 'gd'),
      aura: auraMat(berserk ? 0xcc44ff : 0x8844ff, berserk ? 0.6 : 0.4, true),
    });
  }
  let flashP = null;
  function flashPal() { // struck: the whole figure goes white for an instant
    if (!flashP) { const w = mat(0xffffff, 0xffffff, 0.75); flashP = { body: w, wing: mat(0xffffff, 0xffffff, 0.75, 0, 'd'), aura: auraMat(0xffffff, 0.5) }; }
    return flashP;
  }
  function setPal(fig, pal) {
    const ud = fig.userData;
    if (ud.pal === pal) return;
    ud.pal = pal;
    for (const m of ud.meshes) m.material = pal[m.userData.role] || pal.body;
  }

  // ---- The six enemy kinds ----
  const KINDS = {
    // A soldier: horned head, a round shield on the off arm, a heavy chopping blade in the weapon arm
    melee(root) {
      const body = B(root, 'body', 0, 0.85, 0), legL = B(root, 'legL', 0.27, 0.85, 0), legR = B(root, 'legR', -0.27, 0.85, 0);
      for (const leg of [legL, legR]) { P(leg, cyl(0.8), 'limb', 0.36, 0.85, 0.36, 0, -0.42, 0); P(leg, box(), 'limb', 0.36, 0.16, 0.56, 0, -0.77, 0.1); }
      P(body, cyl(1.4), 'body', 0.74, 1.0, 0.52, 0, 0.5, 0);                       // torso, wider at the shoulders
      P(body, cyl(), 'dark', 0.82, 0.14, 0.6, 0, 0.06, 0);                         // belt
      P(body, sph(), 'body', 0.64, 0.62, 0.62, 0, 1.4, 0.03);                      // head
      for (const s of [1, -1]) {
        P(body, cone(), 'light', 0.2, 0.52, 0.2, s * 0.27, 1.77, 0, 0, 0, -s * 0.45); // horns
        P(body, sph(), 'eye', 0.13, 0.13, 0.13, s * 0.14, 1.44, 0.3);
        P(body, dome(), 'elite', 0.58, 0.46, 0.58, s * 0.56, 0.9, 0);              // elite: gold shoulder plates
      }
      P(body, cyl(), 'elite', 0.86, 0.1, 0.64, 0, 0.16, 0);                        // elite: gold belt
      P(body, cyl(), 'body', 0.26, 0.8, 0.26, 0.6, 0.56, 0.04, -0.2, 0, 0.12);     // off arm
      P(body, cyl(1, 12), 'light', 0.86, 0.07, 0.86, 0.8, 0.5, 0.16, 0, 0, PI / 2); // round shield
      P(body, sph(), 'dark', 0.26, 0.26, 0.26, 0.84, 0.5, 0.16);
      const arm = B(body, 'armR', -0.6, 0.94, 0);
      P(arm, cyl(), 'body', 0.26, 0.8, 0.26, 0, -0.4, 0); P(arm, sph(), 'dark', 0.3, 0.3, 0.3, 0, -0.84, 0);
      P(arm, box(), 'steel', 0.07, 0.36, 0.9, 0, -0.84, 0.6); P(arm, cone(4), 'steel', 0.07, 0.34, 0.36, 0, -0.84, 1.22, PI / 2); // the blade and its point
    },
    // An archer: hooded and slim, a quiver on the back, a bow held out in front
    ranged(root) {
      const body = B(root, 'body', 0, 0.9, 0), legL = B(root, 'legL', 0.2, 0.9, 0), legR = B(root, 'legR', -0.2, 0.9, 0);
      for (const leg of [legL, legR]) { P(leg, cyl(0.8), 'limb', 0.28, 0.9, 0.28, 0, -0.45, 0); P(leg, box(), 'limb', 0.28, 0.14, 0.5, 0, -0.83, 0.09); }
      P(body, cyl(1.25), 'body', 0.6, 0.95, 0.44, 0, 0.48, 0);                     // slim torso
      P(body, cyl(0.55), 'body', 0.98, 0.36, 0.74, 0, 0.86, 0);                    // short mantle over the shoulders
      P(body, sph(), 'body', 0.62, 0.62, 0.64, 0, 1.36, 0);                        // hood
      P(body, cone(), 'body', 0.46, 0.5, 0.46, 0, 1.68, -0.14, -0.6, 0, 0);        // its peak, tipped back
      P(body, sph(), 'dark', 0.46, 0.46, 0.4, 0, 1.33, 0.16);                      // the face in shadow
      for (const s of [1, -1]) { P(body, sph(), 'eye', 0.11, 0.11, 0.11, s * 0.11, 1.37, 0.35); P(body, dome(), 'elite', 0.42, 0.34, 0.46, s * 0.38, 0.98, 0); }
      P(body, cyl(), 'elite', 0.66, 0.1, 0.5, 0, 0.1, 0);
      P(body, cyl(), 'dark', 0.22, 0.78, 0.22, -0.14, 0.6, -0.34, 0, 0, 0.4);      // quiver across the back
      P(body, cyl(), 'trim', 0.26, 0.08, 0.26, -0.29, 0.96, -0.34, 0, 0, 0.4);
      P(body, cyl(), 'body', 0.2, 0.62, 0.2, -0.42, 0.62, -0.06, 0.5, 0, 0);       // draw arm, elbow back
      seg(body, 'body', 0.4, 0.86, 0.02, 0.44, 0.84, 0.66, 0.2);                   // bow arm, reaching forward
      const bow = B(body, 'bow', 0.44, 0.84, 0.72);
      P(bow, torus(0.06, PI), 'trim', 1.7, 0.9, 1, 0, 0, 0, 0, PI / 2, PI / 2);    // the bow: tips up and down, belly forward
      P(bow, cyl(1, 4), 'light', 0.03, 1.7, 0.03, 0, 0, 0);                        // string
      const arrow = B(bow, 'arrow', 0, 0, 0);
      P(arrow, cyl(1, 4), 'light', 0.04, 0.95, 0.04, 0, 0, 0.32, PI / 2); P(arrow, cone(4), 'steel', 0.12, 0.22, 0.12, 0, 0, 0.88, PI / 2);
    },
    // A caster: robe to the floor, hooded, hands raised under an orb that floats in front
    caster(root) {
      const body = B(root, 'body', 0, 0, 0), orb = B(root, 'orb', 0, 1.62, 0.98), orbit = B(orb, 'orbit', 0, 0, 0);
      P(body, cyl(0.42), 'body', 1.3, 1.8, 1.3, 0, 0.9, 0);                        // robe
      P(body, cyl(), 'trim', 1.36, 0.1, 1.36, 0, 0.06, 0);                         // hem
      P(body, cyl(0.6), 'trim', 1.0, 0.3, 0.9, 0, 1.78, 0);                        // mantle
      P(body, sph(), 'body', 0.74, 0.74, 0.76, 0, 2.2, -0.02);                     // hood
      P(body, sph(), 'dark', 0.54, 0.54, 0.46, 0, 2.17, 0.18);
      for (const s of [1, -1]) {
        P(body, sph(), 'eye', 0.11, 0.11, 0.11, s * 0.12, 2.2, 0.4);
        seg(body, 'body', s * 0.42, 1.72, 0.05, s * 0.34, 1.4, 0.72, 0.26, 1.5);   // sleeves, wide at the cuff
        P(body, sph(), 'dark', 0.2, 0.2, 0.2, s * 0.34, 1.38, 0.76);
      }
      P(body, torus(0.07), 'elite', 0.8, 0.8, 1, 0, 1.96, 0, PI / 2);              // elite: gold collar and hem
      P(body, cyl(), 'elite', 1.4, 0.1, 1.4, 0, 0.2, 0);
      P(orb, sph(), 'glow', 0.44, 0.44, 0.44, 0, 0, 0);
      for (let i = 0; i < 3; i++) P(orbit, sph(), 'glow', 0.1, 0.1, 0.1, Math.cos(i * 2.094) * 0.42, 0, Math.sin(i * 2.094) * 0.42);
    },
    // A charger: low and four-legged, a wedge head with tusks, plates down the spine
    charger(root) {
      const body = B(root, 'body', 0, 0.78, 0), legs = [B(root, 'legsA', 0, 0, 0), B(root, 'legsB', 0, 0, 0)];
      P(body, sph(), 'body', 0.95, 0.85, 1.75, 0, 0, -0.1);                        // barrel
      P(body, sph(), 'body', 1.08, 1.02, 1.0, 0, 0.1, 0.45);                       // heavy shoulders
      P(body, cone(), 'body', 0.66, 0.9, 0.6, 0, 0, 1.2, PI / 2);                  // wedge head
      P(body, box(), 'dark', 0.36, 0.1, 0.5, 0, -0.2, 1.1);                        // jaw
      for (const s of [1, -1]) { P(body, cone(), 'light', 0.13, 0.5, 0.13, s * 0.3, 0.1, 1.28, 1.0); P(body, sph(), 'eye', 0.12, 0.12, 0.12, s * 0.18, 0.14, 1.05); }
      [0.58, 0.5, 0.45, 0.38].forEach((y, i) => { P(body, cone(4), 'trim', 0.14, 0.34, 0.34, 0, y, 0.45 - i * 0.4); P(body, cone(4), 'elite', 0.2, 0.42, 0.4, 0, y + 0.03, 0.45 - i * 0.4); });
      P(body, torus(0.08), 'elite', 1.1, 1.04, 1, 0, 0.08, 0.8);                   // elite: gold collar (and gold spine plates)
      P(body, cone(), 'dark', 0.2, 0.75, 0.2, 0, 0.2, -1.2, -1.2);                 // tail
      [[1, 0.55], [-1, 0.55], [1, -0.65], [-1, -0.65]].forEach(([s, z], i) => {
        const bone = legs[(i === 0 || i === 3) ? 0 : 1];                           // diagonal pairs step together
        P(bone, cyl(1.3), 'body', 0.3, 0.72, 0.3, s * 0.37, 0.36, z); P(bone, box(), 'dark', 0.32, 0.12, 0.42, s * 0.37, 0.06, z + 0.06);
      });
    },
    // A bomber: a round body on stubby legs, a strap round the middle, a fuse on top
    bomber(root) {
      const body = B(root, 'body', 0, 1.0, 0), legL = B(root, 'legL', 0.36, 0, 0), legR = B(root, 'legR', -0.36, 0, 0);
      for (const leg of [legL, legR]) { P(leg, cyl(), 'limb', 0.3, 0.4, 0.3, 0, 0.2, 0); P(leg, box(), 'limb', 0.34, 0.12, 0.5, 0, 0.06, 0.1); }
      P(body, sph(), 'body', 1.7, 1.6, 1.7, 0, 0, 0);
      P(body, torus(0.035), 'dark', 1.74, 1.74, 2.2, 0, 0, 0, PI / 2);             // strap
      for (const s of [1, -1]) { P(body, sph(), 'eye', 0.22, 0.22, 0.22, s * 0.3, 0.22, 0.74); P(body, sph(), 'body', 0.34, 0.34, 0.34, s * 0.88, -0.12, 0.1); }
      P(body, cyl(), 'dark', 0.42, 0.2, 0.42, 0, 0.84, 0);                         // cap
      P(body, cyl(1, 5), 'trim', 0.07, 0.42, 0.07, 0.07, 1.1, 0, 0, 0, -0.35);     // fuse
      P(body, torus(0.05), 'elite', 1.6, 1.6, 1.6, 0, 0.32, 0, PI / 2); P(body, torus(0.05), 'elite', 1.6, 1.6, 1.6, 0, -0.32, 0, PI / 2); // elite: gold bands
      P(B(body, 'spark', 0.15, 1.3, 0), sph(), 'fuse', 0.24, 0.24, 0.24, 0, 0, 0);
    },
    // A brute: wide and heavy, a small head sunk between plated shoulders, fists down by the knees
    brute(root) {
      const body = B(root, 'body', 0, 0.7, 0), legL = B(root, 'legL', 0.42, 0.7, 0), legR = B(root, 'legR', -0.42, 0.7, 0);
      for (const leg of [legL, legR]) { P(leg, cyl(), 'limb', 0.5, 0.7, 0.5, 0, -0.35, 0); P(leg, box(), 'limb', 0.55, 0.18, 0.75, 0, -0.61, 0.1); }
      P(body, cyl(1.45), 'body', 1.25, 1.15, 0.95, 0, 0.55, 0);                    // torso, spreading to the shoulders
      P(body, cyl(), 'dark', 1.32, 0.16, 1.0, 0, 0.08, 0);                         // belt
      P(body, box(), 'elite', 0.3, 0.22, 0.1, 0, 0.08, 0.5);                       // elite: gold buckle
      P(body, sph(), 'body', 1.9, 0.72, 1.05, 0, 1.12, 0);                         // shoulder mass
      P(body, sph(), 'body', 0.52, 0.52, 0.52, 0, 1.42, 0.2);                      // head
      P(body, box(), 'dark', 0.36, 0.1, 0.12, 0, 1.28, 0.4);                       // jaw line
      for (const s of [1, -1]) {
        P(body, sph(), 'eye', 0.11, 0.11, 0.11, s * 0.12, 1.47, 0.43);
        P(body, dome(), 'trim', 0.76, 0.6, 0.78, s * 0.92, 1.16, 0);               // shoulder plates
        P(body, dome(), 'elite', 0.86, 0.72, 0.88, s * 0.92, 1.18, 0);             // elite: gold over them
        const arm = B(body, s > 0 ? 'armL' : 'armR', s * 1.02, 1.1, 0);
        P(arm, cyl(0.85), 'body', 0.46, 0.75, 0.46, 0, -0.38, 0); P(arm, cyl(0.72), 'body', 0.54, 0.62, 0.54, 0, -0.98, 0); P(arm, sph(), 'dark', 0.62, 0.6, 0.62, 0, -1.34, 0.02);
      }
    },
  };
  const KIND_SCALE = { melee: 1, ranged: 1, caster: 1, charger: 1, bomber: 1, brute: 0.9 };
  const WIND = { melee: 0.45, ranged: 0.4, charger: 0.6, bomber: 0.55, brute: 0.85, caster: 0.5 }; // wind-up length per kind, from the AI

  // ---- The six bosses ----
  const BOSSES = {
    // A spider: a great banded abdomen, a small head with fangs and six eyes, eight legs spread wide
    'Spider Queen'(root) {
      const body = B(root, 'body', 0, 0.8, 0.3), sets = [B(root, 'legsA', 0, 0, 0.3), B(root, 'legsB', 0, 0, 0.3)]; // set forward, so the whole animal sits over its spot
      P(body, sph(), 'body', 1.75, 1.4, 1.95, 0, 0.22, -0.8);
      for (const [z, k] of [[-0.3, 0.86], [-0.8, 1.0], [-1.3, 0.84]]) P(body, torus(0.03), 'dark', 1.77 * k, 1.42 * k, 2.5, 0, 0.22, z);
      P(body, sph(), 'body', 0.98, 0.82, 1.0, 0, 0, 0.5);                          // head and chest
      P(body, cone(), 'dark', 0.3, 0.45, 0.3, 0, 0.3, -1.85, -1.9);                // spinneret
      for (const s of [1, -1]) P(body, cone(), 'light', 0.15, 0.42, 0.15, s * 0.17, -0.3, 0.93, PI); // fangs
      for (let i = 0; i < 3; i++) for (let r = 0; r < 2; r++) P(body, sph(), 'eye', 0.12, 0.12, 0.12, (i - 1) * 0.2, 0.25 - r * 0.16, 0.9 + r * 0.09 - Math.abs(i - 1) * 0.05);
      for (let i = 0; i < 4; i++) for (const s of [1, -1]) {
        const bone = sets[(i + (s > 0 ? 0 : 1)) % 2], hz = 0.75 - i * 0.2, fz = [1.55, 0.7, -0.25, -1.3][i]; // neighbouring legs step in turn
        const kx = s * (1.15 + i * 0.05), ky = 1.5 - i * 0.05, kz = hz + (fz - hz) * 0.45, fx = s * (1.8 + i * 0.03);
        seg(bone, 'body', s * 0.38, 0.85, hz, kx, ky, kz, 0.2); seg(bone, 'body', kx, ky, kz, fx, 0, fz, 0.16, 0.5);
        P(bone, sph(), 'light', 0.22, 0.22, 0.22, kx, ky, kz);
      }
    },
    // An orc: barrel chest, plated shoulders, tusks, fists like boulders
    'Orc Chieftain'(root) {
      const body = B(root, 'body', 0, 0.82, 0), legL = B(root, 'legL', 0.4, 0.82, 0), legR = B(root, 'legR', -0.4, 0.82, 0);
      for (const leg of [legL, legR]) { P(leg, cyl(1.25), 'limb', 0.5, 0.82, 0.52, 0, -0.41, 0); P(leg, box(), 'limb', 0.56, 0.2, 0.82, 0, -0.72, 0.1); }
      P(body, cyl(), 'dark', 1.34, 0.3, 1.04, 0, 0.1, 0);                          // belt
      P(body, box(), 'dark', 0.5, 0.55, 0.1, 0, -0.25, 0.5);                       // cloth hanging from it
      P(body, cyl(1.45), 'body', 1.2, 0.9, 0.95, 0, 0.6, 0);                       // belly
      P(body, sph(), 'body', 1.85, 1.2, 1.3, 0, 1.05, 0.04);                       // barrel chest
      P(body, sph(), 'body', 0.72, 0.7, 0.72, 0, 1.78, 0.22);                      // head, low between the shoulders
      P(body, box(), 'body', 0.56, 0.3, 0.42, 0, 1.56, 0.36);                      // heavy jaw
      P(body, box(), 'dark', 0.6, 0.1, 0.16, 0, 1.9, 0.5);                         // brow
      for (const s of [1, -1]) {
        P(body, sph(), 'eye', 0.12, 0.12, 0.12, s * 0.15, 1.82, 0.54);
        P(body, cone(), 'light', 0.13, 0.32, 0.13, s * 0.27, 1.63, 0.6, 0.1, 0, -s * 0.32); // tusks
        P(body, dome(), 'light', 0.98, 0.78, 1.0, s * 1.0, 1.3, 0);                // shoulder plates, dark-rimmed
        P(body, cyl(1, 12), 'dark', 1.04, 0.1, 1.06, s * 1.0, 1.3, 0);
        const arm = B(body, s > 0 ? 'armL' : 'armR', s * 1.06, 1.22, 0);
        P(arm, cyl(0.9), 'body', 0.52, 0.85, 0.52, 0, -0.42, 0); P(arm, cyl(0.8), 'body', 0.58, 0.7, 0.58, 0, -1.1, 0);
        P(arm, cyl(), 'dark', 0.64, 0.24, 0.64, 0, -1.2, 0); P(arm, sph(), 'body', 0.74, 0.7, 0.74, 0, -1.62, 0.02);
      }
    },
    // A knight: a ragged cloak to the ground, a tall helm with a visor slit, a greatsword carried low at the side
    'Death Knight'(root) {
      const body = B(root, 'body', 0, 0, 0);
      for (const s of [1, -1]) {
        P(body, cyl(), 'dark', 0.34, 0.36, 0.4, s * 0.26, 0.18, 0.05);             // boots under the cloak
        P(body, cone(), 'light', 0.5, 0.62, 0.56, s * 0.72, 1.84, 0, 0, 0, -s * PI / 2); // pauldrons, pointing outward
        P(body, sph(), 'eye', 0.09, 0.09, 0.09, s * 0.11, 2.32, 0.39);
      }
      P(body, cyl(0.58), 'body', 1.75, 1.62, 1.5, 0, 1.03, 0);                     // cloak
      for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; P(body, cone(4), 'body', 0.5, 0.34, 0.5, Math.sin(a) * 0.74, 0.15, Math.cos(a) * 0.63, PI); } // its ragged hem
      P(body, slab(1.6), 'dark', 0.26, 1.3, 0.2, 0, 1.12, 0.5, -0.19);             // dark armour where the cloak parts
      P(body, cyl(), 'dark', 0.5, 0.2, 0.5, 0, 1.92, 0);                           // gorget
      P(body, sph(), 'body', 0.72, 1.02, 0.76, 0, 2.36, 0);                        // tall helm
      P(body, box(), 'dark', 0.5, 0.15, 0.14, 0, 2.32, 0.33);                      // visor slit
      P(body, cyl(1, 12), 'light', 0.84, 0.05, 0.8, 0, 2.5, -0.1, 0, 0, PI / 2);   // crest over the top and back of the helm
      const arm = B(body, 'armR', -0.6, 1.74, 0.08), sw = B(arm, 'sword', -0.12, -0.5, 0.42);
      seg(arm, 'body', 0, 0, 0, -0.12, -0.5, 0.42, 0.28); P(arm, sph(), 'dark', 0.32, 0.32, 0.32, -0.12, -0.5, 0.42);
      dir.set(0.4, -0.72, 0.56).normalize(); sw.quaternion.setFromUnitVectors(UP, dir); // the blade slants down to the ground ahead
      P(sw, cyl(1, 6), 'light', 0.1, 0.46, 0.1, 0, -0.08, 0);                      // grip
      P(sw, sph(), 'light', 0.17, 0.17, 0.17, 0, -0.34, 0);                        // pommel
      for (const s of [1, -1]) P(sw, box(), 'light', 0.3, 0.08, 0.1, s * 0.16, 0.2, 0, 0, 0, s * 0.5); // swept guard
      P(sw, box(), 'light', 0.22, 1.25, 0.05, 0, 0.855, 0); P(sw, cone(4), 'light', 0.22, 0.3, 0.05, 0, 1.63, 0); // blade and point
      P(sw, box(), 'dark', 0.05, 1.05, 0.065, 0, 0.8, 0);                          // fuller
    },
    // A burning king in armour: layered shoulder guards with flame on them, a plain crown of straight tines
    'Demon Lord'(root) {
      const body = B(root, 'body', 0, 0.78, 0), legL = B(root, 'legL', 0.3, 0.78, 0), legR = B(root, 'legR', -0.3, 0.78, 0);
      for (const leg of [legL, legR]) { P(leg, cyl(1.2), 'limb', 0.4, 0.78, 0.42, 0, -0.39, 0); P(leg, box(), 'limb', 0.44, 0.18, 0.7, 0, -0.69, 0.1); }
      P(body, cyl(0.62), 'body', 1.5, 0.62, 1.1, 0, 0.22, 0);                      // armoured skirt
      P(body, cyl(), 'dark', 1.0, 0.18, 0.8, 0, 0.56, 0);                          // belt
      P(body, cyl(1.75), 'body', 0.98, 0.95, 0.7, 0, 1.08, 0);                     // breastplate, wide at the shoulders
      P(body, sph(), 'body', 0.7, 0.7, 0.7, 0, 1.9, 0.04);                         // head
      P(body, box(), 'dark', 0.36, 0.13, 0.1, 0, 1.74, 0.33);                      // mouth
      P(body, box(), 'dark', 0.56, 0.15, 0.1, 0, 1.95, 0.27);                      // a dark band the eyes burn in
      for (let i = 0; i < 4; i++) P(body, box(), 'light', 0.05, 0.07, 0.05, -0.12 + i * 0.08, 1.77, 0.37); // teeth
      for (const s of [1, -1]) {
        P(body, box(), 'eye', 0.2, 0.07, 0.08, s * 0.16, 1.95, 0.31, 0, 0, s * 0.4); // slanted eyes
        for (let k = 0; k < 3; k++) P(body, dome(), 'light', 0.8 - k * 0.06, 0.42, 0.86 - k * 0.06, s * (0.86 + k * 0.15), 1.5 - k * 0.15, 0); // three shoulder guards, stepping down and out
        const arm = B(body, s > 0 ? 'armL' : 'armR', s * 1.0, 1.3, 0);
        P(arm, cyl(0.9), 'body', 0.38, 0.8, 0.38, 0, -0.45, 0); P(arm, cyl(), 'dark', 0.42, 0.2, 0.42, 0, -0.8, 0); P(arm, sph(), 'body', 0.5, 0.5, 0.5, 0, -1.0, 0.03);
        const fl = B(body, s > 0 ? 'flameL' : 'flameR', s * 0.95, 1.7, -0.05);     // tongues of flame on the shoulder
        for (let i = 0; i < 3; i++) { const h = i === 1 ? 0.85 : 0.55; P(fl, cone(6), 'flame', 0.3, h, 0.3, (i - 1) * 0.26, h / 2, 0, 0, 0, -(i - 1) * 0.18); }
      }
      P(body, cyl(1, 12), 'light', 0.68, 0.1, 0.68, 0, 2.07, 0.04);                // crown: a band...
      for (let i = 0; i < 7; i++) { const a = i / 7 * PI * 2, h = i === 0 ? 0.38 : i % 2 ? 0.26 : 0.18; P(body, cone(4), 'light', 0.13, h, 0.13, Math.sin(a) * 0.31, 2.1 + h / 2, 0.04 + Math.cos(a) * 0.31); } // ...and straight tines, the front one tallest
    },
    // A dragon: long neck and tail, four legs, wings spread wide
    'Ancient Dragon'(root) {
      const body = B(root, 'body', 0, 0.9, 0), legs = [B(root, 'legsA', 0, 0, 0), B(root, 'legsB', 0, 0, 0)];
      P(body, sph(), 'body', 1.0, 0.95, 2.0, 0, 0, -0.1);                          // trunk
      P(body, sph(), 'body', 1.12, 1.08, 1.05, 0, 0.06, 0.5);                      // chest
      P(body, sph(), 'light', 0.72, 0.5, 1.6, 0, -0.3, 0.05);                      // pale belly
      for (let i = 0; i < 4; i++) P(body, cone(4), 'light', 0.12, 0.32, 0.3, 0, 0.6 - i * 0.05, 0.45 - i * 0.4); // ridge down the back
      [[1, 0.62], [-1, 0.62], [1, -0.72], [-1, -0.72]].forEach(([s, z], i) => {
        const bone = legs[(i === 0 || i === 3) ? 0 : 1];
        P(bone, cyl(1.5), 'body', 0.36, 0.9, 0.42, s * 0.52, 0.45, z); P(bone, box(), 'dark', 0.42, 0.14, 0.6, s * 0.52, 0.07, z + 0.1);
      });
      const neck = B(body, 'neck', 0, 0.3, 0.85), head = B(neck, 'head', 0, 1.02, 0.52);
      seg(neck, 'body', 0, -0.1, -0.1, 0, 0.5, 0.32, 0.56, 0.8); seg(neck, 'body', 0, 0.45, 0.28, 0, 1.0, 0.5, 0.46, 0.85);
      for (let i = 0; i < 3; i++) P(neck, cone(4), 'light', 0.1, 0.24, 0.22, 0, 0.3 + i * 0.3, -0.14 + i * 0.16, -0.5);
      P(head, sph(), 'body', 0.52, 0.46, 0.72, 0, 0.14, 0.2);                      // skull
      P(head, cyl(0.6), 'body', 0.36, 0.62, 0.3, 0, 0.08, 0.72, PI / 2);           // snout
      P(head, box(), 'dark', 0.26, 0.07, 0.6, 0, -0.1, 0.62);                      // jaw
      for (const s of [1, -1]) {
        P(head, box(), 'eye', 0.06, 0.13, 0.12, s * 0.24, 0.2, 0.34);              // slit eyes
        P(head, cone(6), 'light', 0.14, 0.8, 0.14, s * 0.2, 0.42, -0.28, -1.15, 0, -s * 0.25); // horns swept back
        const wing = B(body, s > 0 ? 'wingL' : 'wingR', s * 0.38, 0.42, 0.3);
        P(wing, wingSkin(s), 'wing', 1, 1, 1, 0, 0, 0);
        WING_RIBS.forEach(([a, len], i) => seg(wing, 'light', 0, 0, 0, Math.cos(a) * len * s, 0.01, -Math.sin(a) * len, i ? 0.05 : 0.09, 0.5));
      }
      const tail = B(body, 'tail', 0, 0.05, -0.95), tail2 = B(tail, 'tail2', 0, -0.2, -0.72);
      seg(tail, 'body', 0, 0, 0.1, 0, -0.2, -0.75, 0.5, 0.65);
      seg(tail2, 'body', 0, 0, 0.05, 0, -0.32, -0.8, 0.34, 0.5); P(tail2, cone(6), 'light', 0.22, 0.5, 0.22, 0, -0.42, -1.02, -1.95);
    },
    // A plain stone colossus on a plinth: squared shoulders, arms hanging straight, a tall flat-topped headdress.
    // The face is a brow bar, two eye slits and a short mouth line, and nothing else. No wings, no halo, no marks or signs.
    'Statue of God'(root) {
      const body = B(root, 'body', 0, 0, 0), eyes = B(body, 'eyes', 0, 2.3, 0.31);
      P(body, box(), 'body', 2.2, 0.28, 1.5, 0, 0.14, 0); P(body, box(), 'body', 1.7, 0.1, 1.15, 0, 0.33, 0); // plinth
      P(body, slab(1.27), 'body', 1.1, 1.5, 0.7, 0, 1.13, 0);                      // the body: a block widening to squared shoulders
      for (const s of [1, -1]) { P(body, box(), 'body', 0.26, 1.26, 0.38, s * 0.85, 1.25, 0); P(eyes, box(), 'eye', 0.15, 0.045, 0.04, s * 0.17, 0, 0); } // arms hanging straight; eye slits
      P(body, box(), 'body', 0.4, 0.18, 0.4, 0, 1.96, 0);                          // neck
      P(body, box(), 'body', 0.7, 0.46, 0.6, 0, 2.27, 0);                          // face block
      P(body, slab(1.43), 'body', 0.7, 0.5, 0.6, 0, 2.75, 0);                      // headdress, flaring to a flat top
      P(body, box(), 'dark', 0.5, 0.08, 0.04, 0, 2.4, 0.31);                       // brow bar
      P(body, box(), 'dark', 0.28, 0.03, 0.04, 0, 2.13, 0.31);                     // mouth line
      for (let i = 0; i < 4; i++) { const x = -0.3 + i * 0.2; P(body, box(), 'light', 0.03, 1.15, 0.03, x * 1.1, 1.15, 0.407, 0.063, 0, -x * 0.12); } // straight folds down the front
      P(body, box(), 'dark', 0.025, 0.36, 0.03, 0.18, 2.76, 0.372, 0.254, 0, 0.45); // hairline cracks: single straight lines, apart from each other
      P(body, box(), 'dark', 0.022, 0.4, 0.03, 0.85, 1.4, 0.195, 0, 0, 0.5);
      P(body, box(), 'dark', 0.022, 0.3, 0.03, -0.55, 0.15, 0.755, 0, 0, 1.2);
    },
  };
  const BOSS_SCALE = { 'Spider Queen': 1, 'Orc Chieftain': 0.85, 'Death Knight': 0.9, 'Demon Lord': 0.9, 'Ancient Dragon': 1, 'Statue of God': 0.88 };

  // ---- Motion. b = the figure's bones; A = { t: its own clock, ph + amp: stride, wind: 0..1 winding up, strike: 1..0 just struck, dash } ----
  const S = Math.sin, C = Math.cos;
  const walk = (b, A, sw, bob) => { // two-legged gait and the bounce that goes with it
    const w = S(A.ph) * sw * A.amp;
    b.legL.rotation.x = -w; b.legR.rotation.x = w;
    b.body.position.y = b.body.userData.y0 + S(A.t * 5) * bob + Math.abs(C(A.ph)) * bob * 1.6 * A.amp;
    return w;
  };
  const trot = (b, A, reach, lift) => { // four legs: diagonal pairs swap
    const w = S(A.ph) * A.amp, c = C(A.ph) * A.amp;
    b.legsA.position.z = w * reach; b.legsB.position.z = -w * reach;
    b.legsA.position.y = Math.max(0, c) * lift; b.legsB.position.y = Math.max(0, -c) * lift;
  };
  const ANIM = {
    melee(b, A) {
      const w = walk(b, A, 0.6, 0.025);
      b.body.rotation.x = 0.08 * A.amp - 0.15 * A.wind + 0.3 * A.strike;
      b.armR.rotation.x = -0.55 + w * 0.5 - 2.0 * A.wind + 1.3 * A.strike;       // raise high, then chop
    },
    ranged(b, A) {
      walk(b, A, 0.55, 0.02);
      b.body.rotation.x = 0.05 * A.amp - 0.1 * A.wind;
      b.bow.rotation.x = -0.25 * A.wind; b.arrow.visible = A.wind > 0;            // an arrow on the string while drawing
    },
    caster(b, A) {
      b.body.position.y = 0.1 + S(A.t * 2.4) * 0.06; b.body.rotation.x = 0.04 * A.amp - 0.06 * A.wind;
      b.orb.position.y = b.orb.userData.y0 + 0.1 + S(A.t * 3) * 0.08 + A.wind * 0.35;
      const k = 1 + S(A.t * 5) * 0.07 + A.wind * 0.7; b.orb.scale.set(k, k, k);
      b.orbit.rotation.y = A.t * 3;
    },
    charger(b, A) {
      trot(b, A, 0.22, 0.12);
      b.body.position.y = b.body.userData.y0 + S(A.t * 5) * 0.02 - 0.12 * A.wind;
      b.body.position.z = -0.18 * A.wind + 0.12 * A.dash;                         // draws back, then throws itself forward
      b.body.rotation.x = -0.16 * A.wind + 0.14 * A.dash;
      if (A.dash) { b.legsA.position.z = 0.3; b.legsB.position.z = -0.3; b.legsA.position.y = b.legsB.position.y = 0.1; }
    },
    bomber(b, A) {
      const w = S(A.ph) * A.amp, p = 1 + 0.1 * S(A.t * (A.wind > 0 ? 40 : 10)), f = 1 + 0.35 * S(A.t * 14) + 2.2 * A.wind;
      b.legL.position.z = w * 0.16; b.legR.position.z = -w * 0.16;
      b.body.rotation.z = w * 0.09; b.body.scale.set(p, p, p);                    // swells as it is about to burst
      b.spark.scale.set(f, f, f);
    },
    brute(b, A) {
      const w = walk(b, A, 0.4, 0.015), up = A.wind * A.wind * (3 - 2 * A.wind), sway = S(A.t * 2) * 0.06;
      b.body.rotation.x = 0.05 - 0.16 * up + 0.3 * A.strike;
      b.armL.rotation.x = w * 0.5 + sway - 2.7 * up + 0.5 * A.strike; b.armR.rotation.x = -w * 0.5 - sway - 2.7 * up + 0.5 * A.strike; // both fists overhead, then down
      b.armL.rotation.z = 0.12; b.armR.rotation.z = -0.12;
    },
    'Spider Queen'(b, A) {
      const w = A.t * 3 + A.ph, s = S(w), c = C(w);
      b.legsA.rotation.y = s * 0.07; b.legsB.rotation.y = -s * 0.07;
      b.legsA.position.y = Math.max(0, c) * 0.05; b.legsB.position.y = Math.max(0, -c) * 0.05;
      b.body.position.y = b.body.userData.y0 + S(A.t * 2) * 0.04 - 0.1 * A.wind;
      b.body.rotation.x = -0.14 * A.wind + 0.1 * A.dash;
    },
    'Orc Chieftain'(b, A) {
      const w = walk(b, A, 0.45, 0.015), br = S(A.t * 2.2);
      b.body.rotation.x = 0.06 - 0.16 * A.wind + 0.22 * A.dash;
      b.armL.rotation.x = w * 0.6 + br * 0.05 - 2.3 * A.wind; b.armR.rotation.x = -w * 0.6 - br * 0.05 - 2.3 * A.wind;
      b.armL.rotation.z = 0.16 + br * 0.03; b.armR.rotation.z = -0.16 - br * 0.03;
    },
    'Death Knight'(b, A) {
      const s = S(A.t * 1.4);
      b.body.rotation.z = s * 0.02; b.body.rotation.x = 0.03 + 0.05 * A.amp + 0.2 * A.dash - 0.08 * A.wind;
      b.body.position.y = 0.03 + S(A.t * 2.4) * 0.03;
      b.armR.rotation.x = s * 0.05 - 1.5 * A.wind;                                // lifts the greatsword to strike
    },
    'Demon Lord'(b, A) {
      const w = walk(b, A, 0.4, 0.015), br = S(A.t * 2);
      b.body.rotation.x = 0.04 - 0.12 * A.wind + 0.2 * A.dash;
      b.armL.rotation.x = w * 0.5 - 1.6 * A.wind; b.armR.rotation.x = -w * 0.5 - 1.6 * A.wind;
      b.armL.rotation.z = 0.14 + br * 0.03; b.armR.rotation.z = -0.14 - br * 0.03;
      b.flameL.rotation.z = S(A.t * 7) * 0.14; b.flameR.rotation.z = S(A.t * 7 + 2) * 0.14;
      b.flameL.scale.y = 1 + 0.18 * S(A.t * 11) + 0.6 * A.wind; b.flameR.scale.y = 1 + 0.18 * S(A.t * 11 + 1.7) + 0.6 * A.wind;
    },
    'Ancient Dragon'(b, A) {
      const beat = S(A.t * 2) * 0.14 + 0.25 * A.wind;
      trot(b, A, 0.2, 0.08);
      b.body.position.y = b.body.userData.y0 + S(A.t * 1.6) * 0.03;
      b.wingL.rotation.z = 0.38 + beat; b.wingR.rotation.z = -0.38 - beat;
      b.neck.rotation.y = S(A.t * 1.1) * 0.14; b.neck.rotation.x = S(A.t * 0.8) * 0.05 - 0.2 * A.wind + 0.3 * A.dash;
      b.head.rotation.x = 0.3 + 0.25 * A.wind;
      b.tail.rotation.y = S(A.t * 1.5) * 0.22; b.tail2.rotation.y = S(A.t * 1.5 - 0.9) * 0.3;
    },
    'Statue of God'(b, A) {
      b.body.rotation.z = S(A.t * 0.7) * 0.008; b.body.position.y = Math.abs(S(A.ph * 0.5)) * 0.02 * A.amp;
      b.eyes.scale.y = 1 + 0.35 * S(A.t * 2.5) + A.wind;                          // only the eyes stir
    },
  };

  // ---- Templates and instances ----
  const auraRing = new THREE.RingGeometry(1.4, 1.5, 40); auraRing.rotateX(-PI / 2);
  const auraDisc = new THREE.PlaneGeometry(3.6, 3.6); auraDisc.rotateX(-PI / 2);
  const keyFor = (kind, name) => kind === 'boss' ? 'boss:' + (BOSSES[name] ? name : 'Orc Chieftain') : (KINDS[kind] ? kind : 'melee');
  function template(key) {
    if (templates[key]) return templates[key];
    const boss = key.slice(0, 5) === 'boss:', name = boss ? key.slice(5) : key;
    const root = new THREE.Group(), inner = B(root, '', 0, 0, 0);
    inner.scale.setScalar((boss ? BOSS_SCALE[name] : KIND_SCALE[name]) || 1);
    (boss ? BOSSES : KINDS)[name](inner);
    bake(root);
    root.userData.h = new THREE.Box3().setFromObject(root).max.y;
    root.userData.anim = name;
    return (templates[key] = root);
  }
  // aura: 'ring' (elite, boss) or 'disc' (shadow) laid on the floor under the figure
  function make(key, aura, elite) {
    const t = template(key), fig = copy(t), meshes = [], bones = {};
    fig.traverse(o => {
      if (o.isMesh) { meshes.push(o); if (o.userData.role === 'elite') o.visible = !!elite; }
      else if (o.name) { bones[o.name] = o; o.userData.y0 = o.position.y; }
    });
    if (aura) { const a = new THREE.Mesh(aura === 'ring' ? auraRing : auraDisc, null); a.userData.role = 'aura'; a.position.y = 0.03; fig.add(a); meshes.push(a); }
    fig.userData = { meshes, bones, pal: null, pals: null, h: t.userData.h, anim: ANIM[t.userData.anim], phase: 0, amp: 0, lx: NaN, ly: 0, dx: 0, dy: 0, wound: false, cast: 0, aura: aura ? meshes[meshes.length - 1] : null };
    return fig;
  }
  // Legs follow the ground actually covered, so feet never slide
  function stride(ud, x, y, size, dt) {
    let d = 0;
    if (ud.lx === ud.lx) { ud.dx = x - ud.lx; ud.dy = y - ud.ly; d = Math.hypot(ud.dx, ud.dy); if (d > size * 3) d = 0; ud.phase += d / size * 2.1; }
    ud.lx = x; ud.ly = y;
    ud.amp += ((d > 0.01 ? 1 : 0) - ud.amp) * ease(dt, 9);
    return d;
  }
  function turn(o, target, k) { let d = target - o.rotation.y; d -= Math.round(d / (PI * 2)) * PI * 2; o.rotation.y += d * k; }
  const A = { t: 0, ph: 0, amp: 0, wind: 0, strike: 0, dash: 0 };

  // A Gilded Goblin (Gilded Rift) is the melee figure, in gold, over a soft round gold glow and with no ring. keyFor maps its kind 'flee' to melee.
  const gildedAura = auraMat(0xffcc33, 0.3, true);
  function forEnemy(e) {
    const boss = !!e.isBoss, col = e.color || '#ffffff', gilded = e.kind === 'flee';
    const fig = make(keyFor(boss ? 'boss' : e.kind, (e.def && e.def.name) || e.name), (boss || e.elite) ? 'ring' : gilded ? 'disc' : null, e.elite);
    fig.userData.pals = boss ? [bossPal(col, ''), bossPal(col, 'W'), bossPal(col, 'R')] : [enemyPal(col, e.elite, false), enemyPal(col, e.elite, true)];
    if (gilded) { // its own palettes (copies, the shared ones stay as they are) with the soft glow in place of the hard-edged disc, also in the hit flash
      fig.userData.pals = fig.userData.pals.map(p => Object.assign({}, p, { aura: gildedAura }));
      fig.userData.flash = Object.assign({}, flashPal(), { aura: gildedAura });
    }
    fig.rotation.order = 'YXZ';
    return fig;
  }
  const flat = new THREE.Vector3(), unlean = new THREE.Quaternion();
  function enemy(fig, e, dt, now) {
    const ud = fig.userData, sz = e.size || 14, grow = e.spawnT > 0 ? Math.max(0, 1 - e.spawnT / 0.55) : 1, k = sz * (0.5 + 0.5 * grow);
    const blink = (e.state === 'wind' || e.state === 'cwind') && S(now * 45) > 0;
    setPal(fig, e.hitFlash > 0 ? (ud.flash || flashPal()) : ud.pals[blink ? 1 : (e.isBoss && e.phase >= 2) ? 2 : 0]);
    fig.scale.set(k, k, k);
    fig.position.set(e.x, -(1 - grow) * ud.h * k, e.y);                            // spawning: it rises out of the floor
    if (e.facing && (e.facing.x || e.facing.y)) fig.rotation.y = Math.atan2(e.facing.x, e.facing.y);
    const rock = recoilOf(e); // struck: it leans away from the blow, squashes and springs upright (drawing only)
    if (rock) {
      const yaw = fig.rotation.y, dx = Math.cos(e.recoilA), dz = Math.sin(e.recoilA), c = Math.cos(yaw), s = Math.sin(yaw);
      fig.rotation.x = (dx * s + dz * c) * rock * 0.5; fig.rotation.z = -(dx * c - dz * s) * rock * 0.5;
      fig.scale.set(k * (1 + 0.12 * rock), k * (1 - 0.16 * rock), k * (1 + 0.12 * rock));
      fig.position.x += dx * rock * sz * 0.35; fig.position.z += dz * rock * sz * 0.35;
    } else { fig.rotation.x = 0; fig.rotation.z = 0; }
    if (ud.aura) ud.aura.quaternion.setFromUnitVectors(UP, flat.copy(UP).applyQuaternion(unlean.copy(fig.quaternion).invert()).multiply(fig.scale).normalize()); // the ring on the floor stays level while the body above it leans and squashes
    stride(ud, e.x, e.y, sz, dt);
    A.t = e.animT || 0; A.ph = ud.phase; A.amp = ud.amp; A.wind = 0; A.strike = 0; A.dash = (e.state === 'dash' || e.state === 'cdash') ? 1 : 0;
    if (e.isBoss) { ud.cast += (((e.state === 'cast' || e.state === 'swipe' || e.state === 'cwind' || e.state === 'spiral') ? 1 : 0) - ud.cast) * ease(dt, 7); A.wind = ud.cast; }
    else if (e.state === 'wind') { A.wind = 1 - clamp01(e.st / (WIND[e.kind] || 0.5)); ud.wound = true; }
    else if (ud.wound) { // just after the blow: the AI's cooldown tells how long ago it landed
      const s = e.kind === 'brute' ? (e.cd - 2.1) / 0.3 : e.kind === 'melee' ? (e.cd - 0.7) / 0.3 : 0;
      if (s > 0) A.strike = Math.min(1, s); else ud.wound = false;
    }
    ud.anim(ud.bones, A);
  }
  function forShadow(s) { return make(keyFor(s.kind, s.name), 'disc', s.grade === 'Elite'); }
  // fx, fy: the way the hunter faces, which a shadow standing in formation copies
  function shadow(fig, s, dt, berserk, fx, fy) {
    const ud = fig.userData, r = (s.kind === 'boss' ? 28 : s.grade === 'Elite' ? 16 : 12) * (s.atkT > 0 ? 1.15 : 1);
    const p = s.riseT > 0 ? 1 - s.riseT / s.riseDur : 1;                              // climbing out of the floor, the way an enemy rises when it spawns
    setPal(fig, shadowPal(berserk));
    fig.scale.set(r, r, r); fig.position.set(s.x, s.riseT > 0 ? -(1 - p) * ud.h * r : 0, s.y);
    const d = stride(ud, s.x, s.y, r, dt);
    let tx = fx, ty = fy;
    if (s.facing && s.facing.y) { tx = s.facing.x; ty = s.facing.y; }              // fighting: it faces its target
    else if (d > 0.6) { tx = ud.dx; ty = ud.dy; }                                  // falling in: it faces the way it walks
    if (tx || ty) turn(fig, Math.atan2(tx, ty), ease(dt, 10));
    A.t = s.animT || 0; A.ph = ud.phase; A.amp = ud.amp; A.wind = 0; A.dash = 0; A.strike = s.atkT > 0 ? Math.min(1, s.atkT / 0.18) : 0;
    ud.anim(ud.bones, A);
  }

  // ---- The hunter: one figure with materials of its own (it is tinted as a whole), in the units of the 2D drawing (48 tall) ----
  const CYAN = (typeof COLORS !== 'undefined' && COLORS.primary) ? COLORS.primary : '#00d4ff';
  const HUE = { vest: 0x2b2a58, trim: 0x3d3c78, pants: 0x32325a, boot: 0x15131f, sole: 0x262438, skin: 0x54407a, wrap: 0x7a72b4, wrapLine: 0x3f3a6c, hair: 0x0d0915, strap: 0x0c0a16, pommel: 0x6b4a3a, steel: 0xd4d6ea };
  const HM = {}, HB = {};
  const CM = {}, CB = {};
  for (const k in HUE) HM[k] = new THREE.MeshStandardMaterial({ color: HUE[k], roughness: 0.7 });
  HM.hair.roughness = 1; HM.hair.userData.matt = true;                             // hair mirrors nothing and has no rim of light
  HM.glow = new THREE.MeshBasicMaterial({ color: CYAN });                           // the zip line
  HM.eye = new THREE.MeshBasicMaterial({ color: 0xaaeeff });
  HM.blade = new THREE.MeshStandardMaterial({ color: 0xd4d6ea, roughness: 0.3, emissive: 0xaaddff, emissiveIntensity: 0.35 });
  HM.edge = new THREE.MeshBasicMaterial({ color: 0xaaddff });                       // the line of light down each blade
  (function buildHunter() {
    const hb = (parent, name, x, y, z) => (HB[name] = B(parent, name, x, y, z));
    const hip = hb(hunterGroup, 'hip', 0, 18.4, 0), chest = hb(hip, 'chest', 0, 2.2, 0), head = hb(chest, 'head', 0, 22.9, 0);
    P(hip, cyl(1.08), 'pants', 7.4, 3.4, 5.2, 0, 0.4, 0);
    P(hip, cyl(), 'strap', 8.3, 1.5, 5.9, 0, 1.9, 0);                              // belt and buckle
    P(hip, box(), 'steel', 1.3, 1.5, 0.5, 1.0, 1.9, 2.9);
    P(chest, cyl(1.36), 'vest', 7.6, 13.6, 5.0, 0, 6.8, 0);                        // combat vest
    P(chest, cyl(1.18), 'vest', 5.4, 3.8, 5.4, 0, 15.3, -0.2);                     // high collar
    P(chest, cyl(), 'skin', 2.6, 4, 2.6, 0, 16.5, 0);                              // neck
    P(chest, box(), 'glow', 0.6, 13, 0.4, 0, 6.9, 3.08, 0.066);                    // glowing zip line, up the vest and the collar
    P(chest, box(), 'glow', 0.6, 3.4, 0.4, 0, 15.3, 2.86, 0.13);
    for (const s of [1, -1]) {
      P(chest, sph(), 'vest', 4.6, 3.6, 5.2, s * 4.6, 12.6, 0);                    // shoulder of the vest
      P(chest, box(), 'trim', 2.6, 2.6, 0.6, s * 2.2, 10, 2.85); P(chest, box(), 'trim', 2.5, 2.2, 0.6, s * 2.1, 3.6, 2.4); // pockets
      P(head, box(), 'eye', 1.8, 0.8, 0.6, s * 1.8, 0.2, 4.2);                     // glowing eyes
      const L = s > 0 ? 'L' : 'R';
      const arm = hb(chest, 'arm' + L, s * 5.7, 12.6, 0), fore = hb(arm, 'fore' + L, 0, -7, 0), sw = hb(fore, 'sword' + L, 0, -6.9, 0);
      arm.rotation.order = 'YXZ';
      P(arm, sph(), 'skin', 3.8, 3.8, 3.8, 0, 0, 0); P(arm, cyl(1.15), 'skin', 3.2, 7, 3.2, 0, -3.5, 0);
      P(fore, cyl(1.1), 'wrap', 3.0, 6.5, 3.0, 0, -3.25, 0);                       // wrapped forearm
      for (let i = 1; i <= 3; i++) P(fore, cyl(), 'wrapLine', 3.25, 0.4, 3.25, 0, -1.6 * i, 0, 0, 0, 0.12);
      P(fore, sph(), 'skin', 2.9, 2.9, 2.9, 0, -6.9, 0);                           // hand
      P(sw, cyl(1, 6), 'strap', 0.95, 3.4, 0.95, 0, -0.3, 0);                      // a short sword: grip, pommel, oval guard, blade and point
      P(sw, sph(), 'pommel', 1.5, 1.5, 1.5, 0, -2.3, 0);
      P(sw, sph(), 'strap', 4.2, 1.0, 1.8, 0, 1.7, 0);
      P(sw, box(), 'blade', 1.9, 16, 0.5, 0, 10.2, 0); P(sw, cone(4), 'blade', 1.9, 5, 0.5, 0, 20.7, 0);
      P(sw, box(), 'edge', 0.35, 15, 0.62, 0, 10, 0);
      const leg = hb(hip, 'leg' + L, s * 2.3, 0, 0), shin = hb(leg, 'shin' + L, 0, -9, 0);
      P(leg, cyl(0.86), 'pants', 4.7, 9.4, 4.9, 0, -4.5, 0);                       // baggy trousers...
      P(shin, sph(), 'pants', 5.2, 5.6, 5.4, 0, -2.2, 0);                          // ...bloused over the boot top
      P(shin, cyl(0.92), 'boot', 3.3, 5.6, 3.5, 0, -6.2, 0); P(shin, cyl(), 'sole', 3.8, 0.9, 4.0, 0, -4.4, 0);
      P(shin, box(), 'boot', 3.3, 2.3, 6.6, 0, -8.25, 1.5); P(shin, box(), 'sole', 3.5, 0.6, 6.8, 0, -9.15, 1.5);
    }
    P(head, sph(), 'skin', 9.0, 9.4, 9.0, 0, 0, 0);
    P(head, sph(), 'hair', 9.7, 7.8, 9.8, 0, 1.2, -0.9);                           // hair: a close cap, hidden under thick overlapping locks that lie back and out: [x, y, z, thickness, length, tilt forward, tilt sideways]
    for (const [x, y, z, w, h, rx, rz] of [[0.3, 5.0, 0.6, 5.0, 6.6, -0.35, -0.1], [-2.4, 4.4, 1.6, 4.4, 6.0, 0.25, 0.5], [2.6, 4.2, 1.4, 4.4, 5.6, 0.2, -0.65], [-1.2, 4.2, 3.4, 3.6, 5.2, 1.15, 0.3], [1.5, 4.1, 3.3, 3.4, 4.8, 1.1, -0.35],
      [4.2, 2.4, -0.8, 4.4, 6.0, -0.4, -1.35], [-4.2, 2.4, -0.8, 4.4, 6.0, -0.4, 1.35], [2.2, 4.4, -2.6, 4.8, 6.6, -0.9, -0.55], [-2.2, 4.4, -2.6, 4.8, 6.6, -0.95, 0.55], [0, 3.2, -4.4, 5.0, 6.8, -1.45, 0],
      [3.2, 0.6, -3.4, 4.2, 5.8, -1.8, -0.7], [-3.2, 0.6, -3.4, 4.2, 5.8, -1.8, 0.7], [0, -0.6, -4.4, 4.6, 5.8, -2.2, 0]]) P(head, cone(5), 'hair', w, h, w, x, y, z, rx, 0, rz);
    bake(hunterGroup);
    hunterGroup.traverse(o => { if (o.isMesh) o.material = HM[o.userData.role]; });
    hunterGroup.scale.setScalar(1.25);
  })();

  // 5. The original stick figure: cyan limbs and outline, a dark body and cape, one blade in the right hand
  (function buildClassic() {
    CM.line = new THREE.MeshBasicMaterial({ color: CYAN });
    CM.rim = new THREE.MeshBasicMaterial({ color: CYAN, side: THREE.BackSide });
    CM.body = new THREE.MeshBasicMaterial({ color: 0x0b1020 });
    CM.eye = new THREE.MeshBasicMaterial({ color: 0xaaeeff });
    CM.cape = new THREE.MeshBasicMaterial({ color: 0x0a0a18, side: THREE.DoubleSide });
    CM.core = new THREE.MeshBasicMaterial({ color: 0xffffff });
    CM.glow = new THREE.MeshBasicMaterial({ color: 0xaaddff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    CB.root = new THREE.Group(); CB.root.visible = false; hunterGroup.add(CB.root);
    CB.hip = B(CB.root, 'hip', 0, 16, 0);
    const legGeo = new THREE.CylinderGeometry(1.3, 1.3, 16, 8), armGeo = new THREE.CylinderGeometry(1.2, 1.2, 13, 8);
    CB.legL = B(CB.hip, 'legL', 1.6, 0, 0); CB.legR = B(CB.hip, 'legR', -1.6, 0, 0);
    const legL = new THREE.Mesh(legGeo, CM.line); legL.position.y = -8; CB.legL.add(legL);
    const legR = new THREE.Mesh(legGeo, CM.line); legR.position.y = -8; CB.legR.add(legR);
    const torsoGeo = new THREE.CylinderGeometry(4.5, 3, 18, 8);
    const torso = new THREE.Mesh(torsoGeo, CM.body); torso.position.y = 8; CB.hip.add(torso);
    const torsoRim = new THREE.Mesh(torsoGeo, CM.rim); torsoRim.position.y = 8; torsoRim.scale.set(1.12, 1.04, 1.12); CB.hip.add(torsoRim);
    const head = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 12), CM.body); head.position.y = 26; CB.hip.add(head);
    const headRim = new THREE.Mesh(new THREE.SphereGeometry(7.7, 16, 12), CM.rim); headRim.position.y = 26; CB.hip.add(headRim);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(5, 1.6, 0.6), CM.eye); eye.position.set(0, 25.5, 6.9); CB.hip.add(eye);
    CB.armL = B(CB.hip, 'armL', 4.6, 16, 0); CB.armR = B(CB.hip, 'armR', -4.6, 16, 0);
    CB.armL.rotation.order = 'YXZ'; CB.armR.rotation.order = 'YXZ';
    const armL = new THREE.Mesh(armGeo, CM.line); armL.position.y = -6.5; CB.armL.add(armL);
    const armR = new THREE.Mesh(armGeo, CM.line); armR.position.y = -6.5; CB.armR.add(armR);
    CB.blade = B(CB.armR, 'blade', 0, -13, 0);
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.8, 19, 0.5), CM.core); core.position.y = 10; CB.blade.add(core);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(3.2, 19, 1.6), CM.glow); glow.position.y = 10; CB.blade.add(glow);
    const capeGeo = new THREE.PlaneGeometry(9, 20); capeGeo.translate(0, -10, 0);
    CB.cape = B(CB.hip, 'cape', 0, 16, -3.2); CB.cape.add(new THREE.Mesh(capeGeo, CM.cape));
  })();

  // 0 = as he is (in his worn title hue, or cyan), 1 = struck (red for an instant), 2 = awakened (violet). The blades take the colour of the weapon carried.
  let tintNow = -1, hueNow = '', bladeNow = '';
  function tintHunter(state, blade, hue) {
    if (state !== tintNow || hue !== hueNow) {
      tintNow = state; hueNow = hue;
      const glow = state === 1 ? 0xff2222 : state === 2 ? 0xbb66ff : (hue || CYAN);
      for (const k in HUE) { const m = HM[k]; m.emissive.set(state ? glow : HUE[k]); m.emissiveIntensity = state === 1 ? 0.9 : state === 2 ? 0.55 : 0.45; }
      HM.glow.color.set(glow).multiplyScalar(LOOK3D.all.hunterGlow); HM.eye.color.set(state === 1 ? 0xff5555 : state === 2 ? 0xff66ff : 0xaaeeff);
      CM.line.color.set(glow); CM.rim.color.set(glow);
      CM.eye.color.set(state === 1 ? 0xff5555 : state === 2 ? 0xff66ff : 0xaaeeff);
      CM.cape.color.set(state === 2 ? 0x1a0633 : 0x0a0a18);
    }
    if (blade !== bladeNow) { bladeNow = blade; HM.edge.color.set(blade).multiplyScalar(LOOK3D.all.edge); HM.blade.emissive.set(blade); CM.glow.color.set(blade); }
  }
  // Pose: swings are positive forwards. l/r = left/right; A arm, Y arm sweep, E elbow, W wrist (blade angle), L leg
  const HP = { lA: 0.2, rA: 0.1, lY: 0, rY: 0, lE: 0.7, rE: 0.7, lW: 1.5, rW: 1.5, lL: 0, rL: 0, lean: 0, bob: 0, twist: 0 }, HT = Object.assign({}, HP);
  const knee = a => 0.12 + (a < 0 ? -a * 0.9 : a * 0.5);
  function poseHunter(p, dt) {
    const t = p.animT || 0, T = HT;
    const anim = p.atkT > 0 ? (p.anim === 'dash' ? 'dash' : 'attack') : p.dodgeT > 0 ? 'dash' : p.moving ? 'run' : 'idle';
    T.lY = T.rY = T.twist = 0;
    if (anim === 'run') {
      const w = S(t * 13);
      T.lA = w * 0.7; T.rA = -w * 0.7; T.lL = -w * 0.65; T.rL = w * 0.65; T.lE = T.rE = 0.9; T.lW = T.rW = 1.6; T.lean = 0.16; T.bob = -Math.abs(w) * 1.3;
    } else if (anim === 'attack') { // a level cut across the front, in the direction the game sweeps its slash arc; the twin blades take turns
      const k = p.atkDur ? clamp01(1 - p.atkT / p.atkDur) : 0, d = p.atkDir < 0 ? -1 : 1, yaw = d * (0.5 - k) * 2.5;
      T.twist = yaw * 0.4; T.lean = 0.2 * (1 - k); T.bob = -0.8; T.lL = 0.45 * d; T.rL = -0.4 * d;
      if (d > 0) { T.lA = 1.4; T.lY = yaw; T.lE = 0.12; T.lW = 2.75; T.rA = -0.5; T.rE = 0.9; T.rW = 1.4; }
      else { T.rA = 1.4; T.rY = yaw; T.rE = 0.12; T.rW = 2.75; T.lA = -0.5; T.lE = 0.9; T.lW = 1.4; }
    } else if (anim === 'dash') { // a dodge or a dash strike: bent low, arms and blades swept back
      T.lA = T.rA = -1.0; T.lE = T.rE = 0.25; T.lW = T.rW = 2.6; T.lL = 0.75; T.rL = -0.5; T.lean = 0.5; T.bob = -2;
    } else { // standing: breathing, both blades held forward, one higher than the other (upright, a blade crosses the face from some angles)
      const b = S(t * 1.5) * 0.05;
      T.lA = 0.22 + b; T.rA = 0.12 - b; T.lE = 0.75; T.rE = 0.6; T.lW = 1.95; T.rW = 2.3; T.lL = 0.17; T.rL = -0.13; T.lean = 0.03; T.bob = S(t * 2) * 0.5;
    }
    const k = dt > 0 ? 1 - Math.exp(-dt * 26) : 1;
    for (const key in T) HP[key] += (T[key] - HP[key]) * k;
    HB.hip.position.y = 18.4 + HP.bob; HB.hip.rotation.x = HP.lean; HB.chest.rotation.y = HP.twist;
    HB.armL.rotation.set(-HP.lA, HP.lY, 0.1); HB.armR.rotation.set(-HP.rA, HP.rY, -0.1);
    HB.foreL.rotation.x = -HP.lE; HB.foreR.rotation.x = -HP.rE; HB.swordL.rotation.x = HP.lW; HB.swordR.rotation.x = HP.rW;
    HB.legL.rotation.x = -HP.lL; HB.legR.rotation.x = -HP.rL; HB.shinL.rotation.x = knee(HP.lL); HB.shinR.rotation.x = knee(HP.rL);
    poseClassic(p, dt);
  }

  // 6. The stick figure follows the same eased pose: legs, the one blade in the right hand, and a cape that trails behind
  function poseClassic(p, dt) {
    CB.hip.position.y = 16 + HP.bob; CB.hip.rotation.x = HP.lean; CB.hip.rotation.y = HP.twist;
    CB.legL.rotation.x = -HP.lL; CB.legR.rotation.x = -HP.rL;
    const swing = HP.lA > HP.rA, atk = p.atkT > 0 && p.anim !== 'dash';
    const rA = atk && swing ? HP.lA : HP.rA, rY = atk && swing ? HP.lY : HP.rY, rW = atk && swing ? HP.lW : HP.rW;
    const lA = atk && swing ? HP.rA : HP.lA, lY = atk && swing ? HP.rY : HP.lY;
    CB.armR.rotation.set(-rA, rY, -0.1); CB.armL.rotation.set(-lA, lY, 0.1); CB.blade.rotation.x = rW;
    const fast = p.moving || p.dodgeT > 0;
    const want = (fast ? 0.6 : 0.15) + Math.sin((p.animT || 0) * (fast ? 14 : 3)) * 0.06;
    const k = dt > 0 ? 1 - Math.exp(-dt * 26) : 1;
    CB.cape.rotation.x += (want - CB.cape.rotation.x) * k;
  }

  // 8. The System menu swaps between the new hunter and the classic stick figure
  let lookClassic = null;
  function setLook(classic) {
    if (classic === lookClassic) return;
    lookClassic = classic;
    HB.hip.visible = !classic;
    CB.root.visible = classic;
  }

  // Figures cast and catch shadows; the light laid on the floor under them does neither
  function shade(fig) { fig.traverse(o => { if (o.isMesh && o.userData.role !== 'aura') { o.castShadow = true; o.receiveShadow = true; } }); return fig; }
  hunterGroup.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) edged(o.material); }); shade(HB.hip); shade(CB.root);
  return { forEnemy: e => shade(forEnemy(e)), enemy, forShadow: s => shade(forShadow(s)), shadow, tintHunter, poseHunter, setLook, turn, ease, rim, mirror, sample: flags => mat(0xffffff, 0xffffff, 0.75, 0, flags) };
})();

Air3D.makeSky(scene); Air3D.makeDust(scene);

// Shared geometries
const geoProjectile = new THREE.SphereGeometry(1, 10, 10), geoOrb = new THREE.SphereGeometry(6, 12, 12);
const geoGear = new THREE.OctahedronGeometry(8, 0), geoRemnant = new THREE.ConeGeometry(7, 14, 12);
const geoBoxCore3D = new THREE.SphereGeometry(3.6, 12, 10), geoBox3D = new THREE.BoxGeometry(22, 16, 22), geoBoxLid3D = new THREE.BoxGeometry(22, 3, 22), edgesBox3D = new THREE.EdgesGeometry(geoBox3D), edgesLid3D = new THREE.EdgesGeometry(geoBoxLid3D);
const GEAR_HEX3D = [0xcfd8e3, 0x4aa8ff, 0xbb66ff, 0xffcc33]; // by rarity

// Entity tracking maps
const enemyMeshes = new Map(), shadowMeshes = new Map(), projectileMeshes = new Map();
const orbMeshes = new Map(), remnantMeshes = new Map(), telegraphMeshes = new Map(), zoneMeshes = new Map();
const boxMeshes = new Map();
const seenFigures = new Set(); // the enemies, then the shadows, drawn this frame; reused so a frame allocates nothing for them

// 6. A soft dark disc on the floor under the hunter, every living enemy and every shadow soldier, so nobody floats
const groundShadows3D = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: contactTex3D(), transparent: true, opacity: 0.45, depthWrite: false }), 160);
groundShadows3D.renderOrder = -1; hunterGlow3D.renderOrder = -2; // over his pool of light, under every warning
groundShadows3D.frustumCulled = false;
groundShadows3D.count = 0;
groundShadows3D.userData.dummy = new THREE.Object3D();
scene.add(groundShadows3D);

// A dark pool on the floor under each shadow soldier while it climbs out (ARISE)
const risePools3D = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x120022, alphaMap: glowTex3D(), transparent: true, opacity: 0.85, depthWrite: false }), 40);
risePools3D.frustumCulled = false;
risePools3D.count = 0;
risePools3D.userData.dummy = new THREE.Object3D();
scene.add(risePools3D);

function disposeNode(node) {
  scene.remove(node);
  const free = n => {
    if (n.geometry && n.userData?.disposeGeom) n.geometry.dispose();
    if (n.material && !n.material.userData?.shared) {
      (Array.isArray(n.material) ? n.material : [n.material]).forEach(retire3D);
    }
    if (n.userData?.mat && n.userData.mat !== n.material) retire3D(n.userData.mat);
    if (n.userData?.ringMat) retire3D(n.userData.ringMat);
    if (n.children) for (const c of n.children) free(c);
  };
  free(node);
}

function pruneMap(map, activeSet) {
  for (const [obj, mesh] of map) {
    if (!activeSet.has(obj)) { disposeNode(mesh); map.delete(obj); }
  }
}

const raycaster = new THREE.Raycaster();
const mouseVec = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const rayHit = new THREE.Vector3();

window.mouseWorld3D = function() {
  if (typeof mouse === 'undefined' || typeof W === 'undefined' || !W || !H) {
    return { x: (typeof player !== 'undefined' && player) ? player.x : 0, y: (typeof player !== 'undefined' && player) ? player.y : 0 };
  }
  mouseVec.x = (mouse.x / W) * 2 - 1; mouseVec.y = -(mouse.y / H) * 2 + 1;
  raycaster.setFromCamera(mouseVec, camera3D);
  const hit = raycaster.ray.intersectPlane(groundPlane, rayHit);
  if (hit) return { x: rayHit.x, y: rayHit.z };
  const o = raycaster.ray.origin, r = raycaster.ray.direction, l = Math.hypot(r.x, r.z) || 1; // above the horizon the pointer never meets the floor: a point far off the way it points
  return { x: o.x + r.x / l * 1500, y: o.z + r.z / l * 1500 };
};

let lastW = 0, lastH = 0, lastDrawTime = 0;

function lens3D(fov, near) {
  if (camera3D.fov === fov && camera3D.near === near) return;
  camera3D.fov = fov; camera3D.near = near; camera3D.updateProjectionMatrix();
}

// One frame of the camera in a gate: the player's own turns, the view's, then where the camera stands, how tall the walls are and which of them fade
function stepCamera3D(dt) {
  if (dungeon !== viewRun) enterView();
  if (!paused) {
    const lx = padLook.x, ly = padLook.y; // the right stick: a light push turns slowly
    if (settings.view === 'shoulder') {
      if (keys['z']) { turnedByHand(); view3D.yaw += 2.2 * dt; } // raising yaw turns the view to the left
      if (keys['c']) { turnedByHand(); view3D.yaw -= 2.2 * dt; }
      if (lx || ly) { turnedByHand(); view3D.yaw -= lx * Math.abs(lx) * 2.8 * dt; view3D.tilt += ly * 1.4 * dt; }
    } else {
      if (keys['z']) { turnedByHand(); view3D.yaw -= 1.8 * dt; }
      if (keys['c']) { turnedByHand(); view3D.yaw += 1.8 * dt; }
      if (lx || ly) { turnedByHand(); view3D.yaw -= lx * Math.abs(lx) * 2.2 * dt; view3D.pitch = Math.max(0.35, Math.min(1.25, view3D.pitch + ly * dt)); }
    }
  }
  stepView(dt);

  const camX = camera.x, camY = camera.y, sh = camera.shake ? camera.shake : 0;
  const sx = sh ? (Math.random() * 2 - 1) * sh : 0, sy = sh ? (Math.random() * 2 - 1) * sh : 0;
  const cp = Math.cos(view3D.pitch), hd = view3D.dist * cp, k = smooth01(view3D.mix);
  if (k === 0) { // the high view, to the last digit
    camera3D.position.set(camX + Math.sin(view3D.yaw)*hd + sx, 20 + Math.sin(view3D.pitch)*view3D.dist + sy, camY + Math.cos(view3D.yaw)*hd);
    camera3D.lookAt(camX, 20, camY);
    lens3D(50, 10);
  } else {
    const s = view3D.shape, d = s.dist * view3D.zoom * view3D.pull, r = shoulderRig(view3D.px, view3D.py, view3D.yaw, s.pitch + view3D.tilt, d, view3D.side);
    const q = lerp(1, d / 500, k); // closer in, the same shake would throw the picture further
    camera3D.position.set(lerp(camX + Math.sin(view3D.yaw)*hd, r.ex, k) + sx*q, lerp(20 + Math.sin(view3D.pitch)*view3D.dist, r.eh, k) + sy*q, lerp(camY + Math.cos(view3D.yaw)*hd, r.ey, k));
    camera3D.lookAt(lerp(camX, r.lx, k), lerp(20, r.lh, k), lerp(camY, r.ly, k));
    lens3D(lerp(50, s.fov, k), lerp(10, view3D.near, k));
  }
  viewYaw = view3D.yaw;
  raiseWalls(k);
  fadeWalls3D(Math.min(1, dt * 8)); sortWalls3D();
}

// One picture: with the glow on HIGH, plainly on LOW. If the glow fails the page goes to LOW and this very frame is drawn again
function present3D(w, h, dpr) {
  if (isHigh()) {
    const fl = FLASH_SCALE[settings.flashes] ?? 1, calm = LOOK3D.all.bloomCalm + (1 - LOOK3D.all.bloomCalm) * fl;
    if (Post3D.render(scene, camera3D, Light3D.look, calm, Math.round(w * dpr), Math.round(h * dpr))) { freeRetired3D(); return; }
    Gfx.broken = 'glow'; setGraphics3D('low');
  }
  renderer.render(scene, camera3D); freeRetired3D();
}

// The light of one frame: the lights near the hunter, his shadow box, the fog for the camera in use, and the clocks of flame, dust and shaft
function stepLight3D(dt, clk, w, h, dpr) {
  const A = LOOK3D.all, k = Light3D.look, high = isHigh(), m = smooth01(view3D.mix), U = Stone3D.U, wave = 1 + A.flicker * 0.5 * Math.sin(clk * 7);
  Air3D.T.value = clk;
  U.uTorch.value.set(k.torch).multiplyScalar(k.bake * wave * (high ? 1 : A.lowBake)); U.uShaft.value.set(k.shaft).multiplyScalar(A.roofBake);
  scene.fog.near = lerp(A.far.high[0], A.far.shoulder[0], m); scene.fog.far = lerp(A.far.high[1], A.far.shoulder[1], m);
  if (shaftMat3D) { shaftMat3D.uniforms.uK.value = lerp(0.55, 1, m); stepShafts3D(dt); }
  Air3D.sky.position.copy(camera3D.position).setY(camera3D.position.y - 60);
  if (!high) return;
  Light3D.step(player.x, player.y, dt, clk);
  Light3D.follow(player.x, player.y, -Math.sin(view3D.yaw) * m, -Math.cos(view3D.yaw) * m);
  const u = Air3D.dust.material.uniforms; u.uAt.value.set(player.x, 0, player.y); u.uS.value = h * dpr / (2 * Math.tan(camera3D.fov * Math.PI / 360));
  Light3D.pool.forEach((p, i) => u.uL.value[i].set(p.l.position.x, p.l.position.y, p.l.position.z, p.l.intensity));
}

function draw() {
  const now = performance.now();
  gfxWatch(lastDrawTime ? now - lastDrawTime : 0, gameState === 'DUNGEON' && !paused);
  const dt = lastDrawTime ? Math.min((now - lastDrawTime) / 1000, 0.05) : 0;
  lastDrawTime = now;

  const curW = typeof W !== 'undefined' ? W : window.innerWidth;
  const curH = typeof H !== 'undefined' ? H : window.innerHeight;
  const curDPR = typeof DPR !== 'undefined' ? DPR : (window.devicePixelRatio || 1);
  if (curW !== lastW || curH !== lastH) {
    lastW = curW; lastH = curH;
    renderer.setPixelRatio(curDPR); renderer.setSize(curW, curH);
    camera3D.aspect = curW / (curH || 1); camera3D.updateProjectionMatrix();
    view3D.aspect = camera3D.aspect; view3D.shape = shoulderShape(view3D.aspect);
  }

  if (gfxWanted() !== Gfx.level) setGraphics3D(gfxWanted());

  if (typeof gameState === 'undefined' || gameState !== 'DUNGEON' || typeof dungeon === 'undefined' || !dungeon) {
    view3D.yaw = 0; viewYaw = 0;
    viewRun = null; view3D.mix = 0; view3D.vel = 0; view3D.swing = null; lens3D(50, 10); raiseWalls(0); // nothing of the shoulder view stays behind
    hunterGroup.visible = false;
    hunterGlow3D.visible = false;
    groundShadows3D.count = 0;
    risePools3D.count = 0;
    const emptySet = new Set();
    [enemyMeshes, shadowMeshes, projectileMeshes, orbMeshes, remnantMeshes, boxMeshes, telegraphMeshes, zoneMeshes].forEach(m => pruneMap(m, emptySet));
    waitKey3D = '';
    if (retireAll3D) { clearFloorAndWalls(); lastStructKey = ''; lastStateKey = ''; freeRetired3D(); } // the graphics level was changed here: free the last room and its textures now
    if (gameState === 'HUB' && player) {
      const open = GATE_DEFS.filter(d => player.level >= d.reqLevel), picks = [];
      if (warm3DGate && player.level >= warm3DGate.reqLevel) picks.push(warm3DGate);
      for (let i = open.length - 1; i >= 0 && picks.length < 2; i--) if (!picks.includes(open[i])) picks.push(open[i]);
      const a = performance.now();
      for (let i = 0, g = 0; g < picks.length && i < 80 && performance.now() - a < 10; i++) {
        const k = picks[g].id + Gfx.level;
        if (warmed3D.has(k) || !warm3D(picks[g])) g++;
      }
    }
    renderer.render(noRoom3D, camera3D); // the hub is an opaque picture on the canvas above: the last room, its shadows and its lights are not drawn behind it
    drawFx3D();
    return;
  }

  // Phones hide the hint line, so say once per visit how the view turns
  if (!viewTouch.told && typeof isMobile !== 'undefined' && isMobile && typeof toast === 'function') {
    viewTouch.told = true; toast(settings.view === 'shoulder' ? 'DRAG: LOOK AROUND · PINCH: ZOOM' : 'TWO FINGERS: TURN THE VIEW · PINCH: ZOOM', 'blue', 4500);
  }

  stepCamera3D(dt);

  const clk = typeof clock !== 'undefined' ? clock : now / 1000;
  if (ventGlowMat3D) ventGlowMat3D.opacity = 0.5 + 0.25 * Math.sin(clk * 1.5); // the vents breathe, slowly

  // Floor and walls are rebuilt when the arena size, the layout, a door, the wave or the wall colour changes
  const curArenaW = typeof arenaW !== 'undefined' ? arenaW : 1400;
  const curArenaH = typeof arenaH !== 'undefined' ? arenaH : 1000;
  const curLine = (dungeon.gate && dungeon.gate.theme && dungeon.gate.theme.line)
    ? dungeon.gate.theme.line
    : ((typeof COLORS !== 'undefined' && COLORS.primary) ? COLORS.primary : '#00d4ff');
  const L3 = (typeof layout !== 'undefined') ? layout : null;
  const structKey = (L3 ? 'L' + L3.seed + '|' + curLine : 'A' + curArenaW + 'x' + curArenaH + '|' + curLine) + '|' + gateId3D() + '|' + Gfx.level;
  const stateKey = L3 ? L3.lock + '|' + dungeon.wave + '|' + dungeon.maxWaves + '|' + L3.cleared : '';
  if (structKey !== lastStructKey || L3 !== lastLayoutRef || (!L3 && !floorMesh)) {
    if (!retireAll3D) { // wait for cold stone and shaders in slices rather than stalling a frame, unless graphics level just changed
      if (waitKey3D !== structKey) { waitKey3D = structKey; waitStart3D = Date.now(); }
      const id = gateId3D(), fine = isHigh(), t0 = performance.now();
      let ready = Stone3D.some(id, fine);
      while (!ready && performance.now() - t0 < 12) ready = Stone3D.some(id, fine);
      if (ready && shadersWarm3D !== Gfx.level && !Gfx.broken) {
        shaderGate3D = id; if (!shaderRun3D) shaderRun3D = warmShaders3D();
        while (shaderRun3D && performance.now() - t0 < 12) {
          if (shaderRun3D.next().done) { shaderRun3D = null; if (!Gfx.broken) shadersWarm3D = Gfx.level; break; }
          if (Gfx.broken) { shaderRun3D.return(); shaderRun3D = null; break; }
        }
      }
      if ((!ready || shadersWarm3D !== Gfx.level) && !Gfx.broken && Date.now() - waitStart3D < 1000) { renderer.render(noRoom3D, camera3D); drawFx3D(); freeRetired3D(); return; }
      if (shaderRun3D) { shaderRun3D.return(); shaderRun3D = null; }
    }
    waitKey3D = '';
    lastStructKey = structKey; lastStateKey = stateKey; lastLayoutRef = L3;
    if (L3) rebuildLayout3D(curLine); else rebuildFloorAndWalls(curArenaW, curArenaH, curLine);
    raiseWalls(smooth01(view3D.mix)); // new walls start low and solid: in the shoulder view they stand right from the first frame
    if (view3D.mix > 0.5) fadeWalls3D(1);
    sortWalls3D();
    if (isHigh()) Light3D.settle(player.x, player.y, clk);
  } else if (L3 && stateKey !== lastStateKey) {
    lastStateKey = stateKey;
    clearDoors3D();
    buildDoors3D();
  }
  stepLight3D(dt, clk, curW, curH, curDPR);

  // Hunter
  if (typeof player !== 'undefined' && player) {
    hunterGroup.position.set(player.x, 0, player.y);
    if (player.facing && (player.facing.x || player.facing.y)) Fig.turn(hunterGroup, Math.atan2(player.facing.x, player.facing.y), Fig.ease(dt, 22));
    const CYAN = (typeof COLORS !== 'undefined' && COLORS.primary) ? COLORS.primary : '#00d4ff';
    const ult = player.ultT > 0, hue = typeof hunterHue === 'function' ? hunterHue(player) : CYAN;
    Fig.tintHunter(player.hitFlash > 0 ? 1 : ult ? 2 : 0,
      ult ? '#dd88ff' : ((typeof WEAPONS !== 'undefined' && WEAPONS[player.weapon]) ? WEAPONS[player.weapon].color : '#aaddff'), hue);
    Fig.setLook(typeof settings !== 'undefined' && settings.hunter === 'classic');
    Fig.poseHunter(player, dt);
    hunterGroup.visible = !(dungeon.state === 'dead')
      && !(player.inv > 0 && player.dodgeT <= 0 && player.hitFlash <= 0 && Math.sin(clock * 40) < -0.3); // 7. i-frames: the hunter blinks out
    hunterLight.position.set(player.x, LOOK3D.all.hunter.high, player.y);
    hunterLight.color.set(ult ? 0xbb66ff : hue);
    const gR = ult ? 120 : 64; // 8. the pool of light under his feet: violet and twice as wide while Awakened
    hunterGlow3D.visible = dungeon.state !== 'dead';
    hunterGlow3D.position.set(player.x, 0.7, player.y);
    hunterGlow3D.scale.set(gR, 1, gR);
    hunterGlow3D.material.color.set(ult ? 0x8844ff : hue);
    hunterGlow3D.material.opacity = ult ? 0.6 : 0.35;
  } else {
    hunterGroup.visible = false;
    hunterGlow3D.visible = false;
  }

  // Enemies
  const gameClock = typeof clock !== 'undefined' ? clock : now / 1000;
  seenFigures.clear();
  for (const e of (enemies || [])) {
    if (!e || e.alive === false) continue;
    seenFigures.add(e);
    let m = enemyMeshes.get(e);
    if (!m) { m = Fig.forEnemy(e); scene.add(m); enemyMeshes.set(e, m); }
    Fig.enemy(m, e, dt, gameClock);
  }
  pruneMap(enemyMeshes, seenFigures);

  // Shadows
  seenFigures.clear();
  if (player && player.shadows) {
    const isLegion = (typeof legionTimer !== 'undefined' && legionTimer > 0) || (player.ultT > 0);
    const fx = player.facing ? player.facing.x : 0, fy = player.facing ? player.facing.y : 1;
    for (const s of player.shadows) {
      if (!s || !s.active) continue;
      seenFigures.add(s);
      let m = shadowMeshes.get(s);
      if (!m) { m = Fig.forShadow(s); scene.add(m); shadowMeshes.set(s, m); }
      Fig.shadow(m, s, dt, isLegion, fx, fy);
    }
  }
  pruneMap(shadowMeshes, seenFigures);

  // The dark pools rising shadows climb out of, one instance per shadow still up out of the floor
  const rsd = risePools3D.userData.dummy;
  let rsi = 0;
  if (player && player.shadows) {
    for (const s of player.shadows) {
      if (!s || !s.active || !(s.riseT > 0) || rsi >= 40) continue;
      const p = 1 - s.riseT / s.riseDur, r = s.kind === 'boss' ? 28 : s.grade === 'Elite' ? 16 : 12;
      rsd.position.set(s.x, 0.6, s.y);
      rsd.scale.set(r * 3.2 * (1 - 0.25 * p), 1, r * 3.2 * (1 - 0.25 * p));
      rsd.updateMatrix();
      risePools3D.setMatrixAt(rsi++, rsd.matrix);
    }
  }
  risePools3D.count = rsi;
  risePools3D.instanceMatrix.needsUpdate = true;

  // Soft ground shadows: one instance per figure standing on the floor, none for an enemy still spawning in
  const gsd = groundShadows3D.userData.dummy;
  let gsi = 0;
  const putShadow = (x, y, r) => {
    if (gsi >= 160) return;
    gsd.position.set(x, 0.4, y);
    gsd.scale.set(r * 2.4, 1, r * 2.4);
    gsd.updateMatrix();
    groundShadows3D.setMatrixAt(gsi++, gsd.matrix);
  };
  if (player) putShadow(player.x, player.y, 16);
  for (const e of (enemies || [])) if (e.alive && !(e.spawnT > 0)) putShadow(e.x, e.y, e.size || 14);
  if (player && player.shadows) for (const s of player.shadows) if (s.active) putShadow(s.x, s.y, s.size || 14);
  groundShadows3D.count = gsi;
  groundShadows3D.instanceMatrix.needsUpdate = true;

  // Projectiles
  const activeProj = new Set();
  for (const p of (projectiles || [])) {
    activeProj.add(p);
    let m = projectileMeshes.get(p);
    if (!m) {
      m = new THREE.Mesh(geoProjectile, new THREE.MeshBasicMaterial({ color: p.color || 0xffffff }));
      scene.add(m); projectileMeshes.set(p, m);
    }
    const r = p.size || 5; m.scale.set(r, r, r); m.position.set(p.x, 12, p.y); m.material.color.set(p.color || 0xffffff).multiplyScalar(LOOK3D.all.shot);
    m.visible = !p.crescent; // crescent waves are drawn as an arc on the overlay instead
  }
  pruneMap(projectileMeshes, activeProj);

  // Orbs: gold, health, and gear (an octahedron in the colour of its rarity, turning slowly)
  const activeOrbs = new Set();
  for (const o of (orbs || [])) {
    activeOrbs.add(o);
    let m = orbMeshes.get(o);
    const gear = o.type === 'gear';
    const col = gear ? (GEAR_HEX3D[o.item ? o.item.rarity : 0] || GEAR_HEX3D[0]) : o.type === 'gold' ? 0xffcc00 : 0x44ff66;
    if (!m) {
      m = new THREE.Mesh(gear ? geoGear : geoOrb, new THREE.MeshBasicMaterial({ color: col }));
      scene.add(m); orbMeshes.set(o, m);
    }
    m.material.color.set(col); m.position.set(o.x, gear ? 12 + Math.sin(gameClock * 4 + o.x) * 2 : 8, o.y);
    if (gear) m.rotation.y = gameClock * 2;
  }
  pruneMap(orbMeshes, activeOrbs);

  // Remnants
  const activeRem = new Set();
  for (const r of (remnants || [])) {
    activeRem.add(r);
    let m = remnantMeshes.get(r);
    if (!m) {
      m = new THREE.Mesh(geoRemnant, new THREE.MeshStandardMaterial({ color: 0x441166, emissive: 0x8844ff, emissiveIntensity: 0.8 }));
      scene.add(m); remnantMeshes.set(r, m);
    }
    m.position.set(r.x, 7, r.y);
  }
  pruneMap(remnantMeshes, activeRem);

  // System reward boxes — a cyan cube with a lifting lid over a pool of light
  const activeBoxes = new Set();
  for (const b of (rewardBoxes || [])) {
    activeBoxes.add(b);
    let g = boxMeshes.get(b);
    if (!g) {
      g = new THREE.Group();
      const part = new THREE.Group();
      const bodyMat = new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false });
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xc8f6ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }); // the light inside
      const edgeMat = new THREE.LineBasicMaterial({ color: 0x66e6ff, transparent: true });
      const lidMat = new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.16, depthWrite: false });
      const lidEdgeMat = new THREE.LineBasicMaterial({ color: 0x66e6ff, transparent: true });
      const glowMat = new THREE.MeshBasicMaterial({ map: glowTex3D(), color: 0x00d4ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
      const lid = new THREE.Group();
      lid.position.y = 9.5;
      part.add(new THREE.Mesh(geoBox3D, bodyMat)); const core = new THREE.Mesh(geoBoxCore3D, coreMat); part.add(core);
      part.add(new THREE.LineSegments(edgesBox3D, edgeMat));
      lid.add(new THREE.Mesh(geoBoxLid3D, lidMat));
      lid.add(new THREE.LineSegments(edgesLid3D, lidEdgeMat));
      part.add(lid);
      g.add(part);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glowMat);
      glow.scale.setScalar(90); glow.userData.disposeGeom = true;
      g.add(glow);
      g.userData = { part, lid, glow, core, mats: [bodyMat, edgeMat, lidMat, lidEdgeMat, glowMat, coreMat], base: [0.24, 1, 0.16, 1, 0.55, 0.9] };
      scene.add(g); boxMeshes.set(b, g);
    }
    const k = Math.min(1, b.t / BOX_RISE), bob = Math.sin(clock * 2.4 + b.x) * 3, o = b.open >= 0 ? b.open / 0.7 : 0;
    const u = g.userData;
    g.position.set(b.x, 12*k + 2 + bob, b.y);
    u.part.rotation.y = clock * 0.8;
    u.part.scale.setScalar(Math.max(0.01, k));
    u.lid.position.y = 9.5 + (b.open >= 0 ? o * 18 : 0);
    u.glow.position.y = 0.6 - g.position.y;
    u.mats.forEach((m, i) => { m.opacity = u.base[i] * (1 - o); });
    const pulse = 0.5 + 0.5 * Math.sin(clock * 3.2 + b.x); u.core.scale.setScalar(1 + 0.25 * pulse + 1.6 * o); u.mats[5].opacity = (0.55 + 0.35 * pulse) * (1 - o * 0.6); // the core pulses, then flares as the box opens
  }
  pruneMap(boxMeshes, activeBoxes);

  // Telegraphs
  Stone3D.warn(telegraphs || []);
  const activeTele = new Set();
  for (const g of (telegraphs || [])) {
    activeTele.add(g);
    let m = telegraphMeshes.get(g);
    if (!m) {
      let geom;
      if (g.type === 'circle') { geom = new THREE.CircleGeometry(g.r || 50, 32); geom.rotateX(-Math.PI / 2); }
      else { geom = new THREE.PlaneGeometry(g.w || 20, g.len || 100); geom.rotateX(-Math.PI / 2); }
      const mat = new THREE.MeshBasicMaterial({ color: g.color || 0xff4444, transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false });
      m = new THREE.Mesh(geom, mat); m.userData.disposeGeom = true;
      // 12. A bright rim on the warning, so its edge reads at a glance like the 2D telegraph
      const rim = g.type === 'circle'
        ? new THREE.Mesh(new THREE.RingGeometry((g.r || 50) * 0.965, g.r || 50, 48).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: g.color || 0xff4444, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }))
        : new THREE.LineSegments(new THREE.EdgesGeometry(geom),
            new THREE.LineBasicMaterial({ color: g.color || 0xff4444, transparent: true, opacity: 0.9 }));
      rim.userData.disposeGeom = true;
      rim.position.y = 0.2;
      m.add(rim);
      scene.add(m); telegraphMeshes.set(g, m);
    }
    const p = Math.max(0, Math.min(1, g.dur ? g.t / g.dur : 0));
    m.material.opacity = 0.15 + 0.40 * p; m.material.color.set(g.color || 0xff4444);
    m.children[0].material.color.set(g.color || 0xff4444);
    if (g.type === 'circle') {
      m.position.set(g.x, 1.2, g.y);
    } else {
      const d = Math.hypot(g.ax, g.ay) || 1, nx = g.ax / d, nz = g.ay / d;
      const mx = g.x + nx * (g.len || 100) * 0.5, mz = g.y + nz * (g.len || 100) * 0.5;
      m.position.set(mx, 1.2, mz); m.lookAt(mx + nx, 1.2, mz + nz);
    }
  }
  pruneMap(telegraphMeshes, activeTele);

  // Zones
  const activeZones = new Set();
  for (const z of (typeof zones !== 'undefined' ? zones : [])) {
    activeZones.add(z);
    let m = zoneMeshes.get(z);
    if (!m) {
      if (z.type === 'circle' && z.kind === 'web') {
        const discG = new THREE.CircleGeometry(z.r || 50, 32); discG.rotateX(-Math.PI / 2);
        const discM = new THREE.MeshBasicMaterial({ color: 0xd8d0e8, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
        const dm = new THREE.Mesh(discG, discM); dm.userData.disposeGeom = true; dm.userData.baseOpacity = 0.12;
        const wireG = new THREE.CircleGeometry(z.r || 50, 7); wireG.rotateX(-Math.PI / 2);
        const wireM = new THREE.MeshBasicMaterial({ color: 0xd8d0e8, wireframe: true, transparent: true, opacity: 0.6, depthWrite: false });
        const wm = new THREE.Mesh(wireG, wireM); wm.userData.disposeGeom = true; wm.userData.baseOpacity = 0.6;
        wm.position.y = 0.3;
        m = new THREE.Group();
        m.add(dm); m.add(wm);
      } else {
        let geom;
        if (z.type === 'circle') { geom = new THREE.CircleGeometry(z.r || 50, 32); geom.rotateX(-Math.PI / 2); }
        else { geom = new THREE.PlaneGeometry(z.w || 20, z.len || 100); geom.rotateX(-Math.PI / 2); }
        const col = z.kind === 'web' ? 0xd8d0e8 : z.kind === 'fire' ? 0xff6622 : z.kind === 'rubble' ? 0x8a7a66 : z.kind === 'blood' ? 0xaa1133 : (z.color || 0xff4444);
        const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
        m = new THREE.Mesh(geom, mat); m.userData.disposeGeom = true; m.userData.baseOpacity = 0.3;
      }
      scene.add(m); zoneMeshes.set(z, m);
    }
    const a = clamp(Math.min(z.t / 0.3, (z.dur - z.t) / 0.6), 0, 1);
    if (m.isGroup) {
      for (const c of m.children) c.material.opacity = (c.userData.baseOpacity || 0.3) * a;
    } else {
      const base = z.kind === 'fire' ? 0.3 + 0.12 * Math.sin(clock * 9 + z.x) : (m.userData.baseOpacity || 0.3);
      m.material.opacity = base * a;
    }
    if (z.type === 'circle') {
      m.position.set(z.x, 0.8, z.y);
    } else {
      const d = Math.hypot(z.ax, z.ay) || 1, nx = z.ax / d, nz = z.ay / d;
      const mx = z.x + nx * (z.len || 100) * 0.5, mz = z.y + nz * (z.len || 100) * 0.5;
      m.position.set(mx, 0.8, mz); m.lookAt(mx + nx, 0.8, mz + nz);
    }
  }
  pruneMap(zoneMeshes, activeZones);

  present3D(curW, curH, curDPR);
  drawFx3D();
}

const _pv = new THREE.Vector3();
// World (x, y) at height h -> overlay pixels, or null when behind the camera
function toScreen(x, y, h) {
  _pv.set(x, h || 0, y).project(camera3D);
  if (_pv.z > 1 || _pv.z < -1) return null;
  return [(_pv.x + 1) / 2 * W, (1 - _pv.y) / 2 * H];
}

const fxPts = []; // the screen points of the line being drawn (null: behind the camera), one list used again for every ring and arc

// The way from the hunter along the unit vector (ux, uy) as an angle on the screen, up being away from the camera. Worked out from the yaw, so it holds for what is behind the camera too
const screenWay = (ux, uy) => { const s = Math.sin(view3D.yaw), c = Math.cos(view3D.yaw); return Math.atan2(ux * s + uy * c, ux * c - uy * s); };

// The shoulder view cannot show what is behind him, so it warns: where to draw a chevron for each enemy out of sight that is about to strike, nearest first, 4 at most.
// A boss has its own arrow at the edge of the screen
function edgeWarnings(w, h) {
  const out = [];
  for (const e of enemies) {
    if (!e.alive || e.isBoss || e.state !== 'wind') continue;
    const d = dist(player.x, player.y, e.x, e.y), p = d <= 560 && toScreen(e.x, e.y, 20);
    if (d > 560 || (p && p[0] >= 20 && p[0] <= w - 20 && p[1] >= 20 && p[1] <= h - 20)) continue;
    const a = screenWay((e.x - player.x) / (d || 1), (e.y - player.y) / (d || 1));
    out.push({ x: w / 2 + Math.cos(a) * 0.36 * w, y: h / 2 + Math.sin(a) * 0.32 * h, a, d });
  }
  return out.sort((p, q) => p.d - q.d).slice(0, 4);
}

function drawFx3D() {
  if (typeof ctx === 'undefined' || !ctx) return;
  const dpr = typeof DPR !== 'undefined' ? DPR : (window.devicePixelRatio || 1);
  const w = typeof W !== 'undefined' ? W : window.innerWidth;
  const h = typeof H !== 'undefined' ? H : window.innerHeight;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  if (typeof gameState === 'undefined' || gameState !== 'DUNGEON' || typeof dungeon === 'undefined' || !dungeon) {
    try {
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = COLORS.bg; ctx.fillRect(0, 0, w, h);
      drawPortal(hubImg3D.complete && hubImg3D.naturalWidth ? hubImg3D : null);
      drawMotes(COLORS.primary, COLORS.accent, 0);
    } catch (e) {}
    return;
  }

  try {
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    function pxAt(x, y) {
      const p0 = toScreen(x, y, 0);
      const p1 = toScreen(x, y, 10);
      if (!p0 || !p1) return 1;
      return Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 10;
    }
    const near3D = view3D.mix > 0.5, pxMost = view3D.mix > 0 ? 2 * pxAt(player.x, player.y) : Infinity; // near the ground a spark right beside the camera would fill the screen
    const pxPer = (x, y) => Math.min(pxAt(x, y), pxMost);

    // One line through the first n of fxPts. Where a point is behind the camera the line stops and starts again after it; with every point in place it is one plain line
    function strokePts(n, closed) {
      let gap = -1, any = false, pen = false;
      for (let i = 0; i < n; i++) if (fxPts[i]) any = true; else gap = i;
      if (!any) return;
      const from = closed ? gap + 1 : 0; // a broken ring starts after a gap, so there is no seam where it began
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const pt = fxPts[(from + i) % n];
        if (!pt) pen = false;
        else if (pen) ctx.lineTo(pt[0], pt[1]);
        else { ctx.moveTo(pt[0], pt[1]); pen = true; }
      }
      if (closed && gap < 0) ctx.closePath();
      ctx.stroke();
    }

    // A soft radial glow on the overlay, centred on a screen point (gradients track the projection, so they are made per frame)
    function glowAt(pt, rad, col, a) {
      const g = ctx.createRadialGradient(pt[0], pt[1], 0, pt[0], pt[1], rad);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = a;
      ctx.fillStyle = g;
      ctx.fillRect(pt[0] - rad, pt[1] - rad, rad * 2, rad * 2);
    }

    // 3. Rings
    if (typeof rings !== 'undefined' && rings) {
      for (const r of rings) {
        const p = r.t / r.dur;
        const rad = r.r0 + (r.r1 - r.r0) * (1 - (1 - p) * (1 - p));
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.w * (1 - p) + 1;

        for (let i = 0; i < 40; i++) {
          const ang = (i / 40) * Math.PI * 2;
          fxPts[i] = toScreen(r.x + Math.cos(ang) * rad, r.y + Math.sin(ang) * rad, 2);
        }
        strokePts(40, true);
      }
    }

    // 3a. Dodge afterimages
    if (typeof ghosts !== 'undefined' && ghosts) {
      for (const g of ghosts) {
        const p0 = toScreen(g.x, g.y, 0), p1 = toScreen(g.x, g.y, 75);
        if (!p0 || !p1) continue;
        const hh = p0[1] - p1[1];
        if (hh <= 0) continue;
        const a = (1 - g.t / g.dur) * 0.4;
        ctx.fillStyle = '#00d4ff';
        // A faint wider glow first (same shapes, radii x1.6, alpha x0.35)
        ctx.globalAlpha = a * 0.35;
        ctx.beginPath(); ctx.ellipse(p0[0], p0[1] - hh * 0.42, hh * 0.17 * 1.6, hh * 0.34 * 1.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(p0[0], p0[1] - hh * 0.86, hh * 0.11 * 1.6, 0, Math.PI * 2); ctx.fill();
        // Body and head
        ctx.globalAlpha = a;
        ctx.beginPath(); ctx.ellipse(p0[0], p0[1] - hh * 0.42, hh * 0.17, hh * 0.34, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(p0[0], p0[1] - hh * 0.86, hh * 0.11, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 3c. Arise light pillars
    if (typeof pillarFx !== 'undefined' && pillarFx) {
      for (const pl of pillarFx) {
        const hgt = pl.big ? 380 : 240;
        const width = (pl.big ? 70 : 40) * pxPer(pl.x, pl.y);
        const p0 = toScreen(pl.x, pl.y, 0), p1 = toScreen(pl.x, pl.y, hgt);
        if (!p0 || !p1) continue;
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
        const len = Math.hypot(dx, dy);
        if (len < 1e-3) continue;
        const s = Math.sin(Math.PI * pl.t / pl.dur);
        if (s <= 0) continue;

        ctx.save();
        ctx.translate(p0[0], p0[1]);
        ctx.rotate(Math.atan2(dx, -dy));

        const g1 = ctx.createLinearGradient(0, 0, 0, -len);
        g1.addColorStop(0, COLORS.accent);
        g1.addColorStop(1, 'rgba(136,68,255,0)');
        ctx.globalAlpha = 0.55 * s;
        ctx.fillStyle = g1;
        ctx.fillRect(-width / 2, -len, width, len);

        const g2 = ctx.createLinearGradient(0, 0, 0, -len);
        g2.addColorStop(0, '#ddbbff');
        g2.addColorStop(1, 'rgba(221,187,255,0)');
        ctx.globalAlpha = 0.7 * s;
        ctx.fillStyle = g2;
        const cw = width * 0.28;
        ctx.fillRect(-cw / 2, -len, cw, len);

        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    // 3b. The floor mark under the enemy the hunter has squared up to
    if (typeof player !== 'undefined' && player && player.target && player.target.alive) {
      const t = player.target, markR = (t.size || 14) + 10;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(0,212,255,0.55)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 40; i++) {
        const ang = (i / 40) * Math.PI * 2;
        fxPts[i] = toScreen(t.x + Math.cos(ang) * markR, t.y + Math.sin(ang) * markR, 2);
      }
      strokePts(40, true);
      ctx.globalCompositeOperation = 'lighter';
    }

    // 1. A health bar floats over every wounded enemy, so the hunter can read which one is nearly dead
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    if (typeof enemies !== 'undefined' && enemies) {
      for (const e of enemies) {
        if (!e.alive || e.isBoss || e.spawnT > 0 || !(e.hp < e.maxHp)) continue;
        const p = toScreen(e.x, e.y, (e.size || 14) * 2.4 + 12);
        if (!p) continue;
        const bw = clamp((e.size || 14) * 2.4 * pxPer(e.x, e.y), 16, 80);
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(p[0] - bw / 2, p[1] - 2, bw, 4);
        ctx.fillStyle = e.elite ? '#ffcc66' : e.hp > e.maxHp * 0.3 ? COLORS.health : COLORS.danger;
        ctx.fillRect(p[0] - bw / 2, p[1] - 2, bw * Math.max(0, e.hp / e.maxHp), 4);
      }
    }

    // 2. "[E] ARISE" pulses over a shadow remnant the hunter stands beside (hidden in photo mode)
    if (typeof remnants !== 'undefined' && remnants && !(typeof photoMode !== 'undefined' && photoMode)) {
      ctx.font = 'bold 12px Orbitron, monospace';
      ctx.textAlign = 'center';
      for (const r of remnants) {
        if (dist(player.x, player.y, r.x, r.y) >= 95) continue;
        const p = toScreen(r.x, r.y, 60);
        if (!p) continue;
        const fade = Math.min(1, (r.dur - r.t) / 2);
        ctx.globalAlpha = fade * (0.7 + 0.3 * Math.sin(clock * 8));
        ctx.fillStyle = '#ddbbff';
        ctx.fillText(isMobile ? 'ARISE' : '[E]  ARISE', p[0], p[1]);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }

    // A named shadow shows its name in faint violet above it in a fight
    if (typeof player !== 'undefined' && player && player.shadows) {
      ctx.font = '9px Orbitron, monospace';
      ctx.textAlign = 'center';
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#bb99ee';
      for (const s of player.shadows) {
        if (!s.active || !s.nick || (s.riseT > 0)) continue;
        const p = toScreen(s.x, s.y, s.kind === 'boss' ? 95 : 52);
        if (!p) continue;
        ctx.fillText(s.nick, p[0], p[1]);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }

    // 5. A slow arc of light spins round every elite and boss, marking the dangerous enemies
    ctx.globalCompositeOperation = 'lighter';
    if (typeof enemies !== 'undefined' && enemies) {
      ctx.lineWidth = 1.5;
      for (const e of enemies) {
        if (!e.alive || e.spawnT > 0 || !(e.elite || e.isBoss)) continue;
        ctx.strokeStyle = e.isBoss ? (e.phase >= 2 ? '#ff2222' : COLORS.danger) : '#ffcc66';
        ctx.globalAlpha = 0.7;
        for (let i = 0; i < 24; i++) {
          const ang = clock * 2 + (i / 23) * 4.2;
          fxPts[i] = toScreen(e.x + Math.cos(ang) * e.size * 1.5, e.y + Math.sin(ang) * e.size * 1.5, 2);
        }
        strokePts(24, false);
      }
      ctx.globalAlpha = 1;
    }

    // 6. Shots glow: a soft disc with a white core; a crescent wave sweeps as a bright arc
    if (typeof projectiles !== 'undefined' && projectiles) {
      for (const p of projectiles) {
        const q = toScreen(p.x, p.y, 12);
        if (!q) continue;
        if (p.crescent) {
          const q2 = toScreen(p.x + Math.cos(p.a) * 20, p.y + Math.sin(p.a) * 20, 12);
          if (!q2) continue;
          const sa = Math.atan2(q2[1] - q[1], q2[0] - q[0]);
          const s = p.size * pxPer(p.x, p.y);
          ctx.strokeStyle = p.color; ctx.globalAlpha = Math.min(1, p.life * 4); ctx.lineWidth = 9;
          ctx.beginPath(); ctx.arc(q[0] - Math.cos(sa) * s, q[1] - Math.sin(sa) * s, s * 1.2, sa - 0.9, sa + 0.9); ctx.stroke();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke();
        } else {
          const s = (p.size || 5) * pxPer(p.x, p.y);
          ctx.fillStyle = p.color; ctx.globalAlpha = 0.3;
          ctx.beginPath(); ctx.arc(q[0], q[1], s * 2.6, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 1;
          ctx.beginPath(); ctx.arc(q[0], q[1], s * 0.45, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    // 4. Slash arcs
    if (typeof arcs !== 'undefined' && arcs) {
      const arcH = lerp(16, 34, smooth01(view3D.mix)); // from behind him a slash low on the floor would hide behind his legs
      for (const a of arcs) {
        if (a.hero) {
          const { s0, sweep, layers } = cutShape(a), near = smooth01(view3D.mix), pxH = pxAt(player.x, player.y);
          const slim = []; // over the shoulder the part of the cut that comes past the camera is kept thin, or it would fill the screen
          for (let i = 0; i < CUT_N; i++) {
            const ang = s0 + sweep * i / (CUT_N - 1), px = near > 0 ? pxAt(a.x + Math.cos(ang) * a.r, a.y + Math.sin(ang) * a.r) : 0;
            slim.push(near > 0 ? lerp(1, 0.62 * Math.pow(Math.min(1, pxH / Math.max(px, 0.01)), 1.6), near) : 1);
          }
          for (const L of layers) {
            ctx.fillStyle = L.color; ctx.globalAlpha = L.alpha;
            const out = [], inn = [];
            for (let i = 0; i < CUT_N; i++) {
              const f = i / (CUT_N - 1), ang = s0 + sweep * f, r = a.r - L.thick * cutWidth(f) * slim[i];
              const c = Math.cos(ang), s = Math.sin(ang);
              out.push(toScreen(a.x + c * a.r, a.y + s * a.r, arcH));
              inn.push(toScreen(a.x + c * r, a.y + s * r, arcH));
            }
            let i = 0;
            while (i < CUT_N) {
              if (!out[i] || !inn[i]) { i++; continue; }
              let j = i;
              while (j < CUT_N && out[j] && inn[j]) j++;
              if (j - i > 1) {
                ctx.beginPath();
                ctx.moveTo(out[i][0], out[i][1]);
                for (let k = i + 1; k < j; k++) ctx.lineTo(out[k][0], out[k][1]);
                for (let k = j - 1; k >= i; k--) ctx.lineTo(inn[k][0], inn[k][1]);
                ctx.closePath(); ctx.fill();
              }
              i = j;
            }
          }
          continue;
        }
        const p = a.t / a.dur;
        const sweep = a.span * Math.min(1, p * 2.4);
        const s0 = a.a - a.dir * a.span / 2;
        const s1 = s0 + a.dir * sweep;
        const lo = Math.min(s0, s1);
        const hi = Math.max(s0, s1);
        const al = 1 - p;

        const passes = [
          { r: a.r * 0.76, color: a.color, alpha: al * 0.35, w: a.w * 1.7 },
          { r: a.r * 0.86, color: a.color, alpha: al * 0.9, w: a.w * (1 - p) + 1 },
          { r: a.r * 0.92, color: '#ffffff', alpha: al, w: a.w * (1 - p) * 0.35 + 1 }
        ];

        for (const pass of passes) {
          ctx.strokeStyle = pass.color;
          ctx.globalAlpha = pass.alpha;
          ctx.lineWidth = pass.w;

          for (let i = 0; i < 16; i++) {
            const ang = lo + (i / 15) * (hi - lo);
            fxPts[i] = toScreen(a.x + Math.cos(ang) * pass.r, a.y + Math.sin(ang) * pass.r, arcH);
          }
          strokePts(16, false);
        }
      }
    }

    // 5. Bolts
    if (typeof bolts !== 'undefined' && bolts) {
      for (const b of bolts) {
        const al = 1 - b.t / b.dur;
        const scrPts = [];
        let ok = true;
        for (const q of b.pts) {
          const pt = toScreen(q[0], q[1], 18);
          if (!pt) { ok = false; break; }
          scrPts.push(pt);
        }
        if (ok && scrPts.length > 0) {
          ctx.beginPath();
          scrPts.forEach((pt, i) => i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1]));
          ctx.strokeStyle = b.color;
          ctx.globalAlpha = al * 0.6;
          ctx.lineWidth = 5;
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.globalAlpha = al;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    }

    // 6. Particles
    if (typeof particles !== 'undefined' && particles) {
      const step = particles.length > 600 ? 2 : 1;
      for (let i = 0; i < particles.length; i += step) {
        const p = particles[i];
        const pt = toScreen(p.x, p.y, 12);
        if (!pt) continue;

        const k = p.life / p.max;
        const pxp = pxPer(p.x, p.y);

        if (p.type === 'spark') {
          const pt2 = toScreen(p.x - p.vx * 0.045, p.y - p.vy * 0.045, 12);
          if (!pt2) continue;
          ctx.globalAlpha = p.alpha * k;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, p.size * 0.7 * pxp);
          ctx.beginPath();
          ctx.moveTo(pt[0], pt[1]);
          ctx.lineTo(pt2[0], pt2[1]);
          ctx.stroke();
        } else if (p.type === 'glow') {
          const rGlow = Math.max(1, p.size * (0.4 + 0.6 * k) * pxp);
          ctx.globalAlpha = p.alpha * k;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], rGlow, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = p.alpha * k * 0.28;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], p.size * 2.6 * pxp, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.type === 'smoke') {
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = p.alpha * k;
          ctx.fillStyle = p.color;
          const rSmoke = p.size * (1.7 - k * 0.7) * pxp;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], Math.max(0.1, rSmoke), 0, Math.PI * 2);
          ctx.fill();
          ctx.globalCompositeOperation = 'lighter';
        }
      }
    }

    // 9. A dropped gear item glows in the colour of its rarity, so loot catches the eye
    if (typeof orbs !== 'undefined' && orbs) {
      for (const o of orbs) {
        if (o.type !== 'gear' || !o.item) continue;
        const p = toScreen(o.x, o.y, 8);
        if (!p) continue;
        glowAt(p, 22 * pxPer(o.x, o.y), GEAR_COLORS[o.item.rarity] || GEAR_COLORS[0], 0.35);
      }
      ctx.globalAlpha = 1;
    }

    // 10. Each shadow remnant pulses with a violet glow, so the wisp reads from across the room
    if (typeof remnants !== 'undefined' && remnants) {
      for (const r of remnants) {
        const p = toScreen(r.x, r.y, 10);
        if (!p) continue;
        const fade = Math.min(1, (r.dur - r.t) / 2);
        glowAt(p, (26 + Math.sin(clock * 7 + r.x) * 3) * pxPer(r.x, r.y), COLORS.accent, 0.25 * fade);
      }
      ctx.globalAlpha = 1;
    }

    // 11. The same drifting motes as the 2D view, in the gate's colours, floating over the dungeon floor
    const moteTh = (dungeon.gate && dungeon.gate.theme) || {};
    drawMotes(moteTh.ember || COLORS.accent, moteTh.line || COLORS.primary, 0.5);
    if (dungeon && dungeon.gate) drawWeather(dungeon.gate.id, 0.5);

    // 7. Reset to source-over
    ctx.globalCompositeOperation = 'source-over';

    // 8. Texts
    if (typeof texts !== 'undefined' && texts) {
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      for (const t of texts) {
        const pt = toScreen(t.x, t.y, 36);
        if (!pt) continue;

        const pop = 1 + 0.6 * Math.max(0, 1 - t.t / 0.12);
        ctx.globalAlpha = Math.min(1, (t.dur - t.t) / 0.3);
        ctx.font = `bold ${Math.round(t.size * pop)}px Orbitron, monospace`;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = 3;
        ctx.strokeText(t.text, pt[0], pt[1]);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, pt[0], pt[1]);
      }
      ctx.textAlign = 'left';
    }

    // Off screen (or behind the camera): an arrow at the screen edge, in the direction the hunter must walk
    function edgeArrow(tx, ty, col) {
      const far = dist(player.x, player.y, tx, ty);
      if (far <= 1) return;
      const ux = (tx - player.x) / far, uy = (ty - player.y) / far;
      let a = 0;
      if (near3D) a = screenWay(ux, uy); // a target behind a low camera has no place on the screen to measure from
      else {
        const p0 = toScreen(player.x, player.y, 0), p1 = toScreen(player.x + ux * 150, player.y + uy * 150, 0);
        if (!p0 || !p1) return;
        a = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      }
      const mg = 70;
      const kk = Math.min((w / 2 - mg) / Math.abs(Math.cos(a) || 1e-6), (h / 2 - mg) / Math.abs(Math.sin(a) || 1e-6));
      const [ex, ey] = edgeClear(w / 2 + Math.cos(a) * kk, h / 2 + Math.sin(a) * kk);
      ctx.save(); ctx.translate(ex, ey);
      ctx.fillStyle = col; ctx.font = 'bold 11px Orbitron, monospace'; ctx.textAlign = 'center';
      ctx.globalAlpha = 0.7 + 0.3 * Math.sin(clock * 6);
      ctx.fillText(Math.round(far / 10) + 'm', 0, -22);
      ctx.rotate(a); ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-8, -10); ctx.lineTo(-3, 0); ctx.lineTo(-8, 10); ctx.closePath(); ctx.fill();
      ctx.restore(); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    }

    // 8b. Between chambers: an arrow to the door out, then to the next chamber, and at the end to the way to the boss
    if (typeof layout !== 'undefined' && layout && layout.lock < 0 && dungeon.state === 'fight' && !(dungeon.bossRef && dungeon.bossRef.alive) && !(typeof photoMode !== 'undefined' && photoMode)) {
      const k = dungeon.wave - 1, d = layout.doors[2 * k], boss = dungeon.wave >= dungeon.maxWaves;
      let tx, ty;
      if (roomAt(player.x, player.y) === k) { tx = (d.x0 + d.x1) / 2; ty = (d.y0 + d.y1) / 2; }
      else if (boss) { tx = layout.exit.x; ty = layout.exit.y; }
      else { const r = layout.rooms[dungeon.wave]; tx = (r.x0 + r.x1) / 2; ty = (r.y0 + r.y1) / 2; }
      const col = boss ? '#ffcc33' : ((typeof COLORS !== 'undefined' && COLORS.primary) ? COLORS.primary : '#00d4ff');
      const sp = toScreen(tx, ty, 70);
      if (sp && sp[0] > 40 && sp[0] < w - 40 && sp[1] > 40 && sp[1] < h - 40) {
        // the target is on screen: a small marker bobbing above it, pointing down
        const bob = Math.sin(clock * 4) * 5;
        ctx.fillStyle = col; ctx.globalAlpha = 0.85;
        ctx.beginPath(); ctx.moveTo(sp[0], sp[1] + 12 + bob); ctx.lineTo(sp[0] - 10, sp[1] - 6 + bob); ctx.lineTo(sp[0] + 10, sp[1] - 6 + bob); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
      } else edgeArrow(tx, ty, col);
    }

    // 3. The boss hunt: a red edge arrow with the distance, shown only while the boss is off screen
    if (dungeon.state === 'fight' && dungeon.bossRef && dungeon.bossRef.alive && !(typeof photoMode !== 'undefined' && photoMode)) {
      const b = dungeon.bossRef, bp = toScreen(b.x, b.y, 20);
      if (!bp || bp[0] < 70 || bp[0] > w - 70 || bp[1] < 70 || bp[1] > h - 70) edgeArrow(b.x, b.y, '#ff3344');
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    if (!(typeof photoMode !== 'undefined' && photoMode)) drawMinimap(); // photo mode: no minimap

    // 4. The dark presses in from the screen edge, red at low health and violet while Awakened; a red pulse under 25%
    const hp = player.hp / player.maxHp, low = hp < 0.3;
    const c = toScreen(player.x, player.y, 30) || [w / 2, h / 2], R = Math.max(w, h);
    vignette3D = lerp(vignette3D, low ? 0.78 : 0.4, 0.05);
    const vg = ctx.createRadialGradient(c[0], c[1], R * 0.16, c[0], c[1], R * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(${low ? '50,0,0' : player.ultT > 0 ? '22,0,48' : '0,0,6'},${vignette3D})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    if (hp < 0.25 && player.hp > 0) {
      ctx.globalAlpha = (Math.sin(clock * 4) * 0.5 + 0.5) * 0.14;
      ctx.fillStyle = '#ff0000'; ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    // 8c. Shoulder view: a red chevron on the side of each enemy out of sight that is about to strike, pointing at it
    if (near3D && !(typeof photoMode !== 'undefined' && photoMode)) {
      ctx.fillStyle = '#ff5544';
      for (const m of edgeWarnings(w, h)) {
        const s = 1 + 0.15 * Math.sin(clock * 14), ux = Math.cos(m.a), uy = Math.sin(m.a);
        ctx.globalAlpha = 0.75 + 0.25 * Math.sin(clock * 14);
        ctx.beginPath();
        ctx.moveTo(m.x + ux * 9 * s, m.y + uy * 9 * s);
        ctx.lineTo(m.x - (ux * 7 - uy * 10) * s, m.y - (uy * 7 + ux * 10) * s);
        ctx.lineTo(m.x - (ux * 7 + uy * 10) * s, m.y - (uy * 7 - ux * 10) * s);
        ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 9. Screen flash
    if (typeof screenFlash !== 'undefined' && screenFlash && screenFlash.alpha > 0) {
      ctx.globalAlpha = Math.min(1, screenFlash.alpha);
      ctx.fillStyle = screenFlash.color;
      ctx.fillRect(0, 0, w, h);
    }

    // 10. End with ctx.globalAlpha = 1
    ctx.globalAlpha = 1;
  } catch (err) {
    if (!drawFx3D.warned) {
      drawFx3D.warned = true;
      console.error('[ARISE 3D fx]', err);
    }
  }
}

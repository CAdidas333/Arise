'use strict';

// Checks the 3D view's two cameras: the high one is exactly what it always was, and the shoulder one frames the fight, turns by its rules,
// never lets a wall hide the hunter, warns of what is out of sight, and is switched and saved. Runs the real 3d/render3d.js (tools/lib/headless.js).
// Run: node tools/test_shoulder_camera.js         all nine cases   (prints PASS <number of cases checked>)
//      node tools/test_shoulder_camera.js 3,7     only those cases

const vm = require('vm');
const { createGame } = require('./lib/headless.js');
const bot = require('./balance_bot.js');

const only = process.argv[2] ? process.argv[2].split(',').map(Number) : null;
const fail = msg => { throw new Error(msg); };
let checked = 0;
const ok = (cond, what) => { if (!cond) fail(what); checked++; };
const pct = (a, b) => (100 * a / b).toFixed(1) + ' percent';

// The 3D page at a window size. draw() once in the title screen makes the view take in the size
function open3D(w, h, view, opts) {
  const g = createGame({ view3d: true, ...opts });
  g.at = e => vm.runInContext(e, g.ctx);
  g.ctx.innerWidth = w; g.ctx.innerHeight = h;
  g.at(`resize(); draw(); settings.view = '${view}'; player = createPlayer('Test'); recalcPlayer(player); player.hp = player.maxHp;`);
  g.canvas = g.el('gameCanvas');
  g.ev = o => ({ target: g.canvas, preventDefault() {}, ...o });
  // n frames at 60 a second: the game (unless `still`), then the camera alone, which is all most cases need
  g.run = (sec, still) => g.at(`for (let i = 0; i < ${Math.round(sec * 60)}; i++) { ${still ? '' : 'step(1/60);'} stepCamera3D(1/60); }`);
  return g;
}
// An open arena with nobody in it, the view already down behind the hunter
function emptyArena(w = 1280, h = 800) {
  const g = open3D(w, h, 'shoulder');
  g.at(`startDungeon(ENDLESS, true); arenaW = arenaH = 9000; enemies = []; spawnQueue = []; dungeon.wait = 1e9;`);
  g.run(1.5);
  return g;
}

const cases = {

  // ---------------------------------------------------------------- 1. The high view is frozen
  1() {
    const g = open3D(1280, 800, 'high'), { at, api } = g;
    // The formulas as they stood before the shoulder camera, worked out beside the game with the shake's own two random numbers
    at(`globalThis.old = { yaw:0, pitch:Math.atan2(300, 400), dist:500, walls:new Map(), cam:new THREE.PerspectiveCamera(50, 1.6, 10, 6000), bad:'', n:0, shaken:0, faded:0 };
      new THREE.Scene().add(old.cam); globalThis.rnd = []; const __rand = Math.random; Math.random = () => { const v = __rand(); rnd.push(v); return v; };
      globalThis.frameTime = () => lastDrawTime ? Math.min((performance.now() - lastDrawTime) / 1000, 0.05) : 0; // the length draw() will give this frame
      globalThis.checkHigh = () => {
        const o = old, sh = camera.shake, x = camera.x, y = camera.y, dt = frameTime(); rnd.length = 0; draw();
        const sx = sh ? (rnd[0] * 2 - 1) * sh : 0, sy = sh ? (rnd[1] * 2 - 1) * sh : 0, hd = o.dist * Math.cos(o.pitch), c = camera3D, m = o.cam; if (sh) o.shaken++;
        m.position.set(x + Math.sin(o.yaw)*hd + sx, 20 + Math.sin(o.pitch)*o.dist + sy, y + Math.cos(o.yaw)*hd); m.lookAt(x, 20, y); m.updateProjectionMatrix(); o.n++;
        const say = (what, a, b) => { if (a !== b && !o.bad) o.bad = 'frame ' + o.n + ': ' + what + ' is ' + a + ', was ' + b; };
        for (const k of ['x', 'y', 'z']) say('position ' + k, c.position[k], m.position[k]);
        for (const k of ['x', 'y', 'z', 'w']) say('quaternion ' + k, c.quaternion[k], m.quaternion[k]);
        say('fov', c.fov, 50); say('near', c.near, 10); say('yaw for the keys', viewYaw, o.yaw); for (let i = 0; i < 16; i++) say('projection ' + i, c.projectionMatrix.elements[i], m.projectionMatrix.elements[i]);
        const tx = m.position.x - player.x, tz = m.position.z - player.y, l = Math.hypot(tx, tz);
        for (const w of wallMeshes) {
          let a = 0.95; // a wall built this frame
          if (o.walls.has(w)) { const to = w.userData.nx * (tx/l) + w.userData.nz * (tz/l) > 0.35 ? 0.18 : 0.95; a = o.walls.get(w); a += (to - a) * Math.min(1, dt * 8); if (to < 0.5) o.faded++; }
          o.walls.set(w, a); say('a wall\\'s opacity', w.material.opacity, a); say('a wall\\'s scale', w.scale.y, 1); say('a wall\\'s height', w.position.y, 35); say('a top strip', w.userData.top.position.y, 71);
        }
        if (pilMesh3D) say('the pilasters', pilMesh3D.scale.y, 1);
      };`);
    let n = 0;
    const step = api.step;
    api.step = dt => { step(dt); if (++n % 45 === 0) at('shake(9)'); g.tick(16); at('checkHigh()'); };
    bot.sim(api, api.GATE_DEFS[0], 0.5, 1, false, 400 / 60);
    const bad = () => at('old.bad');
    ok(at('old.n') >= 400 && at('old.shaken') > 20 && at('old.faded') > 100, `1. high view: too little was compared (${at('old.n')} frames, ${at('old.shaken')} shaken, ${at('old.faded')} fading walls)`);
    ok(!bad(), '1. high view frozen: ' + bad());

    // Every camera input gives today's numbers, frame after frame. JS here repeats the old handlers
    const same = what => { at('checkHigh()'); const v = at('[view3D.yaw, view3D.pitch, view3D.dist].join()'), o = at('[old.yaw, old.pitch, old.dist].join()'); ok(v === o && !bad(), `1. high view, ${what}: yaw, pitch, dist ${v}, were ${o}. ${bad()}`); };
    at('keys.z = true'); for (let i = 0; i < 10; i++) { g.tick(16); at('old.yaw -= 1.8 * frameTime()'); same('Z'); }
    at('keys.z = false; keys.c = true'); for (let i = 0; i < 25; i++) { g.tick(16); at('old.yaw += 1.8 * frameTime()'); same('C'); }
    at('keys.c = false');
    g.fire('mousedown', g.ev({ button: 2, clientX: 400, clientY: 300 }));
    for (const [x, y] of [[403, 299], [430, 280], [500, 150], [480, 700]]) { const [px, py] = g.last || [400, 300]; g.last = [x, y]; g.fire('mousemove', g.ev({ clientX: x, clientY: y })); at(`old.yaw += ${x - px} * 0.006; old.pitch = Math.max(0.35, Math.min(1.25, old.pitch - ${y - py} * 0.004))`); g.tick(16); same('right-drag'); }
    g.fire('mouseup', g.ev({ button: 2 }));
    for (const dy of [120, -300, 900, -5000]) { g.fire('wheel', g.ev({ deltaY: dy })); at(`old.dist *= Math.exp(${dy} * 0.0012); old.dist = Math.max(260, Math.min(900, old.dist))`); g.tick(16); same('wheel'); }
    const T = (id, x, y = 300) => ({ identifier: id, clientX: x, clientY: y, target: g.canvas });
    g.fire('touchstart', g.ev({ touches: [T(1, 400), T(2, 600)] })); same('two fingers down');
    g.fire('touchmove', g.ev({ touches: [T(1, 430), T(2, 700)] })); at('old.yaw += (565 - 500) * 0.008; old.dist = Math.max(260, Math.min(900, old.dist * 200 / 270))'); g.tick(16); same('two fingers');
    g.fire('touchend', g.ev({ touches: [T(1, 430)] })); g.fire('touchmove', g.ev({ touches: [T(1, 630)] })); g.tick(16); same('one finger, which does nothing up here');
    g.fire('touchend', g.ev({ touches: [] }));
    g.fire('keydown', { key: 'v', target: {}, preventDefault() {} }); at('old.yaw = 0; old.pitch = Math.atan2(300, 400); old.dist = 500'); g.tick(16); same('V');
    ok(at('view3D.mix === 0 && view3D.swing === null') && !g.errors.length, '1. high view: the shoulder camera stirred, or an error: ' + g.errors[0]);
  },

  // ---------------------------------------------------------------- 2. The fight stays in the picture; the first run is also case 9, no error and no NaN in a whole gate
  2() {
    for (const [w, h, most] of [[1280, 800, 8], [375, 812, 18]]) for (const gate of [0, 2]) {
      const g = open3D(w, h, 'shoulder'), { at, api } = g, whole = gate === 0 && w === 1280; // one run is drawn whole: that is case 9
      at(`globalThis.M = { n:0, box:0, tgt:0, off:0, turn:0, nan:0, last:null, low:1, high:0 };
        globalThis.look = dt => {
          const v = view3D, y0 = v.yaw, held = v.swing !== null || M.last !== dungeon; ${whole ? 'draw();' : 'stepCamera3D(dt); camera3D.updateMatrixWorld();'} M.last = dungeon;
          const c = camera3D; if (![c.position.x, c.position.y, c.position.z, c.quaternion.x, c.quaternion.w, c.fov, c.near, v.yaw, v.tilt, v.side, v.near, viewYaw].every(Number.isFinite)) M.nan++;
          M.low = Math.min(M.low, v.mix); M.high = Math.max(M.high, v.mix);
          if (!held && v.swing === null) M.turn = Math.max(M.turn, Math.abs(v.yaw - y0) / dt);
          if (dungeon.state !== 'fight') return;
          const p = toScreen(player.x, player.y, 30), t = player.target; M.n++;
          if (!p || p[0] < 0.25*W || p[0] > 0.62*W || p[1] < 0.42*H || p[1] > 0.88*H) M.box++;
          if (t && t.alive) { const q = toScreen(t.x, t.y, 20); M.tgt++; if (!q || q[0] < 0.02*W || q[0] > 0.98*W || q[1] < 0.02*H || q[1] > 0.98*H) M.off++; }
        };`);
      const look = new vm.Script('look(0.05)'), step = api.step, j = api.touchJoystick;
      let n = 0;
      api.step = dt => { // the bot steers in world directions; the game reads the stick as the camera sees it
        const yaw = at('viewYaw'), a = j.dx, b = j.dy, c = Math.cos(yaw), s = Math.sin(yaw);
        j.dx = a * c - b * s; j.dy = a * s + b * c; step(dt); j.dx = a; j.dy = b; g.tick(1000 / 60);
        if (++n % 3 === 0) look.runInContext(g.ctx);
      };
      const r = bot.sim(api, api.GATE_DEFS[gate], 0.5, 1, false, 240), m = JSON.parse(at('JSON.stringify({ ...M, last:0 })')), name = `${r.gateId} at ${w} by ${h}`;
      console.log(`  ${name}: ${r.end}, hunter inside his frame ${pct(m.n - m.box, m.n)} of ${m.n} fight frames, target on screen ${pct(m.tgt - m.off, m.tgt)} of ${m.tgt}, fastest turn ${m.turn.toFixed(2)} rad/s`);
      ok(r.cleared && m.n > 600 && m.tgt > 300, `2. framing, ${name}: the run was too short to judge (${r.end}, ${m.n} frames, ${m.tgt} with a target)`);
      ok(m.box / m.n <= 0.01, `2. framing, ${name}: the hunter left his part of the screen in ${pct(m.box, m.n)} of the frames`);
      ok(100 * m.off / m.tgt <= most, `2. framing, ${name}: his target was off screen in ${pct(m.off, m.tgt)} of the frames, more than ${most}`);
      ok(m.turn <= 2.45, `2. framing, ${name}: the view turned by itself at ${m.turn.toFixed(2)} rad/s`);
      if (whole) {
        ok(m.nan === 0 && !g.errors.length, `9. a whole gate: ${m.nan} frames with a number that is not one, errors: ${g.errors.join(' | ') || 'none'}`);
        ok(m.low === 0 && m.high === 1, `9. a whole gate: the mix ran from ${m.low} to ${m.high}, not 0 to 1`);
      }
    }
  },

  // ---------------------------------------------------------------- 3. How it turns
  3() {
    const g = emptyArena(), { at } = g, yaw = () => at('view3D.yaw');
    ok(at('view3D.mix') === 1, '3. turning: the view is not down behind him after 1.5 s');
    let y0 = yaw(); at('keys.d = true'); g.run(3); at('keys.d = false'); let by = y0 - yaw();
    ok(by >= 3 && by <= 4, `3. turning: holding right for 3 s turned the view right by ${by.toFixed(2)} rad, not 3 to 4`);
    g.run(1); y0 = yaw(); at('keys.s = true'); g.run(3); at('keys.s = false'); by = Math.abs(yaw() - y0);
    ok(by < 0.1, `3. turning: running at the camera for 3 s turned it by ${by.toFixed(2)} rad`);
    g.run(0.5);

    // An enemy 200 behind him
    const behind = `{ const s = Math.sin(view3D.yaw), c = Math.cos(view3D.yaw); player.target = { alive:true, x:player.x + s*200, y:player.y + c*200 }; }`;
    const off = () => at('Math.abs(angDiff(yawFacing(player.target.x - player.x, player.target.y - player.y), view3D.yaw))');
    at(behind + 'player.moving = false;'); g.run(1.8, true);
    ok(off() <= at('view3D.shape.zone'), `3. turning: 1.8 s after an enemy stood 200 behind him it is still ${off().toFixed(2)} rad off the middle`);

    // The player's own turn: which way, and then the hold
    const hold = (what, turn, want) => {
      at(behind); y0 = yaw(); turn(); by = yaw() - y0;
      ok(Math.abs(by - want) < 1e-9, `3. by hand: ${what} turned the yaw by ${by}, not ${want}`);
      y0 = yaw(); g.run(1.15, true); ok(yaw() === y0, `3. hold: ${(yaw() - y0).toFixed(3)} rad of turning by itself within 1.2 s of ${what}`);
      g.run(0.5, true); ok(yaw() !== y0, `3. hold: the view never turned by itself again after ${what}`);
    };
    const T = (id, x, y) => ({ identifier: id, clientX: x, clientY: y, target: g.canvas });
    hold('a right-drag to the right', () => { g.fire('mousedown', g.ev({ button: 2, clientX: 500, clientY: 300 })); g.fire('mousemove', g.ev({ clientX: 600, clientY: 300 })); g.fire('mouseup', g.ev({ button: 2 })); }, -0.45);
    hold('one finger to the left', () => { g.fire('touchstart', g.ev({ touches: [T(1, 500, 300)] })); g.fire('touchmove', g.ev({ touches: [T(1, 400, 300)] })); g.fire('touchend', g.ev({ touches: [] })); }, 0.6);
    hold('Z', () => at('keys.z = true; stepCamera3D(0.05); keys.z = false'), 0.11);
    hold('C', () => at('keys.c = true; stepCamera3D(0.05); keys.c = false'), -0.11);
    hold('the right stick', () => at('padLook.x = 0.5; stepCamera3D(0.05); padLook.x = 0'), -0.035);

    // After a long drag the pointer rests at the side of the screen. That is not aiming: the view must not go on turning after it
    at('player.target = null; mouse.lastMove = -99;'); g.fire('mousedown', g.ev({ button: 2, clientX: 640, clientY: 400 })); for (let x = 670; x <= 940; x += 30) { g.fire('mousemove', g.ev({ clientX: x, clientY: 400 })); g.run(1 / 60); } g.fire('mouseup', g.ev({ button: 2 }));
    y0 = yaw(); g.run(4); ok(Math.abs(yaw() - y0) < 0.01, `3. by hand: the view turned another ${(yaw() - y0).toFixed(2)} rad by itself after a right-drag`);
    // Two fingers: sideways turns it the way one finger does, a pinch zooms it, between 0.6 and 1.6
    y0 = yaw(); g.fire('touchstart', g.ev({ touches: [T(1, 400, 300), T(2, 600, 300)] })); g.fire('touchmove', g.ev({ touches: [T(1, 450, 300), T(2, 650, 300)] })); ok(Math.abs(yaw() - y0 + 0.4) < 1e-9 && at('view3D.zoom') === 1, `3. by hand: two fingers 50 to the right turned the yaw by ${yaw() - y0}, zoom ${at('view3D.zoom')}`);
    g.fire('touchmove', g.ev({ touches: [T(1, 500, 300), T(2, 600, 300)] })); ok(at('view3D.zoom') === 1.6, `3. by hand: fingers brought from 200 to 100 apart zoomed to ${at('view3D.zoom')}, not the 1.6 limit`); g.fire('touchend', g.ev({ touches: [] })); at('view3D.zoom = 1;');

    // Small things that must turn nothing: a tap, a right click (it dodges), a finger that did not begin on the game view
    at('player.target = null; view3D.vel = 0; dungeon.state = "fight"; player.dodgeCd = 0;'); y0 = yaw(); const t0 = at('view3D.tilt');
    g.fire('touchstart', g.ev({ touches: [T(1, 500, 300)] })); g.fire('touchmove', g.ev({ touches: [T(1, 505, 304)] })); g.fire('touchend', g.ev({ touches: [] }));
    g.fire('touchstart', g.ev({ touches: [{ ...T(1, 90, 700), target: {} }] })); g.fire('touchmove', g.ev({ touches: [{ ...T(1, 190, 700), target: {} }] })); g.fire('touchend', g.ev({ touches: [] }));
    g.fire('mousedown', g.ev({ button: 2, clientX: 500, clientY: 300 })); g.fire('mousemove', g.ev({ clientX: 503, clientY: 302 })); g.fire('mouseup', g.ev({ button: 2 }));
    ok(yaw() === y0 && at('view3D.tilt') === t0, '3. by hand: a tap, the joystick finger or a right click turned the view');
    ok(at('player.dodgeT') > 0, '3. by hand: a right click no longer dodges');

    // Pitch, zoom, and V to put it all back behind him
    const pitch = () => at('view3D.shape.pitch + view3D.tilt');
    at('padLook.y = 1; for (let i = 0; i < 90; i++) stepCamera3D(1/60);'); ok(Math.abs(pitch() - 0.9) < 1e-9, `3. by hand: the pitch stopped at ${pitch()}, not 0.9`);
    at('padLook.y = -1; for (let i = 0; i < 90; i++) stepCamera3D(1/60); padLook.y = 0;'); ok(Math.abs(pitch() - 0.08) < 1e-9, `3. by hand: the pitch stopped at ${pitch()}, not 0.08`);
    g.fire('wheel', g.ev({ deltaY: 9000 })); ok(at('view3D.zoom') === 1.6, '3. by hand: the wheel zooms out past 1.6'); g.fire('wheel', g.ev({ deltaY: -9000 })); ok(at('view3D.zoom') === 0.6, '3. by hand: the wheel zooms in past 0.6');
    ok(at('view3D.pitch') === at('VIEW_DEFAULT.pitch') && at('view3D.dist') === 500, '3. by hand: the shoulder view changed the high view\'s own pitch or distance');
    for (const turn of [2.9, -1.5, 0.7]) {
      at(`player.target = null; player.facing = { x:Math.sin(view3D.yaw + ${turn}), y:Math.cos(view3D.yaw + ${turn}) };`); g.fire('keydown', { key: 'v', target: {}, preventDefault() {} }); g.run(0.8, true);
      const left = at('Math.abs(angDiff(yawFacing(player.facing.x, player.facing.y), view3D.yaw))'); ok(left <= 0.05, `3. V: still ${left.toFixed(3)} rad from behind him after 0.8 s`);
    }
    g.run(0.5, true); ok(at('view3D.tilt === 0 && view3D.zoom === 1'), '3. V: the pitch and the zoom are not back to normal');
    const rate = t => at(`followTurn({ yaw:0, zone:0.4, target:${t}, aim:null, run:null })`); // 60 away, straight to his right
    ok(Math.abs(rate('[60, 0, true]')) === 2.4 && Math.abs(rate('[60, 0]')) < 1, `3. turning: beside him a boss turns the view at ${rate('[60, 0, true]').toFixed(2)} and a lesser enemy at ${rate('[60, 0]').toFixed(2)} rad/s, expected 2.4 and under 1`);
    at(`enemies = [{ x:player.x + 60, y:player.y, size:40, alive:true, isBoss:true, spawnT:0, state:'chase' }]; player.target = enemies[0]; globalThis.__f = followTurn; globalThis.__s = null; followTurn = s => { __s = s; return __f(s); }; Object.assign(view3D, { mix:1, handT:9, swing:null }); paused = false; dungeon.state = 'fight'; stepView(1/60); followTurn = __f;`);
    ok(at('__s && __s.target[2]') === true, '3. turning: the view does not know that its target is a boss');
    ok(!g.errors.length, '3. turning: ' + g.errors[0]);
  },

  // ---------------------------------------------------------------- 4. Nothing hides him
  4() {
    for (const [w, h] of [[1280, 800], [375, 812]]) {
      const g = open3D(w, h, 'shoulder'), { at } = g;
      // What the line from the camera to his chest meets between the near plane and 10 units in front of him: the first solid thing, or ''
      at(`globalThis.hidden = () => {
          const c = camera3D, p = c.position, q = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), vx = player.x - p.x, vy = 30 - p.y, vz = player.y - p.z, from = c.near / (vx*q.x + vy*q.y + vz*q.z), to = 1 - 10 / Math.hypot(vx, vy, vz);
          if (from >= 1) return 'the near plane cuts him';
          const axis = (o, v, lo, hi, s) => { if (Math.abs(v) < 1e-9) return o > lo && o < hi ? s : null; const a = (lo - o)/v, b = (hi - o)/v; s = [Math.max(s[0], Math.min(a, b)), Math.min(s[1], Math.max(a, b))]; return s[0] < s[1] ? s : null; };
          const meets = (x, y, z, hx, hy, hz) => { let s = [from, to]; s = s[0] < s[1] ? axis(p.x, vx, x - hx, x + hx, s) : null; s = s && axis(p.y, vy, y - hy, y + hy, s); return s && axis(p.z, vz, z - hz, z + hz, s); };
          for (const m of wallMeshes) { const b = m.geometry.parameters; if (m.material.opacity > 0.5 && meets(m.position.x, m.position.y, m.position.z, b.width/2, b.height*m.scale.y/2, b.depth/2)) return 'a wall'; }
          if (pilMesh3D) { const a = pilMesh3D.instanceMatrix.array, s = pilMesh3D.scale.y; for (let i = 0; i < a.length; i += 16) if (a[i] && meets(a[i+12], a[i+13]*s, a[i+14], a[i]/2, a[i+5]*s/2, a[i+10]/2)) return 'a pilaster'; }
          return '';
        };
        globalThis.tryRoom = (seed, lock) => { // every spot of one layout by eight directions
          startDungeon(GATE_DEFS[2]); layout = genLayout(3, seed); layout.lock = lock; player.moving = false; player.target = null;
          const L = layout, at = [], put = (kind, x, y) => { const p = keepIn(x, y, 20); if (dist(p.x, p.y, x, y) < 0.01) at.push([kind, x, y]); };
          for (const r of L.rooms) {
            if (lock >= 0 && r.i !== lock) continue;
            const mx = (r.x0 + r.x1)/2 + 90, my = (r.y0 + r.y1)/2 + 70;
            put('back to the north wall', mx, r.y0 + 20); put('back to the south wall', mx, r.y1 - 20); put('back to the west wall', r.x0 + 20, my); put('back to the east wall', r.x1 - 20, my);
            for (const x of [r.x0 + 20, r.x1 - 20]) for (const y of [r.y0 + 20, r.y1 - 20]) put(lock >= 0 ? 'a corner of a locked chamber' : 'a corner', x, y);
            for (const c of r.cuts) for (const x of [c.x0 - 20, c.x1 + 20]) for (const y of [c.y0 - 20, c.y1 + 20]) put('a cut corner', x, y);
          }
          if (lock < 0) for (const h of L.halls) { put('a corridor', (h.x0 + h.x1)/2, (h.y0 + h.y1)/2); put('a corridor', h.x0 + 20, (h.y0 + h.y1)/2); put('a corridor', (h.x0 + h.x1)/2, h.y1 - 20); }
          if (lock < 0) for (const d of L.doors) for (const f of [0.1, 0.9]) for (const o of [-15, 15]) put('a doorway', d.x0 + (d.x1 - d.x0)*f + (d.x0 === d.x1 ? o : 0), d.y0 + (d.y1 - d.y0)*f + (d.y0 === d.y1 ? o : 0));
          for (const r of dc(L)) put('beside a pilaster', r.x, r.y + 21);
          player.x = at[0][1]; player.y = at[0][2]; draw(); // builds the walls
          for (const [kind, x, y] of at) for (let k = 0; k < 8; k++) {
            player.x = camera.x = view3D.px = x; player.y = camera.y = view3D.py = y; Object.assign(view3D, { mix:1, yaw:k*Math.PI/4 + 0.1, vel:0, swing:null });
            stepCamera3D(5); stepCamera3D(5); // two long frames: everything smoothed has settled
            tally.views++; const what = hidden(); if (what && !tally.bad) tally.bad = kind + ' (seed ' + seed + ', ' + Math.round(x) + ', ' + Math.round(y) + ', lock ' + lock + ', direction ' + k + '): ' + what + ' stands in front of him';
          }
          tally.spots += at.length; for (const a of at) tally.kinds[a[0]] = (tally.kinds[a[0]] || 0) + 1;
        };
        globalThis.dc = L => (L.decor || (L.decor = buildLayoutDecor(L))).pil.filter((p, i) => i % 6 === 0 && (L.lock < 0 || (p.x > L.rooms[L.lock].x0 && p.x < L.rooms[L.lock].x1 && p.y >= L.rooms[L.lock].y0 && p.y < L.rooms[L.lock].y1)));
        globalThis.tally = { spots:0, views:0, bad:'', kinds:{} };`);
      for (const seed of w === 1280 ? [11, 12, 13] : [14]) for (const lock of [-1, 1, 3]) at(`tryRoom(${seed}, ${lock})`);
      const t = JSON.parse(at('JSON.stringify(tally)'));
      ok(!t.bad, `4. never hidden, ${w} by ${h}: ${t.bad}`);
      if (w === 1280) { ok(t.spots >= 200 && Object.keys(t.kinds).length === 10, `4. never hidden: only ${t.spots} spots of ${Object.keys(t.kinds).length} kinds were tried`); console.log(`  never hidden: ${t.spots} spots by 8 directions at ${w} by ${h}`); }
      // The wall behind him is cut away, not just faded: 100 from the south wall of a locked chamber with the camera beyond it, the near plane stands just inside that wall
      const cut = JSON.parse(at(`(() => { const r = layout.rooms[3], x = (r.x0 + r.x1)/2, y = Math.max(...r.parts.filter(p => p.x0 < x && p.x1 > x).map(p => p.y1)) - 100, out = [];
        for (const back of [100, 400]) { player.x = view3D.px = x; player.y = view3D.py = y + 100 - back; Object.assign(view3D, { mix:1, yaw:0, vel:0, swing:null }); stepCamera3D(5); stepCamera3D(5);
          const s = view3D.shape, hd = camera3D.position.z - player.y, wall = (hd - back)*Math.cos(s.pitch) + camera3D.position.y*Math.sin(s.pitch); out.push({ near:camera3D.near, wall, most:s.dist - 22 }); }
        return JSON.stringify(out); })()`));
      ok(cut[0].near > cut[0].wall && cut[0].near < cut[0].wall + 12 && cut[0].near < cut[0].most, `4. the wall behind him: the near plane is at ${cut[0].near.toFixed(0)}, and the foot of the wall is at ${cut[0].wall.toFixed(0)}`);
      ok(Math.abs(cut[1].near - 40) < 0.01, `4. the wall behind him: it is well behind the camera, yet the near plane is at ${cut[1].near.toFixed(0)}, not 40`);
      // With his back right against that wall the camera comes in by about a third; out on the floor it stands at its full distance
      const pull = JSON.parse(at(`(() => { const r = layout.rooms[3], x = (r.x0 + r.x1)/2, y = Math.max(...r.parts.filter(p => p.x0 < x && p.x1 > x).map(p => p.y1)), out = [];
        for (const back of [21, 400]) { player.x = view3D.px = x; player.y = view3D.py = y - back; Object.assign(view3D, { mix:1, yaw:0, vel:0, swing:null }); for (let i = 0; i < 4; i++) stepCamera3D(5); out.push(view3D.pull); }
        return JSON.stringify(out); })()`));
      ok(pull[0] > 0.65 && pull[0] < 0.75 && Math.abs(pull[1] - 1) < 0.001, `4. his back to a wall: the camera stands at ${pull.map(p => p.toFixed(2))} of its distance, expected about 0.7 and 1`);
      ok(!g.errors.length, '4. never hidden: ' + g.errors[0]);
    }
  },

  // ---------------------------------------------------------------- 5. A boss is shown from above, and is straight ahead when the view drops back
  5() {
    for (const seed of [1, 2, 3]) {
      const g = open3D(1280, 800, 'shoulder'), { at, api } = g;
      api.reseed(seed); at('startDungeon(GATE_DEFS[0]); dungeon.wave = dungeon.maxWaves;'); g.run(1.5); ok(at('view3D.mix') === 1, '5. boss intro: the view was not behind him before it');
      at('enterBossArena(); globalThis.low = 1; for (let i = 0; i < 400 && dungeon.state === "intro"; i++) { step(1/60); stepCamera3D(1/60); low = Math.min(low, view3D.mix); if (camera.focus) globalThis.atFocus = view3D.mix; }');
      ok(at('low') === 0 && at('atFocus') === 0 && at('dungeon.state') === 'fight', `5. boss intro: the mix only came down to ${at('low')}`);
      g.run(1, true);
      const off = at('Math.abs(angDiff(yawFacing(dungeon.bossRef.x - player.x, dungeon.bossRef.y - player.y), view3D.yaw))');
      ok(at('view3D.mix') === 1, `5. boss intro: the mix is ${at('view3D.mix')} one second into the fight`);
      ok(off <= 0.6, `5. boss intro: the boss is ${off.toFixed(2)} rad off straight ahead when the view is back behind him`);
      at('camera.focus = { x:player.x, y:player.y }; for (let i = 0; i < 60; i++) stepCamera3D(1/60);'); ok(at('Number.isFinite(view3D.yaw) && view3D.mix === 0 && camera3D.fov === 50 && camera3D.near === 10'), '5. a focus right on the hunter breaks the view');
    }
  },

  // ---------------------------------------------------------------- 6. Switching and saving
  6() {
    const g = open3D(1280, 800, 'high'), { at } = g, view = () => at('settings.view'), saved = () => JSON.parse(at('localStorage.getItem(SAVE_KEY)')).settings.view;
    at('startDungeon(GATE_DEFS[0]); globalThis.said = []; toast = t => { said.push(t); };');
    const flips = (what, press) => { const was = view(); press(); const now = was === 'high' ? 'shoulder' : 'high'; ok(view() === now && saved() === now, `6. switching: ${what} left the camera ${view()}, saved ${saved()}, not ${now}`); ok(at('said.pop()') === 'CAMERA: ' + now.toUpperCase(), `6. switching: ${what} did not say so`); };
    const key = k => g.fire('keydown', { key: k, target: {}, preventDefault() {} }), up = k => g.fire('keyup', { key: k });
    const stays = (what, press) => { const was = view(); press(); ok(view() === was, `6. switching: ${what}`); };
    flips('B', () => { key('b'); up('b'); });
    at('paused = true;'); stays('B worked while paused', () => { key('b'); up('b'); });
    flips('the pause button', () => g.el('pause-view').fire('click', {})); ok(g.el('pause-view').textContent === 'CAMERA: ' + view().toUpperCase() && g.el('pause-view').style.display === '', '6. the pause button does not show the camera in use'); at('paused = false;');
    at('globalThis.pads = [{ mapping:"standard", axes:[0, 0, 0, 0], buttons:Array.from({ length:17 }, () => ({ pressed:false, value:0 })) }]; pollPad(pads);');
    flips('pressing the right stick', () => at('pads[0].buttons[11].pressed = true; pollPad(pads); pollPad(pads); pads[0].buttons[11].pressed = false; pollPad(pads);'));
    at('pads[0].axes = [0, 0, 0.9, -0.15]; pollPad(pads);'); ok(at('padLook.x === 0.9 && padLook.y === 0'), '6. the right stick: axes 2 and 3 with a dead zone of 0.2 are not in padLook');
    at('pads[0].mapping = ""; pollPad(pads);'); ok(at('padLook.x === 0'), '6. the right stick: a pad that is not a standard one turned the view');
    at('pads[0].mapping = "standard"; pollPad(pads); pollPad([]);'); ok(at('padLook.x === 0'), '6. the right stick: still turning with no pad');
    at('returnToHub();'); stays('B worked in the hub', () => { key('b'); up('b'); });
    flips('data-act="view" in the menu', () => g.el('system-menu').fire('click', { detail: 1, target: { closest: () => ({ dataset: { act: 'view' } }) } }));

    // The CONTROLS tab
    for (const [v, word, finger] of [['high', 'HIGH', 'TWO FINGERS'], ['shoulder', 'SHOULDER', 'ONE FINGER']]) {
      const h = at(`settings.view = '${v}'; tabControls()`); ok(new RegExp(`data-act="view">${word}<`).test(h) && h.includes(finger) && h.includes('PRESS RIGHT STICK') && h.includes('RIGHT-DRAG'), `6. the CONTROLS tab lacks its camera rows for ${v}`);
    }

    // On a phone: the one-time toast says how this camera turns
    for (const [v, want] of [['shoulder', 'DRAG: LOOK AROUND · PINCH: ZOOM'], ['high', 'TWO FINGERS: TURN THE VIEW · PINCH: ZOOM']]) {
      const p = open3D(375, 812, v, { search: '?touch=1' }); p.at('globalThis.said = []; toast = t => { said.push(t); }; startDungeon(GATE_DEFS[0]); draw(); draw();');
      ok(p.at('said.filter(t => /PINCH/.test(t)).join()') === want && !p.errors.length, `6. the phone toast for ${v}: ${p.at('said.join(" | ")')} ${p.errors[0] || ''}`);
    }

    // Saves
    at('settings.view = "shoulder"; saveGame(); settings.view = "high";'); ok(at('loadGame()') && view() === 'shoulder', '6. saving: shoulder did not come back');
    for (const junk of ['"wild"', 'null', '["shoulder"]', 'undefined']) { at(`{ const d = JSON.parse(localStorage.getItem(SAVE_KEY)); d.settings.view = ${junk}; localStorage.setItem(SAVE_KEY, JSON.stringify(d)); }`); ok(at('loadGame()') && view() === 'high', `6. saving: a save with view ${junk} loads as ${view()}`); at('settings.view = "shoulder"; saveGame();'); }

    // The switch itself: a swoop of 0.9 s, and nothing of it left when he goes home
    at('settings.view = "high"; startDungeon(GATE_DEFS[0]);'); g.run(0.5); at('cycleView();'); g.run(0.45); const half = at('view3D.mix'); g.run(0.5);
    ok(half > 0.45 && half < 0.55 && at('view3D.mix') === 1, `6. the swoop: half way it was at ${half}, after 0.95 s at ${at('view3D.mix')}`);
    at('cycleView();'); g.run(1.5); ok(at('view3D.mix === 0 && view3D.yaw === 0 && camera3D.fov === 50 && camera3D.near === 10'), '6. the swoop back does not end in the high view');
    at('cycleView();'); g.run(1.2); at('returnToHub(); draw();'); ok(at('view3D.mix === 0 && view3D.yaw === 0 && viewYaw === 0 && view3D.swing === null && view3D.vel === 0 && camera3D.fov === 50 && camera3D.near === 10'), '6. leaving the gate left some of the shoulder view behind');
    at('startDungeon(GATE_DEFS[0]); stepCamera3D(1/60);'); const d = at('(() => { const d = layout.doors[0]; return Math.abs(angDiff(yawFacing((d.x0 + d.x1)/2, (d.y0 + d.y1)/2), view3D.yaw)); })()');
    ok(at('view3D.mix') < 0.05 && d < 0.05, `6. entering a gate: mix ${at('view3D.mix')}, ${d.toFixed(2)} rad off the first door`);
    ok(!g.errors.length, '6. switching: ' + g.errors[0]);

    // The 2D page has none of it
    const flat = createGame(), two = e => vm.runInContext(e, flat.ctx);
    two('player = createPlayer("Flat"); startDungeon(GATE_DEFS[0]); onKey("b", { preventDefault() {}, target:null });'); ok(two('settings.view') === 'high', '6. B did something in the 2D game');
    ok(!two('tabControls()').includes('data-act="view"') && !two('tabControls()').includes('RIGHT STICK'), '6. the 2D game\'s CONTROLS tab has camera rows');
  },

  // ---------------------------------------------------------------- 7. The warnings
  7() {
    const g = emptyArena(), { at } = g;
    at(`globalThis.foe = (ahead, right, o) => { const s = Math.sin(view3D.yaw), c = Math.cos(view3D.yaw); return { alive:true, state:'wind', size:14, x:player.x - s*ahead + c*right, y:player.y - c*ahead - s*right, ...o }; };
      globalThis.warned = (...list) => { enemies = list; camera3D.updateMatrixWorld(); const r = edgeWarnings(W, H); enemies = []; return JSON.stringify(r); };`);
    const warned = list => JSON.parse(at(`warned(${list})`));
    let r = warned('foe(-200, 0)'); ok(r.length === 1 && r[0].y > 400 && Math.abs(r[0].x - 640) < 1, `7. warnings: an enemy 200 behind him gave ${JSON.stringify(r)}, not one chevron in the lower half`);
    ok(warned('foe(200, 0)').length === 0, '7. warnings: an enemy in plain sight ahead was warned of');
    r = warned('foe(-60, 300)'); ok(r.length === 1 && r[0].x > 900, `7. warnings: an enemy off to the right gave ${JSON.stringify(r)}`);
    r = warned('foe(-500, 0), foe(-200, 9), foe(-450, 0), foe(-300, 0), foe(-250, 0), foe(-400, 0)'); ok(r.length === 4 && r.every((e, i) => !i || e.d > r[i - 1].d) && r[0].d < 201, `7. warnings: six gave ${r.length} (${r.map(e => Math.round(e.d))}), not the nearest four`);
    ok(warned('foe(-200, 0, { isBoss:true }), foe(-200, 0, { alive:false }), foe(-200, 0, { state:"chase" }), foe(-600, 0)').length === 0, '7. warnings: a boss, a fallen enemy, one that is not about to strike or one far away was warned of');
  },

  // ---------------------------------------------------------------- 8. The overlay
  8() {
    const g = emptyArena(), { at } = g;
    // drawFx3D again with a recording ctx in front of the game's own (the way tools/test_photo_mode.js does it)
    at(`globalThis.calls = []; globalThis.rec = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : (...a) => { calls.push([k, ...a]); return rec; }, set: () => true });
      globalThis.fx = new Function('ctx', 'return (' + drawFx3D.toString() + ')')(rec); globalThis.lines = () => { calls = []; camera3D.updateMatrixWorld(); fx(); return calls; };
      particles = []; rings = []; arcs = []; texts = []; ghosts = []; bolts = []; pillarFx = [];`);
    const count = k => at(`lines().filter(c => c[0] === '${k}').length`);
    const bare = count('lineTo');
    at(`rings = [{ x:player.x, y:player.y, color:'#fff', r0:460, r1:460, t:0, dur:1, w:4 }];`);
    let n = count('lineTo') - bare; ok(n > 10 && n < 39, `8. the overlay: a ring of radius 460 round him drew ${n} pieces of line; part of it is behind the camera and the rest must still draw`);
    ok(at(`lines().every(c => c.slice(1).every(v => typeof v !== 'number' || Math.abs(v) < 1e5))`), '8. the overlay: a point behind the camera was drawn far off the screen');
    at(`{ const s = Math.sin(view3D.yaw), c = Math.cos(view3D.yaw); rings = [{ x:player.x - s*300, y:player.y - c*300, color:'#fff', r0:40, r1:40, t:0, dur:1, w:4 }]; }`);
    n = count('lineTo') - bare; ok(n === 39 && count('closePath') === 1, `8. the overlay: a ring in full view drew ${n} pieces of line and closed ${count('closePath')} times, not 39 and once`);
    at(`{ const s = Math.sin(view3D.yaw), c = Math.cos(view3D.yaw); rings = []; enemies = [{ alive:true, state:'wind', size:14, hp:1, maxHp:1, x:player.x + s*200, y:player.y + c*200 }]; }`);
    ok(count('fill') === 1, '8. the overlay: the chevron for an enemy behind him was not drawn'); at('photoMode = true;'); ok(count('fill') === 0, '8. the overlay: a chevron was drawn in photo mode'); at('photoMode = false; enemies = [];');
    // A spark right beside the camera is no more than twice the size of one beside the hunter
    const spark = where => at(`particles = [{ ${where}, vx:0, vy:0, life:1, max:1, type:'glow', size:10, alpha:1, color:'#fff' }]; Math.max(0, ...lines().filter(c => c[0] === 'arc').map(c => c[3]))`);
    const here = spark('x:player.x, y:player.y'), close = spark('x:lerp(player.x, camera3D.position.x, 0.8), y:lerp(player.y, camera3D.position.z, 0.8)'); at('particles = [];');
    ok(close > here && close <= here * 2 + 1e-6, `8. the overlay: a spark beside the camera is ${(close / here).toFixed(2)} times the size of one beside him`);

    // The pointer above the horizon
    at('view3D.tilt = -9; stepCamera3D(1/60); camera3D.updateMatrixWorld(); mouse.x = W/2; mouse.y = 2;');
    const m = JSON.parse(at('JSON.stringify((() => { const m = window.mouseWorld3D(), s = Math.sin(view3D.yaw), c = Math.cos(view3D.yaw), dx = m.x - player.x, dy = m.y - player.y; return { ahead:-(dx*s + dy*c), side:dx*c - dy*s }; })())'));
    ok(m.ahead > 1000 && Math.abs(m.side) < 300, `8. the pointer above the horizon aims ${Math.round(m.ahead)} ahead of him and ${Math.round(m.side)} to the side`);
    ok(!g.errors.length, '8. the overlay: ' + g.errors[0]);
  },
};

try {
  const order = [3, 6, 7, 8, 5, 1, 4, 2]; // the quick ones first; case 9 is part of 2
  for (const n of order) if (!only || only.includes(n) || (n === 2 && only.includes(9))) cases[n]();
  // ---------------------------------------------------------------- 10. Walls stay where they are when a chamber locks
  {
    const g = createGame({ view3d:true }), at = e => vm.runInContext(e, g.ctx);
    const p = g.api.createPlayer('Walls'); g.api.player = p; g.api.startDungeon(g.api.GATE_DEFS[2]);
    let moved = 0, seen = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const spots = lock => at(`layout = genLayout(6, ${seed}); layout.lock = ${lock}; rebuildLayout3D('#ffffff'); JSON.stringify(wallMeshes.map(m => [m.position.x, m.position.z, m.userData.nx, m.userData.nz]))`);
      const open = JSON.parse(spots(-1)), old = JSON.parse(at(`layout.lock = -1; JSON.stringify(layout.walls.map(s => s.y0 === s.y1 ? [0, inMap((s.x0 + s.x1)/2, s.y0 - 6) ? 1 : -1] : [inMap(s.x0 - 6, (s.y0 + s.y1)/2) ? 1 : -1, 0]))`));
      open.forEach((w, i) => { if (w[2] !== old[i][0] || w[3] !== old[i][1]) moved++; seen++; });
      for (const lock of [1, 3, 6]) { const shut = JSON.parse(spots(lock)); open.forEach((w, i) => { if (JSON.stringify(w) !== JSON.stringify(shut[i])) moved++; }); }
    }
    ok(seen > 300 && moved === 0, `10. walls: ${moved} walls of ${seen} stand elsewhere when a chamber is locked, or than they did with every door open`);
  }

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL ' + err.message);
  process.exit(1);
}

'use strict';

// Checks faults found by playing the 3D page: the picture must not freeze at a door or a warning, and the hunter must not vanish behind a boss.
// Runs the real 3d/render3d.js in node (tools/lib/headless.js), whose stand-in renderer counts the shader programs it has to build.
// Run: node tools/test_play_view3d.js     (prints PASS <number of checks>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

let checked = 0;
const ok = (cond, what) => { if (!cond) throw new Error(what); checked++; };

// The 3D page inside a gate, with the first frame drawn
function inGate(gate) {
  const g = createGame({ view3d: true });
  g.at = e => vm.runInContext(e, g.ctx);
  g.at(`resize(); draw(); player = createPlayer('Test'); recalcPlayer(player); player.hp = player.maxHp;
    globalThis.enter = id => { startDungeon(id === 'endless' ? ENDLESS : GATE_DEFS.find(d => d.id === id), id === 'endless'); draw(); draw(); }; enter('${gate}');`);
  return g;
}

try {
  { // 1. A chamber's doors shut and open: the same materials are made again, so no shader may be built again
    const g = inGate('e_gate'), { at } = g;
    const doors = () => at(`(() => { const n = renderer.links; for (const c of [1, 2]) { layout.lock = c; draw(); layout.lock = -1; layout.cleared = c; draw(); } return renderer.links - n; })()`);
    doors(); // the first shut door may show something new
    for (let i = 0; i < 3; i++) { const n = doors(); ok(n === 0, `1. doors: ${n} shader programs were built again when the doors shut and opened`); }
    // and nothing piles up: the kept materials stay a handful over many gates, and each replaced wall is still freed
    at(`globalThis.freed = 0; { const d = THREE.Material.prototype.dispose; THREE.Material.prototype.dispose = function () { freed++; d.call(this); }; }`);
    const round = () => { for (const id of ['e_gate', 'c_gate', 's_gate', 'endless']) { at(`enter('${id}')`); if (at('!!layout')) doors(); } return at('heldMats.size'); };
    round(); const held = round(), freed = at('freed'), links = at('renderer.links');
    for (let i = 0; i < 3; i++) round();
    ok(at('heldMats.size') === held && held <= 16, `1. kept materials grew from ${held} to ${at('heldMats.size')} over twelve gates`);
    ok(at('renderer.links') === links, `1. going from gate to gate built ${at('renderer.links') - links} shader programs again`);
    ok(at('freed') > freed + 100, '1. the old walls are no longer freed');
    ok(!g.errors.length, '1. errors: ' + g.errors.join(' / '));
  }

  { // 1b. The browser takes the 3D graphics away and gives them back: every program is gone, and after the first door they are kept again
    const g = inGate('c_gate'), { at } = g;
    const doors = () => at(`(() => { const n = renderer.links; for (const c of [1, 2]) { layout.lock = c; draw(); layout.lock = -1; layout.cleared = c; draw(); } return renderer.links - n; })()`);
    doors(); ok(doors() === 0, '1b. the doors build shaders before the graphics are lost');
    at('{ const mats = new Set(heldMats); scene.traverse(o => { if (o.material) mats.add(o.material); }); for (const m of mats) m.dispatchEvent({ type: "dispose" }); }'); // the stand-in renderer forgets the programs of all of them
    g.fire('webglcontextrestored', {});
    ok(doors() > 0, '1b. no program was lost, so this proves nothing');
    for (let i = 0; i < 3; i++) { const n = doors(); ok(n === 0, `1b. after the graphics came back ${n} shader programs are built again at every door`); }
    ok(at('heldMats.size') > 0 && at('heldMats.size') <= 16 && !g.errors.length, '1b. nothing is kept, or too much, or there were errors: ' + g.errors.join(' / '));
  }

  { // 2. A red warning or a floor patch on an empty floor: no shader is built, neither for the first one of a visit nor when the next one comes
    const kinds = { circle: `telegraphs.push({ type:'circle', x:player.x, y:player.y, r:90, t:0.2, dur:1, color:'#ff4444' })`, lane: `telegraphs.push({ type:'line', x:player.x, y:player.y, ax:1, ay:0, len:200, w:40, t:0.2, dur:1, color:'#ff4444' })`,
      web: `zones.push({ type:'circle', x:player.x, y:player.y, r:80, t:1, dur:5, kind:'web' })`, fire: `zones.push({ type:'circle', x:player.x, y:player.y, r:80, t:1, dur:5, kind:'fire' })` };
    for (const k in kinds) {
      const g = inGate('endless'), { at } = g, clear = () => at('telegraphs = []; zones = []; enemies = []; draw();'); // the open arena: no door bars or wall edges on show, which use the same shader as a lane
      const show = () => { clear(); const n = at('renderer.links'); at(kinds[k] + '; draw();'); return at('renderer.links') - n; };
      const first = show(), again = show();
      ok(first === 0, `2. ${k}: the first one of a visit built ${first} shader programs`);
      ok(again === 0, `2. ${k}: ${again} shader programs were built again for the second one`);
      at('globalThis.freed = 0; { const d = THREE.Material.prototype.dispose; THREE.Material.prototype.dispose = function () { freed++; d.call(this); }; }');
      for (let i = 0; i < 5; i++) show(); clear();
      ok(at('freed') >= 5 && at('telegraphMeshes.size + zoneMeshes.size') === 0, `2. ${k}: warnings that are over are no longer freed`);
      ok(!g.errors.length, '2. errors: ' + g.errors.join(' / '));
    }
  }

  { // 3. A boss between the camera and the hunter: he shows through as a cyan shape, and only there
    const g = inGate('d_gate'), { at } = g;
    // What each dot of a grid over the hunter ends up showing: every solid thing on the line of sight, in the renderer's order, by its own depth rule
    at(`dungeon.wave = dungeon.maxWaves; enterBossArena(); for (let i = 0; i < 260; i++) { player.hp = player.maxHp; step(1/60); }
      globalThis.boss = dungeon.bossRef; globalThis.ray = new THREE.Raycaster();
      globalThis.look = () => {
        enemies = [boss]; telegraphs = []; zones = []; player.inv = 0; player.hitFlash = 0; camera.x = player.x; camera.y = player.y; camera.shake = 0; view3D.px = player.x; view3D.py = player.y; for (let i = 0; i < 3; i++) draw();
        const solid = [], n = { veil: 0, him: 0, boss: 0, other: 0 }, mid = new THREE.Vector3(player.x, 28, player.y).project(camera3D), top = new THREE.Vector3(player.x, 58, player.y).project(camera3D).y - mid.y;
        scene.traverseVisible(o => { if (o.isMesh && !o.material.transparent) solid.push(o); });
        const of = (o, root) => { for (; o; o = o.parent) if (o === root) return true; return false; };
        for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) {
          ray.setFromCamera(new THREE.Vector2(mid.x + i / 9 * top / camera3D.aspect, mid.y + j / 9 * top * 1.3), camera3D);
          let far = Infinity, seen = null;
          for (const h of ray.intersectObjects(solid, false).sort((a, b) => a.object.renderOrder - b.object.renderOrder || a.distance - b.distance)) {
            const m = h.object.material; if (m.depthFunc === THREE.GreaterDepth ? h.distance <= far : h.distance >= far) continue;
            seen = h.object; if (m.depthWrite) far = h.distance;
          }
          if (seen) n[seen.material.depthFunc === THREE.GreaterDepth ? 'veil' : of(seen, hunterGroup) ? 'him' : of(seen, enemyMeshes.get(boss)) ? 'boss' : 'other']++;
        }
        return n;
      };
      globalThis.stand = f => { player.x = boss.x + Math.sin(view3D.yaw) * boss.size * f; player.y = boss.y + Math.cos(view3D.yaw) * boss.size * f; };`);
    for (const view of ['high', 'shoulder']) for (const hunter of ['new', 'classic']) {
      at(`settings.view = '${view}'; settings.hunter = '${hunter}'; stand(4); for (let i = 0; i < 120; i++) stepCamera3D(1/60);`);
      for (const pose of ['player.moving = false; player.dodgeT = 0; player.atkT = 0', 'player.dodgeT = 0.1', 'player.dodgeT = 0; player.atkT = 0.1; player.atkDur = 0.2; player.anim = "attack"']) {
        at(pose + '; stand(4)'); const open = at('look()');
        ok(open.veil === 0 && open.him > 15, `3. ${view} ${hunter}: in the open the cyan shape shows at ${open.veil} dots (he himself at ${open.him})`);
        at('stand(-1.2)'); const behind = at('look()');
        ok(behind.boss > 15 && behind.veil > 15, `3. ${view} ${hunter}: behind the boss he shows at ${behind.him} dots and his shape at ${behind.veil}, the boss at ${behind.boss}`);
        at('stand(0)'); const within = at('look()');
        ok(within.veil > 10, `3. ${view} ${hunter}: inside the boss his shape shows at ${within.veil} dots`);
      }
    }
    ok(!g.errors.length, '3. errors: ' + g.errors.join(' / '));
  }

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL ' + err.message);
  process.exit(1);
}

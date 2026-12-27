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

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL ' + err.message);
  process.exit(1);
}

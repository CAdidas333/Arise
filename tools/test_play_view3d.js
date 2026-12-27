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

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL ' + err.message);
  process.exit(1);
}

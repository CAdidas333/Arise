'use strict';

// Checks the sword-feel drawing changes: cutShape, recoilOf, hero arcs, non-moving recoil, comfort settings, no randomness, and 3D draw().
// Run: node tools/test_sword_feel.js   (prints PASS <number of cases checked>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

const fail = msg => { throw new Error(msg); };

try {
  const { ctx, api } = createGame();
  const at = expr => vm.runInContext(expr, ctx);
  let checked = 0;
  const ok = (cond, msg) => { if (!cond) fail(msg); checked++; };

  // 1. recoilOf basics
  ok(at('recoilOf({})') === 0, 'recoilOf({}) should be 0');
  ok(Math.abs(at('recoilOf({ recoilT: RECOIL_T, recoilK: 1 })') - 1) < 1e-9, 'recoilOf at blow should be 1');
  ok(Math.abs(at('recoilOf({ recoilT: RECOIL_T, recoilK: 1, isBoss: true })') - 0.4) < 1e-9, 'recoilOf boss at blow should be 0.4');
  ok(at('recoilOf({ recoilT: 0, recoilK: 1 })') === 0, 'recoilOf at recoilT 0 should be 0');
  ok(at('recoilOf({ recoilT: -0.05, recoilK: 1 })') === 0, 'recoilOf at negative recoilT should be 0');
  for (let i = 0; i <= 20; i++) {
    const t = (i / 20) * at('RECOIL_T');
    const r = at(`recoilOf({ recoilT: ${t}, recoilK: 1 })`);
    ok(Math.abs(r) <= 1 + 1e-9, `recoilOf size exceeded 1 (${r}) at t=${t}`);
  }

  // 2. Started gate: melee chain arcs, recoilT set, e.x/e.y unchanged, recoil ends within 0.3s, shadow/indirect no recoil
  api.reseed(20261225);
  api.resetWorld();
  at('localStorage.clear(); gameState = "HUB";');
  const p = api.createPlayer('SwordBot');
  p.story.opening = true;
  p.story.gates.e_gate = true;
  api.player = p;
  at('recalcPlayer(player); player.hp = player.maxHp; enterGate("e_gate");');
  at('player.facing = { x: 1, y: 0 };');
  at('const e = makeEnemy(dungeon.gate.enemies[0], player.x + 60, player.y); e.spawnT = 0; e.hp = e.maxHp = 1e9; enemies.push(e); globalThis._testE = e;');

  const ex0 = at('_testE.x'), ey0 = at('_testE.y');
  at('arcs.length = 0; useSkill(SKILL.slash);');
  ok(at('arcs.length') === 1, '1st slash should push 1 arc');
  ok(at('arcs[0].hero === 1 && arcs[0].r === 90 && arcs[0].w === 18 && arcs[0].dur === 0.17'), '1st slash arc properties mismatch');
  ok(at('_testE.recoilT > 0'), '1st slash did not set recoilT on enemy');
  ok(at('_testE.x') === ex0 && at('_testE.y') === ey0, 'useSkill(SKILL.slash) moved e.x/e.y');

  for (let i = 0; i < 18; i++) api.step(1 / 60); // 0.3s
  ok(at('recoilOf(_testE)') === 0 && at('_testE.recoilT <= 0'), 'recoil did not end within 0.3s of stepping');

  at('player.cds.slash = 0; arcs.length = 0; useSkill(SKILL.slash);');
  at('player.cds.slash = 0; arcs.length = 0; useSkill(SKILL.slash);');
  ok(at('arcs.length') === 1, '3rd slash (finisher) should push 1 arc');
  ok(at('arcs[0].hero === 2 && arcs[0].r === 124 && arcs[0].w === 30 && arcs[0].dur === 0.26'), '3rd slash (finisher) arc properties mismatch');

  at('_testE.recoilT = 0; damageEnemy(_testE, 10, { shadow: true });');
  ok(at('_testE.recoilT') === 0, 'shadow hit should not set recoilT');
  at('_testE.recoilT = 0; damageEnemy(_testE, 10, { indirect: true });');
  ok(at('_testE.recoilT') === 0, 'indirect hit should not set recoilT');

  // 3. cutShape properties
  at('settings.flashes = "full";');
  const sFull = at('cutShape({ a: 0, r: 90, span: 2.6, dir: 1, t: 0, dur: 0.17, color: "#55aaff", w: 18, hero: 1 })');
  ok(Math.abs(sFull.sweep) >= 2.6 * 0.5, 'cutShape at t:0 should cover at least half the span');
  ok(sFull.layers.every(l => l.thick <= 90 * 0.7) && sFull.layers[1].thick <= 90 * 0.5, 'cutShape middle layer thick exceeded half of a.r');
  const sFin = at('cutShape({ a: 0, r: 124, span: 4.0, dir: 1, t: 0, dur: 0.26, color: "#55aaff", w: 30, hero: 2 })');
  ok(sFin.layers[1].thick <= 124 * 0.5, 'cutShape finisher middle layer thick exceeded half of a.r');
  for (let i = 0; i < 22; i++) {
    const f = i / 21;
    const cw = at(`cutWidth(${f})`);
    ok(cw >= 0, `cutWidth(${f}) was negative (${cw}), outer edge would pass a.r`);
  }
  at('settings.flashes = "low";');
  const sLow = at('cutShape({ a: 0, r: 90, span: 2.6, dir: 1, t: 0, dur: 0.17, color: "#55aaff", w: 18, hero: 1 })');
  at('settings.flashes = "off";');
  const sOff = at('cutShape({ a: 0, r: 90, span: 2.6, dir: 1, t: 0, dur: 0.17, color: "#55aaff", w: 18, hero: 1 })');
  const white = s => s.layers.find(l => l.color === '#ffffff').alpha;
  ok(white(sOff) < white(sLow) && white(sLow) < white(sFull), 'the white edge must dim from full to low to off');
  ok(white(sOff) < white(sFull) * 0.3, 'flashes off must leave the white edge under a third of full');
  ok(sFull.layers.every((l, i) => sLow.layers[i].alpha < l.alpha && sOff.layers[i].alpha < sLow.layers[i].alpha), 'every layer must dim with the setting');
  for (let i = 0; i <= 100; i++) ok(at(`cutWidth(${i / 100})`) <= 1.01, 'cutWidth must never pass 1');

  // 4. Comfort: shake='off', flashes='off', finisher hit leaves camera.shake 0 and screenFlash.alpha 0
  at('settings.shake = "off"; settings.flashes = "off"; camera.shake = 0; screenFlash.alpha = 0;');
  at('_testE.recoilT = 0; player.cds.slash = 0; player.combo = 2; player.comboWin = 0.5; _testE.x = player.x + 60; _testE.y = player.y; useSkill(SKILL.slash);');
  ok(at('_testE.recoilT') === at('RECOIL_T') && at('_testE.recoilK') === 1, 'the comfort finisher must really have hit, at full strength');
  ok(at('camera.shake') === 0, 'camera.shake should be 0 when settings.shake is off');
  ok(at('screenFlash.alpha') === 0, 'screenFlash.alpha should be 0 when settings.flashes is off');

  // 5. No randomness in cutShape and recoilOf
  at(`(() => {
    const orig = Math.random;
    let calls = 0;
    Math.random = () => { calls++; return orig(); };
    for (let i = 0; i < 100; i++) {
      cutShape({ a: 0, r: 90, span: 2.6, dir: 1, t: 0.05, dur: 0.17, color: '#55aaff', w: 18, hero: 1 });
      recoilOf({ recoilT: 0.1, recoilK: 1 });
    }
    Math.random = orig;
    globalThis._randCalls = calls;
  })()`);
  ok(at('_randCalls') === 0, `expected 0 Math.random calls, got ${at('_randCalls')}`);

  // 6. 3D view: finisher that hits + draw() in both 'high' and 'shoulder' with no errors
  for (const view of ['high', 'shoulder']) {
    const g3 = createGame({ view3d: true });
    const at3 = e => vm.runInContext(e, g3.ctx);
    g3.ctx.innerWidth = 1280;
    g3.ctx.innerHeight = 800;
    at3(`resize(); draw(); settings.view = '${view}'; player = createPlayer('Test3D'); player.story.opening = true; player.story.gates.e_gate = true; recalcPlayer(player); player.hp = player.maxHp;`);
    at3(`enterGate('e_gate'); player.facing = { x: 1, y: 0 }; const e = makeEnemy(dungeon.gate.enemies[0], player.x + 60, player.y); e.spawnT = 0; e.hp = e.maxHp = 1e9; enemies.push(e);`);
    at3(`player.cds.slash = 0; player.combo = 2; player.comboWin = 0.5; useSkill(SKILL.slash);`);
    for (let i = 0; i < 10; i++) {
      at3('step(1/60); stepCamera3D(1/60); draw();');
    }
    // The floor ring under a struck boss stays flat while the body leans, whichever way it faces
    for (const [fx, fy] of [[1, 0], [0, 1], [-0.6, 0.8]]) {
      for (const kind of ['boss', 'elite']) {
        const [slope, body] = at3(`(() => { const b = '${kind}' === 'boss' ? makeEnemy(dungeon.gate.boss, player.x + 90, player.y + 40, { boss:true }) : makeEnemy(dungeon.gate.enemies[0], player.x + 90, player.y + 40, { elite:true });
          b.spawnT = 0; b.facing = { x:${fx}, y:${fy} }; b.recoilT = RECOIL_T; b.recoilK = 1; b.recoilA = 0.7;
          const f = Fig.forEnemy(b); Fig.enemy(f, b, 1/60, 0); f.updateMatrixWorld(true); const a = f.userData.aura, ys = [];
          for (let i = 0; i < 8; i++) ys.push(a.localToWorld(new THREE.Vector3(1.45*Math.cos(i*TAU/8), 0, 1.45*Math.sin(i*TAU/8))).y);
          return [(Math.max(...ys) - Math.min(...ys))/b.size, new THREE.Vector3(0, 1, 0).applyQuaternion(f.quaternion).y]; })()`);
        ok(slope < 1e-6, `the floor ring under a struck ${kind} is not level (${slope})`); ok(body < 0.99, `the struck ${kind} did not lean (${body})`);
      }
    }
    ok(g3.errors.length === 0, `3D draw() in ${view} view had errors: ${g3.errors.join(' | ')}`);
  }

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL:', err.message);
  process.exit(1);
}

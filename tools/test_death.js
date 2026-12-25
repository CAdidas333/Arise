'use strict';

// Checks that a fallen hunter stays fallen: a hit that lands after the hunter's death (a shadow's blow, a shot already in the air,
// a Death Nova or bomber blast on a timer) does not kill the boss, clear the gate, or open the extraction. A living hunter still clears it.
// Run: node tools/test_death.js   (prints PASS <number of cases checked>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

const fail = msg => { throw new Error(msg); };

try {
  const { ctx, api } = createGame();
  api.reseed(20261225);
  const at = expr => vm.runInContext(expr, ctx);
  let checked = 0;
  const ok = (cond, msg) => { if (!cond) fail(msg); checked++; };
  const steps = sec => { for (let i = 0; i < Math.round(sec*60); i++) api.step(1/60); };

  // A hunter in the first gate's boss fight, the intro over, the boss on its last point of health and standing still far from the hunter
  const bossFight = () => {
    if (api.gameState === 'DUNGEON') at('returnToHub()');
    const p = api.createPlayer('DeathBot'); api.player = p; api.resetWorld();
    api.startDungeon(api.GATE_DEFS[0]);
    at('layout = null; dungeon.wave = dungeon.maxWaves; spawnWave()');
    for (let i = 0; i < 400 && api.dungeon.state !== 'fight'; i++) api.step(1/60);
    if (api.dungeon.state !== 'fight' || !api.dungeon.bossRef) fail('the boss fight did not start');
    at('(() => { const b = dungeon.bossRef; b.spawnT = 0; b.hp = 1; b.stun = 99; b.x = player.x + 900; b.y = player.y; projectiles = []; telegraphs = []; zones = []; })()');
    return p;
  };
  const fall = () => { at('player.inv = 0; hurtPlayer(1e9)'); if (api.dungeon.state !== 'dead') fail('the hunter did not fall'); };
  // After the fall and anything that followed: still fallen, the boss still standing, nothing awarded
  const stillFallen = what => {
    steps(6); // well past the 2.3 s a boss death takes to clear the gate
    const p = api.player;
    ok(api.dungeon.state === 'dead', `${what}: the gate went to '${api.dungeon.state}' after the hunter fell`);
    ok(at('!!dungeon.bossRef && dungeon.bossRef.alive') === true, `${what}: the boss died after the hunter fell`);
    ok(Object.keys(p.cleared).length === 0 && at('highScores.gatesCleared') === 0 && at('questProgress.gatesCleared') === 0, `${what}: a gate clear was counted for a fallen hunter`);
    ok(at('pendingExtraction') === null && p.shadows.length === 0, `${what}: the extraction opened for a fallen hunter`);
    ok(p.runs.length === 1 && p.runs[0].t === 'fell' && p.hp === 0, `${what}: the run is not one fall (${JSON.stringify(p.runs)}, hp ${p.hp})`);
  };

  // 1. a living hunter still kills the boss and clears the gate
  let p = bossFight();
  at('damageEnemy(dungeon.bossRef, 50, { crit:false })');
  ok(api.dungeon.state === 'dying', 'a living hunter did not kill the boss');
  steps(3);
  ok(api.dungeon.state === 'cleared' && p.cleared.e_gate === 1, 'the gate did not clear after the boss died');

  // 2. a blow struck after the fall: the hunter's own, a shadow's, an indirect one
  for (const [what, o] of [['a direct hit', '{ crit:false }'], ['a shadow hit', '{ shadow:true, crit:false }'], ['an indirect hit', '{ indirect:true, crit:false }']]) {
    p = bossFight(); fall();
    at(`damageEnemy(dungeon.bossRef, 50, ${o})`);
    stillFallen(what);
  }

  // 3. the same frame: the shot that fells the hunter is ahead of a shadow's shot that would kill the boss
  p = bossFight();
  at(`(() => { const b = dungeon.bossRef; player.inv = 0; player.hp = 1;
    projectiles.push({ x:player.x, y:player.y-12, vx:0, vy:0, damage:1e9, size:8, color:'#f00', life:1, fromEnemy:true });
    projectiles.push({ x:b.x, y:b.y, vx:0, vy:0, damage:50, size:5, color:'#bb88ff', life:1, fromEnemy:false, hit:new Set(), shadow:true }); })()`);
  api.step(1/60);
  ok(p.runs.length === 1 && p.runs[0].t === 'fell', 'the shot did not fell the hunter');
  stillFallen('a shadow shot in the same frame');

  // 4. a Death Nova on its timer: the hunter slays an enemy beside the boss, then falls before the nova goes off
  p = bossFight();
  at(`(() => { const b = dungeon.bossRef; run.boons.nova = 3;
    const e = makeEnemy(dungeon.gate.enemies[0], b.x + 30, b.y, { scale:1 }); e.spawnT = 0; enemies.push(e);
    damageEnemy(e, 1e9, { crit:false }); })()`);
  ok(at('timers.length') > 0 && at('dungeon.bossRef.alive') === true, 'the Death Nova was not waiting on its timer');
  fall();
  stillFallen('a Death Nova after the fall');

  // 5. a bomber's blast on its timer, the same way
  p = bossFight();
  at(`(() => { const b = dungeon.bossRef, def = GATE_DEFS.flatMap(g => g.enemies).find(d => d.kind === 'bomber');
    const e = makeEnemy(def, b.x + 30, b.y, { scale:1 }); e.spawnT = 0; enemies.push(e);
    damageEnemy(e, 1e9, { crit:false }); })()`);
  ok(at('timers.length') > 0 && at('dungeon.bossRef.alive') === true, 'the bomber blast was not waiting on its timer');
  fall();
  stillFallen('a bomber blast after the fall');

  // 6. nothing heals him after the fall: a health orb already in the air, and a level-up from a late kill
  p = bossFight();
  fall();
  at("orbs.push({ type:'hp', val:0, x:player.x, y:player.y, vx:0, vy:0, t:1 }); for (let i = 0; i < 30; i++) step(1/60);");
  ok(at('orbs.length') === 0 && p.hp === 0, `a health orb put ${p.hp} health on a fallen hunter`);
  at('playerGainXp(player.xpToNext - player.xp + 1)');
  ok(p.hp === 0, `a level-up put ${p.hp} health on a fallen hunter`);

  // 7. back in the hub and into a new gate, hits land again
  at('returnToHub()'); api.startDungeon(api.GATE_DEFS[0]);
  at('(() => { const e = makeEnemy(dungeon.gate.enemies[0], player.x + 60, player.y, { scale:1 }); e.spawnT = 0; enemies.push(e); damageEnemy(e, 1e9, { crit:false }); })()');
  ok(api.run.kills === 1, 'a hit did not land in the gate after a fall');

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL: ' + (err && err.message ? err.message : err));
  process.exit(1);
}

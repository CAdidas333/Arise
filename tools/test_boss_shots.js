'use strict';

// Checks that nothing a boss fired outlives it: when the last hit comes from a shot in the air or from a shadow's blast,
// its shots and warnings are gone that frame, as they already are when a blade lands the last hit.
// Run: node tools/test_boss_shots.js   (prints PASS <number of checks>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

const fail = msg => { throw new Error(msg); };

try {
  const { ctx, api } = createGame();
  const at = expr => vm.runInContext(expr, ctx);
  let checked = 0;
  const ok = (cond, msg) => { if (!cond) fail(msg); checked++; };
  const frames = n => { for (let i = 0; i < n; i++) api.step(1/60); };

  // A level-30 hunter facing a boss with the intro over. In the Demon Castle the fifth floor is a boss floor.
  const toBoss = endless => {
    api.reseed(20261225); api.resetWorld();
    const p = api.createPlayer('ShotBot'); p.level = 30; api.player = p;
    if (endless) at('startDungeon(ENDLESS, true); enemies = []; spawnQueue = []; dungeon.wave = 5; spawnWave()');
    else at('startDungeon(GATE_DEFS[0]); dungeon.wave = dungeon.maxWaves; enterBossArena()');
    for (let i = 0; i < 400 && api.dungeon.state !== 'fight'; i++) api.step(1/60);
    ok(api.dungeon.state === 'fight' && !!api.dungeon.bossRef, 'the boss fight did not start');
    // the boss at the middle of the floor, on its last health and past its phase changes (those clear its shots on their own)
    at('(function () { const b = dungeon.bossRef; b.x = 0; b.y = 0; b.hp = 1; b.phase = 3; b.cd = 99; b.mcd = 99; b.stun = 99; player.x = 0; player.y = 300; player.inv = 0; projectiles = []; telegraphs = []; zones = []; })()');
    return api.dungeon.bossRef;
  };
  // six of the boss's shots in the air, well away from the hunter, and two of its warnings on the floor
  const bossFire = () => at(`(function () { const b = dungeon.bossRef;
    for (let i = 0; i < 6; i++) projectiles.push({ x:-300 + i*20, y:-200, vx:0, vy:-5, damage:40, size:6, color:'#ff4455', life:3, fromEnemy:true });
    telegraph({ type:'circle', x:-400, y:0, r:90, dur:5, dmg:40, color:'#ff5544', owner:b });
    telegraph({ type:'line', x:-400, y:-300, ax:1, ay:0, len:300, w:80, dur:5, dmg:40, color:'#aa55ff', owner:b });
  })()`);
  const shots = () => at('projectiles.filter(p => p.fromEnemy).length');
  const count = () => at('projectiles.length') + ' shots, ' + at('telegraphs.length') + ' warnings';
  const allGone = how => {
    ok(api.dungeon.state === 'dying' && !api.dungeon.bossRef, `${how}: the boss did not fall`);
    ok(at('projectiles.length') === 0, `${how}: ${count()} are left in the air after the boss fell`);
    ok(at('telegraphs.length') === 0, `${how}: ${count()} are left after the boss fell`);
    frames(30); // and nothing comes back while the boss breaks apart
    ok(at('projectiles.length') === 0 && at('telegraphs.length') === 0, `${how}: ${count()} came back while the boss was dying`);
  };
  // the hunter's or a shadow's shot, placed on the boss so that it lands on the next frame
  const shotOnBoss = (shadow, where) => at(`projectiles.${where}({ x:0, y:0, vx:0, vy:0, damage:9999, size:6, color:'#bb88ff', life:1, fromEnemy:false, hit:new Set()${shadow ? ', shadow:true' : ''} })`);

  // 1. while the boss lives, its shots and warnings stay (the check below would pass on an empty floor otherwise)
  toBoss(false); bossFire(); frames(3);
  ok(shots() === 6 && at('telegraphs.length') === 2, `with the boss alive there are ${count()}, expected 6 and 2`);

  // 2. a blade lands the last hit: everything the boss fired is gone (this always worked)
  at('damageEnemy(dungeon.bossRef, 9999, { crit:false })');
  allGone('a blade');

  // 3. a shadow's shot lands the last hit, first in the list, last in the list, and between the boss's shots
  for (const where of ['unshift', 'push', 'middle']) {
    toBoss(false); bossFire();
    if (where === 'middle') { shotOnBoss(true, 'push'); bossFire(); } else shotOnBoss(true, where);
    frames(1);
    allGone(`a shadow's shot (${where})`);
  }

  // 4. the hunter's own shot (the Awakening's crescent) lands the last hit
  toBoss(false); bossFire(); shotOnBoss(false, 'unshift'); frames(1);
  allGone("the hunter's shot");

  // 5. a shadow caster's blast lands the last hit, with other warnings after it in the list
  toBoss(false);
  at(`telegraph({ type:'circle', x:0, y:0, r:70, dur:0.001, dmg:9999, color:'#7744cc', friendly:true })`);
  bossFire();
  at(`telegraph({ type:'circle', x:500, y:0, r:70, dur:5, dmg:10, color:'#7744cc', friendly:true })`);
  frames(1);
  allGone("a shadow's blast");

  // 6. Demon Castle: the fight goes on after a boss floor, so a shot left in the air would still hit the hunter
  toBoss(true);
  at(`for (let i = 0; i < 6; i++) projectiles.push({ x:-90 + i*36, y:220, vx:0, vy:150, damage:40, size:6, color:'#ff4455', life:3, fromEnemy:true })`); // closing on the hunter
  shotOnBoss(true, 'unshift');
  frames(1);
  ok(api.dungeon.state === 'dying', 'Demon Castle: the boss did not fall');
  ok(at('projectiles.length') === 0, `Demon Castle: ${count()} are left in the air after the boss fell`);
  const hurt = api.run.dmgTaken;
  for (let i = 0; i < 400 && api.dungeon.state !== 'fight'; i++) api.step(1/60);
  ok(api.dungeon.state === 'fight' && api.dungeon.wave === 6, 'Demon Castle: the next floor did not begin');
  at('player.inv = 0; spawnQueue = []'); frames(90); // long enough for a shot 80 away to arrive
  ok(api.run.dmgTaken === hurt, `Demon Castle: a shot of the fallen boss hit the hunter on the next floor (${api.run.dmgTaken - hurt} damage)`);

  // 7. nothing else changed: a shot that kills an ordinary enemy clears nothing, and shots still fly, hit and run out
  api.reseed(7); api.resetWorld();
  const p = api.createPlayer('ShotBot'); p.level = 30; api.player = p;
  at('startDungeon(ENDLESS, true); enemies = []; spawnQueue = []; projectiles = []; telegraphs = []');
  at(`(function () { const d = GATE_DEFS[0].enemies[0];
    for (const x of [-300, 300]) { const e = makeEnemy(d, x, 0); e.spawnT = 0; e.stun = 99; e.hp = 1; enemies.push(e); }
    player.x = 0; player.y = 300; player.inv = 0;
    projectiles.push({ x:-300, y:0, vx:0, vy:0, damage:9999, size:6, color:'#bb88ff', life:1, fromEnemy:false, hit:new Set(), shadow:true });
    for (let i = 0; i < 4; i++) projectiles.push({ x:-200 + i*20, y:-200, vx:0, vy:-5, damage:40, size:6, color:'#ff4455', life:0.5, fromEnemy:true });
    projectiles.push({ x:0, y:260, vx:0, vy:200, damage:40, size:6, color:'#ff4455', life:3, fromEnemy:true });
    telegraph({ type:'circle', x:-400, y:0, r:90, dur:5, dmg:40, color:'#ff5544', owner:enemies[1] });
  })()`);
  frames(1);
  ok(at('enemies[0].alive') === false && at('enemies[1].alive') === true, 'the shot did not kill the first enemy only');
  ok(api.dungeon.state === 'fight', 'killing an ordinary enemy ended the fight');
  ok(shots() === 5 && at('telegraphs.length') === 1, `killing an ordinary enemy left ${count()}, expected the 5 enemy shots and 1 warning`);
  const hp0 = api.player.hp; frames(20);
  ok(api.player.hp < hp0 && shots() === 4, `the shot closing on the hunter did not hit (health ${hp0} to ${api.player.hp}, ${shots()} enemy shots left)`);
  frames(30);
  ok(shots() === 0, `${shots()} enemy shots are still flying after their time ran out`);

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL');
  console.error(err.stack);
  process.exit(1);
}

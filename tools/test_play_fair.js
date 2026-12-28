'use strict';

// Checks that a fight is fair to look at: nothing appears on top of the hunter, a warning covers all of the hit it warns of,
// nothing hurts after its danger has passed, and the end screen says what was really given.
// Run: node tools/test_play_fair.js   (prints PASS <number of checks>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

const { ctx, api } = createGame();
const at = expr => vm.runInContext(expr, ctx);
let checked = 0;
const ok = (cond, msg) => { if (!cond) throw new Error(msg); checked++; };
const frames = n => { for (let i = 0; i < n; i++) api.step(1/60); };
const enter = (level, gate, seed = 1) => { // a hunter of this level, just inside a gate
  api.reseed(seed); api.resetWorld();
  const p = api.createPlayer('FairBot'); p.level = level; api.player = p; at('recalcPlayer(player)');
  at(gate === 'endless' ? 'startDungeon(ENDLESS, true)' : `startDungeon(GATE_DEFS.find(g => g.id === '${gate}'))`);
  api.player.hp = api.player.maxHp; return p;
};
// the open floor with nothing on it: the hunter in the middle, no wave coming
const empty = () => at('layout = null; arenaW = 1400; arenaH = 1000; enemies = []; spawnQueue = []; projectiles = []; telegraphs = []; zones = []; remnants = []; player.x = 0; player.y = 0; player.inv = 0; dungeon.wait = 99');

const checks = {
  // Endless: a floor's enemies keep their distance wherever the hunter stands, by a wall and in a corner too
  'enemies on top of the hunter'() {
    for (const [px, py] of [[0, 0], [680, 0], [-680, 0], [0, 480], [0, -480], [680, 480], [-680, 480], [680, -480], [-680, -480]]) for (let seed = 1; seed <= 12; seed++) {
      enter(20, 'endless', seed);
      at(`spawnQueue = []; enemies = []; dungeon.wave = 6; player.x = ${px}; player.y = ${py}; spawnWave()`);
      const ds = at('spawnQueue.map(s => { const p = keepIn(s.x, s.y, 40); return dist(p.x, p.y, player.x, player.y); })');
      ok(ds.length > 5 && Math.min(...ds) >= 280, `endless, hunter at ${px},${py}: an enemy appears ${Math.round(Math.min(...ds))} away, expected 280 or more`);
    }
  },
  // Enemies arrive one after another; a hunter who walks on meanwhile must not find the last ones appearing beside him
  'enemies beside a walking hunter'() {
    const arrive = where => {
      let seen = 0;
      for (let i = 0; i < 400 && at('spawnQueue.length'); i++) {
        at('(() => { const s = spawnQueue[spawnQueue.length-1]; player.x = s.x; player.y = s.y; })()'); // he walks onto the point where the last one is due
        const n = at('enemies.length'); at('updateSpawns(1/60)');
        for (const d of at(`enemies.slice(${n}).map(e => dist(e.x, e.y, player.x, player.y))`)) { seen++; ok(d >= 280, `${where}: an enemy appeared ${Math.round(d)} away, expected 280 or more`); }
      }
      ok(seen > 5, `${where}: only ${seen} enemies arrived`);
      at('enemies = []');
    };
    for (let seed = 1; seed <= 12; seed++) {
      enter(20, 'd_gate', seed);
      for (let room = 1; room < at('layout.rooms.length'); room++) { at(`dungeon.wave = ${room}; layout.lock = ${room}; spawnQueue = []; enemies = []; (() => { const p = pointInRoom(${room}); player.x = p.x; player.y = p.y; })(); spawnWave()`); arrive(`chamber ${room}`); }
      enter(20, 'endless', seed); at('spawnQueue = []; enemies = []; dungeon.wave = 7; spawnWave()'); arrive('endless');
    }
    // what a boss calls to its side still arrives where the boss put it
    at('layout = null; enemies = []; spawnQueue = [{ t:0, def:GATE_DEFS[1].enemies[0], x:100, y:0, o:{} }]; player.x = 0; player.y = 0; updateSpawns(1/60)');
    ok(at('enemies[0].x') === 100, 'an enemy called by a boss was moved');
  },
  // A charge hits a body's width round the charger: the red lane is as wide and as long as that, so a hunter just off it is safe
  'charge lane as wide as the hit'() {
    const charge = (what, make, spot) => { // one charge along the x axis; spot(lane) says where the hunter goes once it is marked. Returns whether he was hit
      enter(40, 'd_gate'); empty(); at(make);
      for (let i = 0; i < 90 && !at('telegraphs.length'); i++) { at('lastMoveTime = gameTime'); frames(1); }
      const g = at('telegraphs')[0]; ok(g && g.type === 'line' && g.ax < -0.99, `${what}: no lane was marked`);
      const [along, across] = spot(g), hp = api.player.hp;
      at(`player.x = ${g.x - along}; player.y = ${g.y + across}; player.inv = 0; enemies[0].charges = 0`);
      for (let i = 0; i < 90 && at("enemies[0].state !== 'chase'"); i++) frames(1);
      return api.player.hp < hp;
    };
    const kinds = at("GATE_DEFS.flatMap((g, i) => g.enemies.map((e, k) => e.kind === 'charger' ? [e.name, i, k] : null).filter(Boolean))");
    const all = kinds.map(([name, i, k]) => [name, `enemies = [makeEnemy(GATE_DEFS[${i}].enemies[${k}], 150, 0)]; enemies[0].spawnT = 0; enemies[0].cd = 0`, 20])
      .concat(at("GATE_DEFS.map((g, i) => [g.boss.name, i, g.boss.patterns.includes('charge')]).filter(b => b[2])").map(([name, i]) => [name, `enemies = [makeEnemy(GATE_DEFS[${i}].boss, 300, 0, { boss:true })]; bossCharge(enemies[0]); enemies[0].cd = 99; enemies[0].mcd = 99`, 24]));
    ok(all.length > 3, 'no chargers were found to test');
    for (const [name, make, reach] of all) {
      for (const f of [0.15, 0.4, 0.7]) for (const side of [-1, 1]) ok(!charge(name, make, g => [g.len*f, side*(g.w/2 + 1)]), `${name}: a hunter just beside the drawn lane was hit`);
      ok(!charge(name, make, g => [g.len + 1, 0]), `${name}: a hunter just past the end of the drawn lane was hit`);
      // the hit itself is what it always was: the body plus a fixed reach
      const size = () => at('enemies[0].size');
      ok(charge(name, make, g => [g.len*0.4, size() + reach - 2]) && !charge(name, make, g => [g.len*0.4, size() + reach + 1]), `${name}: the reach of the charge has changed`);
    }
  },
  // A cleared chamber leaves no arrow waiting in the air behind the reward card; the hunter's own shots fly on
  'a shot frozen behind the reward card'() {
    enter(5, 'e_gate'); empty();
    at(`dungeon.wave = 2; projectiles = [{ x:110, y:-12, vx:-280, vy:0, damage:30, size:5, color:'#ff8844', life:3, fromEnemy:true }, { x:0, y:200, vx:0, vy:1, damage:1, size:5, color:'#00ffff', life:3, hit:new Set() }]`);
    const hp = api.player.hp; at('nextWave()');
    ok(at('dungeon.state') === 'boon', 'no reward card came up after the second wave');
    api.chooseBoon(0); at('dungeon.wait = 99'); api.player.hp = hp; frames(60);
    ok(at('dungeon.state') === 'fight' && api.player.hp >= hp && at('run.dmgTaken') === 0, 'a shot from before the reward card hit the hunter after it closed');
    ok(at('projectiles.filter(p => p.fromEnemy).length') === 0 && at('projectiles.length') === 1, "an enemy shot is left in a cleared chamber, or the hunter's own shot is gone");
  },
  // The Spider Queen's web circles only slow: standing in one as it lands costs nothing
  'a harmless web that hurts'() {
    const land = dmg => { enter(5, 'e_gate'); empty(); at(`telegraph({ type:'circle', x:0, y:0, r:110, dur:0.1, dmg:${dmg}, color:'#cc77cc', zone:{ kind:'web', dur:12, slow:0.45 } })`); const hp = api.player.hp; frames(12); return hp - api.player.hp; };
    ok(land(0) <= 0 && at('run.dmgTaken') === 0 && !(api.player.hitFlash > 0) && !(api.player.inv > 0), 'a web circle that does no damage hurt the hunter as it landed');
    ok(at('zones.length') === 1 && at('zoneSlow()') < 1, 'the web no longer slows');
    ok(land(20) > 1, 'a circle that does damage no longer hurts');
  },
  // Endless: the floor shrinks when a boss falls. A shadow left out there comes in with the hunter, near enough to be raised
  'a shadow lost outside the smaller arena'() {
    enter(20, 'endless'); at('spawnQueue = []; enemies = []; dungeon.wave = 5; spawnWave()');
    for (let i = 0; i < 400 && at('dungeon.state') !== 'fight'; i++) frames(1);
    at(`player.x = 1040; player.y = 760; remnants = [[1000, 760], [-1300, 0], [100, 50]].map(([x, y]) => ({ x, y, name:'Goblin', kind:'melee', damage:10, color:'#55aa55', size:14, elite:true, t:0, dur:14 }))`);
    at('killEnemy(dungeon.bossRef)'); for (let i = 0; i < 400 && at('arenaW') > 1400; i++) frames(1);
    ok(at('arenaW') === 1400 && at('dungeon.wave') === 6 && at('remnants').length === 3, 'the boss floor did not end with its three shadows still there');
    for (const r of at('remnants')) { const d = at(`(() => { const p = keepIn(${r.x}, ${r.y}, 20); return dist(p.x, p.y, ${r.x}, ${r.y}); })()`); ok(d < 95, `a shadow lies ${Math.round(d)} from the nearest place the hunter can stand; ARISE reaches 95`); }
    ok(!!api.nearRemnant(), 'the shadow beside the hunter is out of his reach after the floor shrank');
    ok(at('remnants[2].x') === 100 && at('remnants[2].y') === 50, 'a shadow that was inside already was moved');
  },
  // Gold still flying in from the last chamber when the gate is cleared is counted on the end screen and kept, once
  'gold still in the air at the end of a gate'() {
    for (const wait of [0, 60]) { // RETURN at once, or a second later
      enter(20, 'd_gate'); empty(); at('clearGate(makeEnemy(dungeon.gate.boss, 0, 0, { boss:true })); pendingExtraction = null');
      at(`orbs = [100, 250, 400].map((val, i) => ({ type:'gold', val, x:7000 + i, y:0, vx:0, vy:0, t:0 }))`);
      const gold = api.player.gold; at('showVictory()');
      ok(at('run.gold') === 750 && at('orbs.length') === 0, `the end screen counts ${at('run.gold')} gold of the 750 still flying in`);
      frames(wait); const bonus = at('run.bonus'); at('returnToHub()');
      ok(api.player.gold === gold + 750 + bonus, `the hunter came home with ${api.player.gold - gold - bonus} of the 750 gold still flying in`);
    }
  },
  // The page is left while the boss is still falling: the win is in the save, and counted once if the page comes back after all
  'a win lost while the boss falls'() {
    const fell = gate => { // a fresh save, and the boss of this gate (or of castle floor 5) half a second into his fall
      enter(20, gate); at(`highScores = { bestLevel:0, bestCombo:0, totalKills:0, gatesCleared:0, bestGate:'-', bestFloor:0, damageTaken:0 }; questProgress = { kills:0, damageTaken:0, gatesCleared:0 }; saveGame()`);
      at('spawnQueue = []; enemies = []; dungeon.wave = dungeon.endless ? 5 : dungeon.maxWaves; layout = null; spawnWave()');
      for (let i = 0; i < 400 && at('dungeon.state') !== 'fight'; i++) frames(1);
      at('saveOnLeave()'); const early = saved(); at('killEnemy(dungeon.bossRef)'); frames(10);
      ok(at('dungeon.state') === 'dying', `${gate}: the boss is not falling`); return early;
    };
    const saved = () => at('(() => { const d = JSON.parse(localStorage.getItem(SAVE_KEY)); return { floor:d.highScores.bestFloor, gates:d.highScores.gatesCleared, quest:d.questProgress.gatesCleared, best:d.highScores.bestGate, cleared:d.cleared.d_gate|0, flawless:d.feats.flawless, rift:d.rift }; })()');
    const settle = () => { for (let i = 0; i < 400 && at('dungeon.state') === 'dying'; i++) frames(1); };
    const e0 = fell('endless'); ok(e0.floor === 4, `endless: with its boss alive floor 5 was counted (best ${e0.floor})`);
    at('saveOnLeave(); saveOnLeave()'); ok(saved().floor === 5 && saved().gates === 0, `endless: the page was left as the boss of floor 5 fell, and the save says floor ${saved().floor}`);
    settle(); at('saveOnLeave()'); ok(at('dungeon.wave') === 6 && saved().floor === 5, 'endless: a floor was counted twice');
    const won = s => s.gates === 1 && s.quest === 1 && s.best === 'D' && s.cleared === 1 && s.flawless === 1 && s.rift === true && s.floor === 0;
    for (const times of [0, 1, 3]) { // never left, left once, left again and again
      const g0 = fell('d_gate'); ok(g0.gates === 0 && g0.cleared === 0, 'd_gate: a clear was counted with the boss alive');
      ok(at('highScores.gatesCleared') === 0 && !at("player.titles.includes('gate_walker')"), 'd_gate: undisturbed, the clear was counted or its title given before the boss had fallen');
      for (let i = 0; i < times; i++) at('saveOnLeave()');
      if (times) ok(won(saved()), `d_gate: the page was left as the boss fell, and the save says ${JSON.stringify(saved())}`);
      settle(); ok(at('dungeon.state') === 'cleared' && at('!!pendingExtraction') && at('riftNews') && at("player.titles.includes('gate_walker')"), 'd_gate: the ARISE question, the rift announcement or the title did not come');
      at('saveOnLeave()'); ok(won(saved()), `d_gate: left ${times} times as the boss fell, the clear is counted as ${JSON.stringify(saved())}`);
      at('pendingExtraction = null; riftNews = false');
    }
  },
  // XP Earned counts what the hunter was really given, with the chain bonus the fight shows
  'XP Earned on the end screen'() {
    enter(1, 'e_gate'); empty();
    const xp = () => at('(() => { let t = player.xp; for (let l = 1; l < player.level; l++) t += xpNeed(l); return t; })()'), plain = at('GATE_DEFS[0].enemies[0].xp'), was = xp();
    for (let i = 0; i < 20; i++) at('(() => { const e = makeEnemy(GATE_DEFS[0].enemies[0], 300, 0); enemies.push(e); killEnemy(e); })()');
    ok(xp() - was > plain*20, 'a chain of kills gave no bonus XP, so this proves nothing');
    ok(at('run.xp') === xp() - was, `XP Earned says ${at('run.xp')}, but the hunter was given ${xp() - was}`);
  },
};

let bad = 0;
for (const [name, run] of Object.entries(checks)) {
  try { run(); } catch (err) { bad++; console.log(`FAIL ${name}: ${err.message}`); }
}
if (bad) process.exit(1);
console.log('PASS ' + checked);

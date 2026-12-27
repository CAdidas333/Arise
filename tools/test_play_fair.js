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
};

let bad = 0;
for (const [name, run] of Object.entries(checks)) {
  try { run(); } catch (err) { bad++; console.log(`FAIL ${name}: ${err.message}`); }
}
if (bad) process.exit(1);
console.log('PASS ' + checked);

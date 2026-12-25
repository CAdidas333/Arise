'use strict';

// Checks the System rewards (boons) between waves: three different picks, none past its cap, the Elixir only for a hurt hunter,
// a pick adds one stack, and a hunter with every boon at its cap is never left on an empty reward screen (the Demon Castle, floor 60 and on).
// Run: node tools/test_boons.js   (prints PASS <number of cases checked>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

const fail = msg => { throw new Error(msg); };

try {
  const { ctx, api } = createGame();
  api.reseed(20261225);
  const at = expr => vm.runInContext(expr, ctx);
  let checked = 0;
  const ok = (cond, msg) => { if (!cond) fail(msg); checked++; };

  const BOONS = JSON.parse(at('JSON.stringify(BOONS)'));
  const stacked = BOONS.filter(b => !b.instant), capTotal = stacked.reduce((n, b) => n + b.max, 0);
  ok(BOONS.filter(b => b.instant).length === 1 && BOONS.find(b => b.instant).id === 'heal' && stacked.every(b => b.max >= 1), 'the boon list is not eleven capped boons and the Elixir');

  const endless = (level = 60) => {
    if (api.gameState === 'DUNGEON') at('returnToHub()');
    const p = api.createPlayer('BoonBot'); api.player = p; api.resetWorld();
    at(`player.level = ${level}; recalcPlayer(player)`);
    api.startDungeon(api.ENDLESS, true);
    at('enemies = []; spawnQueue = []');
    return p;
  };
  // The floor is clear: what the game does next. wave is the floor just cleared.
  const clear = wave => { at(`enemies = []; spawnQueue = []; dungeon.state = 'fight'; dungeon.wait = 0; dungeon.wave = ${wave}; nextWave()`); return api.dungeon; };
  const ids = () => api.dungeon.picks.map(b => b.id);

  // 1. the first reward comes after the second floor: three different boons, and no Elixir for a hunter at full health
  let p = endless();
  let d = clear(1);
  ok(d.state === 'fight' && d.wait > 0 && d.wave === 2, 'a reward came after the first floor');
  d = clear(2);
  ok(d.state === 'boon' && d.picks.length === 3 && new Set(ids()).size === 3, `the first reward is not three different boons: ${ids()}`);
  for (let i = 0; i < 200; i++) { clear(2); ok(!ids().includes('heal') && new Set(ids()).size === 3, `full health was offered the Elixir, or a boon twice: ${ids()}`); }

  // 2. a hurt hunter can be offered the Elixir; taking it heals half and adds no stack
  let seen = false;
  for (let i = 0; i < 200 && !seen; i++) { p.hp = p.maxHp*0.3; clear(2); seen = ids().includes('heal'); }
  ok(seen, 'a hunter at 30% health was never offered the Elixir in 200 rewards');
  at(`chooseBoon(${ids().indexOf('heal')})`);
  ok(Math.abs(p.hp - p.maxHp*0.8) < 1e-6 && Object.keys(api.run.boons).length === 0 && api.dungeon.state === 'fight', 'the Elixir did not heal half, or it left a stack');

  // 3. a pick adds one stack and the fight goes on; a place with no card does nothing
  p.hp = p.maxHp; clear(2);
  const [a] = ids();
  at('chooseBoon(7)'); at('chooseBoon(-1)');
  ok(api.dungeon.state === 'boon' && Object.keys(api.run.boons).length === 0, 'a pick with no card did something');
  at('chooseBoon(0)');
  ok(api.run.boons[a] === 1 && api.dungeon.state === 'fight' && api.dungeon.wait > 0, 'a pick did not add one stack and go back to the fight');
  at('chooseBoon(1)');
  ok(Object.values(api.run.boons).reduce((n, v) => n + v, 0) === 1, 'a second pick from the same reward was taken');

  // 4. a boon at its cap is never offered again; with two left there are two cards, with one left one card
  p = endless();
  at(`run.boons.might = ${BOONS.find(b => b.id === 'might').max}`);
  for (let i = 0; i < 200; i++) { clear(2); ok(!ids().includes('might'), 'a boon at its cap was offered'); }
  at(`BOONS.forEach(b => { if (!b.instant) run.boons[b.id] = b.max; }); run.boons.haste = 0; run.boons.focus = 1`);
  clear(2);
  ok(api.dungeon.state === 'boon' && ids().sort().join() === 'focus,haste', `two boons under their cap did not give two cards: ${ids()}`);
  at(`run.boons.haste = ${BOONS.find(b => b.id === 'haste').max}`);
  clear(2);
  ok(api.dungeon.state === 'boon' && ids().join() === 'focus', `one boon under its cap did not give one card: ${ids()}`);

  // 5. every boon at its cap and the hunter in good health: no reward screen, and the next floor starts by itself
  p = endless();
  at('BOONS.forEach(b => { if (!b.instant) run.boons[b.id] = b.max; })');
  d = clear(2);
  ok(d.state === 'fight' && d.wave === 3 && d.wait > 0, `an empty reward screen was shown (state ${d.state})`);
  for (let i = 0; i < 150; i++) api.step(1/60);
  ok(api.dungeon.state === 'fight' && at('enemies.length + spawnQueue.length') > 0, 'the next floor did not start after a reward with nothing to offer');
  // ... but a hurt hunter is still offered the Elixir, alone
  p.hp = p.maxHp*0.5; d = clear(2);
  ok(d.state === 'boon' && ids().join() === 'heal', `a hurt hunter with every boon capped was not offered the Elixir alone: ${ids()}`);
  at('chooseBoon(0)');
  ok(api.dungeon.state === 'fight', 'the Elixir did not close the reward');

  // 6. a long Demon Castle run at full health, always taking the first card: the game never waits on a reward with no cards,
  //    and the hunter ends with every boon at its cap, no more
  p = endless();
  let rewards = 0, skipped = 0;
  for (let floor = 1; floor <= 150; floor++) {
    p.hp = p.maxHp; d = clear(floor);
    if (d.state === 'boon') { ok(d.picks.length >= 1, `floor ${floor}: a reward screen with no cards`); rewards++; at('chooseBoon(0)'); ok(api.dungeon.state === 'fight', `floor ${floor}: the first card did not close the reward`); }
    else { ok(d.state === 'fight' && d.wait > 0, `floor ${floor}: the game is in state ${d.state} after a clear`); if ((floor % 2 === 0) || (floor + 1) % 5 === 0) skipped++; }
  }
  ok(rewards === capTotal && stacked.every(b => api.run.boons[b.id] === b.max), `150 floors gave ${rewards} rewards for ${capTotal} stacks: ${JSON.stringify(api.run.boons)}`);
  ok(skipped > 0, 'the run never reached a reward with nothing to offer');

  // 7. a normal gate cannot reach that point: its rewards are fewer than the stacks there are
  ok(api.GATE_DEFS.every(g => g.waves < capTotal), 'a gate has as many waves as there are boon stacks');

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL: ' + (err && err.message ? err.message : err));
  process.exit(1);
}

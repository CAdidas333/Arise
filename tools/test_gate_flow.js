'use strict';

// Plays the whole loop of a run from the inside, with no skill involved: a gate from the first chamber to the hub (chambers that lock,
// rewards, the boss intro, the fall of the boss, ARISE, the victory screen), a fall, a quit from the pause menu, and the Demon Castle's
// floors. It checks the order of things and what is counted, not how hard anything is: no health, damage or reward number is pinned.
// Run: node tools/test_gate_flow.js   (prints PASS <number of checks>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

const fail = msg => { throw new Error(msg); };

try {
  const { ctx, api, soak } = createGame();
  const at = expr => vm.runInContext(expr, ctx);
  let checked = 0;
  const ok = (cond, msg) => { if (!cond) fail(msg); checked++; };

  // A page that remembers what is shown and hidden, and its timers run by hand (the pause before the victory screen)
  const els = {};
  const el = id => els[id] || (els[id] = new Proxy({ textContent:'', innerHTML:'', style:{}, value:'' }, { get: (t, k) => k in t ? t[k] : soak }));
  ctx.document = new Proxy({ getElementById: el }, { get: (t, k) => k in t ? t[k] : soak });
  const up = id => el(id).style.display === 'flex';
  let waiting = [];
  ctx.setTimeout = fn => { waiting.push(fn); return waiting.length; };
  const runTimeouts = () => { const list = waiting; waiting = []; list.forEach(fn => fn()); };
  at('__realRandom = Math.random');

  const frames = n => { for (let i = 0; i < n; i++) api.step(1/60); };
  const until = (cond, what, max = 1200) => { for (let i = 0; i < max && !cond(); i++) api.step(1/60); ok(cond(), what); };
  const saved = () => JSON.parse(at('localStorage.getItem(SAVE_KEY)'));
  const hunter = (level = 1) => {
    api.reseed(20261225); api.resetWorld(); at('localStorage.clear(); DAILY_QUESTS.forEach(q => { q.completed = false; }); gameState = "HUB"');
    const p = api.createPlayer('FlowBot'); p.level = level; p.story.opening = true; p.story.gates.e_gate = true; api.player = p; // the story cards have their own test at('recalcPlayer(player); player.hp = player.maxHp');
    return p;
  };
  const live = () => api.enemies.filter(e => e.alive);
  // Everything that has spawned is cut down in one frame; the hunter cannot be hurt meanwhile (this is about the order of a run, not the fight)
  const killAll = () => {
    until(() => at('spawnQueue.length') === 0 && live().length > 0 && live().every(e => e.spawnT <= 0), 'the wave did not finish spawning', 900);
    at('player.inv = 99; for (const e of enemies) if (e.alive && !e.isBoss) damageEnemy(e, 1e12, { crit:false, indirect:true })');
  };
  // (callers step 8 frames after it: an elite's fall freezes the game for a moment before the wave is counted as over)
  const walkInto = i => at(`(function () { const q = pointInRoom(${i}); player.x = q.x; player.y = q.y; })()`);

  // ---------- 1. a gate, start to hub ----------
  const g = api.GATE_DEFS[0], chambers = g.waves - 1;
  let p = hunter();
  at('enterGate("e_gate")');
  ok(api.gameState === 'DUNGEON' && api.dungeon.gate === g && api.dungeon.state === 'fight' && api.dungeon.wave === 1, 'the gate did not start on wave 1');
  ok(api.layout && api.layout.rooms.length === chambers + 1 && api.layout.lock === -1, `the gate has ${api.layout && api.layout.rooms.length} rooms, expected the entrance and ${chambers} chambers`);
  ok(at('roomAt(player.x, player.y)') === 0, 'the hunter does not start in the entrance room');
  frames(120);
  ok(api.enemies.length === 0 && at('spawnQueue.length') === 0, 'enemies came before the hunter walked into the first chamber');

  let rewards = 0;
  for (let w = 1; w <= chambers; w++) {
    ok(api.dungeon.wave === w && api.layout.lock === -1, `before chamber ${w} the wave is ${api.dungeon.wave} and the lock ${api.layout.lock}`);
    walkInto(w); frames(1);
    ok(api.layout.lock === w && at('spawnQueue.length') > 0, `walking into chamber ${w} did not shut it and start the wave`);
    // the doors are shut: a hunter put in the entrance room is brought straight back into the locked chamber
    at('(function () { const q = pointInRoom(0); movePlayerTo(q.x, q.y); })()');
    ok(at('roomAt(player.x, player.y)') === w, `the hunter left chamber ${w} while it was locked`);
    killAll(); frames(8);
    ok(live().length === 0 && api.layout.lock === -1 && api.layout.cleared === w && api.dungeon.wave === w + 1, `chamber ${w} did not open when its last enemy fell`);
    if (api.dungeon.state === 'boon') {
      rewards++;
      ok(up('boon-overlay') && api.dungeon.picks.length >= 1 && api.dungeon.picks.length <= 3 && new Set(api.dungeon.picks).size === api.dungeon.picks.length, 'the reward screen does not offer one to three different rewards');
      walkInto(Math.min(w + 1, chambers)); frames(60);
      ok(api.dungeon.state === 'boon' && api.layout.lock === -1, 'the gate went on while the reward was waiting');
      at('togglePause()');
      ok(at('paused') === false, 'the game paused on the reward screen');
      const id = api.dungeon.picks[0].id, had = api.run.boons[id] || 0;
      api.chooseBoon(0);
      ok(api.dungeon.state === 'fight' && !up('boon-overlay'), 'picking a reward did not go back to the gate');
      ok(api.dungeon.picks[0].instant || api.run.boons[id] === had + 1, 'the reward picked was not added');
      api.chooseBoon(0);
      ok(api.dungeon.picks[0].instant || api.run.boons[id] === had + 1, 'a second press took the reward twice');
    }
  }
  ok(rewards >= 1, 'no reward was offered in the whole gate');
  ok(at('isBossWave()') && api.dungeon.wave === g.waves, 'after the last chamber it is not the boss wave');

  // the way out leads to the boss: an intro in which nothing can be done or hurt, then the hunt
  const kills = api.run.kills;
  frames(60);
  ok(api.layout !== null && !api.dungeon.bossRef, 'the boss came before the hunter reached the way out');
  at('player.x = layout.exit.x; player.y = layout.exit.y'); frames(1);
  ok(api.layout === null && api.dungeon.state === 'intro' && api.dungeon.bossRef && api.dungeon.bossRef.def === g.boss, 'the way out did not lead to the boss intro');
  ok(at('remnants.length') === 0 && at('rewardBoxes.length') === 0, 'something from the chambers came along to the boss arena');
  const boss = api.dungeon.bossRef, hp0 = p.hp;
  at('player.inv = 0; hurtPlayer(50); useSkill(SKILL.slash); dodge(); togglePause()');
  ok(p.hp === hp0 && at('paused') === false && !(p.cds.slash > 0), 'the hunter could be hurt, act or pause during the boss intro');
  until(() => api.dungeon.state === 'fight', 'the boss intro did not end', 400);
  ok(boss.alive && boss.hp === boss.maxHp, 'the boss was hurt during its intro');
  at('togglePause()');
  ok(at('paused') === true && up('pause-overlay'), 'the game did not pause in the boss fight');
  const t0 = api.run.time; frames(30);
  ok(api.run.time === t0, 'the run went on while paused');
  at('togglePause()');
  ok(at('paused') === false && !up('pause-overlay'), 'the game did not resume');

  // the boss falls: its guard falls with it, the gate is counted once, and the ARISE question comes up
  at('for (let i = 0; i < 3; i++) { const e = makeEnemy(dungeon.gate.enemies[0], dungeon.bossRef.x + 60*i, dungeon.bossRef.y + 80); e.spawnT = 0; enemies.push(e); }');
  const gold0 = p.gold;
  at('player.inv = 99; damageEnemy(dungeon.bossRef, 1e12, { crit:false, indirect:true })'); // indirect, so a Chain Lightning reward does not arc on to the guard
  ok(api.dungeon.state === 'dying' && api.dungeon.bossRef === null && live().length === 0, 'the boss did not fall, or its guard outlived it');
  ok(api.run.kills === kills + 1, `the boss's fall counted ${api.run.kills - kills} kills, expected 1 (its guard gives none)`);
  ok(!p.cleared.e_gate, 'the gate was counted as cleared before the boss had finished falling');
  until(() => api.dungeon.state === 'cleared', 'the gate was not cleared after the boss fell', 400);
  ok(p.cleared.e_gate === 1 && at('highScores.gatesCleared') === 1 && at('questProgress.gatesCleared') === 1 && at('highScores.bestGate') === 'E', 'the clear was not counted once in every record');
  ok(up('extraction-overlay') && at('pendingExtraction.def') === g.boss && at('extractTries') === 3, 'the ARISE question did not come up with three attempts');
  ok(!up('victory-overlay'), 'the victory screen is up behind the ARISE question');
  until(() => at('orbs.length') === 0, 'the gold the boss dropped did not reach the hunter', 600);
  ok(p.gold > gold0 && api.run.gold > 0, 'the boss dropped no gold');

  // ARISE: the first shadow never refuses; the button cannot be pressed twice at once
  at('doExtract(); doExtract()');
  ok(at('extractTries') === 2, `two presses at once spent ${3 - at('extractTries')} attempts`);
  frames(30);
  ok(p.shadows.length === 1 && p.shadows[0].name === g.boss.name && p.shadows[0].grade === 'Marshal', 'the first shadow was not raised');
  ok(at('pendingExtraction') === null && !up('extraction-overlay') && !up('victory-overlay'), 'the ARISE question did not close, or the victory screen came at once');
  runTimeouts();
  ok(up('victory-overlay') && ['S', 'A', 'B', 'C'].includes(api.run.grade), 'the victory screen did not come up with a grade');
  ok(p.runs.length === 1 && p.runs[0].t === 'gate' && p.runs[0].id === 'e_gate' && p.runs[0].grade === api.run.grade && p.runs[0].kills === api.run.kills, 'the run was not written to Recent runs');
  ok(saved().cleared.e_gate === 1 && saved().shadows.length === 1 && saved().gold === p.gold, 'the clear, the shadow or the gold was not saved');

  // back to the hub: full health, nothing left of the gate
  at('returnToHub()');
  ok(api.gameState === 'HUB' && api.dungeon === null && api.run === null && api.layout === null, 'the hub was not reached');
  ok(api.enemies.length === 0 && at('orbs.length + projectiles.length + telegraphs.length + zones.length + remnants.length + rewardBoxes.length + spawnQueue.length + timers.length') === 0, 'something of the gate was left behind');
  ok(p.hp === p.maxHp && p.mp === p.maxMp && p.shadows.every(s => !s.active), 'the hunter is not rested in the hub');
  ok(!up('victory-overlay') && !up('extraction-overlay') && !up('boon-overlay') && el('system-menu').style.display === 'block', 'a screen of the gate is still up in the hub');
  frames(200); runTimeouts();
  ok(api.gameState === 'HUB' && p.cleared.e_gate === 1, 'something from the gate ran on in the hub');

  // ---------- 2. ARISE refused three times, and LEAVE IT ----------
  const toCleared = () => {
    at('enterGate("e_gate"); dungeon.wave = dungeon.maxWaves; enterBossArena()');
    until(() => api.dungeon.state === 'fight', 'the boss fight did not start', 400);
    at('player.inv = 99; damageEnemy(dungeon.bossRef, 1e12, { crit:false })');
    until(() => api.dungeon.state === 'cleared', 'the gate was not cleared', 400);
  };
  toCleared();
  ok(at('extractChance()') < 1, 'a hunter with a shadow is still promised the next one');
  at('Math.random = () => 0.999');
  for (let i = 1; i <= 3; i++) {
    ok(up('extraction-overlay') && at('extractTries') === 4 - i, `before attempt ${i} the question is closed or ${at('extractTries')} attempts remain`);
    at('doExtract()'); frames(30);
  }
  at('Math.random = __realRandom');
  ok(p.shadows.length === 1 && at('pendingExtraction') === null && !up('extraction-overlay'), 'three refusals did not close the question, or raised a shadow');
  at('doExtract()'); frames(10);
  ok(p.shadows.length === 1, 'a fourth attempt was allowed');
  runTimeouts();
  ok(up('victory-overlay') && p.cleared.e_gate === 2 && p.runs.length === 2, 'the victory screen did not follow the lost shadow');
  at('returnToHub()');
  toCleared();
  at('if (pendingExtraction) endExtraction(200)');
  ok(at('pendingExtraction') === null && !up('extraction-overlay'), 'LEAVE IT did not close the question');
  at('doExtract()'); frames(10); runTimeouts();
  ok(p.shadows.length === 1 && up('victory-overlay') && p.cleared.e_gate === 3, 'LEAVE IT raised a shadow, or the victory screen did not follow');
  at('returnToHub()');

  // ---------- 3. a fall: counted as a fall, never as a clear ----------
  p = hunter();
  at('enterGate("e_gate")'); walkInto(1); frames(1); killAll(); frames(8);
  if (api.dungeon.state === 'boon') api.chooseBoon(0);
  walkInto(2); frames(1);
  until(() => live().some(e => e.spawnT <= 0), 'the second chamber did not fill', 300);
  at('player.inv = 0; hurtPlayer(1e9)');
  ok(api.dungeon.state === 'dead' && p.hp === 0, 'the hunter did not fall');
  ok(p.runs.length === 1 && p.runs[0].t === 'fell' && p.runs[0].id === 'e_gate' && p.runs[0].wave === 2 && p.runs[0].max === g.waves && p.runs[0].endless === false, 'the fall was not written to Recent runs');
  const dmg = api.run.dmgTaken;
  at('player.inv = 0; hurtPlayer(50); usePotion(); useSkill(SKILL.slash); dodge(); tryArise(); togglePause()');
  ok(api.run.dmgTaken === dmg && p.hp === 0 && at('paused') === false && api.dungeon.state === 'dead', 'a fallen hunter could still be hurt, heal, act or pause');
  ok(!up('death-overlay'), 'the death screen came up at once');
  frames(90);
  ok(up('death-overlay') && api.dungeon.state === 'dead', 'the death screen did not come up');
  frames(600);
  ok(api.dungeon.state === 'dead' && api.dungeon.wave === 2 && !p.cleared.e_gate && at('highScores.gatesCleared') === 0, 'the gate went on after the hunter fell');
  at('returnToHub()');
  ok(api.gameState === 'HUB' && p.hp === p.maxHp && !up('death-overlay') && p.runs.length === 1, 'the hub was not reached after a fall');
  ok(saved().runs.length === 1 && !saved().cleared.e_gate, 'the fall was not saved');

  // ---------- 4. quitting from the pause menu: nothing is counted or logged ----------
  at('enterGate("e_gate")'); walkInto(1); frames(1); killAll(); frames(8);
  if (api.dungeon.state === 'boon') api.chooseBoon(0);
  at('togglePause()');
  ok(at('paused') === true, 'the game did not pause in a chamber');
  at('returnToHub()'); // what QUIT TO HUB does
  ok(api.gameState === 'HUB' && at('paused') === false && p.runs.length === 1 && !p.cleared.e_gate && api.dungeon === null, 'quitting counted or logged something, or left the game paused');
  ok(p.level >= 1 && saved().level === p.level, 'what was earned before quitting was not saved');

  // ---------- 5. the Demon Castle: floors in the open, a boss every fifth, the castle shifts, the best floor is kept ----------
  p = hunter(30);
  at('enterEndless()');
  ok(api.gameState === 'DUNGEON' && api.dungeon.endless === true && api.layout === null && api.dungeon.gate === g, 'the Demon Castle did not start in the open on the first gate\'s floor');
  ok(at('spawnQueue.length') > 0, 'the first floor did not start by itself');
  for (let f = 1; f <= 4; f++) {
    ok(api.dungeon.wave === f && !api.dungeon.bossRef, `floor ${f} is wave ${api.dungeon.wave}, or has a boss`);
    killAll(); frames(8);
    ok(api.dungeon.wave === f + 1 && at('highScores.bestFloor') === f, `clearing floor ${f} gave wave ${api.dungeon.wave} and best floor ${at('highScores.bestFloor')}`);
    if (api.dungeon.state === 'boon') { ok(api.dungeon.picks.length > 0, 'an empty reward screen'); api.chooseBoon(0); }
    until(() => at('spawnQueue.length') > 0 || api.dungeon.state === 'intro', `floor ${f + 1} did not start`, 300);
  }
  ok(api.dungeon.state === 'intro' && api.dungeon.bossRef && api.dungeon.bossRef.def === g.boss, 'floor 5 is not a boss floor');
  until(() => api.dungeon.state === 'fight', 'the castle boss intro did not end', 400);
  at('player.hp = 1; player.inv = 99; damageEnemy(dungeon.bossRef, 1e12, { crit:false })');
  until(() => api.dungeon.state !== 'dying', 'the castle boss did not finish falling', 400);
  ok(api.dungeon.wave === 6 && at('highScores.bestFloor') === 5 && api.dungeon.gate === api.GATE_DEFS[1], 'after the fifth floor the castle did not shift to the next gate\'s floor 6');
  ok(p.hp > 1 && !up('extraction-overlay') && !p.cleared.e_gate && at('highScores.gatesCleared') === 0, 'a castle boss did not restore health, or was counted as a gate clear');
  if (api.dungeon.state === 'boon') api.chooseBoon(0);
  until(() => at('spawnQueue.length') > 0, 'floor 6 did not start', 300);
  ok(api.dungeon.state === 'fight' && at('spawnQueue').every(s => api.GATE_DEFS[1].enemies.includes(s.def)), 'floor 6 is not filled from the next gate');
  at('player.inv = 0; hurtPlayer(1e9)');
  ok(api.dungeon.state === 'dead' && p.runs[0].t === 'fell' && p.runs[0].endless === true && p.runs[0].wave === 6, 'the fall in the castle was not logged with its floor');
  at('returnToHub()');
  ok(at('highScores.bestFloor') === 5 && saved().highScores.bestFloor === 5, 'the best floor was not kept');

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL');
  console.error(err.stack);
  process.exit(1);
}

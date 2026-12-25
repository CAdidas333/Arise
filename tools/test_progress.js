'use strict';

// Checks how a hunter grows and what the hub lets them spend: levels, ranks, stat points, the skill tree, the weapon and potion shop,
// and that a save keeps all of it. Every expected value is read from the game's own tables (xpNeed, RANK_LEVELS, WEAPONS, the tree),
// so changing a number in them does not break this test; breaking a rule does.
// Run: node tools/test_progress.js   (prints PASS <number of checks>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

const fail = msg => { throw new Error(msg); };

try {
  const { ctx, api } = createGame();
  const at = expr => vm.runInContext(expr, ctx);
  let checked = 0;
  const ok = (cond, msg) => { if (!cond) fail(msg); checked++; };
  const xpNeed = L => at(`xpNeed(${L})`), rankFor = L => at(`rankFor(${L})`);
  const RANKS = at('RANKS'), RANK_LEVELS = at('RANK_LEVELS'), WEAPONS = at('WEAPONS'), TREE = api.TREE, NODE = api.NODE;
  const STATS = ['STR', 'AGI', 'INT', 'VIT', 'PER'];
  const hunter = (level = 1) => {
    api.reseed(20261225); api.resetWorld(); at('localStorage.clear(); gameState = "HUB"');
    const p = api.createPlayer('GrowBot'); p.story.opening = true; api.player = p;
    if (level > 1) { p.level = level; p.rank = rankFor(level); p.xpToNext = xpNeed(level); p.statPoints = (level - 1)*5; p.skillPoints = Math.floor(level/2); }
    return p;
  };
  const gain = n => at(`playerGainXp(${n})`);
  const spent = p => Object.values(p.tree).reduce((a, b) => a + b, 0);
  const statSum = p => STATS.reduce((a, k) => a + p.stats[k], 0);
  const saved = () => JSON.parse(at('localStorage.getItem(SAVE_KEY)'));

  // ---------- 1. levels ----------
  let p = hunter();
  ok(p.level === 1 && p.xp === 0 && p.xpToNext === xpNeed(1) && p.rank === RANKS[0] && p.statPoints === 0 && p.skillPoints === 0, 'a new hunter does not start at level 1 with nothing to spend');
  gain(p.xpToNext - 1);
  ok(p.level === 1 && p.xp === xpNeed(1) - 1, 'one XP short of the next level changed the level');
  gain(1);
  ok(p.level === 2 && p.xp === 0 && p.xpToNext === xpNeed(2), 'reaching the XP needed did not give level 2 with the bar empty');
  ok(p.statPoints === 5 && p.skillPoints === 1, `level 2 gave ${p.statPoints} stat points and ${p.skillPoints} skill points, expected 5 and 1`);
  gain(p.xpToNext + 7);
  ok(p.level === 3 && p.xp === 7, `XP over the level did not carry over (level ${p.level}, ${p.xp} XP)`);
  ok(p.statPoints === 10 && p.skillPoints === 1, 'an odd level gave a skill point, or no stat points');
  ok(at('highScores.bestLevel') === 3 && saved().level === 3 && saved().xp === 7, 'a level-up was not recorded and saved');
  // many levels in one gain: every level pays out, none is skipped
  let need = 0; for (let L = 3; L < 40; L++) need += xpNeed(L);
  gain(need - 7);
  ok(p.level === 40 && p.xp === 0, `XP for levels 3 to 40 in one gain gave level ${p.level} with ${p.xp} XP`);
  ok(p.statPoints === 39*5 && p.skillPoints === 20 && p.xpToNext === xpNeed(40) && p.rank === rankFor(40), 'a gain of many levels skipped a payout');
  for (let L = 1; L < 140; L++) ok(xpNeed(L + 1) > xpNeed(L) && xpNeed(L) > 0 && Number.isInteger(xpNeed(L)), `level ${L + 1} does not need more XP than level ${L}`);

  // ranks: one level short keeps the old rank, the threshold gives the new one, and it never goes back
  ok(RANKS.length === RANK_LEVELS.length && RANK_LEVELS[0] === 1, 'the rank table and its levels do not line up');
  for (let i = 1; i < RANKS.length; i++) {
    const at0 = RANK_LEVELS[i];
    ok(at0 > RANK_LEVELS[i - 1] && rankFor(at0 - 1) === RANKS[i - 1] && rankFor(at0) === RANKS[i], `rank ${RANKS[i]} does not begin exactly at level ${at0}`);
    p = hunter(at0 - 1);
    ok(p.rank === RANKS[i - 1], `a level ${at0 - 1} hunter is not ${RANKS[i - 1]}-rank`);
    gain(p.xpToNext);
    ok(p.level === at0 && p.rank === RANKS[i], `reaching level ${at0} did not make the hunter ${RANKS[i]}-rank`);
  }
  ok(rankFor(RANK_LEVELS[RANKS.length - 1] + 500) === RANKS[RANKS.length - 1] && rankFor(0) === RANKS[0], 'a level past the table has no rank');

  // a kill streak adds XP, up to a limit; a level-up in a gate is a second wind, never more than full health
  const forCombo = c => { p = hunter(50); at(`comboCount = ${c}`); gain(1000); return p.xp; };
  ok(forCombo(10) > forCombo(0) && forCombo(50) > forCombo(10) && forCombo(500) === forCombo(50), 'the kill-streak XP bonus does not grow and then stop');
  p = hunter(20); at('comboCount = 0; recalcPlayer(player); gameState = "DUNGEON"'); p.hp = 1; p.mp = 0;
  gain(p.xpToNext);
  ok(p.hp > 1 && p.hp < p.maxHp && p.mp === p.maxMp, `a level-up in a gate left ${p.hp} of ${p.maxHp} health and ${p.mp} of ${p.maxMp} mana`);
  p.hp = p.maxHp - 1; gain(p.xpToNext);
  ok(p.hp === p.maxHp, 'a level-up took health past the maximum, or left it short');
  at('gameState = "HUB"');

  // ---------- 2. stat points ----------
  p = hunter();
  at('allocateStat("STR")');
  ok(p.stats.STR === 5 && p.statPoints === 0, 'a stat went up with no points to spend');
  p = hunter(4); // 15 points
  const before = statSum(p) + p.statPoints, dmg0 = at('pDamage()'), hp0 = p.maxHp, mp0 = p.maxMp;
  at('allocateStat("STR")');
  ok(p.stats.STR === 6 && p.statPoints === 14 && at('pDamage()') > dmg0, 'a point in STR did not raise it and the damage');
  at('allocateStat("VIT")');
  ok(p.stats.VIT === 6 && p.maxHp > hp0 && p.hp === p.maxHp, 'a point in VIT did not raise health');
  at('allocateStat("INT")');
  ok(p.stats.INT === 6 && p.maxMp > mp0 && p.mp === p.maxMp, 'a point in INT did not raise mana');
  at('allocateStat("LUCK"); allocateStat(""); allocateStat(undefined)');
  ok(p.statPoints === 12 && Object.keys(p.stats).join() === STATS.join(), 'a stat that does not exist took a point or was created');
  ok(saved().stats.STR === 6 && saved().statPoints === 12, 'spending a stat point was not saved');
  at('autoAssign()');
  ok(p.statPoints === 0 && statSum(p) + p.statPoints === before, 'AUTO did not spend every point, or made some up');
  ok(Math.max(...STATS.map(k => p.stats[k])) - Math.min(...STATS.map(k => p.stats[k])) <= 1, `AUTO left the stats uneven: ${JSON.stringify(p.stats)}`);
  const snap = JSON.stringify(p.stats); at('autoAssign()');
  ok(JSON.stringify(p.stats) === snap, 'AUTO with no points changed the stats');

  // ---------- 3. the skill tree ----------
  ok(TREE.length === 3 && TREE.every(b => b.nodes.length >= 1) && Object.keys(NODE).length === TREE.reduce((a, b) => a + b.nodes.length, 0), 'the tree is not three branches of distinct nodes');
  p = hunter(); const first = TREE[0].nodes[0].id, second = TREE[0].nodes[1].id;
  api.buyNode(first);
  ok(!p.tree[first] && p.skillPoints === 0, 'a node was bought with no skill point');
  p = hunter(60); const pts = p.skillPoints;
  api.buyNode(second);
  ok(!p.tree[second] && p.skillPoints === pts, 'a node was bought before the one above it');
  api.buyNode('no_such_node'); api.buyNode(undefined);
  ok(p.skillPoints === pts && spent(p) === 0, 'a node that does not exist took a point');
  for (let i = 0; i < NODE[first].max + 3; i++) api.buyNode(first);
  ok(p.tree[first] === NODE[first].max && p.skillPoints === pts - NODE[first].max, 'a node went past its top rank, or the points do not add up');
  api.buyNode(second);
  ok(p.tree[second] === 1, 'the next node did not open once the one above it was owned');
  ok(saved().tree[first] === NODE[first].max && saved().skillPoints === p.skillPoints, 'the skill tree was not saved');
  // every node does what a rank in it should: the hunter's numbers never get worse for owning it
  for (const b of TREE) for (const n of b.nodes) {
    ok(n.max >= 1 && typeof n.name === 'string' && typeof n.desc === 'string' && NODE[n.id].branch === b, `node ${n.id} is malformed`);
    p = hunter(100); at('recalcPlayer(player)');
    const base = { hp:p.maxHp, dmg:at('pDamage()'), spd:at('pSpeed()'), crit:at('pCrit()'), def:at('pDefense()'), cd:at('cdMult()'), army:at('armyCap()') };
    for (const m of b.nodes) { for (let i = 0; i < m.max; i++) api.buyNode(m.id); if (m === n) break; }
    ok(p.tree[n.id] === n.max, `node ${n.id} cannot be filled by a level 100 hunter`);
    ok(p.maxHp >= base.hp && at('pDamage()') >= base.dmg && at('pSpeed()') >= base.spd && at('pCrit()') >= base.crit && at('pDefense()') >= base.def && at('cdMult()') <= base.cd && at('cdMult()') > 0 && at('armyCap()') >= base.army, `owning ${n.id} made the hunter weaker`);
    ok(p.hp === p.maxHp, `buying ${n.id} left the hunter short of full health in the hub`);
  }
  const total = Object.values(NODE).reduce((a, n) => a + n.max, 0);
  p = hunter(total*2);
  for (let pass = 0; pass < 8; pass++) for (const id of Object.keys(NODE)) api.buyNode(id);
  ok(spent(p) === total && p.skillPoints === 0, `a level ${total*2} hunter cannot fill the tree exactly (${spent(p)} of ${total} ranks, ${p.skillPoints} points left)`);
  const full = p.maxHp;
  at('respec()');
  ok(spent(p) === 0 && p.skillPoints === total && p.maxHp <= full && p.hp === p.maxHp, 'RESET TREE did not refund every point and settle the health');
  at('respec()');
  ok(p.skillPoints === total, 'RESET TREE on an empty tree changed the points');

  // ---------- 4. the shop ----------
  ok(WEAPONS[0].cost === 0 && WEAPONS.every((w, i) => i === 0 || (w.cost > WEAPONS[i - 1].cost && w.mult > WEAPONS[i - 1].mult)), 'a later weapon is not dearer and stronger than the one before');
  p = hunter(); p.gold = WEAPONS[1].cost - 1;
  at('buyWeapon()');
  ok(p.weapon === 0 && p.gold === WEAPONS[1].cost - 1, 'a weapon was sold for less than its price');
  for (let i = 1; i < WEAPONS.length; i++) {
    const d0 = at('pDamage()'); p.gold = WEAPONS[i].cost + 3;
    at('buyWeapon()');
    ok(p.weapon === i && p.gold === 3 && at('pDamage()') > d0, `buying weapon ${i} did not take its price and raise the damage`);
  }
  p.gold = 1e9; at('buyWeapon()');
  ok(p.weapon === WEAPONS.length - 1 && p.gold === 1e9, 'something was sold past the last weapon');
  ok(saved().weapon === WEAPONS.length - 1, 'the weapon was not saved');
  p = hunter(7); const pc = at('potionCost()'), have = p.potions;
  ok(pc > 0 && have < 5, 'a potion is free, or a new hunter starts with a full belt');
  p.gold = pc - 1; at('buyPotion()');
  ok(p.potions === have && p.gold === pc - 1, 'a potion was sold for less than its price');
  p.gold = pc*10;
  for (let i = 0; i < 9; i++) at('buyPotion()');
  ok(p.potions === 5 && p.gold === pc*10 - pc*(5 - have), `the belt holds ${p.potions} potions, or the gold is wrong (${p.gold})`);
  ok(saved().potions === 5 && saved().gold === p.gold, 'the potions were not saved');

  // ---------- 5. a save keeps all of it ----------
  p = hunter(33); gain(123);
  at('autoAssign()'); for (const id of Object.keys(NODE)) api.buyNode(id);
  p.gold = WEAPONS[1].cost + WEAPONS[2].cost + 777; at('buyWeapon(); buyWeapon(); buyPotion()');
  at('saveGame()');
  const keep = JSON.stringify([p.name, p.level, p.xp, p.rank, p.stats, p.statPoints, p.skillPoints, p.tree, p.weapon, p.potions, p.gold, p.maxHp, p.maxMp, p.xpToNext]);
  at('player = null');
  ok(at('loadGame()') === true, 'the save did not load');
  const q = api.player;
  ok(JSON.stringify([q.name, q.level, q.xp, q.rank, q.stats, q.statPoints, q.skillPoints, q.tree, q.weapon, q.potions, q.gold, q.maxHp, q.maxMp, q.xpToNext]) === keep, 'a loaded hunter is not the hunter that was saved');
  ok(q.hp === q.maxHp && q.mp === q.maxMp, 'a loaded hunter is not at full health');

  // ---------- 6. two thousand things done in the hub, in any order: the books always balance ----------
  p = hunter(); at('__r = Math.random');
  const ids = Object.keys(NODE);
  for (let i = 0; i < 2000; i++) {
    const r = Math.floor(at('__r()')*10), n = Math.floor(at('__r()')*1000);
    const what = r === 0 ? `playerGainXp(${n*40})` : r === 1 ? `allocateStat(${JSON.stringify(STATS[n % 5])})` : r === 2 ? 'autoAssign()' : r === 3 ? `buyNode(${JSON.stringify(ids[n % ids.length])})`
      : r === 4 ? (n < 100 ? 'respec()' : 'void 0') : r === 5 ? 'buyWeapon()' : r === 6 ? 'buyPotion()' : r === 7 ? `player.gold += ${n*5}` : r === 8 ? 'saveGame(); loadGame()' : 'renderSystemMenu()';
    at(what); p = api.player;
    const where = `after step ${i} (${what})`;
    ok(spent(p) + p.skillPoints === Math.floor(p.level/2), `skill points do not add up ${where}`);
    ok(statSum(p) + p.statPoints === 25 + 5*(p.level - 1), `stat points do not add up ${where}`);
    ok(p.gold >= 0 && Number.isInteger(p.gold) && p.potions >= 0 && p.potions <= 5 && p.weapon >= 0 && p.weapon < WEAPONS.length, `gold, potions or weapon out of range ${where}`);
    ok(p.xp >= 0 && p.xp < p.xpToNext && p.xpToNext === xpNeed(p.level) && p.rank === rankFor(p.level), `level, XP or rank out of step ${where}`);
    ok(Number.isFinite(p.maxHp) && p.maxHp > 0 && p.hp > 0 && p.hp <= p.maxHp && p.mp >= 0 && p.mp <= p.maxMp, `health or mana out of range ${where}`);
  }

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL');
  console.error(err.stack);
  process.exit(1);
}

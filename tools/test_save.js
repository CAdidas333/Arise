'use strict';

// Checks saving and loading: a full hunter survives a save and load unchanged, and a damaged or hand-edited save
// still loads (it never throws, which would leave the title screen stuck) with every bad field set to a safe value.
// Run: node tools/test_save.js   (prints PASS <number of cases checked>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

const fail = msg => { throw new Error(msg); };

try {
  const { ctx, api, soak } = createGame();
  api.reseed(20261225);
  const at = expr => vm.runInContext(expr, ctx);
  let checked = 0;
  const ok = (cond, msg) => { if (!cond) fail(msg); checked++; };

  // A page that keeps the text written to its elements; anything else done to an element is swallowed
  const els = {};
  const el = id => els[id] || (els[id] = new Proxy({ textContent:'', innerHTML:'', style:{}, value:'' }, { get: (t, k) => k in t ? t[k] : soak }));
  ctx.document = new Proxy({ getElementById: el }, { get: (t, k) => k in t ? t[k] : soak });

  const raw = () => at('localStorage.getItem(SAVE_KEY)');
  const put = d => at(`localStorage.setItem(SAVE_KEY, ${JSON.stringify(typeof d === 'string' ? d : JSON.stringify(d))})`);
  const defaults = JSON.parse(at('JSON.stringify(settings)'));
  const resetSettings = () => at(`Object.keys(settings).forEach(k => { delete settings[k]; }); Object.assign(settings, ${JSON.stringify(defaults)})`);

  // A hunter with something in every saved field
  const rich = () => {
    api.player = api.createPlayer('Sung Jinwoo'); api.resetWorld(); resetSettings();
    at(`(() => {
      const p = player;
      p.level = 31; p.rank = rankFor(31); p.xp = 1234; p.xpToNext = xpNeed(31);
      Object.assign(p.stats, { STR:42, AGI:30, INT:18, VIT:35, PER:27 }); p.statPoints = 3; p.skillPoints = 2;
      p.tree = { edge:3, aegis:2, army:1 }; p.weapon = 2; p.gold = 98765; p.potions = 4;
      p.cleared = { e_gate:7, d_gate:3, c_gate:1 };
      p.gear.armor = rollGear(20, 1, 2); p.gear.armor.slot = 'armor';
      for (let i = 0; i < 5; i++) p.bag.push(rollGear(10 + i, 0, 1));
      p.shadows.push({ name:'Goblin', nick:'Igris', kind:'melee', damage:9, level:12, color:'#55aa55', size:11, grade:'Soldier' });
      p.shadows.push({ name:GATE_DEFS[0].boss.name, nick:'', kind:'boss', damage:30, level:20, color:'#aa3355', size:18, grade:'Marshal' });
      p.slain = { Goblin:40 }; p.feats = { perfects:6, boxes:4, flawless:1 };
      p.story = { opening:true, gates:{ e_gate:true }, arose:true };
      p.rift = true; p.rifts = 2; p.riftSeen = true;
      p.runs = [{ t:'gate', id:'e_gate', grade:'A', time:61, kills:30 }];
      highScores = { bestLevel:31, bestCombo:22, totalKills:900, gatesCleared:11, bestGate:'C', bestFloor:8, damageTaken:5400 };
      questDate = today(); questProgress = { kills:25, damageTaken:120, gatesCleared:1 };
      DAILY_QUESTS.concat(BONUS_QUESTS).forEach(q => { q.completed = false; });
      DAILY_QUESTS[0].completed = true; BONUS_QUESTS[1].completed = true; bonusQuestsUnlocked = true;
      Object.assign(settings, { music:0.25, sfx:0.8, aim:AIM_MODES[1], hunter:'classic', shake:'low', flashes:'off', numbers:'off', rumble:'off' });
      recalcPlayer(p); checkTitles(true); saveGame();
    })()`);
    return JSON.parse(raw());
  };
  // Load a save made from the rich one with one thing changed. Returns what loadGame returned; throws if it threw.
  const loadWith = change => {
    const d = rich(); const out = change(d);
    put(out === undefined ? d : out); resetSettings();
    return at('loadGame()');
  };

  // 1. a good save loads to the same hunter: saving again gives the same save, field for field
  const first = rich(), firstRaw = raw();
  ok(first.name === 'Sung Jinwoo' && first.level === 31 && first.shadows.length === 2 && first.bag.length === 5, 'the test save is not the hunter that was built');
  resetSettings(); at('highScores = { bestLevel:0, bestCombo:0, totalKills:0, gatesCleared:0, bestGate:"-", bestFloor:0, damageTaken:0 }; questProgress = { kills:0, damageTaken:0, gatesCleared:0 }; bonusQuestsUnlocked = false');
  at('DAILY_QUESTS.concat(BONUS_QUESTS).forEach(q => { q.completed = false; })');
  ok(at('loadGame()') === true, 'a good save did not load');
  const p = api.player;
  ok(p.name === 'Sung Jinwoo' && p.level === 31 && p.xp === 1234 && p.gold === 98765 && p.potions === 4 && p.weapon === 2, 'the basics changed on load');
  ok(JSON.stringify(p.stats) === JSON.stringify(first.stats) && p.statPoints === 3 && p.skillPoints === 2, 'stats or points changed on load');
  ok(JSON.stringify(p.tree) === JSON.stringify(first.tree) && JSON.stringify(p.cleared) === JSON.stringify(first.cleared), 'the skill tree or gate clears changed on load');
  ok(p.shadows[0].nick === 'Igris' && p.shadows[1].grade === 'Marshal' && p.gear.armor && p.bag.length === 5, 'shadows or gear changed on load');
  ok(at('settings.music') === 0.25 && at('settings.sfx') === 0.8 && at('settings.shake') === 'low' && at('settings.hunter') === 'classic', 'settings changed on load');
  ok(at('highScores.bestCombo') === 22 && at('highScores.bestGate') === 'C' && at('questProgress.kills') === 25, 'records or quest counts changed on load');
  ok(at('DAILY_QUESTS[0].completed') === true && at('BONUS_QUESTS[1].completed') === true && at('DAILY_QUESTS[1].completed') === false, 'quest marks changed on load');
  at('saveGame()');
  ok(raw() === firstRaw, 'saving a loaded hunter does not give the same save');

  // 2. quest marks belong to the save: a second load does not keep marks from the first
  loadWith(d => { d.questsCompleted = []; d.bonusCompleted = []; });
  ok(at('DAILY_QUESTS.some(q => q.completed)') === false && at('BONUS_QUESTS.some(q => q.completed)') === false, 'quest marks leaked from an earlier load');

  // 3. nothing that is not a save loads
  for (const junk of ['[1,2]', '5', '"hi"', 'null', '{', '', '{"level":9}']) {
    put(junk); ok(at('loadGame()') === false, `loaded a non-save: ${junk}`);
  }

  // 4. damaged fields: the load never throws, the hunter is sound, the STATUS tab draws and the hunter saves again
  const html = '<img src=x onerror=alert(1)>';
  const damage = {
    'shadows a number': d => { d.shadows = 5; }, 'shadows an object': d => { d.shadows = { a:1 }; }, 'a null shadow': d => { d.shadows = [null, 7, 'x', d.shadows[0]]; },
    'shadow numbers bad': d => { d.shadows = [{ name:'Goblin', damage:-4, level:'x', size:-1, color:html, grade:html, kind:html, nick:html }]; },
    'stats text': d => { d.stats = { STR:html, AGI:'abc', VIT:null, INT:-500, PER:1e308, LUCK:9 }; }, 'stats a string': d => { d.stats = 'hello'; }, 'stats missing': d => { delete d.stats; },
    'cleared a string': d => { d.cleared = 'yes'; }, 'cleared a number': d => { d.cleared = 7; }, 'cleared junk': d => { d.cleared = { e_gate:html, nope:4, d_gate:-2, c_gate:2.9 }; },
    'tree a string': d => { d.tree = 'x'; }, 'tree junk': d => { d.tree = { edge:-5, aegis:'99', nope:3 }; },
    'gear a string': d => { d.gear = 'x'; }, 'gear null': d => { d.gear = null; }, 'bag an object': d => { d.bag = { length:3 }; },
    'settings junk': d => { d.settings = { music:'loud', sfx:-3, aim:5, shake:html, extra:html }; }, 'settings a string': d => { d.settings = 'x'; }, 'volume too high': d => { d.settings.music = 40; d.settings.sfx = null; },
    'records text': d => { d.highScores = { bestCombo:html, totalKills:null, bestGate:html, bestLevel:-3, extra:html }; }, 'records a string': d => { d.highScores = 'x'; },
    'quest counts text': d => { d.questProgress = { kills:html, damageTaken:null, gatesCleared:-1 }; }, 'quest date an object': d => { d.questDate = { a:1 }; },
    'quests done a number': d => { d.questsCompleted = 5; }, 'quests done an object': d => { d.questsCompleted = { a:1 }; }, 'bonus done a string': d => { d.bonusCompleted = 'pushups'; },
    'name an object': d => { d.name = { a:1 }; }, 'name long': d => { d.name = 'x'.repeat(5000); },
    'level huge': d => { d.level = 1e12; }, 'level text': d => { d.level = 'abc'; }, 'level negative': d => { d.level = -8; },
    'gold text': d => { d.gold = 'abc'; }, 'gold negative': d => { d.gold = -50; }, 'gold endless': d => JSON.stringify(d).replace('"gold":98765', '"gold":1e999'),
    'xp negative': d => { d.xp = -5; }, 'potions negative': d => { d.potions = -3; }, 'points negative': d => { d.skillPoints = -3; d.statPoints = -9; }, 'weapon text': d => { d.weapon = 'abc'; },
    'story a string': d => { d.story = 'x'; }, 'story gates a string': d => { d.story = { gates:'x' }; }, 'titles a string': d => { d.titles = 'abc'; }, 'runs a string': d => { d.runs = 'abc'; },
    'slain a list': d => { d.slain = [1, 2]; }, 'feats a string': d => { d.feats = 'x'; }, 'version text': d => { d.v = 'abc'; }, 'everything else gone': d => ({ name:'Lone' }),
  };
  const whole = n => Number.isInteger(n) && n >= 0;
  for (const [what, change] of Object.entries(damage)) {
    let loaded;
    try { loaded = loadWith(change); } catch (e) { fail(`${what}: loadGame threw (${e.message})`); }
    ok(loaded === true, `${what}: the save did not load`);
    const h = api.player, st = h.stats;
    ok(typeof h.name === 'string' && h.name.length >= 1 && h.name.length <= 16, `${what}: bad name ${JSON.stringify(h.name).slice(0, 40)}`);
    ok(Object.keys(st).join() === 'STR,AGI,INT,VIT,PER' && Object.values(st).every(v => Number.isInteger(v) && v >= 1), `${what}: bad stats ${JSON.stringify(st)}`);
    ok(Number.isInteger(h.level) && h.level >= 1 && Number.isFinite(h.maxHp) && h.maxHp > 0 && Number.isFinite(h.maxMp) && h.maxMp > 0 && h.hp === h.maxHp, `${what}: bad level or health (${h.level}, ${h.maxHp}, ${h.maxMp})`);
    ok([h.gold, h.xp, h.potions, h.statPoints, h.skillPoints].every(whole) && h.weapon >= 0, `${what}: a count is not a whole number (${[h.gold, h.xp, h.potions, h.statPoints, h.skillPoints]})`);
    ok(h.cleared && typeof h.cleared === 'object' && Object.entries(h.cleared).every(([id, n]) => api.GATE_DEFS.some(g => g.id === id) && Number.isInteger(n) && n > 0), `${what}: bad gate clears ${JSON.stringify(h.cleared)}`);
    ok(Array.isArray(h.shadows) && h.shadows.length <= 40 && h.shadows.every(s => s && s.damage > 0 && s.level >= 1 && s.size > 0 && /^#[0-9a-f]{3,8}$/i.test(s.color)), `${what}: bad shadows ${JSON.stringify(h.shadows).slice(0, 200)}`);
    const set = JSON.parse(at('JSON.stringify(settings)'));
    ok(Object.keys(set).join() === Object.keys(defaults).join() && set.music >= 0 && set.music <= 1 && set.sfx >= 0 && set.sfx <= 1, `${what}: bad settings ${JSON.stringify(set)}`);
    const hs = JSON.parse(at('JSON.stringify(highScores)')), qp = JSON.parse(at('JSON.stringify(questProgress)'));
    ok(Object.entries(hs).every(([k, v]) => k === 'bestGate' ? ['-', 'E', 'D', 'C', 'B', 'A', 'S'].includes(v) : whole(v)) && Object.keys(hs).length === 7, `${what}: bad records ${JSON.stringify(hs)}`);
    ok(Object.values(qp).every(whole) && Object.keys(qp).length === 3 && typeof at('questDate') === 'string', `${what}: bad quest counts ${JSON.stringify(qp)}`);
    let tab; try { tab = at('tabStatus()'); at('saveGame()'); } catch (e) { fail(`${what}: the loaded hunter cannot be shown or saved (${e.message})`); }
    ok(!tab.includes('onerror') && !raw().includes('onerror'), `${what}: text from the save reached the page or the next save`);
  }

  // 5. the particular repairs
  loadWith(d => { d.shadows = Array.from({ length: 60 }, (_, i) => ({ name:'Goblin', kind:'melee', damage:5 + i, level:1, color:'#55aa55', size:11, grade:'Soldier' })); });
  ok(api.player.shadows.length === 40, 'more than 40 shadows loaded');
  loadWith(d => { d.shadows = [null, 7, 'x', d.shadows[0]]; });
  ok(api.player.shadows.length === 1 && api.player.shadows[0].nick === 'Igris', 'the good shadow beside the bad ones was lost');
  loadWith(d => { d.cleared = { e_gate:'4', nope:4, d_gate:-2, c_gate:2.9 }; });
  ok(JSON.stringify(api.player.cleared) === '{"e_gate":4,"c_gate":2}', `gate clears not cleaned: ${JSON.stringify(api.player.cleared)}`);
  loadWith(d => { d.stats = { STR:60.9, AGI:'33', VIT:0, INT:-500, PER:'abc' }; });
  ok(JSON.stringify(api.player.stats) === '{"STR":60,"AGI":33,"INT":5,"VIT":5,"PER":5}', `stats not cleaned: ${JSON.stringify(api.player.stats)}`);
  loadWith(d => { d.settings = { music:40, sfx:'0.5', aim:'nope', extra:1 }; });
  ok(at('settings.music') === 1 && at('settings.sfx') === defaults.sfx && at('settings.aim') === 'auto' && at('settings.extra') === undefined, `settings not cleaned: ${at('JSON.stringify(settings)')}`);
  loadWith(d => { d.gold = 12.9; d.level = 31.7; d.name = 'A&B <3'; });
  ok(api.player.gold === 12 && api.player.level === 31 && api.player.name === 'A&B <3', 'a fraction was not rounded down, or a plain name was changed');

  // names that every object carries, lists where a word belongs, and numbers without end (from the review of pull request 5)
  loadWith(d => { d.settings = { shake:['full'], flashes:['low'], numbers:['off'], music:[0.3] }; });
  ok(at('settings.shake') === defaults.shake && at('settings.flashes') === defaults.flashes && at('settings.music') === defaults.music, `a list was taken as a setting: ${at('JSON.stringify(settings)')}`);
  ok(at('tabControls()').includes('Screen shake'), 'the CONTROLS tab cannot be drawn after a damaged setting');
  loadWith(d => JSON.stringify(d).replace(/"tree":\{[^}]*\}/, '"tree":{"constructor":2,"toString":1,"edge":1}'));
  ok(JSON.stringify(api.player.tree) === '{"edge":1}', `skill tree not cleaned: ${JSON.stringify(api.player.tree)}`);
  loadWith(d => { d.shadows = [Object.assign({}, d.shadows[0], { grade:'constructor', damage:'1e999', size:'1e999' })]; });
  ok(api.player.shadows[0].grade === 'Soldier' && api.player.shadows[0].damage === 5 && api.player.shadows[0].size === 14, `shadow not cleaned: ${JSON.stringify(api.player.shadows[0])}`);
  for (const blank of [[], [''], '   ']) { loadWith(d => { d.name = blank; }); ok(api.player.name === 'Hunter', `a blank name loaded as ${JSON.stringify(api.player.name)}`); }

  // 6. the older-save paths still work: a save from before V17 gets its skill points, and an over-spent tree is refunded
  loadWith(d => { d.v = 16; });
  ok(api.player.xp === 0 && api.player.skillPoints === 15 && api.player.potions === 2 && Object.keys(api.player.tree).length === 0, 'a V16 save was not upgraded');
  loadWith(d => { d.spv = 1; d.tree = { edge:5, aegis:5, army:5 }; d.skillPoints = 9; });
  ok(api.player.skillPoints === 15 && Object.keys(api.player.tree).length === 0, 'an over-spent skill tree was not refunded');

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL: ' + (err && err.message ? err.message : err));
  process.exit(1);
}

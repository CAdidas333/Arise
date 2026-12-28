'use strict';

// Checks the hands on the glass: what a finger does on the joystick, the fight buttons and the screens over the fight, and what is kept when the player leaves.
// The page here is a stand-in with real listeners, a clock that moves only when a test says so, and a real save store.
// Run: node tools/test_play_hands.js   (prints PASS <number of checks>, or a FAIL line for each case that broke)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

// One phone page. fire(el, type, event) presses an element, docFire and winFire the page's own listeners.
function page() {
  const els = {}, docOn = {}, winOn = {}, every = [], waits = [], opts = {}; let now = 1000, soak = null;
  const on = map => (t, f, o) => { (map[t] || (map[t] = [])).push(f); if (map === winOn) (opts[t] || (opts[t] = [])).push(o); };
  const el = id => els[id] || (els[id] = (() => { const own = { id, style:{}, value:'', textContent:'', innerHTML:'', on:{}, dataset:{} }; own.addEventListener = on(own.on); own.closest = () => null; own.contains = o => o === own;
    own.click = () => { for (const f of own.on.click || []) f({ target:own, detail:1, preventDefault() {}, stopPropagation() {} }); };
    return new Proxy(own, { get: (t, k) => k in t ? t[k] : soak[k], set: (t, k, v) => { t[k] = v; return true; } }); })());
  const make = vm.createContext, body = {};
  vm.createContext = sb => { // the shared loader builds its page here: give it this one
    soak = sb.document;
    const doc = { getElementById:el, addEventListener:on(docOn), hidden:false }; body.doc = doc;
    Object.assign(sb, { addEventListener:on(winOn), getComputedStyle: () => ({ position:'static' }), performance:{ now: () => now }, navigator:{ userAgent:'iPhone', maxTouchPoints:5 }, setInterval: f => { every.push(f); return 1; }, setTimeout: (f, ms) => { waits.push({ f, at:now + (ms || 0) }); return waits.length; },
      document:new Proxy(doc, { get: (t, k) => k in t ? t[k] : soak[k], set: (t, k, v) => { t[k] = v; return true; } }) });
    return make(sb);
  };
  let g; try { g = createGame(); } finally { vm.createContext = make; }
  const at = s => vm.runInContext(s, g.ctx), run = (list, ev) => { const e = Object.assign({ target:{ closest: () => null }, prevented:false, cancelable:true, preventDefault() { this.prevented = true; }, stopPropagation() {}, touches:[], changedTouches:[], detail:1 }, ev); for (const f of (list || []).slice()) f(e); return e; };
  const p = { at, api:g.api, el, every, opts, doc:body.doc, store:g.ctx.localStorage, fire: (id, t, ev = {}) => run(el(id).on[t], { target:el(id), ...ev }), docFire: (t, ev) => run(docOn[t], ev), winFire: (t, ev) => run(winOn[t], ev),
    tick: ms => { now += ms; for (const w of waits.splice(0)) if (w.at <= now) w.f(); else waits.push(w); }, saved: () => JSON.parse(p.store.getItem('arise_save') || 'null') };
  p.play = s => { for (let i = 0; i < Math.round(s*60); i++) { g.api.step(1/60); p.tick(1000/60); } };
  p.hunter = (level = 30, gate = 0) => { g.api.reseed(20261227); g.api.resetWorld(); const h = g.api.createPlayer('Hands'); h.level = level; h.story.opening = true; h.potions = 2; g.api.player = h; at('gameState = "HUB"; checkTitles(true); player.titles = TITLES.map(t => t.id); recalcPlayer(player); player.hp = player.maxHp; saveGame()'); if (gate !== null) at(`startDungeon(GATE_DEFS[${gate}])`); return h; }; // every title is owned, so no new title saves by luck
  return p;
}

const cases = [];
const test = (name, f) => cases.push([name, f]);

test('a gate clear is saved at once', (p, ok) => {
  p.hunter(30, 0); p.at('player.cleared.e_gate = 1; saveGame(); clearGate(makeEnemy(GATE_DEFS[0].boss, 0, 0, { boss:true }))');
  ok(!!p.at('pendingExtraction'), 'the ARISE question did not come up');
  ok(p.saved().cleared.e_gate === 2, `with the ARISE question up the save has ${p.saved().cleared.e_gate} clears, not 2`);
});
test('a shadow won at the ARISE question is saved at once', (p, ok) => {
  p.hunter(30, 0); p.at('clearGate(makeEnemy(GATE_DEFS[0].boss, 0, 0, { boss:true })); doExtract()'); p.play(0.3);
  ok(p.api.player.shadows.length === 1, 'the first shadow did not rise');
  ok(p.saved().shadows.length === 1, 'the shadow that rose is not in the save');
});

test('what was earned in a gate is saved when the page is hidden or left', (p, ok) => {
  for (const [how, go] of [['hidden', () => { p.doc.hidden = true; p.docFire('visibilitychange'); p.doc.hidden = false; }], ['left', () => p.winFire('pagehide')]]) for (const paused of [false, true]) {
    const h = p.hunter(30, 0), gold = p.saved().gold; if (paused) p.at('togglePause()');
    h.gold += 500; h.xp += 20; h.shadows.push({ name:'Goblin', kind:'melee', damage:5, level:1, color:'#ffffff', size:10, grade:'Soldier' }); go();
    const d = p.saved(); ok(d.gold === gold + 500 && d.xp === h.xp && d.shadows.length === 1, `page ${how}${paused ? ' from the pause menu' : ''}: the save has ${d.gold - gold} of 500 gold and ${d.shadows.length} of 1 shadow`);
  }
  // a reload in the middle of a gate: the hunter comes back in the hub with all of it
  p.at('player = null; dungeon = null; gameState = "TITLE"; paused = false; beginFromTitle()');
  ok(p.api.gameState === 'HUB' && p.api.player.shadows.length === 1 && p.api.player.gold === p.saved().gold && p.api.player.hp === p.api.player.maxHp, 'the hunter did not come back whole in the hub');
});
test('leaving an endless climb keeps the best floor, as QUIT TO HUB does', (p, ok) => {
  p.hunter(60, null); p.at('startDungeon(ENDLESS, true); dungeon.wave = 8'); p.winFire('pagehide');
  ok(p.saved().highScores.bestFloor === 7, `the save has best floor ${p.saved().highScores.bestFloor}, not 7`);
  p.at('dungeon.wave = 10'); p.fire('pause-quit', 'click'); ok(p.saved().highScores.bestFloor === 9 && p.api.gameState === 'HUB', 'QUIT TO HUB lost the best floor');
});
test('leaving never writes over a save it should not touch', (p, ok) => {
  p.hunter(30, null); const good = p.store.getItem('arise_save');
  p.at('player.gold = 1; player.level = 1; gameState = "TITLE"'); p.winFire('pagehide'); // a load that broke half way leaves half a hunter at the title
  ok(p.store.getItem('arise_save') === good, 'a half loaded hunter at the title screen was written over the save');
  p.at('player = null'); p.winFire('pagehide'); ok(p.store.getItem('arise_save') === good, 'the title screen wrote a save');
  p.at('gameState = "TITLE"; beginFromTitle()'); const newer = JSON.stringify({ ...p.saved(), gold:987654 }); p.store.setItem('arise_save', newer); p.winFire('pagehide'); // another tab, or the other view, has played on since
  ok(p.store.getItem('arise_save') === newer, 'an old tab wrote over what a newer one had saved');
});

test('browser Back does not bring an old hunter back over a newer save', (p, ok) => {
  let loads = 0; p.at('location').reload = () => { loads++; }; p.hunter(30, 0); p.at('togglePause()'); p.winFire('pagehide');
  p.winFire('pageshow', { persisted:true }); ok(loads === 0, 'the page started again although nothing newer was saved');
  p.store.setItem('arise_save', JSON.stringify({ ...p.saved(), level:31, gold:20000 })); // played on in the 3D view
  p.winFire('pageshow', { persisted:false }); ok(loads === 0, 'a page that was just loaded started again');
  p.winFire('pageshow', { persisted:true }); ok(loads === 1, 'the old hunter plays on, and the next save wipes what the other view earned');
});

test('a tap leaves photo mode and nothing else', (p, ok) => {
  p.hunter(30, 0); p.at('togglePause(); enterPhoto()'); const o = (p.opts.touchstart || []).find(x => x && (x === true || x.capture));
  ok(o && o.capture === true && o.passive === false, 'the tap cannot be stopped: the listener is not marked passive:false, so the browser presses the menu button under the finger');
  const e = p.winFire('touchstart'); ok(e.prevented && p.at('!photoMode && paused') && p.api.gameState === 'DUNGEON', 'the tap did not go back to the pause menu alone');
});

const reward = p => { p.hunter(30, 0); p.at('showBoons()'); }, card = (i = 0) => ({ target:{ closest: s => s === '[data-boon]' ? { dataset:{ boon:String(i) } } : null } });
test('a reward card cannot be picked by a thumb still fighting as it appears', (p, ok) => {
  reward(p); p.fire('boon-cards', 'click', card()); p.tick(300); p.fire('boon-cards', 'click', card()); p.at('onKey("1", { preventDefault() {}, target:null })');
  ok(p.at('dungeon.state') === 'boon', 'a tap or key within 0.3 s of the cards took one');
  p.tick(400); p.fire('boon-cards', 'click', card()); ok(p.at('dungeon.state') === 'fight', 'a tap after 0.7 s took nothing');
  reward(p); p.tick(700); p.at('onKey("1", { preventDefault() {}, target:null })'); ok(p.at('dungeon.state') === 'fight', 'the 1 key after 0.7 s took nothing');
});
test('the end screens ignore a thumb still fighting as they appear', (p, ok) => {
  p.at('globalThis.__cards = 0; shareResultCard = () => { __cards++; }');
  p.hunter(30, 0); p.at('dungeon.state = "cleared"; showVictory()'); p.fire('victory-share', 'click'); p.fire('victory-btn', 'click');
  ok(p.at('__cards') === 0 && p.api.gameState === 'DUNGEON', 'GATE CLEARED took a tap the moment it appeared');
  p.tick(700); p.fire('victory-share', 'click'); p.el('victory-btn').click(); ok(p.at('__cards') === 1 && p.api.gameState === 'HUB', 'GATE CLEARED took no tap after 0.7 s');
  p.hunter(30, 0); p.at('player.rift = true; startDungeon(RIFT)'); ok(p.at('!!dungeon.rift'), 'the rift did not open'); p.tick(700); p.at('showRiftEnd()'); p.fire('victory-btn', 'click'); ok(p.api.gameState === 'DUNGEON', 'RIFT CLOSED took a tap the moment it appeared');
  p.tick(700); p.fire('victory-btn', 'click'); ok(p.api.gameState === 'HUB', 'RIFT CLOSED took no tap after 0.7 s');
  p.hunter(30, 0); p.at('showDeath()'); for (let i = 0; i < 300 && p.el('death-overlay').style.display !== 'flex'; i++) p.play(1/60);
  p.fire('death-btn', 'click'); p.fire('death-share', 'click'); ok(p.api.gameState === 'DUNGEON' && p.at('__cards') === 1, 'YOU DIED took a tap the moment it appeared');
  p.tick(700); p.fire('death-btn', 'click'); ok(p.api.gameState === 'HUB', 'YOU DIED took no tap after 0.7 s');
  p.hunter(30, 0); p.at('clearGate(makeEnemy(GATE_DEFS[0].boss, 0, 0, { boss:true }))'); p.fire('extract-skip', 'click'); p.fire('extract-btn', 'click'); ok(p.at('!!pendingExtraction && extractTries === 3'), 'the ARISE question took a tap the moment it appeared');
  p.tick(700); p.fire('extract-btn', 'click'); ok(p.at('extractTries') === 2, 'EXTRACT SHADOW took no tap after 0.7 s');
});

const SCREENS = ['boon-overlay', 'pause-overlay', 'extraction-overlay', 'victory-overlay', 'death-overlay'];
// A finger goes down on a button and lifts again, while thumb 1 stays on the joystick
function secondFinger(p, screen, btn, drift = 0, cancelable = true) {
  const target = { closest: () => btn }, t = d => ({ identifier:2, clientX:200 + d, clientY:300, target }), thumb = { identifier:1, clientX:60, clientY:600, target:{} };
  p.fire(screen, 'touchstart', { target, changedTouches:[t(0)], touches:[thumb, t(0)] });
  return p.fire(screen, 'touchend', { target, changedTouches:[t(drift)], touches:[thumb], cancelable });
}
test('the buttons over the fight work while the other thumb is on the joystick', (p, ok) => {
  let hits = 0; const btn = { click() { hits++; }, disabled:false };
  for (const s of SCREENS) { hits = 0; const e = secondFinger(p, s, btn); ok(hits === 1, `${s}: a second finger pressed its button ${hits} times, not once`); ok(e.prevented, `${s}: the browser may still add a click of its own, a second press`); }
  hits = 0; secondFinger(p, 'pause-overlay', btn, 60); ok(hits === 0, 'a finger that slid away pressed the button it began on');
  for (const s of SCREENS) { hits = 0; secondFinger(p, s, btn, 0, false); ok(hits === 1, `${s}: with the first thumb sliding, a second finger pressed its button ${hits} times, not once`); }
  hits = 0; secondFinger(p, 'pause-overlay', btn, 60, false); ok(hits === 0, 'a finger that scrolled the screen pressed a button');
  { const target = { closest: () => btn }, t = d => ({ identifier:3, clientX:200, clientY:300 + d, target }), one = (type, d, more) => p.fire('pause-overlay', type, { target, changedTouches:[t(d)], touches:type === 'touchend' ? [] : [t(d)], ...more });
    one('touchstart', 0); one('touchmove', 80); one('touchmove', 5); one('touchend', 5); ok(hits === 0, 'a finger that swiped and came back pressed a button');
    one('touchstart', 0); one('touchend', 0, { cancelable:false }); ok(hits === 0, 'one finger that stopped a moving list pressed a button'); }
  secondFinger(p, 'pause-overlay', null); ok(hits === 0, 'a tap beside the buttons pressed one');
  // through the real card listener: nothing inside the first 0.6 s, one reward after it
  reward(p); const c = { dataset:{ boon:'0' }, click() { p.fire('boon-cards', 'click', card()); } };
  secondFinger(p, 'boon-overlay', c); ok(p.at('dungeon.state') === 'boon', 'a second finger got past the 0.6 s wait');
  p.tick(700); secondFinger(p, 'boon-overlay', c); ok(p.at('dungeon.state') === 'fight', 'a second finger could not take a reward');
});

test('a double tap on RETURN does not enter a gate or spend the rift', (p, ok) => {
  const hub = (act, v) => p.fire('system-menu', 'click', { target:{ closest: () => ({ dataset:{ act, v } }) } });
  for (const [act, v] of [['endless'], ['gate', 'd_gate'], ['rift']]) {
    p.hunter(60, 0); p.at('player.rift = true; player.story.gates.d_gate = true; returnToHub()'); p.tick(120); hub(act, v);
    ok(p.api.gameState === 'HUB' && p.api.player.rift === true, `the second tap of a double tap started "${act}"`);
    p.tick(600); hub(act, v); ok(p.api.gameState === 'DUNGEON', `"${act}" did not start 0.7 s after the return`);
  }
  p.hunter(60, 0); p.at('returnToHub()'); hub('tab', 'status'); ok(p.at('menuTab') === 'status', 'the tabs do not answer at once');
});

test('LEAVE IT cannot throw away an attempt that is already running', (p, ok) => {
  p.at('clips.v_extract_start = {}'); // with the voice loaded the wait is 2 s
  p.hunter(30, 0); p.at('clearGate(makeEnemy(GATE_DEFS[0].boss, 0, 0, { boss:true }))'); p.tick(700);
  p.fire('extract-btn', 'click'); ok(p.at('extractBusy') && +p.el('extract-skip').style.opacity < 0.5, 'LEAVE IT is not dimmed while the attempt runs');
  p.tick(500); p.fire('extract-skip', 'click'); p.play(3); ok(p.api.player.shadows.length === 1, 'LEAVE IT lost a shadow that was certain');
  p.hunter(30, 0); p.at('clearGate(makeEnemy(GATE_DEFS[0].boss, 0, 0, { boss:true }))'); p.tick(700); ok(+p.el('extract-skip').style.opacity === 0.8, 'LEAVE IT stayed dim for the next boss');
  p.fire('extract-skip', 'click'); ok(!p.at('pendingExtraction'), 'LEAVE IT does not work before an attempt');
});

test('a finger held on the sword keeps swinging after the boss entrance, a reward and a pause', (p, ok) => {
  const swings = what => { p.at('player.cds = {}'); p.play(0.1); ok(p.at('player.cds.slash > 0'), `the finger is still down after ${what}, but the hunter does not swing`); p.at('enemies.forEach(e => { e.stun = 99; }); player.inv = 99'); };
  p.hunter(30, 0); p.fire('tbtn-attack', 'touchstart'); swings('the first press');
  p.at('dungeon.wave = dungeon.maxWaves; enterBossArena()'); p.play(3.4); ok(p.at('dungeon.state') === 'fight', 'the entrance did not end'); swings('the boss entrance');
  p.at('togglePause(); togglePause()'); swings('a pause');
  p.at('showBoons()'); p.tick(700); p.fire('boon-cards', 'click', card()); swings('a reward');
  p.at('togglePause()'); p.fire('tbtn-attack', 'touchend'); p.at('togglePause(); player.cds = {}'); p.play(0.2); ok(!p.at('player.cds.slash > 0'), 'the hunter swings on after the finger lifted during the pause');
  p.fire('tbtn-attack', 'touchstart'); p.doc.hidden = true; p.docFire('visibilitychange'); p.doc.hidden = false; ok(!p.at('touchAttack'), 'a finger is still counted as down after the page was hidden');
});

test('a second finger on the joystick does not take it from the first', (p, ok) => {
  const t = (identifier, clientX = 30) => ({ identifier, clientX, clientY:0 });
  p.fire('joystick-zone', 'touchstart', { changedTouches:[t(1)], touches:[t(1)] }); p.fire('joystick-zone', 'touchstart', { changedTouches:[t(2)], touches:[t(1), t(2)] });
  p.docFire('touchend', { changedTouches:[t(2)], touches:[t(1)] }); p.docFire('touchmove', { changedTouches:[t(1, -40)], touches:[t(1, -40)] });
  ok(p.at('touchJoystick.active && touchJoystick.dx < 0'), 'the first finger is still down and moving, but the hunter stands');
  p.docFire('touchend', { changedTouches:[t(1)], touches:[] }); ok(!p.at('touchJoystick.active'), 'the hunter walks on after the finger lifted');
  p.fire('joystick-zone', 'touchstart', { changedTouches:[t(5)], touches:[t(5)] }); ok(p.at('touchJoystick.active'), 'the next finger does not get the stick');
  p.fire('joystick-zone', 'touchstart', { changedTouches:[t(6)], touches:[t(6)] }); p.docFire('touchend', { changedTouches:[t(6)], touches:[] }); ok(!p.at('touchJoystick.active'), 'a finger the browser lost keeps the stick for ever');
});

test('swapping thumbs on the joystick keeps the hunter walking', (p, ok) => {
  const zone = p.el('joystick-zone'), t = (identifier, clientX, target = zone) => ({ identifier, clientX, clientY:0, target }); zone.contains = o => o === zone;
  const swap = () => { p.fire('joystick-zone', 'touchstart', { changedTouches:[t(1, 30)], touches:[t(1, 30)] }); p.fire('joystick-zone', 'touchstart', { changedTouches:[t(2, 30)], touches:[t(1, 30), t(2, 30)] }); p.docFire('touchend', { changedTouches:[t(1, 30)], touches:[t(2, 30)] }); };
  swap(); ok(!p.at('touchJoystick.active'), 'a palm lying still on the stick walks the hunter');
  p.docFire('touchmove', { changedTouches:[t(9, -40, {})], touches:[] }); ok(!p.at('touchJoystick.active'), 'a finger sliding somewhere else took the stick');
  p.docFire('touchmove', { changedTouches:[t(2, -40)], touches:[t(2, -40)] }); ok(p.at('touchJoystick.active && touchJoystick.dx < 0'), 'the second thumb is down and moving, but the hunter stands');
  p.docFire('touchend', { changedTouches:[t(2, -40)], touches:[] }); ok(!p.at('touchJoystick.active'), 'the hunter walks on after the second thumb lifted');
  swap(); p.fire('joystick-zone', 'touchstart', { changedTouches:[t(3, 30)], touches:[t(2, 30), t(3, 30)] }); ok(p.at('touchJoystick.active && touchJoystick.dx > 0'), 'a palm lying still keeps the stick from the next thumb'); p.docFire('touchend', { changedTouches:[t(3, 30)], touches:[] });
});

test('the player is told once when the browser will not save', (p, ok) => {
  p.hunter(30, null); const set = p.store.setItem, told = () => p.at('__pops'); p.at('globalThis.__pops = 0; systemPop = (h, big) => { if (/NOT SAVING/.test(big)) __pops++; }');
  p.at('saveGame()'); ok(told() === 0, 'told although the save worked');
  p.store.setItem = () => { throw new Error('full'); };
  p.at('gameState = "CREATE"; saveGame()'); ok(told() === 0, 'told before the hub, where the opening covers it');
  p.at('gameState = "HUB"; saveGame(); saveGame()'); p.store.setItem = set; ok(told() === 1, `told ${told()} times, not once`);
});

test('a quest finished in the hub shows its rewards at once', (p, ok) => {
  const quests = () => p.every.forEach(f => f()); p.at('globalThis.__draws = 0; { const r = renderSystemMenu; renderSystemMenu = () => { __draws++; r(); }; }');
  const h = p.hunter(30, null), done = () => { p.at('DAILY_QUESTS.forEach(q => { q.completed = false; }); questDate = today(); questProgress = { kills:999, damageTaken:9999, gatesCleared:99 }; player.xp = player.xpToNext - 1; __draws = 0'); quests(); };
  done(); ok(h.level > 30, 'no level came from the quests'); ok(p.at('__draws') === 1 && p.el('sys-card').innerHTML.includes(`LEVEL ${h.level} `), `level ${h.level}, but the card was drawn ${p.at('__draws')} times and does not show it`);
  p.at('__draws = 0'); quests(); ok(p.at('__draws') === 0, 'the menu is drawn again although nothing finished');
  p.at('nickEdit = 0'); done(); ok(p.at('__draws') === 0, 'a name being typed was wiped'); p.at('nickEdit = -1');
  p.at('startDungeon(GATE_DEFS[0])'); done(); ok(p.at('__draws') === 0, 'the hub menu was drawn in a gate');
});

// A controller on the hub menu: finds what the menu drew in its own HTML, and press(i) is one press and lift of button i
function padOn(p) {
  const menu = p.el('system-menu'), made = new Map();
  menu.querySelectorAll = sel => { // reads the drawn page the way the browser would: tag, .class and [data-act] parts
    const want = sel.split(',').map(s => { const m = /^(\w*)(?:\.([\w-]+))?(\[data-act\])?$/.exec(s.trim()); if (!m) throw new Error('the stand-in page cannot read ' + s); return m; }), out = [];
    for (const [tag, name] of p.el('sys-main').innerHTML.matchAll(/<(\w+)[^>]*>/g)) {
      const get = k => (new RegExp(k + '="([^"]*)"').exec(tag) || [])[1], act = get('data-act'), v = get('data-v'), cls = (get('class') || '').split(' ');
      if (!want.some(m => (!m[1] || m[1] === name) && (!m[2] || cls.includes(m[2])) && (!m[3] || act))) continue;
      if (!made.has(tag)) { const b = { dataset:{ act, v }, style:{}, offsetParent:{} }; b.click = () => p.fire('system-menu', 'click', { target:{ closest: () => b }, detail:0 }); made.set(tag, b); }
      out.push(made.get(tag));
    }
    return out;
  };
  const buttons = Array.from({ length:17 }, () => ({ pressed:false, value:0 })), poll = p.at('pollPad'), pad = { mapping:'standard', axes:[0, 0, 0, 0], buttons };
  return i => { buttons[i].pressed = true; poll([pad]); buttons[i].pressed = false; poll([pad]); p.tick(50); };
}
test('a controller can enter a gate and learn a skill', (p, ok) => {
  const [A, LB, RB, DOWN] = [0, 4, 5, 13];
  p.hunter(30, null); p.at('player.story.gates.e_gate = player.story.gates.d_gate = true; player.skillPoints = 3; menuTab = "status"; renderSystemMenu()'); const press = padOn(p);
  press(RB); press(DOWN); press(DOWN); ok(p.at('menuTab') === 'gates' && p.at('padLit && padLit.dataset.act') === 'gate', 'the highlight does not reach the gate cards');
  press(A); ok(p.api.gameState === 'DUNGEON', 'A on a gate card did not enter the gate');
  p.at('returnToHub()'); p.tick(700); p.at('menuTab = "tree"; renderSystemMenu()'); let lit = ''; for (let i = 0; i < 4 && lit !== 'node'; i++) { press(DOWN); lit = p.at('padLit && padLit.dataset.act'); }
  press(A); ok(lit === 'node' && p.at('player.skillPoints') === 2, 'A on a skill did not learn it');
  p.at('player.level = 1; menuTab = "gates"; renderSystemMenu()'); for (let i = 0; i < 9; i++) { press(DOWN); ok(p.at('padLit.dataset.v') !== 'd_gate', 'a locked gate can be highlighted'); }
});

test('any controller button leaves photo mode and does nothing else', (p, ok) => {
  p.hunter(30, 0); const press = padOn(p), potions = p.api.player.potions; p.at('togglePause()');
  for (let i = 0; i < 17; i++) { p.at('enterPhoto()'); press(i); ok(p.at('!photoMode && paused') && p.api.gameState === 'DUNGEON' && p.api.player.potions === potions, `button ${i} did not go back to the pause menu alone`); }
});

test('the 0.6 s wait counts from when the finger lands, not from when it lifts', (p, ok) => {
  const hold = (screen, b, before) => { const target = { closest: () => b }, t = { identifier:4, clientX:60, clientY:600, target }; p.tick(before); p.fire(screen, 'touchstart', { target, changedTouches:[t], touches:[t] }); p.tick(800); return p.fire(screen, 'touchend', { target, changedTouches:[t], touches:[] }); };
  const c = { click() { p.fire('boon-cards', 'click', card()); } }, screens = [['GATE CLEARED', 'victory', 'dungeon.state = "cleared"; showVictory()'], ['RIFT CLOSED', 'victory', 'showRiftEnd()'], ['YOU DIED', 'death', 'showDeath()']];
  reward(p); const e = hold('boon-overlay', c, 200); ok(p.at('dungeon.state') === 'boon', 'a thumb that landed 0.2 s after the reward cards took one by lifting'); ok(e.prevented, 'the browser may still add the press the game refused');
  hold('boon-overlay', c, 0); ok(p.at('dungeon.state') === 'fight', 'a thumb that landed after the wait took no reward');
  for (const [name, id, up] of screens) {
    p.hunter(30, 0); if (name[0] === 'R') p.at('player.rift = true; startDungeon(RIFT)'); p.tick(700); p.at(up); for (let i = 0; i < 300 && p.el(id + '-overlay').style.display !== 'flex'; i++) p.play(1/60);
    hold(id + '-overlay', p.el(id + '-btn'), 100); ok(p.api.gameState === 'DUNGEON', `a thumb that landed as ${name} came up left it by lifting`);
    hold(id + '-overlay', p.el(id + '-btn'), 0); ok(p.api.gameState === 'HUB', `a thumb that landed after the wait did not leave ${name}`); p.el(id + '-overlay').style.display = 'none';
  }
});

test('the title, the story and the hub take taps while another finger rests on the glass', (p, ok) => {
  // a finger rests on the glass; tap() is the other hand: down, up after ms, at x
  const rest = { identifier:1, clientX:8, clientY:600, target:{} };
  const tap = (screen, b, { ms = 60, x = 200, drift = 0, resting = true, cancelable = false } = {}) => { const target = { dataset:{}, closest: () => b, click() { b ? b.click() : p.el(screen).click(); } }, t = d => ({ identifier:2, clientX:x + d, clientY:300, target }), on = resting ? [rest] : []; p.fire(screen, 'touchstart', { target, changedTouches:[t(0)], touches:[...on, t(0)] }); p.tick(ms); if (drift) p.fire(screen, 'touchmove', { target, changedTouches:[t(drift)], touches:[...on, t(drift)] }); return p.fire(screen, 'touchend', { target, changedTouches:[t(drift)], touches:on, cancelable }); };
  const item = (act, v) => { const b = { dataset:{ act, v }, click() { p.fire('system-menu', 'click', { target:{ closest: () => b }, detail:0 }); } }; return b; }; // a scripted click has detail 0, so the browser's double click count is no help
  p.hunter(30, null); p.at('player = null; gameState = "TITLE"'); tap('title-screen', null); ok(p.api.gameState === 'HUB', 'the title did not take the tap');
  p.at('globalThis.__over = 0; runStory([["one"], ["two"]], null, () => { __over++; })'); p.tick(300); tap('story-overlay', null); ok(p.at('storyRun && storyRun.i') === 1, 'the story did not turn to its next card'); p.tick(300); tap('story-overlay', null); ok(p.at('__over') === 1, 'the story did not end');
  p.at('menuTab = "status"'); const tab = item('tab', 'gates');
  tap('system-menu', tab, { resting:false }); ok(p.at('menuTab') === 'status', 'a tap of one finger is pressed here and by the browser too');
  tap('system-menu', tab, { ms:900 }); tap('system-menu', tab, { drift:60 }); ok(p.at('menuTab') === 'status', 'a finger that rested or scrolled pressed a tab');
  tap('system-menu', tab); ok(p.at('menuTab') === 'gates', 'the hub did not take the tap');
  // selling: the list moves up under the finger, so a double tap must sell one item only
  p.at('player.bag = [0, 0, 0].map(() => rollGear(1))'); const n = () => p.at('player.bag.length'); p.tick(900);
  ok(n() === 3, 'the bag was not filled'); tap('system-menu', item('gear-sell', '0')); tap('system-menu', item('gear-sell', '0')); ok(n() === 2, `a double tap on SELL sold ${3 - n()} items, not one`);
  p.tick(600); tap('system-menu', item('gear-sell', '0')); ok(n() === 1, 'the next tap on SELL sold nothing');
  p.tick(600); tap('system-menu', item('gear-sell', '0'), { resting:false, ms:40 }); tap('system-menu', item('gear-sell', '0')); ok(n() === 1, 'the second tap of a double tap sold an item because a finger came to rest between the two');
  p.at('player.statPoints = 5'); const v = Object.keys(p.api.player.stats)[0]; tap('system-menu', item('stat', v)); tap('system-menu', item('stat', v)); ok(p.at('player.statPoints') === 3, 'two quick taps on a stat did not spend two points');
});

/* more cases above this line */
let n = 0, bad = 0;
for (const [name, f] of cases) { try { f(page(), (c, msg) => { if (!c) throw new Error(msg); n++; }); } catch (e) { bad++; console.log(`FAIL ${name}: ${e.message}`); } }
if (bad) process.exit(1);
console.log('PASS ' + n);

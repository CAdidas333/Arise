'use strict';

// Checks that a controller can work the screens that end a run: the ARISE question after a boss, the victory screen
// (GATE CLEARED / RIFT CLOSED) and the death screen. The D-pad moves the cyan highlight, A presses, as in the hub and pause menus.
// Run: node tools/test_gamepad_screens.js   (prints PASS <number of checks>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

const fail = msg => { throw new Error(msg); };

try {
  const { ctx, api, soak } = createGame();
  const at = expr => vm.runInContext(expr, ctx);
  let checked = 0;
  const ok = (cond, msg) => { if (!cond) fail(msg); checked++; };

  // A page with the three screens and their buttons. A button can be reached only while its screen is up and it is not hidden itself;
  // pressing one does what the page wires to it (js/10-actions.js, the listeners at the end of the pad code).
  const SCREENS = { 'extraction-overlay':['extract-btn', 'extract-skip'], 'victory-overlay':['victory-btn', 'victory-share'], 'death-overlay':['death-btn', 'death-share'] };
  const PRESS = { 'extract-btn':'doExtract()', 'extract-skip':'if (pendingExtraction) endExtraction(200)', 'victory-btn':'returnToHub()', 'death-btn':'returnToHub()' };
  const els = {}, clicks = {};
  for (const [id, btns] of Object.entries(SCREENS)) {
    const scr = els[id] = { id, style:{ display:'' }, querySelectorAll: () => btns.map(b => els[b]) };
    for (const b of btns) {
      els[b] = { id:b, style:{ display:b.endsWith('-share') ? 'none' : '' }, disabled:false, textContent:'', scrollIntoView() {},
        get offsetParent() { return scr.style.display === 'flex' && this.style.display !== 'none' ? scr : null; },
        click() { clicks[b] = (clicks[b] || 0) + 1; if (PRESS[b]) at(PRESS[b]); } };
    }
  }
  const el = id => els[id] || (els[id] = new Proxy({ textContent:'', innerHTML:'', style:{}, value:'' }, { get: (t, k) => k in t ? t[k] : soak }));
  ctx.document = new Proxy({ getElementById: el }, { get: (t, k) => k in t ? t[k] : soak });
  const up = id => els[id].style.display === 'flex';
  const lit = () => Object.keys(els).filter(id => els[id].style && typeof els[id].style.outline === 'string' && els[id].style.outline.includes('#00d4ff')).join();

  // The page's own timers (the pause between the ARISE answer and the victory screen), run by hand
  let waiting = [];
  ctx.setTimeout = (fn, ms) => { waiting.push({ fn, ms:ms || 0 }); return waiting.length; };
  const runTimeouts = () => { const list = waiting; waiting = []; list.forEach(t => t.fn()); };

  // A fake standard pad, as in tools/test_gamepad.js
  at('globalThis.__pads = []; globalThis.navigator = { getGamepads: () => globalThis.__pads };');
  const newPad = () => at('globalThis.__pads = [ { mapping:"standard", axes:[0,0,0,0], buttons: Array.from({length:17}, () => ({ pressed:false, value:0 })) } ]; PAD_PREV.length = 0; padMove.active = false; padAttack = false; padFocus = -1; padLight(null);');
  const press = (i, v = true) => at(`__pads[0].buttons[${i}].pressed = ${v};`);
  const poll = () => at('pollPad(__pads);');
  const tap = i => { press(i); poll(); press(i, false); poll(); };
  const frames = n => { for (let i = 0; i < n; i++) api.step(1/60); }; // step() reads the pad itself, every frame
  const A = 0, START = 9, UP = 12, DOWN = 13;

  // A gate's boss fight with the intro over
  const toBoss = (level = 30) => {
    api.reseed(20261225); api.resetWorld();
    const p = api.createPlayer('PadBot'); p.level = level; p.story.opening = true; api.player = p;
    at('startDungeon(GATE_DEFS[0]); dungeon.wave = dungeon.maxWaves; enterBossArena()');
    for (let i = 0; i < 400 && api.dungeon.state !== 'fight'; i++) api.step(1/60);
    ok(api.dungeon.state === 'fight' && !!api.dungeon.bossRef, 'the boss fight did not start');
    at('dungeon.bossRef.stun = 99; player.inv = 0');
  };
  const killBoss = () => { at('damageEnemy(dungeon.bossRef, 1e9, { crit:false })'); for (let i = 0; i < 400 && api.dungeon.state !== 'cleared'; i++) api.step(1/60); };

  // 1. in a fight, and while the boss breaks apart, there is no screen to drive: A attacks as always
  newPad(); toBoss();
  ok(at('padMenu()') === null, 'padMenu() is not null in a fight');
  press(A); poll();
  ok(at('padAttack') === true, 'A did not attack in a fight');
  at('damageEnemy(dungeon.bossRef, 1e9, { crit:false })'); frames(10);
  ok(api.dungeon.state === 'dying' && at('padMenu()') === null, 'padMenu() is not null while the boss is dying');

  // 2. the ARISE question comes up with A still held from the fight: nothing is pressed, nothing is lit
  for (let i = 0; i < 400 && api.dungeon.state !== 'cleared'; i++) api.step(1/60);
  ok(api.dungeon.state === 'cleared' && up('extraction-overlay') && at('!!pendingExtraction'), 'the ARISE question did not come up');
  ok(at('padMenu()') === els['extraction-overlay'], 'the controller cannot reach the ARISE question: padMenu() does not return it');
  frames(5);
  ok(at('extractTries') === 3 && !clicks['extract-btn'] && lit() === '', 'A held over from the fight pressed or lit a button on the ARISE question');
  press(A, false); poll();
  tap(A);
  ok(at('extractTries') === 3 && !clicks['extract-btn'] && !clicks['extract-skip'], 'A pressed a button although nothing was highlighted');

  // 3. D-pad down lights EXTRACT SHADOW, A presses it: an attempt is spent and the first shadow rises
  tap(DOWN);
  ok(lit() === 'extract-btn', `D-pad down lit "${lit()}", expected extract-btn`);
  tap(A);
  ok(clicks['extract-btn'] === 1 && at('extractTries') === 2, `A on EXTRACT SHADOW: ${clicks['extract-btn'] || 0} presses, ${at('extractTries')} attempts left`);
  frames(30);
  ok(api.player.shadows.length === 1 && at('pendingExtraction') === null, 'the shadow was not extracted');
  ok(!up('extraction-overlay') && at('padMenu()') === null, 'the ARISE question is still driven after it closed');
  frames(1);
  ok(lit() === '' && at('padFocus') === -1, 'the highlight was kept after the ARISE question closed');

  // 4. the victory screen: nothing lit at first, D-pad down lights RETURN, A goes back to the hub
  runTimeouts();
  ok(up('victory-overlay') && at('padMenu()') === els['victory-overlay'], 'the controller cannot reach the victory screen');
  ok(els['victory-share'].style.display !== 'none', 'SAVE RESULT CARD is not offered after a gate clear');
  tap(START);
  ok(at('paused') === false && api.gameState === 'DUNGEON', 'Start did something on the victory screen');
  tap(UP);
  ok(lit() === 'victory-share', `D-pad up from nothing lit "${lit()}", expected the last button`);
  tap(DOWN);
  ok(lit() === 'victory-btn', `D-pad down wrapped to "${lit()}", expected victory-btn`);
  tap(A);
  ok(clicks['victory-btn'] === 1 && api.gameState === 'HUB' && api.dungeon === null, 'A on RETURN did not go back to the hub');
  ok(!up('victory-overlay') && at('padMenu()') !== els['victory-overlay'], 'the victory screen is still driven in the hub');

  // 5. LEAVE IT: the second button of the ARISE question, then the victory screen again
  newPad(); toBoss(); killBoss();
  ok(up('extraction-overlay'), 'the second ARISE question did not come up');
  tap(DOWN); tap(DOWN);
  ok(lit() === 'extract-skip', `D-pad down twice lit "${lit()}", expected extract-skip`);
  tap(A);
  ok(clicks['extract-skip'] === 1 && at('pendingExtraction') === null && at('extractTries') === 3, 'A on LEAVE IT did not leave the shadow');
  ok(api.player.shadows.length === 0, 'LEAVE IT raised a shadow');
  frames(2); runTimeouts();
  ok(up('victory-overlay') && lit() === '', 'the victory screen did not come up clean after LEAVE IT');
  tap(DOWN); tap(A);
  ok(api.gameState === 'HUB', 'RETURN did not go back to the hub after LEAVE IT');

  // 6. the death screen: not driven until it is up (1.1 s after the fall), then D-pad and A return to the hub
  newPad(); toBoss();
  at('hurtPlayer(1e9)');
  ok(api.dungeon.state === 'dead' && !up('death-overlay') && at('padMenu()') === null, 'the death screen is driven before it is shown');
  tap(DOWN); tap(A);
  ok(api.gameState === 'DUNGEON' && !clicks['death-btn'], 'a press before the death screen came up did something');
  frames(90);
  ok(up('death-overlay') && at('padMenu()') === els['death-overlay'], 'the controller cannot reach the death screen');
  ok(els['death-share'].style.display === 'none', 'SAVE RESULT CARD is offered after a fall in a gate');
  tap(DOWN); tap(DOWN);
  ok(lit() === 'death-btn', `with one button the D-pad lit "${lit()}", expected death-btn both times`);
  tap(A);
  ok(clicks['death-btn'] === 1 && api.gameState === 'HUB', 'A on RETURN TO HUB did not go back to the hub');

  // 7. the Gilded Rift's end screen (RIFT CLOSED) has RETURN only
  newPad(); api.reseed(3); api.resetWorld();
  { const p = api.createPlayer('PadBot'); p.level = 12; p.story.opening = true; p.rift = true; api.player = p; }
  at('gameState = "HUB"; enterRift(); dungeon.rift.t = 0.01');
  frames(90);
  ok(api.dungeon && api.dungeon.state === 'cleared' && up('victory-overlay'), 'the rift end screen did not come up');
  ok(els['victory-share'].style.display === 'none', 'SAVE RESULT CARD is offered after a rift');
  tap(UP);
  ok(lit() === 'victory-btn', `on the rift end screen D-pad up lit "${lit()}", expected victory-btn`);
  tap(A);
  ok(api.gameState === 'HUB', 'A on RETURN did not leave the rift end screen');

  // 8. a reward between waves is still picked with the shoulders, not driven as a menu
  newPad(); api.reseed(1); api.resetWorld();
  { const p = api.createPlayer('PadBot'); p.story.opening = true; api.player = p; }
  at('startDungeon(GATE_DEFS[0]); showBoons()');
  ok(api.dungeon.state === 'boon' && at('padMenu()') === null, 'a reward is driven as a menu');

  console.log('PASS ' + checked);
} catch (err) {
  console.error('FAIL');
  console.error(err.stack);
  process.exit(1);
}

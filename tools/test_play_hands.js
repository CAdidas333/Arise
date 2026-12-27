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
    Object.assign(sb, { addEventListener:on(winOn), performance:{ now: () => now }, navigator:{ userAgent:'iPhone', maxTouchPoints:5 }, setInterval: f => { every.push(f); return 1; }, setTimeout: (f, ms) => { waits.push({ f, at:now + (ms || 0) }); return waits.length; },
      document:new Proxy(doc, { get: (t, k) => k in t ? t[k] : soak[k], set: (t, k, v) => { t[k] = v; return true; } }) });
    return make(sb);
  };
  let g; try { g = createGame(); } finally { vm.createContext = make; }
  const at = s => vm.runInContext(s, g.ctx), run = (list, ev) => { const e = Object.assign({ prevented:false, cancelable:true, preventDefault() { this.prevented = true; }, stopPropagation() {}, touches:[], changedTouches:[], detail:1 }, ev); for (const f of (list || []).slice()) f(e); return e; };
  const p = { at, api:g.api, el, every, opts, doc:body.doc, store:g.ctx.localStorage, fire: (id, t, ev = {}) => run(el(id).on[t], { target:el(id), ...ev }), docFire: (t, ev) => run(docOn[t], ev), winFire: (t, ev) => run(winOn[t], ev),
    tick: ms => { now += ms; for (const w of waits.splice(0)) if (w.at <= now) w.f(); else waits.push(w); }, saved: () => JSON.parse(p.store.getItem('arise_save') || 'null') };
  p.play = s => { for (let i = 0; i < Math.round(s*60); i++) { g.api.step(1/60); p.tick(1000/60); } };
  p.hunter = (level = 30, gate = 0) => { g.api.reseed(20261227); g.api.resetWorld(); const h = g.api.createPlayer('Hands'); h.level = level; h.story.opening = true; h.potions = 2; g.api.player = h; at('gameState = "HUB"; checkTitles(true); player.titles = TITLES.map(t => t.id); recalcPlayer(player); player.hp = player.maxHp; saveGame()'); if (gate !== null) at(`startDungeon(GATE_DEFS[${gate}])`); return h; }; // every title is owned, so no new title saves by luck
  at('globalThis.__toasts = []; toast = t => { __toasts.push(String(t)); }');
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

/* more cases above this line */
let n = 0, bad = 0;
for (const [name, f] of cases) { try { f(page(), (c, msg) => { if (!c) throw new Error(msg); n++; }); } catch (e) { bad++; console.log(`FAIL ${name}: ${e.message}`); } }
if (bad) process.exit(1);
console.log('PASS ' + n);

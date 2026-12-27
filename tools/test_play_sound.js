'use strict';

// Checks the sound engine with a small made-up AudioContext: it only remembers what is connected to what, how loud, and whether it runs.
// Run: node tools/test_play_sound.js   (prints PASS <number of cases checked>)

const vm = require('vm');
const { createGame } = require('./lib/headless.js');

// Anything the engine makes is a node: it keeps its outputs, and any gain-like setting keeps its last value
function fakeAudio() {
  const log = { made:[], suspends:0, resumes:0 };
  const param = v => ({ value:v, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
  const node = kind => { const n = { kind, out:[], gain:param(1), frequency:param(0), Q:param(1), threshold:param(0), ratio:param(0), attack:param(0), release:param(0), connect(d) { n.out.push(d); }, disconnect() {}, start() { n.started = true; }, stop() {} }; log.made.push(n); return n; };
  class Ctx {
    constructor() { log.ac = this; this.state = 'suspended'; this.currentTime = 1; this.sampleRate = 100; this.destination = node('out'); for (const k of ['DynamicsCompressor', 'Gain', 'Convolver', 'Oscillator', 'BiquadFilter', 'BufferSource']) this['create'+k] = () => node(k); }
    createBuffer(c, n) { return { getChannelData:() => new Float32Array(n) }; }
    decodeAudioData() { return Promise.reject(new Error('broken file')); }
    go(state) { this.state = state; if (this.onstatechange) this.onstatechange(); return Promise.resolve(); }
    suspend() { log.suspends++; return this.go('suspended'); }
    resume() { log.resumes++; return this.go('running'); }
  }
  return { Ctx, log };
}

// The game with sound: view3d gives page buttons and sliders that can be used, and the document here can be hidden
function soundGame() {
  const game = createGame({ view3d:true }), { ctx } = game, { Ctx, log } = fakeAudio(), seen = [], own = { hidden:false, getElementById:game.el, addEventListener:(t, f) => { if (t === 'visibilitychange') seen.push(f); } };
  ctx.document = new Proxy(own, { get:(t, k) => (k in t ? t[k] : game.soak[k]) });
  ctx.AudioBuffer = class {}; ctx.window.AudioContext = Ctx;
  const at = expr => vm.runInContext(expr, ctx);
  return { game, ctx, at, log, hide:on => { own.hidden = on; seen.forEach(f => f()); } };
}

let checked = 0;
const check = (ok, msg) => { if (!ok) throw new Error(msg); checked++; };

// 1. A hidden page is silent on every screen, and comes back when seen again unless the game is paused
function hiddenPage() {
  const { at, log, hide } = soundGame();
  hide(true); hide(false); check(at('AC') === null, 'hiding a page nobody has touched must not start the sound');
  at('initAudio()'); check(log.ac.state === 'running', 'sound runs after the first touch');
  for (const where of ['HUB', 'boon', 'intro', 'bossdying', 'extract', 'done']) {
    at(where === 'HUB' ? 'gameState = "HUB"' : `gameState = "DUNGEON"; dungeon = { state:"${where}" }`);
    hide(true); check(log.ac.state === 'suspended', `${where}: sound still runs while the page is hidden`);
    hide(false); check(log.ac.state === 'running', `${where}: sound did not come back when the page was seen again`);
  }
  log.ac.state = 'interrupted'; hide(false); check(log.ac.state === 'running', 'sound the phone took away did not come back'); // iOS, after a call
  at('dungeon = { state:"fight", gate:{}, wave:1, maxWaves:3 }; player = createPlayer("Sound"); run = { kills:0, xp:0, gold:0, boons:{} }; togglePause()');
  hide(true); hide(false); check(at('paused') && log.ac.state === 'suspended', 'a paused fight must stay silent until RESUME');
  at('togglePause()'); check(!at('paused') && log.ac.state === 'running', 'RESUME did not bring the sound back');
}

(async () => {
  hiddenPage();
  console.log('PASS ' + checked);
})().catch(err => { console.error('FAIL'); console.error(err.stack); process.exit(1); });

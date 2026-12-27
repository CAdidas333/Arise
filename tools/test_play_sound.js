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

// 2. A slider at 0 leaves no way for its sounds to be heard, echo included; at the starting volumes the echo is as it always was
function silentAtZero() {
  const { game, at, log } = soundGame();
  at('initAudio()');
  const ways = (n, loud, echo, out) => { // the loudness of every way from a node to the speaker; each sound's own shape (a gain with a moving value) counts as 1
    if (n.kind === 'out') out.push({ loud, echo });
    for (const d of n.out) ways(d, loud*(d.kind === 'Gain' ? d.gain.value : 1), echo || d.kind === 'Convolver', out);
    return out;
  };
  const play = code => { const from = log.made.length; at(code); const out = log.made.slice(from).filter(n => n.started).flatMap(n => ways(n, 1, false, [])); check(out.length > 0, code + ' made no sound at all'); return out; };
  const slide = (id, v) => game.el(id).fire('input', { target:{ value:v } }), CRIT = 'AC.currentTime += 1; playSfx("crit")', TUNE = 'playStep(MUSIC.hub, 0, 0, 0.2)', near = (a, b) => Math.abs(a-b) < 1e-9;
  const first = [...play(CRIT), ...play(TUNE)].filter(w => w.echo);
  check(first.length > 1 && first.every(w => near(w.loud, 0.9*0.32)), 'the echo changed at the starting volumes');
  slide('vol-sfx-pause', 0);
  check(play(CRIT).every(w => w.loud === 0), 'an effect is still heard with SFX at 0');
  check(play(TUNE).every(w => w.loud > 0), 'the SFX slider turned the music down too');
  slide('vol-sfx-pause', 60); slide('vol-music-pause', 0);
  check(play(TUNE).every(w => w.loud === 0), 'the synthesised music is still heard with BGM at 0');
  check(play(CRIT).every(w => w.loud > 0), 'the BGM slider turned the effects down too');
  at('settings.sfx = 0; applySettings()'); // the sliders on the Controls tab
  check(play(CRIT).every(w => w.loud === 0), 'an effect is still heard with SFX at 0 on the Controls tab');
  const saved = soundGame(); saved.at('settings.sfx = settings.music = 0; initAudio()');
  check(saved.at('[sfxGain, musicGain]').every(g => g.gain.value === 0) && !saved.log.made.some(n => n.kind === 'Gain' && n.out.some(d => d.kind === 'Convolver') && n.gain.value !== 0), 'volumes saved as 0 are not silent when the game starts');
}

// 3. An effect whose file is missing or broken plays its synthesised version; a good file opened from disk still plays itself
async function brokenClip() {
  const { ctx, at, log } = soundGame(), made = [];
  ctx.fetch = () => Promise.reject(new Error('no file'));
  ctx.Audio = class { constructor(url) { this.url = url; this.plays = 0; made.push(this); } play() { this.plays++; return Promise.resolve(); } pause() {} };
  ctx.setTimeout = f => { f(); return 0; };
  at('initAudio()'); await new Promise(r => setImmediate(r));
  const boss = made.find(a => /boss_appear/.test(a.url)), voices = () => log.made.filter(n => n.kind === 'Oscillator').length;
  check(boss && made.length > 40, 'the clips did not fall back to page audio');
  let n = voices(); at('playSfx("boss")'); check(boss.plays === 1 && voices() === n, 'a good file must play itself, once, with nothing synthesised over it');
  made.forEach(a => { if (a.onerror) a.onerror(); }); // what the browser reports for a file it cannot load
  for (const type of ['levelup', 'boss', 'ult', 'legion', 'death']) { n = voices(); at(`AC.currentTime += 1; playSfx("${type}")`); check(voices() > n, `${type}: silent when its file is broken`); }
  check(at('playClip("s_extract_success", 0.7)') === null, 'a broken extraction clip says it is playing');
}

// 4. Opened from disk, clips are page audio outside the engine: they must still pause, follow the slider and never talk over each other
async function clipsFromDisk() {
  const { game, ctx, at, log } = soundGame(), made = [], timers = new Map();
  let id = 0;
  const wait = () => { const due = [...timers.values()]; timers.clear(); due.forEach(f => f()); }, line = name => made.find(a => a.url.includes('voice/'+name)), playing = () => made.filter(a => !a.paused).map(a => a.url.replace(/.*\/|\.mp3/g, '')).join();
  ctx.fetch = () => Promise.reject(new Error('from disk'));
  ctx.Audio = class { constructor(url) { this.url = url; this.paused = true; this.ended = false; this.duration = 2; made.push(this); } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } };
  ctx.setTimeout = f => { timers.set(++id, f); return id; }; ctx.clearTimeout = n => { timers.delete(n); };
  at('initAudio()'); await new Promise(r => setImmediate(r));
  at('gameState = "DUNGEON"; dungeon = { state:"fight", gate:{}, wave:1, maxWaves:3 }; player = createPlayer("Sound"); run = { kills:0, xp:0, gold:0, boons:{} }');
  at('say("boss_defeated", true, 0.6); say("level_up", true)'); wait();
  check(playing() === 'level_up', 'two voice lines at once: ' + playing());
  at('togglePause()'); check(playing() === '', 'a voice line goes on while the game is paused');
  at('togglePause()'); check(playing() === 'level_up', 'the voice line did not go on after RESUME');
  game.el('vol-sfx-pause').fire('input', { target:{ value:0 } }); check(line('level_up').volume === 0, 'the slider does not reach a line that is already playing');
  game.el('vol-sfx-pause').fire('input', { target:{ value:60 } }); check(line('level_up').volume === 0.6, 'the slider did not bring the line back');
  at('say("elite", true, 0.8); togglePause()'); wait(); check(playing() === '', 'a line that was waiting started while the game was paused');
  at('togglePause()'); check(playing() === 'elite', 'the waiting line was lost after RESUME');
  at('togglePause(); togglePause(); say("legion", true)'); wait(); check(playing() === 'legion', 'a line that was cut off came back');
}

(async () => {
  hiddenPage();
  silentAtZero();
  await brokenClip();
  await clipsFromDisk();
  console.log('PASS ' + checked);
})().catch(err => { console.error('FAIL'); console.error(err.stack); process.exit(1); });

'use strict';

// headless.js — loads the Arise game scripts into a single Node `vm` context so a bot can
// play the game without a browser. The loader mirrors index.html: it reads the <script src>
// tags in order, strips the ?v= cache-buster, and runs each classic script in ONE shared
// context (so top-level let/const from one script are visible to the next, exactly as they
// are in a browser). Everything the scripts only draw, play or show is a "soak" proxy that
// swallows any access/call; the few values game LOGIC reads are real (window size, clock,
// in-memory localStorage, seeded Math.random). There are no dependencies: Node built-ins only.
//
// Used by tools/balance_bot.js. Run the bot, not this file.
//
// createGame({ view3d:true }) loads the 3D page instead: the real three.js and the real 3d/render3d.js, with only the WebGL renderer
// (the part that needs a graphics card) replaced by a stand-in. It also returns fire(type, event), which calls the page's
// window listeners; tick(ms), which moves performance.now(); el(id), a page element with fire(type, event) of its own; and errors, what console.error was given.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');

// Any drawn/played/shown object: resolves to itself on every read, call and construct, and
// converts to the number 0 in arithmetic, so canvas contexts, DOM nodes and AudioContexts
// can be touched freely without throwing.
function makeSoak() {
  let png = 0;
  const soak = new Proxy(function () {}, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'toDataURL' ? () => 'data:image/png;base64,' + (++png) : soak),
    apply: () => soak,
    construct: () => soak,
    set: () => true,
  });
  return soak;
}

// One page element per id, for the 3D page: its text, its style and its listeners are real, so a test can press a button; the rest is the soak.
function makeElement(id, soak) {
  const on = {};
  const own = { id, style: {}, addEventListener: (t, f) => { (on[t] || (on[t] = [])).push(f); }, fire: (t, ev) => { for (const f of on[t] || []) f(ev); } };
  return new Proxy(function () {}, { get: (t, k) => (Object.prototype.hasOwnProperty.call(own, k) ? own[k] : soak[k]), set: (t, k, v) => { own[k] = v; return true; } });
}

// The <script src="..."> order in index.html (or 3d/index.html), with the ?v= query strings removed.
function scriptOrder(html) {
  const order = [];
  const re = /<script\s+src="((?:js|3d)\/[^"?]+)(?:\?[^"]*)?"/g;
  let m;
  while ((m = re.exec(html))) order.push(m[1]);
  return order;
}

// Stands in for the one part of three.js that needs a graphics card. It still works out every matrix, as the real one does before it draws, and it
// keeps the same book of shader programs: one is linked (counted in `links`) when a material first needs it, and is gone when its last material is disposed.
const STAND_IN_RENDERER = `THREE.WebGLRenderer = function () {
  const book = new Map(), props = new WeakMap();
  const need = (o, m) => {
    let p = props.get(m);
    if (!p) props.set(m, p = {});
    if (!p.programs) { p.programs = new Map(); const gone = () => { m.removeEventListener('dispose', gone); for (const k of p.programs.keys()) { book.set(k, book.get(k) - 1); if (!book.get(k)) book.delete(k); } props.delete(m); }; m.addEventListener('dispose', gone); }
    for (const side of m.transparent && m.side === 2 ? [1, 0] : [m.side]) {
      const k = [m.type, side, !!m.map, !!m.alphaMap, m.transparent, m.blending === 1, m.fog, !!o.isInstancedMesh].join();
      if (!p.programs.has(k)) { if (!book.has(k)) this_.links++; book.set(k, (book.get(k) || 0) + 1); p.programs.set(k, k); }
    }
  };
  const this_ = { domElement: { style: {}, id: '' }, frames: 0, links: 0, setPixelRatio() {}, setSize() {}, capabilities: { getMaxAnisotropy: () => 8 }, properties: { get: m => props.get(m) || {} },
    compile(s) { s.traverse(o => { if (o.material) need(o, o.material); }); },
    render(s, c) { s.updateMatrixWorld(); if (!c.parent) c.updateMatrixWorld(); s.traverseVisible(o => { if (o.material) need(o, o.material); }); this.frames++; } };
  return this_;
};`;

// Build the sandbox, run every game script in order, then install a seeded Math.random and
// hand back an object of getters/functions for the live top-level bindings.
// opts.view3d: the 3D page (below). opts.search: that page's address query, '?touch=1' for the touch layout.
function createGame(opts = {}) {
  const soak = makeSoak();

  const store = new Map();
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: k => { store.delete(k); },
    clear: () => { store.clear(); },
  };

  // A plain window object (not the soak) so the load-time checks stay off: no AudioContext
  // means the whole audio engine disables itself, no visualViewport means resize() uses
  // innerHeight, and no mouseWorld3D keeps the 2D aim path.
  const win = {
    visualViewport: undefined,
    AudioContext: undefined,
    webkitAudioContext: undefined,
    mouseWorld3D: undefined,
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  const sandbox = {
    console,
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    location: { hash: '#debug', search: '', href: 'http://localhost/' },
    navigator: soak,
    document: soak,
    window: win,
    localStorage,
    performance: { now: () => Date.now() },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => 0,
    setTimeout: () => 0,
    clearTimeout: () => 0,
    setInterval: () => 0,
    clearInterval: () => 0,
    fetch: () => new Promise(() => {}),
    addEventListener: () => {},
    removeEventListener: () => {},
    alert: () => {},
    AudioContext: undefined,
    webkitAudioContext: undefined,
    Image: soak,      // loadArt() builds <img> tiles at load; onload never fires, so the painted fallback is used
    Audio: soak,      // only reached if an AudioContext exists, which it never does here
    DOMMatrix: soak,  // buildFloor's tiled-floor transform, only on the (unreached) image path
  };

  // The 3D page needs three real things: listeners a test can fire (its camera listens on window), a clock that only moves when the test
  // says so, and page elements that remember their click handlers. Its console keeps the errors instead of printing them.
  let page3D = null;
  if (opts.view3d) {
    const listeners = {}, els = new Map(), errors = [];
    let now = 1000;
    const on = (t, f) => { (listeners[t] || (listeners[t] = [])).push(f); };
    const el = id => { if (!els.has(id)) els.set(id, makeElement(id, soak)); return els.get(id); };
    Object.assign(win, { innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, addEventListener: on });
    Object.assign(sandbox, {
      addEventListener: on,
      document: new Proxy({ getElementById: el }, { get: (t, k) => (k in t ? t[k] : soak), set: () => true }),
      performance: { now: () => now },
      matchMedia: () => ({ matches: false }),
      console: Object.assign({}, console, { error: (...a) => { errors.push(a.map(String).join(' ')); } }),
      location: { hash: '#debug', search: opts.search || '', href: 'http://localhost/3d/' },
    });
    page3D = { fire: (type, event) => { for (const f of (listeners[type] || []).slice()) f(event); }, tick: ms => { now += ms; }, el, errors };
  }

  const ctx = vm.createContext(sandbox);

  const html = fs.readFileSync(path.join(ROOT, opts.view3d ? '3d/index.html' : 'index.html'), 'utf8');
  const files = scriptOrder(html);
  if (!files.length) throw new Error('headless: no <script src> tags found in index.html');

  for (const file of files) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    try {
      vm.runInContext(src, ctx, { filename: file });
    } catch (err) {
      throw new Error('headless: failed loading ' + file + ': ' + err.message);
    }
    if (/three\.min\.js$/.test(file)) vm.runInContext(STAND_IN_RENDERER, ctx); // before 3d/render3d.js asks for one
  }

  // Install the seeded RNG from tools/test_gear.js in place of Math.random, and return a bag
  // of live bindings. The IIFE keeps the seed in a closure so reseed() is repeatable.
  const bridge = vm.runInContext(`(function () {
    let __seed = 1;
    Math.random = function () {
      __seed = (__seed + 0x6D2B79F5) | 0;
      let t = Math.imul(__seed ^ (__seed >>> 15), 1 | __seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    function reseed(seed) { __seed = seed | 0; }
    function resetWorld() {
      highScores = { bestLevel:0, bestCombo:0, totalKills:0, gatesCleared:0, bestGate:'-', bestFloor:0, damageTaken:0 };
      questProgress = { kills:0, damageTaken:0, gatesCleared:0 };
      bonusQuestsUnlocked = false; allQuestsJustCompleted = false;
      comboCount = 0; comboTimer = 0; legionTimer = 0; gameTime = 0; clock = 0;
    }
    return {
      reseed, resetWorld,
      get player() { return player; }, set player(v) { player = v; },
      get dungeon() { return dungeon; },
      get run() { return run; },
      get enemies() { return enemies; },
      get telegraphs() { return telegraphs; },
      get remnants() { return remnants; },
      get layout() { return layout; },
      get gameState() { return gameState; },
      keys, touchJoystick, moveDir,
      GATE_DEFS, ENDLESS, SKILL, SKILL_DEFS, TREE, NODE,
      createPlayer, recalcPlayer, autoAssign, buyNode,
      startDungeon, step, useSkill, dodge, castUlt, chooseBoon,
      tryArise, usePotion, nearRemnant, roomAt, liveEnemies,
    };
  })()`, ctx);

  return page3D ? { ctx, api: bridge, soak, ...page3D } : { ctx, api: bridge, soak };
}

module.exports = { createGame, scriptOrder, makeSoak, ROOT };

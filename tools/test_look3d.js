'use strict';

// Checks the look of the 3D page: the Graphics setting (default, save, bad value, cycling, the CONTROLS row, AUTO stepping down once), a light count that never changes
// while torches come and go, nothing left behind after ten gates, a failed glow falling back to LOW, and no Math.random spent on light, stone or dust.
// Run: node tools/test_look3d.js   (prints PASS <number of cases checked>). The nine cases run side by side; node tools/test_look3d.js 4 runs one

const vm = require('vm'), { spawn } = require('child_process');
const { createGame } = require('./lib/headless.js');

let checked = 0;
const ok = (good, msg) => { if (!good) throw new Error(msg); checked++; };
function page(search) {
  const g = createGame({ view3d: true, search }), at = code => vm.runInContext(code, g.ctx);
  at("LOOK3D.all.stone = 128; resize(); draw(); player = createPlayer('Test'); recalcPlayer(player); player.story.opening = true; hurtPlayer = () => false;");
  const frames = (n, ms, code) => { for (let i = 0; i < n; i++) { if (code) at(code); at('draw()'); g.tick(ms); } };
  return { ...g, at, frames };
}
// What is in the scene that a gate can leave behind
const COUNT = `(() => { let lights = 0, nodes = 0; const geo = new Set(), mat = new Set(); scene.traverse(o => { nodes++; if (o.isLight && o.visible) lights++; if (o.geometry) geo.add(o.geometry); if (o.material) mat.add(o.material); }); return { lights, nodes, geo:geo.size, mat:mat.size }; })()`;

const only = +process.argv[2];
if (!only) {
  const kids = [1, 2, 3, 4, 5, 6, 7, 8, 9], jobs = [], next = () => { const k = kids.shift(); if (!k) return Promise.resolve(); return new Promise(done => { let t = ''; const p = spawn(process.execPath, [__filename, k]); p.stdout.on('data', d => t += d); p.stderr.on('data', d => t += d); p.on('close', c => { const m = /PASS (\d+)/.exec(t); if (c || !m) { console.error(t.trim()); process.exitCode = 1; } else checked += +m[1]; done(); }); }).then(next); };
  for (let i = 0; i < 3; i++) jobs.push(next());
  Promise.all(jobs).then(() => { if (!process.exitCode) console.log('PASS ' + checked); });
} else try {
  // 1. The setting
  if (only === 1) {
    const { at } = page();
    ok(at('settings.graphics') === 'auto', '1. the default is not auto');
    ok(at('Gfx.level') === 'high', '1. AUTO on a computer is not HIGH');
    const seen = []; for (let i = 0; i < 3; i++) { at('cycleGraphics()'); seen.push(at('settings.graphics')); }
    ok(seen.join() === 'high,low,auto', `1. cycling gave ${seen}`);
    at("settings.graphics = 'low'; saveGame(); settings.graphics = 'auto'; loadGame();");
    ok(at('settings.graphics') === 'low', '1. LOW was not kept by a save');
    for (const bad of ['"wild"', '"toString"', '5', 'null', '["high"]']) {
      at("settings.graphics = 'high'; saveGame();");
      at(`(() => { const get = localStorage.getItem; localStorage.getItem = k => { const t = get(k); if (!t || t[0] !== '{') return t; const d = JSON.parse(t); if (d.settings) d.settings.graphics = ${bad}; return JSON.stringify(d); }; try { loadGame(); } finally { localStorage.getItem = get; } })()`);
      ok(at('settings.graphics') === 'auto', `1. a save with graphics ${bad} loads as ${at('settings.graphics')}`);
    }
    at("settings.graphics = 'low'"); ok(/data-act="graphics">LOW</.test(at('tabControls()')), '1. the CONTROLS tab does not show the row');
    const flat = createGame(); ok(!/data-act="graphics"/.test(vm.runInContext('tabControls()', flat.ctx)), '1. the 2D page shows the row');
    const touch = page('?touch=1'); ok(touch.at('isMobile') && touch.at('Gfx.level') === 'low', '1. AUTO on a touch device is not LOW');
  }

  // 2. AUTO steps down once when frames are slow for 3 seconds of play, and never back up; HIGH and quick frames stay
  if (only === 2) {
    const quick = page(); quick.at('startDungeon(GATE_DEFS[0])'); quick.frames(400, 16); ok(quick.at('Gfx.level') === 'high', '2. AUTO stepped down at 16 ms a frame');
    quick.at('paused = true'); quick.frames(200, 40); ok(quick.at('Gfx.level') === 'high', '2. AUTO stepped down in a pause');
    quick.at('paused = false'); quick.frames(60, 30); ok(quick.at('Gfx.level') === 'high', '2. AUTO stepped down after less than 3 seconds');
    quick.frames(120, 30); ok(quick.at('Gfx.level') === 'low' && quick.at('Gfx.stepped'), '2. AUTO did not step down at 30 ms a frame');
    quick.frames(900, 8); ok(quick.at('Gfx.level') === 'low', '2. AUTO stepped back up');
    ok(quick.at('settings.graphics') === 'auto', '2. stepping down changed the saved setting');
    const held = page(); held.at("settings.graphics = 'high'; startDungeon(GATE_DEFS[0])"); held.frames(300, 40); ok(held.at('Gfx.level') === 'high', '2. HIGH stepped down by itself');
  }

  // 3. The number of lights stays the same while the hunter walks through a whole gate, and LOW has the three it always had
  if (only === 3) for (const [level, want] of [['high', 11], ['low', 3]]) {
    const p = page(); p.at(`settings.graphics = '${level}'; draw(); genLayout = (f => n => f(n, 11))(genLayout); startDungeon(GATE_DEFS[2])`); p.frames(3, 16);
    const lit = new Set(), counts = new Set(), rooms = p.at('layout.rooms.length');
    for (let i = 0; i < rooms * 12; i++) {
      p.at(`{ const r = layout.rooms[${i / 12 | 0}]; player.x = r.x0 + (r.x1 - r.x0) * ${(i % 12) / 12}; player.y = (r.y0 + r.y1) / 2; camera.x = player.x; camera.y = player.y; }`); p.frames(6, 50);
      counts.add(p.at(COUNT).lights); for (const k of p.at('Light3D.pool.map(p => p.s ? Math.round(p.s.x) + "," + Math.round(p.s.z) : "")')) if (k) lit.add(k);
    }
    ok(counts.size === 1 && counts.has(want), `3. ${level}: the light count was ${[...counts]}, expected ${want}`);
    if (level === 'high') ok(lit.size > 12, `3. only ${lit.size} places ever had a real light, so nothing came or went`);
    ok(p.at('renderer.shadowMap.enabled') === (level === 'high'), `3. ${level}: shadows are ${p.at('renderer.shadowMap.enabled')}`);
  }

  // 4. Ten gates in a row leave nothing behind: every shape and material made for a gate is freed, and the shared stone is made once a gate
  if (only === 4) {
    const p = page();
    p.at(`globalThis.live = { geo:new Set(), mat:new Set(), tex:new Set() };
      for (const [C, set] of [[THREE.BufferGeometry, live.geo], [THREE.Material, live.mat], [THREE.Texture, live.tex]]) { const d = C.prototype.dispose; C.prototype.dispose = function () { set.delete(this); return d.call(this); }; }
      globalThis.note = () => scene.traverse(o => { if (o.geometry) live.geo.add(o.geometry); if (o.material) { live.mat.add(o.material); for (const k of ['map', 'normalMap', 'roughnessMap', 'envMap']) if (o.material[k]) live.tex.add(o.material[k]); } });`);
    const tour = () => { for (let g = 0; g < 6; g++) { p.at(`startDungeon(GATE_DEFS[${g}])`); p.frames(2, 16); p.at('note(); layout.lock = 0'); p.frames(2, 16); p.at('note(); dungeon.wave = dungeon.maxWaves; enterBossArena()'); p.frames(3, 16); p.at('note()'); } p.at("gameState = 'HUB'"); p.frames(1, 16); return p.at('[live.geo.size, live.mat.size, live.tex.size]'); };
    tour(); const a = tour(), b = tour();
    ok(b[0] <= a[0] && b[1] <= a[1] && b[2] <= a[2], `4. shapes, materials, textures grew from ${a} to ${b} over six gates more`);
    ok(p.errors.length === 0, '4. the page reported: ' + p.errors[0]);
  }

  // 5. A missing feature or a failing glow puts the page on LOW, draws the frame all the same, and shows no error
  if (only === 5) {
    for (const [what, code] of [['a picture the card refuses', 'renderer.getContext().checkFramebufferStatus = () => 0'], ['a shader that does not compile', 'renderer.info.programs.push({ id: -1, usedTimes: 9, diagnostics: { runnable: false } })']]) { // broken before the first dungeon frame, when the page looks
      const p = page(); ok(p.at('Gfx.level') === 'high', '5. not on HIGH to begin with'); p.at(code + '; startDungeon(GATE_DEFS[1])'); const n = p.at('renderer.frames'); p.frames(1, 16);
      ok(p.at('Gfx.level') === 'low' && p.at('Gfx.broken') === 'glow', `5. ${what} did not put the page on LOW`); ok(p.at('renderer.frames') > n, `5. ${what}: the frame was not drawn`); p.frames(3, 16); ok(p.at('Gfx.level') === 'low' && !p.errors.length, `5. ${what}: ${p.errors[0] || 'HIGH came back'}`);
    }
    { const p = page(); p.at('startDungeon(GATE_DEFS[1])'); p.frames(3, 16); ok(p.at('Gfx.level') === 'high', '5. a sound page is not on HIGH'); }
    const q = page(); q.at("startDungeon(GATE_DEFS[1]); renderer.setRenderTarget = t => { if (t) throw new Error('lost'); renderer.target = t; }"); const before = q.at('renderer.frames'); q.frames(1, 16);
    ok(q.at('Gfx.level') === 'low' && q.at('Gfx.broken') === 'glow', '5. a glow that fails did not fall back to LOW'); ok(q.at('renderer.frames') === before + 1, '5. the frame in which the glow failed was not drawn');
    q.at("settings.graphics = 'high'"); q.frames(3, 16); ok(q.at('Gfx.level') === 'low', '5. HIGH was tried again after the glow failed'); ok(q.errors.length === 0, '5. an error was shown: ' + q.errors[0]);
    // a shader made after the hub warm-up has had the first look (headless images never load, so the floor pictures are put there)
    const h = page(); h.at("for (const g of GATE_DEFS) floorTexCache['assets/floors/' + (g.floor || g.id) + '.webp'] = new THREE.Texture(); gameState = 'HUB'");
    for (let i = 0; i < 600 && h.at('shadersWarm3D') !== 'high'; i++) h.frames(1, 16);
    ok(h.at('shadersWarm3D') === 'high' && h.at('Gfx.level') === 'high' && !h.errors.length, '5. the hub did not finish its warm-up on HIGH');
    h.at('renderer.info.programs.push({ id: -1, usedTimes: 9, diagnostics: { runnable: false } }); startDungeon(GATE_DEFS[1])'); h.frames(1, 16);
    ok(h.at('Gfx.level') === 'low' && h.at('Gfx.broken') === 'glow' && !h.errors.length, '5. a shader that fails after the hub warm-up did not put the page on LOW');
    // two gates are prepared one after the other: the second one's job must be carried on from frame to frame, never started again, and the hub must then come to rest
    const h2 = page(); h2.at("player.level = 10; for (const g of GATE_DEFS) floorTexCache['assets/floors/' + (g.floor || g.id) + '.webp'] = new THREE.Texture(); gameState = 'HUB'; window.__job = null; window.__again = 0; window.__seen = 0");
    for (let i = 0; i < 2000 && h2.at('warmed3D.size') < 2; i++) { h2.frames(1, 16); h2.at("if (warm3DJob && window.__job && warm3DJob.key === window.__job.key) { window.__seen++; if (warm3DJob !== window.__job) window.__again++; } window.__job = warm3DJob"); }
    ok(h2.at('warmed3D.size') === 2, '5. the hub did not prepare two gates');
    ok(h2.at('window.__again') === 0, // on this stand-in the clock stands still, so a gate is usually prepared within one frame and this line seldom has anything to compare: the real check is made in a browser
       '5. a gate\'s preparation was started again instead of carried on: ' + h2.at('window.__again') + ' times in ' + h2.at('window.__seen') + ' frames');
    let jobNull = true;
    for (let i = 0; i < 50; i++) { h2.frames(1, 16); if (h2.at('warm3DJob !== null')) jobNull = false; }
    ok(h2.at('warmed3D.size') === 2 && jobNull && !h2.errors.length, '5. the hub did not stay at rest after preparing two gates');
    const r = page(); r.at("settings.graphics = 'low'; draw(); renderer.capabilities.isWebGL2 = false; settings.graphics = 'high'; startDungeon(GATE_DEFS[1])"); r.frames(2, 16);
    ok(r.at('Gfx.level') === 'low' && r.at('Gfx.broken') === 'missing' && r.errors.length === 0, '5. a page without WebGL 2 did not stay on LOW');
  }

  // 6. Screen flashes LOW and OFF calm the glow
  if (only === 6) {
    const p = page(); p.at("startDungeon(GATE_DEFS[1]); globalThis.calm = {}; { const r = Post3D.render; Post3D.render = (s, c, l, k, w, h) => { calm[settings.flashes] = k; return r(s, c, l, k, w, h); }; }");
    for (const f of ['full', 'low', 'off']) p.frames(1, 16, `settings.flashes = '${f}'`);
    const c = p.at('calm'); ok(c.full === 1 && c.low < 0.7 && c.off < c.low, `6. glow by flash setting: ${JSON.stringify(c)}`);
  }

  // (three.js names what it makes with Math.random: those calls are the library's and are not counted)
  // 7. Building and drawing a gate spends no Math.random on HIGH that LOW does not (stone, light and dust have their own), and drawing in play spends none at all
  if (only === 7) {
    const spent = level => { const p = page(); p.at(`settings.graphics = '${level}'; draw(); settings.shake = 'off'; startDungeon(GATE_DEFS[3]); globalThis.dice = 0; { const r = Math.random; Math.random = () => { if (!/three[.]min[.]js/.test(new Error().stack.split(String.fromCharCode(10))[2])) dice++; return r(); }; }`); p.frames(40, 16); const a = p.at('dice'); p.at('layout.lock = 0'); p.frames(5, 16); p.at('lastFloorKey = ""'); p.frames(5, 16); return [a, p.at('dice')]; };
    ok(spent('high').join() === '0,0', `7. HIGH threw the dice ${spent('high')} times`); ok(spent('low').join() === '0,0', `7. LOW threw the dice ${spent('low')} times`);
  }

  // 8. No shader program is lost, and so none is made twice, when a room locks, clears and the next wave starts, on HIGH and on LOW; a gate later the materials waiting to be freed are still few
  if (only === 8) for (const level of ['high', 'low']) {
    const p = page(); p.at(`settings.graphics = '${level}'; genLayout = (f => n => f(n, 11))(genLayout); startDungeon(GATE_DEFS[2])`); p.frames(3, 16);
    const ids = () => p.at('renderer.info.programs.map(q => q.id)'), lost = (a, b) => a.filter(i => !b.includes(i));
    p.at('layout.lock = 1'); p.frames(2, 16); let had = ids(); ok(had.length > 8, '8. the stand-in counts no programs'); // by now the shut door has been seen once
    for (const [what, code] of [['the room cleared', 'layout.lock = -1; layout.cleared = 1'], ['the next wave started', 'dungeon.wave++'], ['a room locked', 'layout.lock = 2'], ['it cleared', 'layout.lock = -1; layout.cleared = 2']]) {
      p.at(code); p.frames(1, 16); const now = ids(); ok(!lost(had, now).length, `8. ${level}: ${lost(had, now).length} programs were lost when ${what}`); if (what[0] === 'a') ok(!lost(now, had).length, `8. ${level}: programs were made again when ${what}`); had = now;
    }
    for (let g = 0; g < 6; g++) { p.at(`startDungeon(GATE_DEFS[${g}])`); p.frames(2, 16); p.at('dungeon.wave = dungeon.maxWaves; enterBossArena()'); p.frames(2, 16); }
    ok(p.at('retired3D.size') <= p.at('renderer.info.programs.length'), `8. ${level}: ${p.at('retired3D.size')} materials wait to be freed`); ok(!p.errors.length, '8. the page reported: ' + p.errors[0]);
  }

  // 9. HIGH keeps the fine stone of two gates at most and never makes the coarse set; LOW keeps none of it, wherever the player picks it; the hub draws no room
  if (only === 9) for (const where of ['play', 'hub']) {
    const p = page(); p.at(`globalThis.dead = new Set(); globalThis.seen = new Set(); { const d = THREE.Texture.prototype.dispose; THREE.Texture.prototype.dispose = function () { dead.add(this); return d.call(this); }; }
      globalThis.note = () => scene.traverse(o => { const m = o.material; if (m && m.map && m.normalMap) for (const k of ['map', 'normalMap', 'roughnessMap']) seen.add(m[k]); if (m && m.map && m.map.image && m.map.image.width === 64 && m.map.isDataTexture) globalThis.coarse = true; });`);
    for (let g = 0; g < 6; g++) { p.at(`startDungeon(GATE_DEFS[${g}])`); p.frames(2, 16); p.at('note()'); ok(p.at('[...seen].filter(t => !dead.has(t)).length') <= 12, '9. HIGH keeps the stone of more than two gates'); }
    ok(p.at('seen.size') === 36, '9. expected six fine textures from each gate (three for its walls, three for its columns), saw ' + p.at('seen.size')); ok(!p.at('globalThis.coarse'), '9. HIGH made the coarse stone as well');
    if (where === 'hub') { p.at("gameState = 'HUB'; globalThis.shown = 0; { const r = renderer.render; renderer.render = function (s, c) { s.traverseVisible(o => { if (o.isMesh || o.isLight) shown++; }); return r.call(this, s, c); }; }"); p.frames(2, 16); ok(p.at('shown') === 0, `9. the hub draws ${p.at('shown')} things of the last room`); }
    p.at("settings.graphics = 'low'"); p.frames(2, 16); ok(p.at('[...seen].every(t => dead.has(t))'), `9. fine stone is left after LOW was picked in the ${where}`);
    p.at("startDungeon(GATE_DEFS[1])"); p.frames(2, 16); ok(!p.errors.length, '9. the page reported: ' + p.errors[0]);
  }
  console.log('PASS ' + checked);
} catch (err) { console.error('FAIL ' + err.message); process.exit(1); }

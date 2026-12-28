'use strict';
// Proof that a change is feel only: node tools/fight_trace.js <folder with a copy of the game>, once on the old copy and once on the new (git archive <commit> | tar -x -C <folder>).
// The bot plays four gates on fixed seeds, the 2D page is drawn every step, and the whole fight state is hashed after each one. Same hashes = same fight. The counts go to stderr.
// --3d: the same fights on the 3D page instead, in both cameras, with a clock that moves exactly one step at a time (the camera turns the way he walks, so it is part of the fight). GATE=0..3 runs one of the four, VIEW=high or shoulder one camera, so they can run side by side.
const path = require('path'), vm = require('vm'), crypto = require('crypto');
const root = path.resolve(process.argv[2]);
const { createGame } = require(root + '/tools/lib/headless.js'), bot = require(root + '/tools/balance_bot.js');
const in3d = process.argv.includes('--3d'), only = process.env.GATE, views = in3d ? ['high', 'shoulder'].filter(v => !process.env.VIEW || v === process.env.VIEW) : [''];
for (const view of views) for (const [gi, skill, seed] of [[0, 0.5, 11], [2, 0.5, 12], [3, 0.9, 13], [5, 0.5, 14]].filter((g, i) => !only || +only === i)) {
  const game = createGame(in3d ? { view3d: true } : {}), { ctx, api } = game;
  if (in3d) vm.runInContext(`resize(); draw(); settings.view = '${view}';`, ctx);
  const h = crypto.createHash('sha256'); let steps = 0, slashes = 0, hits = 0, seenRecoil = 0;
  const snap = vm.runInContext(`(() => { const r = Math.round; return () => { let s = '';
    for (const e of enemies) s += [e.x, e.y, e.hp, e.stun, e.kx, e.ky, e.state, e.st, e.cd, e.hitFlash, e.alive, e.spawnT, e.phase, e.staggerCd].join() + ';';
    const p = player; s += [p.x, p.y, p.hp, p.mp, p.ult, p.ultT, p.xp, p.level, p.gold, p.inv, p.combo, p.comboWin, p.counterT, p.atkT, p.dodgeCd, JSON.stringify(p.cds)].join();
    s += '|' + [${in3d ? 'viewYaw, ' : ''}hitStop, slowT, timeScale, camera.shake, screenFlash.alpha, gameTime, telegraphs.length, projectiles.length, particles.length, rings.length, texts.length, comboCount].join();
    for (const a of arcs) s += '|' + [a.x, a.y, a.a, a.r, a.span, a.dir, a.t, a.dur, a.w].join();
    return s; }; })()`, ctx);
  const drawIt = vm.runInContext('draw', ctx), step0 = api.step, recoil = vm.runInContext('() => enemies.some(e => e.recoilT > 0)', ctx), big = vm.runInContext('() => arcs.some(a => a.hero)', ctx);
  api.step = raw => { step0(raw); if (in3d) game.tick(raw * 1000); drawIt(); h.update(snap()); steps++; if (recoil()) seenRecoil++; if (big()) slashes++; };
  const gate = api.GATE_DEFS[gi]; api.reseed(seed);
  const out = bot.sim(api, gate, skill, seed, false, bot.GATE_CAP, undefined);
  h.update(String(vm.runInContext('Math.random()', ctx))); // the dice stand at the same place too
  console.log(gate.id + (view && ' ' + view), 'steps', steps, h.digest('hex').slice(0, 24));
  if (game.errors && game.errors.length) console.error('PAGE ERRORS', game.errors.slice(0, 3));
  console.error(gate.id, 'steps with the new cut on screen', slashes, 'with an enemy rocking', seenRecoil);
}

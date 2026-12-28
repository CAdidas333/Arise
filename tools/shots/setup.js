// Injected into a throwaway copy of the page. ?shot=<name> picks the scene; the frame is then held still.
(() => {
  const q = new URLSearchParams(location.search), shot = q.get('shot') || 'fight', errs = [];
  addEventListener('error', e => errs.push(String(e.message)));
  const ce = console.error; console.error = (...a) => { errs.push(a.map(String).join(' ').slice(0, 200)); ce(...a); };
  addEventListener('load', () => setTimeout(() => {
    try {
      let t = performance.now(); performance.now = () => t;
      const paint = window.view3D ? renderer.render : null; // the frames on the way only move the camera, so they are worked out but not painted: software WebGL takes a second for each
      const run = (n, k) => { if (paint) renderer.render = s => s.updateMatrixWorld(); for (let i = 0; i < n; i++) { if (k) k(i); step(1/60); if (i % 3 === 2) { t += 50; draw(); updateHUD(); } } if (paint) renderer.render = paint; };
      const st = document.createElement('style'); st.textContent = '*{animation:none!important;transition:none!important}'; document.head.appendChild(st); { const s2 = document.createElement('style'); s2.textContent = '#toast-container{display:none!important}'; document.head.appendChild(s2); }
      hide('title-screen');
      let seed = 7; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
      if (window.THREE && shot !== 'long') { const dice = Math.random; let own = 7; Math.random = () => /three[.]min[.]js/.test(new Error().stack.split('\n')[2] || '') ? (own = own * 48271 % 2147483647) / 2147483647 : dice(); } // three.js names what it makes with Math.random: dice of its own, so the same query is the same fight whatever the page draws
      const g = +(q.get('gate') || 2), lvl = +(q.get('lvl') || 45);
      player = createPlayer('Chris'); player.level = lvl; player.statPoints = 5*lvl; autoAssign(); player.skillPoints = 0; player.weapon = 2; player.story.opening = true; player.story.arose = true;
      GATE_DEFS.forEach(d => { player.story.gates[d.id] = true; }); recalcPlayer(player); player.hp = player.maxHp;
      if (q.get('pitch')) view3D.pitch = +q.get('pitch'); if (q.get('dist')) view3D.dist = +q.get('dist'); // the high camera from straight above: view=high&pitch=1.57&dist=900
      settings.view = q.get('view') || 'shoulder'; settings.music = settings.sfx = 0;
      const genLayoutOnce = () => { const f = genLayout; genLayout = (n, sd) => f(n, sd === undefined ? +(q.get('seed') || 11) : sd); };
      const dead = () => { for (const e of enemies) e.alive = false; enemies = []; spawnQueue = []; };
      const foe = (dx, dy, i, o) => { const d = dungeon.gate.enemies[i % dungeon.gate.enemies.length], e = makeEnemy(d, player.x + dx, player.y + dy, Object.assign({ scale:1 }, o)); e.spawnT = 0; e.cd = 9; enemies.push(e); return e; };
      const face = (x, y) => { const l = Math.hypot(x, y); player.facing = { x:x/l, y:y/l }; };
      const inRoom = i => { const r = layout.rooms[i]; player.x = (r.x0 + r.x1)/2; player.y = (r.y0 + r.y1)/2; camera.x = player.x; camera.y = player.y; layout.cleared = i; dungeon.wave = i + 1; lastMovePos = { x:player.x, y:player.y }; };
      const still = () => { player.inv = 0; lastMoveTime = gameTime; player.xpToNext = xpNeed(player.level); player.xp = Math.floor(player.xpToNext*0.62); }; hurtPlayer = () => false; say = () => {};
      if (q.get('bed') && window.view3D) { floorBehind = (x, y, a, b, far) => far;
        const g3 = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI/2), new THREE.MeshLambertMaterial({ color:+q.get('bed') })); g3.position.y = -1.5; scene.add(g3); }
      // One sword swing, then the frame: combo 0 or 1 is a plain cut, 2 the finisher (default); after = steps since the blow (default 6; 1 is what the freeze on a hit shows); skill=teleport is Shadow Strike; ult=1 swings during the Awakening
      const swing = () => { player.combo = +(q.get('combo') || 2); player.comboWin = 1; player.cds = {}; if (q.get('ult')) player.ultT = 6; useSkill(SKILL_DEFS.find(k => k.type === (q.get('skill') || 'melee'))); hitStop = 0; run(+(q.get('after') || 6), still); };
      settings.graphics = q.get('gfx') || 'high'; // never AUTO here: the held clock moves 50 ms a frame, which AUTO reads as a slow computer
      if (q.get('flashes')) settings.flashes = q.get('flashes');
      if (q.get('shake')) settings.shake = q.get('shake');
      if (shot === 'controls') { menuTab = 'controls'; gameState = 'HUB'; show('system-menu'); renderSystemMenu(); const el = document.querySelector('[data-act="view"]'); if (el) el.scrollIntoView({ block:'center' }); }
      else if (shot === 'tour') { // what the graphics card holds after each of twenty-four gates, rooms and boss hall both, then HIGH to LOW and back: the numbers must settle
        const log = [], one = g => { startDungeon(GATE_DEFS[g % 6]); toast = () => {}; draw(); layout.lock = 1; draw(); dungeon.wave = dungeon.maxWaves; enterBossArena(); dead(); draw(); const m = renderer.info.memory; log.push(m.geometries + '/' + m.textures + '/' + renderer.info.programs.length); };
        for (let i = 0; i < 24; i++) one(i);
        settings.graphics = 'low'; one(0); settings.graphics = 'high'; one(0); one(1); console.log('TOUR ' + Gfx.level + Gfx.broken + ' geometries/textures/programs ' + log.join(' ')); paused = true;
      }
      else if (shot === 'programs') { // the shader programs before and after a room locks, clears and starts the next wave: none may be lost, or the page stops to make it again
        genLayoutOnce(); startDungeon(GATE_DEFS[g]); toast = () => {}; draw(); const id = () => renderer.info.programs.map(p => p.id); layout.lock = 1; draw(); let had = id(); const log = [had.length];
        for (const [what, f] of [['clear', () => { layout.lock = -1; layout.cleared = 1; }], ['wave', () => { dungeon.wave++; }], ['lock', () => { layout.lock = 2; }], ['clear', () => { layout.lock = -1; layout.cleared = 2; }]]) { f(); draw(); const now = id(); log.push(what + ' lost ' + had.filter(i => !now.includes(i)).length + ' new ' + now.filter(i => !had.includes(i)).length); had = now; }
        console.log('PROG ' + log.join(', ')); paused = true;
      }
      else if (shot === 'long') { // how long the page stops: the longest single picture, in real ms, when a gate starts, a room locks and the next wave starts. warm=1: with the pauses the game itself has before a gate
        const real = Date.now, gl = renderer.getContext(), p1 = new Uint8Array(4), timed = f => { let most = 0; for (let i = 0; i < 4; i++) { const a = real(); if (!i) f(); t += 16; draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p1); most = Math.max(most, real() - a); } return most; };
        genLayoutOnce(); settings.shake = 'off'; draw(); if (q.get('warm') && typeof warm3D === 'function') for (let i = 0; i < 400 && warm3D(GATE_DEFS[g]); i++); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p1); // wait for the graphics card, or the work done ahead is counted at the start
        const had = new Set(renderer.info.programs.map(p => p.id)), a = timed(() => { const x = real(); startDungeon(GATE_DEFS[g]); had.ms = real() - x; toast = () => {}; }), fresh = renderer.info.programs.filter(p => !had.has(p.id)).map(p => p.name), b = timed(() => { layout.lock = 1; }), c = timed(() => { layout.lock = -1; layout.cleared = 1; dungeon.wave++; }), d = timed(() => { layout.lock = 2; }); let base = 0; for (let i = 0; i < 3; i++) base += timed(() => {}) / 3;
        console.log('LONG ' + GATE_DEFS[g].id + ' ' + JSON.stringify({ start:a, lock:b, wave:c, lock2:d, usual:Math.round(base), game:had.ms, made:fresh.join() })); paused = true;
      }
      else if (shot === 'measure') { // every warning colour as a circle and a lane, half filled: contrast (as WCAG counts it) of fill and edge against the floor beside it, read from the drawn picture
        genLayoutOnce(); startDungeon(GATE_DEFS[g]); toast = () => {}; inRoom(1); layout.lock = 1; dungeon.wait = 99; dead(); player.facing = { x:0, y:-1 }; if (window.view3D) view3D.yaw = 0; run(75, still); paused = true;
        const gl = renderer.getContext(), cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight, px = new Uint8Array(cw * ch * 4), V = new THREE.Vector3(), lin = c => (c /= 255) <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4), out = {};
        const at = (x, y) => { V.set(x, 1.3, y).project(camera3D); const i = (Math.round((V.y + 1) / 2 * ch) * cw + Math.round((V.x + 1) / 2 * cw)) * 4; return Math.abs(V.x) < 0.98 && Math.abs(V.y) < 0.98 ? 0.2126 * lin(px[i]) + 0.7152 * lin(px[i + 1]) + 0.0722 * lin(px[i + 2]) : -1; };
        const mean = pts => { const l = pts.map(p => at(...p)).filter(v => v >= 0); return l.reduce((a, b) => a + b, 0) / l.length; }, ratio = (a, b) => ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2) + (a < b ? '-' : '');
        for (const color of (q.get('cols') || 'ff5544,bb66ff,ff3333,ff7733,cc77cc,ff6622,ffaa33,ffcc55').split(',')) {
          const o = { x:player.x + 95, y:player.y - 130, r:80 }, l = { x:player.x - 130, y:player.y - 30, len:200, w:50 }; telegraphs.length = 0; draw();
          telegraphs.push({ type:'circle', ...o, t:0.6, dur:1.2, color:'#' + color }, { type:'line', ...l, ax:0, ay:-1, t:0.6, dur:1.2, color:'#' + color }); t += 16; draw(); gl.readPixels(0, 0, cw, ch, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const ring = k => Array.from({ length:90 }, (_, i) => [o.x + Math.cos(i * 0.0698) * o.r * k, o.y + Math.sin(i * 0.0698) * o.r * k]), lane = k => Array.from({ length:80 }, (_, i) => [l.x + (i % 2 ? k : -k) * l.w / 2, l.y - 10 - i * 2.2]);
          const cf = mean(ring(0.5).concat(ring(0.75), ring(0.88))), ce = mean(ring(0.982)), cb = mean(ring(1.12).concat(ring(1.2))), lf = mean(lane(0.3).concat(lane(0.6), lane(0.8))), le = mean(lane(1)), lb = mean(lane(1.25).concat(lane(1.45)));
          out[color] = [ratio(cf, cb), ratio(ce, cb), ratio(lf, lb), ratio(le, lb), cb.toFixed(3)];
        }
        console.log('MEAS ' + GATE_DEFS[g].id + ' ' + JSON.stringify(out));
      }
      else {
        genLayoutOnce(); if (shot === 'rift') { startDungeon(RIFT); run(60, still); } else startDungeon(GATE_DEFS[g]); toast = () => {};
        const aim = { n:[0,-1], s:[0,1], e:[1,0], w:[-1,0] }[q.get('dir') || 'n'];
        if (shot === 'start') run(+(q.get('n') || 90), still);
        else if (shot === 'exit') { const i = layout.rooms.length - 1; inRoom(i); dungeon.wave = dungeon.maxWaves; dead(); spawnWave = () => {}; const dx = layout.exit.x - player.x, dy = layout.exit.y - player.y, l = Math.hypot(dx, dy); player.x = layout.exit.x - dx/l*230; player.y = layout.exit.y - dy/l*230; face(dx, dy); if (window.view3D) view3D.yaw = Math.atan2(-dx, -dy); run(75, still); }
        else if (shot === 'swoop') run(30, still);
        else if (shot === 'hall') { const h = layout.halls[1]; player.x = (h.x0+h.x1)/2; player.y = (h.y0+h.y1)/2; const d = layout.doors[3], dx = (d.x0+d.x1)/2 - player.x, dy = (d.y0+d.y1)/2 - player.y; face(dx, dy); if (window.view3D) view3D.yaw = Math.atan2(-dx, -dy); run(90, still); }
        else if (shot === 'boss' || shot === 'arena') { dungeon.wave = dungeon.maxWaves; enterBossArena(); run(200, still); const b = dungeon.bossRef; player.x = b.x - 210*aim[0]; player.y = b.y - 210*aim[1]; camera.x = player.x; camera.y = player.y; face(aim[0], aim[1]); b.cd = 0.1; if (window.view3D) view3D.yaw = Math.atan2(-aim[0], -aim[1]); run(+(q.get('n') || 84), still); if (q.get('swing')) { player.x = b.x - (b.size + 62)*aim[0]; player.y = b.y - (b.size + 62)*aim[1]; camera.x = player.x; camera.y = player.y; swing(); } }
        else if (shot !== 'rift') {
          inRoom(1); const r = layout.rooms[1], m = 22;
          if (shot === 'wall') { if (aim[1]) player.y = aim[1] < 0 ? r.y1 - m : r.y0 + m; else player.x = aim[0] > 0 ? r.x0 + m : r.x1 - m; const p = keepIn(player.x, player.y, 20); player.x = p.x; player.y = p.y; }
          if (shot === 'corner') { player.x = r.x0 + m; player.y = r.y1 - m; const p = keepIn(player.x, player.y, 20); player.x = p.x; player.y = p.y; }
          const f = shot === 'corner' ? [0.7, -0.7] : aim; face(f[0], f[1]); if (window.view3D && settings.view === 'shoulder') view3D.yaw = Math.atan2(-f[0], -f[1]);
          const side = (a, b) => [f[0]*a - f[1]*b, f[1]*a + f[0]*b];
          layout.lock = 1; dungeon.wait = 99; dead();
          if (shot !== 'empty') { [[95, 0], [170, 90], [190, -110], [300, 20]].forEach((p, i) => { const s = side(p[0], p[1]); foe(s[0], s[1], i, i === 3 ? { elite:true } : {}); }); }
          if (shot === 'behind') { [[-190, 60], [-210, -70], [40, 330]].forEach((p, i) => { const s = side(p[0], p[1]); const e = foe(s[0], s[1], 0); e.kind = 'melee'; }); }
          run(75, () => { still(); player.hp = player.maxHp; for (const e of enemies) if (e.hold) { e.x = e.hold[0]; e.y = e.hold[1]; } });
          if (q.get('near')) { const s = side(+q.get('near'), 0), e = enemies[0]; e.x = player.x + s[0]; e.y = player.y + s[1]; e.hp = e.maxHp = 99999; } // the first enemy that far in front, too tough to fall, so the blow and its effect are both in plain sight
          if (shot === 'fight' || shot === 'wall') swing();
          if (shot === 'behind') { enemies.slice(4).forEach(e => { e.state = 'wind'; e.st = 0.3; e.cd = 0; }); run(3, still); }
          if (q.get('tele')) { const a = side(150, -60), b = side(60, 90), c = side(1, 0); telegraphs.push({ type:'circle', x:player.x + a[0], y:player.y + a[1], r:80, t:0.6, dur:1.2, color:'#ff5544' }, { type:'line', x:player.x + b[0], y:player.y + b[1], ax:c[0], ay:c[1], len:260, w:50, t:0.5, dur:1.2, color:'#ff8844' }); } // two warnings on the floor, half filled
          if (shot === 'big') { // a brute close up: as=plain, flash (just struck), wind (the blink before a blow)
            const def = GATE_DEFS.flatMap(d => d.enemies).find(d => d.kind === 'brute' || d.type === 'brute'), s = side(+(q.get('near') || 120), -20); dead(); const e = makeEnemy(def, player.x + s[0], player.y + s[1], { scale:1, elite:!!q.get('elite') }); e.spawnT = 0; e.cd = 9; e.facing = { x:-s[0] / 120, y:-s[1] / 120 }; enemies.push(e);
            run(30, still); if (q.get('as') === 'flash') e.hitFlash = 0.1; if (q.get('as') === 'wind') { e.state = 'wind'; e.st = 0.5; clock = Math.PI / 90; }
          }
          if (shot === 'awaken') { player.ult = 100; player.level = 60; castUlt(); slowT = 0; timeScale = 1; run(9, still); }
          if (shot === 'photo') { paused = true; enterPhoto(); }
          if (shot === 'pause') { paused = false; applySettings(); togglePause(); document.body.dataset.fit = JSON.stringify([...document.querySelectorAll('#pause-overlay .continue-btn')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return [b.textContent, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; })); }
        }
        if (q.get('rage') && dungeon.bossRef) dungeon.bossRef.phase = 2;
        if (shot !== 'pause') paused = true;
      }
      // burst=turn or walk: five pictures one sixtieth of a second apart, the camera turning or the hunter walking on, for a look at flicker. The caller draws them one by one: window.__burst[i]()
      if (q.get('burst')) { const f = player.facing; view3D.handT = 0; window.__burst = [0, 1, 2, 3, 4].map(i => () => { if (i) { t += 1000 / 60; clock += 1 / 60; if (q.get('burst') === 'turn') view3D.yaw += 0.02; else { player.x += f.x * 3.7; player.y += f.y * 3.7; camera.x = player.x; camera.y = player.y; } } draw(); }); }
      window.requestAnimationFrame = () => 0; // the game's loop stops here: the held picture need not be painted a hundred times more
      draw();
      const inf = window.view3D && typeof Post3D !== 'undefined' && Gfx.level === 'high' ? { calls:Post3D.calls, tris:Post3D.triangles } : window.view3D ? { calls:renderer.info.render.calls, tris:renderer.info.render.triangles } : {};
      const info = Object.assign(inf, window.view3D ? { shadowed:renderer.shadowMap.enabled, geo:renderer.info.memory.geometries, tex:renderer.info.memory.textures, level:typeof Gfx !== 'undefined' ? Gfx.level + Gfx.broken : 'old' } : {});
      if (window.view3D && q.get('count')) { renderer.info.autoReset = false; renderer.info.reset(); draw(); info.whole = { calls:renderer.info.render.calls, tris:renderer.info.render.triangles }; } // every pass of one frame: shadows, room, glow
      console.log('SHOT ' + JSON.stringify({ shot, errs, info }));
      document.title = 'READY ' + JSON.stringify({ shot, errs, stamp:(document.querySelector('script[src*="13-loop"]')||{}).src, mix:window.view3D && view3D.mix, near:typeof camera3D !== 'undefined' ? Math.round(camera3D.near) : 0 });
    } catch (e) { document.title = 'BROKEN ' + e.stack; document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;top:0;left:0;z-index:999;color:#f66;background:#000;font-size:14px">' + e.stack + '</pre>'); }
  }, shot === 'long' ? 2500 : 800)); // long: the floor pictures must be there, as they are when a player has read the hub
})();

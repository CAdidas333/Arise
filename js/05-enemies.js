'use strict';

// ================================================================
//  ENEMIES — six archetypes, elites, telegraphed attacks
// ================================================================
function makeEnemy(def, x, y, o = {}) {
  const s = o.scale || 1;
  const e = { name:def.name, baseName:def.name, kind:def.kind, color:def.color, def, x, y,
    hp:Math.floor(def.hp*s), damage:Math.floor(def.damage*(1+(s-1)*0.6)), speed:def.speed, size:def.size, xp:Math.floor(def.xp*(1+(s-1)*0.5)),
    isBoss:!!o.boss, elite:!!o.elite, alive:true, spawnT:o.boss?0:0.55, hitFlash:0, stun:0, kx:0, ky:0,
    facing:{ x:1, y:0 }, animT:rand(0,10), cd:rand(0.5,1.5), mcd:0, state:'chase', st:0, tx:0, ty:0, strafe:Math.random()<0.5?1:-1 };
  if (e.elite) { e.hp *= 3; e.damage = Math.floor(e.damage*1.4); e.size *= 1.3; e.xp *= 3; e.name = 'Elite ' + e.name; say('elite'); }
  if (e.isBoss) { e.patterns = def.patterns; e.title = def.title; e.phase = 1; e.cd = 2.2; }
  e.maxHp = e.hp;
  return e;
}
const clampArena = e => { const p = keepIn(e.x, e.y, e.size); e.x = p.x; e.y = p.y; };
const mv = (e, ux, uy, spd, dt) => { e.x += ux*spd*dt; e.y += uy*spd*dt; };
const telegraph = o => telegraphs.push(Object.assign({ t:0 }, o));
let zones = [];
const addZone = o => { if (zones.length < 120) zones.push(Object.assign({ t:0, tick:0, slow:0, dps:0 }, o)); };
function inZone(z, x, y, pad = 0) {
  if (z.type === 'circle') return dist(z.x, z.y, x, y) < z.r + pad;
  const px = x - z.x, py = y - z.y, along = px*z.ax + py*z.ay, across = Math.abs(py*z.ax - px*z.ay);
  return along > -pad && along < z.len + pad && across < z.w/2 + pad;
}
function zoneSlow() {
  if (!player || !zones.length) return 1;
  let m = 0;
  for (const z of zones) if (z.slow > m && inZone(z, player.x, player.y, 0)) m = z.slow;
  return Math.max(0.4, 1 - m);
}
function updateZones(dt) {
  const live = [];
  for (const z of zones) {
    z.t += dt;
    if (z.t >= z.dur || (z.owner && !z.owner.alive)) continue;
    if (z.dps > 0 && dungeon && dungeon.state === 'fight' && player && inZone(z, player.x, player.y, 8)) {
      z.tick += dt;
      if (z.tick >= 0.5) { z.tick -= 0.5; if (player.inv <= 0) hurtPlayer(z.dps*0.5); }
    } else z.tick = 0;
    live.push(z);
  }
  zones = live;
}
function shoot(e, ang, speed, dmg, size, color) {
  projectiles.push({ x:e.x, y:e.y, vx:Math.cos(ang)*speed, vy:Math.sin(ang)*speed, damage:dmg, size, color, life:3.2, fromEnemy:true });
}
function keepRange(e, dt, d, ux, uy, want) {
  if (d > want+40) mv(e, ux, uy, e.speed, dt);
  else if (d < want-70) mv(e, -ux, -uy, e.speed*0.8, dt);
  else mv(e, -uy*e.strafe, ux*e.strafe, e.speed*0.5, dt);
}

const AI = {
  melee(e, dt, d, ux, uy) {
    if (e.state === 'wind') { e.st -= dt; if (e.st <= 0) { e.state = 'chase'; e.cd = 1.0; arcs.push({ x:e.x, y:e.y, a:Math.atan2(uy,ux), r:e.size+26, span:1.9, dir:1, t:0, dur:0.16, color:'#ff7755', w:9 }); if (d < e.size+40) hurtPlayer(e.damage); else slipped((x, y) => dist(x, y, e.x, e.y) < e.size+40); } return; }
    if (d > e.size+22) mv(e, ux, uy, e.speed, dt); else if (e.cd <= 0) { e.state = 'wind'; e.st = 0.45; ring(e.x, e.y, '#ff7755', e.size+34, e.size+6, 0.45, 3); }
  },
  ranged(e, dt, d, ux, uy) {
    if (e.state === 'wind') { e.st -= dt; if (e.st <= 0) { e.state = 'chase'; e.cd = rand(2,2.8); shoot(e, Math.atan2(uy,ux), 280, e.damage*0.8, 5, '#ff8844'); playSfx('shoot'); } return; }
    keepRange(e, dt, d, ux, uy, 230);
    if (e.cd <= 0 && d < 470) { e.state = 'wind'; e.st = 0.4; }
  },
  charger(e, dt, d, ux, uy) { // its lane is drawn as wide and as long as the dash can hit (the body plus 20), so just off the red is safe
    if (e.state === 'wind') { e.st -= dt; if (e.st <= 0) { e.state = 'dash'; e.st = 0.55; e.hitP = false; playSfx('dash'); } return; }
    if (e.state === 'dash') {
      e.st -= dt; mv(e, e.tx, e.ty, e.speed*7, dt);
      spawnParticle(e.x, e.y, e.color, { vx:rand(-40,40), vy:rand(-40,40), size:rand(3,6), life:0.3 });
      if (!e.hitP && d < e.size+20) { e.hitP = true; hurtPlayer(e.damage*1.3); }
      if (e.st <= 0) { e.state = 'chase'; e.cd = rand(2.2,3.2); e.stun = 0.5; }
      return;
    }
    if (d > 300) mv(e, ux, uy, e.speed, dt);
    else if (e.cd <= 0) { e.state = 'wind'; e.st = 0.6; e.tx = ux; e.ty = uy; e.facing = { x:ux, y:uy }; telegraph({ type:'line', x:e.x, y:e.y, ax:ux, ay:uy, len:e.speed*7*0.55 + e.size+20, w:(e.size+20)*2, dur:0.6, color:'#ff5544', owner:e }); }
    else mv(e, -uy*e.strafe, ux*e.strafe, e.speed*0.6, dt);
  },
  bomber(e, dt, d, ux, uy) {
    if (e.state === 'wind') { e.st -= dt; if (e.st <= 0) { e.detonated = true; explodeAt(e.x, e.y, 95, e.damage*1.6, true); e.hp = 0; killEnemy(e, { quiet:true }); } return; }
    mv(e, ux, uy, e.speed, dt);
    if (d < 54) { e.state = 'wind'; e.st = 0.55; playSfx('tele'); }
  },
  brute(e, dt, d, ux, uy) {
    if (e.state === 'wind') { e.st -= dt; if (e.st <= 0) { e.state = 'chase'; e.cd = 2.4; } return; }
    if (d > e.size+52) mv(e, ux, uy, e.speed, dt);
    else if (e.cd <= 0) { e.state = 'wind'; e.st = 0.85; telegraph({ type:'circle', x:e.x+ux*50, y:e.y+uy*50, r:105, dur:0.8, dmg:e.damage*1.5, color:'#ff5544', owner:e }); }
  },
  caster(e, dt, d, ux, uy) {
    if (e.state === 'wind') { e.st -= dt; if (e.st <= 0) { e.state = 'chase'; e.cd = rand(3,4); } return; }
    keepRange(e, dt, d, ux, uy, 280);
    if (e.cd <= 0 && d < 540) { e.state = 'wind'; e.st = 0.5; telegraph({ type:'circle', x:player.x, y:player.y, r:85, dur:1.0, dmg:e.damage, color:'#bb66ff', owner:e }); playSfx('tele'); }
  },
  // Gilded Goblin (Gilded Rift): never attacks, so no windup, shot or swipe. Within 420 of the hunter it runs straight away, bending along the arena wall; further out it wanders.
  // Every 2.5 to 4 s it stumbles and stands still for 0.6 s, so a hunter on foot can catch it. It sparkles gold while it moves.
  flee(e, dt, d, ux, uy) {
    if (e.state === 'stumble') { e.st -= dt; if (e.st <= 0) { e.state = 'chase'; e.cd = rand(2.5, 4); } return; }
    if (e.cd <= 0) { e.state = 'stumble'; e.st = 0.6; spawnBurst(e.x, e.y + e.size*0.5, '#ffe58a', 6, 120); return; }
    const hw = arenaW/2 - e.size - 20, hh = arenaH/2 - e.size - 20, band = 120;
    let fx, fy, sp;
    if (d < 420) {
      fx = -ux; fy = -uy; sp = e.speed;
      // at a wall, the part of the run that pushes into it turns to slide along it, the way that already leads away from the hunter
      const wx = clamp((Math.abs(e.x) - (hw - band))/band, 0, 1), wy = clamp((Math.abs(e.y) - (hh - band))/band, 0, 1);
      if (e.x*fx > 0) { const t = Math.abs(fx)*wx; fx -= Math.sign(fx)*t; fy += (Math.sign(fy) || e.strafe)*t; }
      if (e.y*fy > 0) { const t = Math.abs(fy)*wy; fy -= Math.sign(fy)*t; fx += (Math.sign(fx) || e.strafe)*t; }
    } else {
      if ((e.wt = (e.wt ?? 0) - dt) <= 0) { e.wt = rand(1, 2.5); e.wa = (e.wa ?? rand(0, TAU)) + rand(-1.2, 1.2); } // a new heading every 1 to 2.5 s
      if (Math.abs(e.x) > hw - band || Math.abs(e.y) > hh - band) e.wa = Math.atan2(-e.y, -e.x); // too near a wall: turn back to the middle
      fx = Math.cos(e.wa); fy = Math.sin(e.wa); sp = e.speed*0.5;
    }
    const l = Math.hypot(fx, fy);
    if (l < 0.2) return; // cornered: nowhere to run
    fx /= l; fy /= l; e.facing = { x:fx, y:fy };
    mv(e, fx, fy, sp, dt);
    if (Math.random() < 14*dt) spawnParticle(e.x + rand(-6, 6), e.y + rand(-4, 8), '#ffe58a', { vx:rand(-20, 20), vy:rand(-50, -15), size:rand(1.5, 3), life:0.45, alpha:0.8 });
  },
};

// --- BOSSES: pattern-driven, enrage at half health ---
function bossAI(e, dt, d, ux, uy) {
  const P2 = e.phase >= 2;
  if (!P2 && e.hp < e.maxHp*0.5) {
    e.phase = 2; e.speed *= 1.25; e.state = 'cast'; e.st = 1.0; e.cd = 0.6;
    toast(`${e.name.toUpperCase()} IS ENRAGED`, 'red', 2600, true); say('boss_enraged', true); playSfx('boss');
    ring(e.x, e.y, COLORS.danger, e.size, 520, 0.7, 10); shake(20); flash('#ff2222', 0.35); slowmo(0.35, 0.5);
    projectiles = projectiles.filter(p => !p.fromEnemy);
    after(0.6, () => { if (e.alive && e.phase === 2) bossPhaseMove(e, 2); });
    return;
  }
  if (e.phase === 2 && e.hp < e.maxHp*0.25) {
    e.phase = 3; e.speed *= 1.1; e.state = 'cast'; e.st = 1.0; e.cd = 0.6;
    toast(`${e.name.toUpperCase()} — LAST STAND`, 'red', 2600, true); playSfx('boss');
    ring(e.x, e.y, COLORS.danger, e.size, 640, 0.8, 12); shake(24); flash('#ff2222', 0.4); slowmo(0.35, 0.5);
    projectiles = projectiles.filter(p => !p.fromEnemy);
    after(0.6, () => { if (e.alive && e.phase === 3) bossPhaseMove(e, 3); });
    return;
  }
  e.mcd -= dt;
  switch (e.state) {
    case 'chase':
      if (d > e.size+34) mv(e, ux, uy, e.speed, dt);
      else if (e.mcd <= 0) { e.mcd = 2.2; e.state = 'swipe'; e.st = 0.65; telegraph({ type:'circle', x:e.x, y:e.y, r:e.size+85, dur:0.55, dmg:e.damage, color:'#ff5544', owner:e }); }
      if (e.cd <= 0 && e.state === 'chase') startPattern(e, d, ux, uy);
      break;
    case 'swipe': e.st -= dt; if (e.st <= 0) { e.state = 'chase'; e.cd = Math.max(e.cd, 0.7); } break; // the close swipe leaves the pattern timer running, so a hunter who stays in close still meets every pattern
    case 'cast': e.st -= dt; if (e.st <= 0) endPattern(e); break;
    case 'spiral':
      e.st -= dt; e.sa += dt*(P2 ? 3.1 : 2.3); e.sacc += dt;
      while (e.sacc > 0.075) { e.sacc -= 0.075; const arms = P2 ? 3 : 2; for (let k = 0; k < arms; k++) shoot(e, e.sa + k*TAU/arms, 190, e.damage*0.45, 6, COLORS.accent); }
      if (e.st <= 0) endPattern(e);
      break;
    case 'cwind': e.st -= dt; if (e.st <= 0) { e.state = 'cdash'; e.st = 0.6; e.hitP = false; playSfx('dash'); shake(6); } break;
    case 'cdash':
      e.st -= dt; mv(e, e.tx, e.ty, 760, dt);
      spawnParticle(e.x, e.y, e.color, { size:rand(5,10), life:0.35 });
      if (!e.hitP && d < e.size+24) { e.hitP = true; hurtPlayer(e.damage*1.5); }
      if (e.st <= 0) { if (e.charges-- > 0) bossCharge(e); else endPattern(e); }
      break;
    case 'leap': { // in the air towards the pound's mark, timed to come down as it lands
      const lx = e.lx-e.x, ly = e.ly-e.y, l = Math.hypot(lx, ly);
      if (l > 2) mv(e, lx/l, ly/l, Math.min(l/dt, l/Math.max(e.st, dt)), dt);
      e.st -= dt; if (e.st <= 0) { if (e.step < (e.poundN || 3)) bossPound(e); else endPattern(e); }
      break;
    }
  }
}
function bossCharge(e) {
  const dx = player.x-e.x, dy = player.y-e.y, d = Math.hypot(dx,dy) || 1;
  e.state = 'cwind'; e.st = 0.65; e.tx = dx/d; e.ty = dy/d; e.facing = { x:e.tx, y:e.ty };
  telegraph({ type:'line', x:e.x, y:e.y, ax:e.tx, ay:e.ty, len:460 + e.size+24, w:(e.size+24)*2, dur:0.65, color:'#ff3333', owner:e }); // as wide and as long as the dash can hit (the body plus 24)
}
// Orc Chieftain: jumps at the hunter and comes down on a marked circle, three times (four when enraged), each one wider
function bossPound(e) {
  const i = Math.min(e.step++, 2), dur = 0.8 + i*0.12, dx = player.x-e.x, dy = player.y-e.y, d = Math.hypot(dx,dy) || 1, hop = Math.min(d, 420);
  e.state = 'leap'; e.st = dur; e.lx = e.x + dx/d*hop; e.ly = e.y + dy/d*hop; e.facing = { x:dx/d, y:dy/d };
  const zone = e.phase >= 2 ? { kind:'rubble', dur:6, slow:0.3 } : undefined;
  telegraph({ type:'circle', x:e.lx, y:e.ly, r:110 + i*30, dur, dmg:e.damage*(1.1 + i*0.15), color:'#ff7733', owner:e, zone });
  playSfx('tele');
}
// A lane that hurts when it lands, trimmed so the warning never runs off the arena floor
function lane(e, x, y, ax, ay, len, w, dur, dmg, color, zone) {
  let t0 = 0, t1 = len;
  for (const [p, a, h] of [[x, ax, arenaW/2], [y, ay, arenaH/2]]) {
    if (Math.abs(a) < 1e-6) { if (Math.abs(p) > h) return; continue; }
    const ta = (-h-p)/a, tb = (h-p)/a; t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
  }
  if (t1 > t0) telegraph({ type:'line', x:x+ax*t0, y:y+ay*t0, ax, ay, len:t1-t0, w, dur, dmg, color, owner:e, zone });
}
function bossBrood(e, n, every) {
  const R = n*32, cx = player.x, cy = player.y, a0 = rand(0,TAU), def = dungeon.gate.enemies[0];
  for (let i = 0; i < n; i++) {
    const x = cx + Math.cos(a0 + i/n*TAU)*R, y = cy + Math.sin(a0 + i/n*TAU)*R;
    const zone = (!every && (i % 2 !== 0)) ? { kind:'web', dur:7, slow:0.45 } : undefined;
    telegraph({ type:'circle', x, y, r:60, dur:1.4, dmg:e.damage*0.7, color:'#cc77cc', owner:e, zone,
      land() { if ((every || i % 2 === 0) && dist(cx, cy, player.x, player.y) < R+10) spawnQueue.push({ t:0, def, x, y, o:{ scale:dungeon.scale } }); } });
  }
  playSfx('tele'); e.st = 1.5;
}
function startPattern(e, d, ux, uy) {
  let p = pick(e.patterns); if (p === e.lastP) p = e.patterns[(e.patterns.indexOf(p)+1) % e.patterns.length];
  e.lastP = p; const P2 = e.phase >= 2, P3 = e.phase === 3;
  e.state = 'cast'; e.st = 0.6;
  switch (p) {
    case 'burst': {
      const fire = off => { if (!e.alive) return; const n = P2 ? 20 : 14; for (let i = 0; i < n; i++) shoot(e, off + i/n*TAU, 210, e.damage*0.5, 6, COLORS.danger); ring(e.x, e.y, COLORS.danger, e.size, e.size*3, 0.3, 5); shake(7); playSfx('shoot'); };
      fire(rand(0,TAU)); after(0.35, () => fire(rand(0,TAU))); if (P2) after(0.7, () => fire(rand(0,TAU)));
      e.st = P2 ? 1.0 : 0.7; break;
    }
    case 'spiral': e.state = 'spiral'; e.st = P2 ? 3.2 : 2.4; e.sa = rand(0,TAU); e.sacc = 0; break;
    case 'slam':
      telegraph({ type:'circle', x:player.x, y:player.y, r:150, dur:0.9, dmg:e.damage*1.4, color:'#ff5544', owner:e });
      if (P2) for (let i = 0; i < 2; i++) after(0.3+i*0.3, () => { if (e.alive) telegraph({ type:'circle', x:player.x, y:player.y, r:120, dur:0.8, dmg:e.damage*1.2, color:'#ff5544', owner:e }); });
      playSfx('tele'); e.st = 1.0; break;
    case 'nova': {
      const n = P2 ? 10 : 6;
      for (let i = 0; i < n; i++) { const a = rand(0,TAU), r = rand(0,380); telegraph({ type:'circle', x:player.x+Math.cos(a)*r, y:player.y+Math.sin(a)*r, r:90, dur:0.8+i*0.12, dmg:e.damage*1.1, color:'#bb66ff', owner:e }); }
      playSfx('tele'); e.st = 1.2; break;
    }
    case 'charge': e.charges = P2 ? 2 : 0; bossCharge(e); break;
    case 'summon': {
      const g = dungeon.gate, n = P2 ? 5 : 3;
      for (let i = 0; i < n; i++) { const a = rand(0,TAU); spawnQueue.push({ t:i*0.12, def:pick(g.enemies.slice(0,2)), x:e.x+Math.cos(a)*120, y:e.y+Math.sin(a)*120, o:{ scale:dungeon.scale } }); }
      ring(e.x, e.y, COLORS.accent, e.size, 200, 0.5, 5); e.st = 0.8; break;
    }
    // --- Signature attacks, one per boss, built from the same warnings and shots as the rest ---
    case 'brood': bossBrood(e, P2 ? 7 : 6, false); break;
    case 'pound': e.poundN = P2 ? 4 : 3; e.step = 0; bossPound(e); break;
    case 'cleave': { // Death Knight: long parallel sword lanes down the arena, then another set through the gaps of the first
      const bx = e.x - ux*200, by = e.y - uy*200, nx = -uy, ny = ux, sets = P2 ? 3 : 2;
      const bzone = e.phase >= 2 ? { kind:'blood', dur:2.5, dps:e.damage*0.5 } : undefined;
      const cut = s => {
        if (!e.alive) return;
        for (let k = -3; k <= 3; k++) { const o = (k + (s % 2)*0.5)*230; lane(e, bx + nx*o, by + ny*o, ux, uy, 2000, 86, 0.9 + Math.abs(k)*0.06, e.damage*1.3, '#aa55ff', bzone); }
        playSfx('tele');
      };
      cut(0); for (let s = 1; s < sets; s++) after(s*0.8, () => cut(s));
      e.st = sets*0.8 + 0.4; break;
    }
    case 'firewall': { // Demon Lord: a deep wall of fire rolls through the hunter, with one gap to run for
      const nx = -uy, ny = ux, rows = P2 ? 5 : 4, gap = pick([-3,-2,1,2]), px = player.x, py = player.y;
      for (let j = 0; j < rows; j++) for (let k = -5; k <= 5; k++) {
        if (k === gap || k === gap+1) continue;
        const x = px + (ux*(j-1) + nx*k)*140, y = py + (uy*(j-1) + ny*k)*140;
        const fzone = (j === rows-1) ? { kind:'fire', dur:3.5, dps:e.damage*0.4 } : undefined;
        if (inMap(x, y)) telegraph({ type:'circle', x, y, r:82, dur:1.2 + j*0.2 + Math.abs(k)*0.02, dmg:e.damage*1.2, color:'#ff6622', owner:e, zone:fzone });
      }
      playSfx('tele'); e.st = 1.3 + rows*0.2; break;
    }
    case 'breath': { // Ancient Dragon: two thin lanes mark an arc, a fan of fire sweeps from one to the other, and the tail comes down behind
      const a = Math.atan2(uy, ux), s = e.strafe, N = 15, ph = e.phase, shots = P2 ? N*2 : N; // enraged, it sweeps back again
      const edge = (k, dur) => telegraph({ type:'line', x:e.x, y:e.y, ax:Math.cos(a + k*s*0.8), ay:Math.sin(a + k*s*0.8), len:600, w:36, dur, color:'#ffaa33', owner:e, zone:{ kind:'fire', dur:4, dps:e.damage*0.3 } });
      edge(-1, 0.85); edge(1, 1.85);
      telegraph({ type:'circle', x:e.x - ux*(e.size+80), y:e.y - uy*(e.size+80), r:150, dur:0.95, dmg:e.damage*1.3, color:'#ff5544', owner:e });
      for (let i = 0; i < shots; i++) after(0.85 + i*0.07, () => {
        if (!e.alive || e.phase !== ph) return;
        const f = i < N ? i/(N-1) : 1 - (i-N)/(N-1);
        shoot(e, a + s*(1.6*f - 0.8), 330, e.damage*0.45, 7, '#ffaa33'); if (i % 3 === 0) playSfx('shoot');
      });
      e.facing = { x:ux, y:uy }; playSfx('tele'); e.st = 1.1 + shots*0.07; break;
    }
    case 'pillars': { // Statue of God: pillars fall on a wide grid in alternating waves, so the safe ground keeps moving
      const cx = player.x, cy = player.y, waves = P3 ? 4 : P2 ? 3 : 2;
      const drop = w => {
        if (!e.alive) return;
        for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) {
          const x = cx + i*250, y = cy + j*250;
          if (((i+j) & 1) === (w & 1) && inMap(x, y)) telegraph({ type:'circle', x, y, r:96, dur:1.0 + rand(0,0.2), dmg:e.damage*1.1, color:'#ffcc55', owner:e });
        }
        playSfx('tele');
      };
      drop(0); for (let w = 1; w < waves; w++) after(w*0.75, () => drop(w));
      e.st = waves*0.75 + 0.6; break;
    }
  }
}
function endPattern(e) { e.state = 'chase'; e.cd = e.phase >= 2 ? rand(1.3,2.1) : rand(2.2,3.2); e.mcd = Math.max(e.mcd, 0.9); } // a beat to hit back before the next close swipe
function bossPhaseMove(e, ph) {
  e.state = 'cast';
  switch (e.def.name) {
    case 'Spider Queen': // ph 2: web patches round the hunter; ph 3: full 9-egg clutch
      if (ph === 2) {
        const a0 = rand(0, TAU);
        for (let i = 0; i < 7; i++) {
          const a = a0 + i/7*TAU, distOff = rand(220, 520), x = player.x + Math.cos(a)*distOff, y = player.y + Math.sin(a)*distOff;
          if (!inMap(x, y)) continue;
          telegraph({ type:'circle', x, y, r:110, dur:0.9, dmg:0, color:'#cc77cc', owner:e, zone:{ kind:'web', dur:12, slow:0.45 } });
        }
        e.st = 1.0;
      } else {
        bossBrood(e, 9, true); e.st = 1.5;
      }
      break;
    case 'Orc Chieftain': // ph 2: war cry summons two elite orcs; ph 3: five-jump pound chain
      if (ph === 2) {
        ring(e.x, e.y, '#ff7733', e.size, 700, 0.6, 12); shake(16);
        for (let i = 0; i < 2; i++) spawnQueue.push({ t:0.3 + i*0.2, def:dungeon.gate.enemies[0], x:e.x + (i ? 140 : -140), y:e.y, o:{ scale:dungeon.scale, elite:true } });
        e.st = 1.0;
      } else {
        e.step = 0; e.poundN = 5; bossPound(e);
      }
      break;
    case 'Death Knight': // ph 2: two elite adds from the crypt; ph 3: cross-arena crossing cleave cuts
      if (ph === 2) {
        const def = dungeon.gate.enemies[1] || dungeon.gate.enemies[0];
        for (let i = 0; i < 2; i++) {
          const x = e.x + (i ? 160 : -160), y = e.y;
          ring(x, y, '#aa55ff', 10, 140, 0.5, 6);
          spawnQueue.push({ t:0.4 + i*0.2, def, x, y, o:{ scale:dungeon.scale, elite:true } });
        }
        e.st = 1.2;
      } else {
        const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy) || 1, ux = dx/d, uy = dy/d;
        const bzone = { kind:'blood', dur:2.5, dps:e.damage*0.5 };
        for (let k = -3; k <= 3; k++) {
          const dur = 1.1 + Math.abs(k)*0.06;
          // Along hunter direction: direction (ux, uy), offsets along (-uy, ux), base player.x - ux*1000
          lane(e, player.x - ux*1000 - uy*(k*230), player.y - uy*1000 + ux*(k*230), ux, uy, 2000, 86, dur, e.damage*1.3, '#aa55ff', bzone);
          // Across hunter direction: direction (-uy, ux), offsets along (ux, uy), base player.x + uy*1000
          lane(e, player.x + uy*1000 + ux*(k*230), player.y - ux*1000 + uy*(k*230), -uy, ux, 2000, 86, dur, e.damage*1.3, '#aa55ff', bzone);
        }
        e.st = 1.6;
      }
      break;
    case 'Demon Lord': { // ph 2: outer ring of fire shrinks the arena; ph 3: inner hellfire ring
      const inset = ph === 2 ? 120 : 460, dur = ph === 2 ? 30 : 20;
      const xmin = -arenaW/2 + inset, xmax = arenaW/2 - inset, ymin = -arenaH/2 + inset, ymax = arenaH/2 - inset;
      const pts = [];
      for (let x = xmin; x <= xmax; x += 220) { pts.push([x, ymin]); pts.push([x, ymax]); }
      for (let y = ymin + 220; y < ymax; y += 220) { pts.push([xmin, y]); pts.push([xmax, y]); }
      for (const [x, y] of pts) telegraph({ type:'circle', x, y, r:130, dur:1.1, dmg:e.damage*0.8, color:'#ff6622', owner:e, zone:{ kind:'fire', dur, dps:e.damage*0.4 } });
      e.st = 1.2;
      break;
    }
    case 'Ancient Dragon': { // ph 2: 12 meteors rain on hunter; ph 3: 18-meteor firestorm
      const n = ph === 2 ? 12 : 18, iv = ph === 2 ? 0.25 : 0.18;
      for (let i = 0; i < n; i++) after(i*iv, () => {
        if (!e.alive) return;
        telegraph({ type:'circle', x:player.x, y:player.y, r:100, dur:0.9, dmg:e.damage*0.9, color:'#ffaa33', owner:e, zone:{ kind:'fire', dur:4, dps:e.damage*0.35 } });
      });
      e.st = 1.0;
      break;
    }
    case 'Statue of God': { // ph 2: a cold eye-beam sweeps round like a clock hand; ph 3: two opposite beams. One beam at a time, never a fan of rays (art rule)
      const a0 = Math.atan2(player.y - e.y, player.x - e.x) - e.strafe*0.6, s = e.strafe;
      for (let i = 0; i < 24; i++) after(i*0.15, () => {
        if (!e.alive) return;
        const a = a0 + s*i/24*TAU;
        lane(e, e.x, e.y, Math.cos(a), Math.sin(a), 1700, 80, 0.4, e.damage*0.9, '#9fdcff');
        if (ph === 3) lane(e, e.x, e.y, Math.cos(a + Math.PI), Math.sin(a + Math.PI), 1700, 80, 0.4, e.damage*0.9, '#9fdcff');
      });
      e.st = 1.0;
      break;
    }
  }
  playSfx('tele');
}

function updateEnemies(dt) {
  for (const e of enemies) {
    if (!e.alive) continue;
    if (e.spawnT > 0) { e.spawnT -= dt; continue; }
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (e.recoilT > 0) e.recoilT -= dt;
    e.animT += dt;
    if (e.kx || e.ky) { e.x += e.kx*dt; e.y += e.ky*dt; const k = Math.pow(0.002, dt); e.kx *= k; e.ky *= k; if (Math.abs(e.kx)+Math.abs(e.ky) < 6) e.kx = e.ky = 0; }
    if (e.isBoss && e.staggerCd > 0) e.staggerCd -= dt; // a boss buckling from a counter recovers on its own clock, even while stunned
    if (e.stun > 0) { e.stun -= dt; clampArena(e); continue; }
    const dx = player.x-e.x, dy = player.y-e.y, d = Math.hypot(dx,dy) || 1, ux = dx/d, uy = dy/d;
    if (e.state === 'chase') e.facing = { x:ux, y:uy };
    e.cd -= dt;
    if (e.isBoss) bossAI(e, dt, d, ux, uy); else AI[e.kind](e, dt, d, ux, uy);
    clampArena(e);
  }
  // Keep the horde from stacking into one blob
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i]; if (!a.alive || a.isBoss || a.state === 'dash') continue;
    for (let j = i+1; j < enemies.length; j++) {
      const b = enemies[j]; if (!b.alive || b.isBoss || b.state === 'dash') continue;
      const dx = b.x-a.x, dy = b.y-a.y, min = a.size+b.size, d2 = dx*dx+dy*dy;
      if (d2 < min*min && d2 > 0.01) { const d = Math.sqrt(d2), p = (min-d)/d*0.5; a.x -= dx*p; a.y -= dy*p; b.x += dx*p; b.y += dy*p; }
    }
  }
}

function updateTelegraphs(dt) {
  const all = telegraphs, live = [];
  for (const g of all) {
    if (telegraphs !== all) break; // a shadow's blast just felled the boss: onBossDeath has cleared every warning
    g.t += dt;
    if (g.owner && !g.owner.alive) continue;
    if (g.t < g.dur) { live.push(g); continue; }
    if (g.type === 'circle') {
      ring(g.x, g.y, g.color, g.r*0.3, g.r*1.15, 0.3, 6); spawnBurst(g.x, g.y, g.color, 14, g.r*2.4);
      shake(g.r > 120 ? 10 : 5); playSfx('explode');
      if (g.friendly) {
        for (const en of enemies) if (en.alive && en.spawnT <= 0 && dist(g.x, g.y, en.x, en.y) < g.r+en.size) damageEnemy(en, g.dmg, { shadow:true, crit:false, kb:200, ox:g.x, oy:g.y });
      } else if (g.dmg && dist(g.x, g.y, player.x, player.y) < g.r+8) hurtPlayer(g.dmg); // a web circle has no damage: it only slows
      else if (g.dmg) slipped((x, y) => dist(g.x, g.y, x, y) < g.r+8);
      if (g.land) g.land();
    } else if (g.dmg) { // a lane that hurts (the line warnings of dashes carry no damage of their own)
      const px = player.x-g.x, py = player.y-g.y, along = px*g.ax + py*g.ay, across = Math.abs(py*g.ax - px*g.ay);
      for (let s = 80; s < g.len; s += 260) spawnBurst(g.x + g.ax*s, g.y + g.ay*s, g.color, 4, 260);
      shake(5); playSfx('explode');
      if (along > -8 && along < g.len+8 && across < g.w/2+8) hurtPlayer(g.dmg);
      else slipped((x, y) => { const qx = x-g.x, qy = y-g.y, al = qx*g.ax + qy*g.ay; return al > -8 && al < g.len+8 && Math.abs(qy*g.ax - qx*g.ay) < g.w/2+8; });
    }
    if (g.zone) addZone(Object.assign({ type:g.type, x:g.x, y:g.y, r:g.r, ax:g.ax, ay:g.ay, len:g.len, w:g.w, owner:g.owner }, g.zone));
  }
  if (telegraphs === all) telegraphs = live; // otherwise they stay cleared: no warning from before the boss fell lands later
}

function explodeAt(x, y, r, dmg, hurtsPlayer) {
  ring(x, y, '#ff8833', 10, r*1.2, 0.35, 8); spawnBurst(x, y, '#ffaa44', 26, 520); smoke(x, y, '#331100', 6, r*0.4);
  shake(11); playSfx('explode');
  if (hurtsPlayer && dist(x, y, player.x, player.y) < r+10) hurtPlayer(dmg);
  for (const en of enemies) if (en.alive && en.spawnT <= 0 && dist(x, y, en.x, en.y) < r+en.size) damageEnemy(en, dmg*2.5, { crit:false, indirect:true, kb:380, ox:x, oy:y });
}

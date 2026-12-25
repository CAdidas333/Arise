# Brief: punchier sword hits (K1b, Kevin's idea). Feel only.

Plain JavaScript, classic scripts sharing ONE global scope (no modules, no build step). A top-level name declared twice, or a `const` declared twice
inside one function, stops a whole script loading. Use exactly the new names below. Both pages (`index.html` and `3d/index.html`) load
`js/04-player-fx.js`, `05`, `06`, `07` and `10b`; only the 2D page loads `js/12-render-fx.js`; the 3D page draws with `3d/render3d.js`.

## What the player sees
1. The hunter's own sword cut is a broad blade of light (thin tail, wide body, pointed leading edge) in place of a thin line, and it is already
   half way round at the moment the blow lands. (Today the short freeze on a hit catches the arc at length zero, so nothing shows.)
2. A struck enemy rocks back from the blow, squashes and springs upright again in 0.22 seconds. A finisher or critical rocks it further; a boss only a little.

## Hard limits: this is drawing only
- Do NOT change any damage, reach, span, `dur`, `kb`, `stun`, cooldown, `hitstop(...)`, `shake(...)` or `flash(...)` value, and add no new calls to them.
- Never move `e.x`, `e.y`, `e.kx`, `e.ky`. The rocking exists only while drawing.
- Add NO `rand()` or `Math.random()` call and no new particles, rings or texts anywhere (a seeded bot run must come out identical).
- Restyle only arcs with `a.hero`. Enemy arcs (`js/05-enemies.js`) and shadow arcs keep today's drawing exactly.
- No star, cross, rune or burst shapes. Do not run `tools/stamp.sh`. Do not touch `index.html`, `3d/index.html` or `docs/`.

## Build
1. `js/04-player-fx.js`, just above `function updateFx`:
```js
// The hunter's own sword cut, drawn as a blade of light: a thin tail, a broad body, a pointed leading edge. Its outer edge is the true reach of the blow.
// It starts more than half way round, so the freeze when a blow lands shows the cut and not an empty floor. Drawing only.
const CUT_N = 22;
function cutShape(a) {
  const p = a.t/a.dur, lit = 0.5 + 0.5*(FLASH_SCALE[settings.flashes] ?? 1); // Screen flashes LOW and OFF dim the white edge and the glow
  const thick = Math.min(a.r*0.5, a.w*(a.hero === 2 ? 1.9 : 1.7))*(1 - 0.7*p), al = 1 - p*p;
  return { s0:a.a - a.dir*a.span/2, sweep:a.dir*a.span*Math.min(1, 0.55 + p*1.6), layers:[
    { thick:thick*1.45, color:a.color, alpha:al*0.3*lit }, { thick, color:a.color, alpha:al*0.75 }, { thick:thick*0.34, color:'#ffffff', alpha:al*0.95*lit } ] };
}
const cutWidth = f => Math.pow(f, 0.8)*Math.min(1, (1 - f)*7); // 0 at the tail, 1 behind the leading edge, 0 at its point
// How far a struck enemy is rocked back right now: 1 at the blow, a small swing the other way, 0 when it is over. Drawing only: the enemy itself never moves for it
const RECOIL_T = 0.22;
function recoilOf(e) {
  if (!(e.recoilT > 0)) return 0;
  const u = 1 - e.recoilT/RECOIL_T;
  return (e.recoilK || 0)*(e.isBoss ? 0.4 : 1)*(1 - u)*(1 - u)*Math.cos(u*Math.PI*1.5);
}
```
2. `js/06-combat.js`, `damageEnemy`, right after the line `e.hp -= fd; e.hitFlash = 0.12;`:
```js
  if (direct) { e.recoilT = RECOIL_T; e.recoilK = isCrit || (o.kb || 0) >= 300 ? 1 : 0.6; e.recoilA = Math.atan2(e.y - (o.oy ?? player.y), e.x - (o.ox ?? player.x)); } // it rocks back from the blow (drawing only, see recoilOf)
```
3. `js/05-enemies.js`, `updateEnemies`, right after `if (e.hitFlash > 0) e.hitFlash -= dt;`: `if (e.recoilT > 0) e.recoilT -= dt;`
4. `js/07-skills-shadows.js`, `useSkill`: in `case 'melee'` the pushed arc gets `hero:fin ? 2 : 1`; in `case 'teleport'` the pushed arc gets `hero:1`. The two shadow arcs lower down stay as they are.
5. `js/12-render-fx.js`, in `for (const a of arcs)`: first, `if (a.hero) { drawCut(a); continue; }`, and above `function drawWorld` a new `function drawCut(a)`:
   for each layer of `cutShape(a)`, set `fillStyle`, `globalAlpha`, then one closed path: for `i` 0 to `CUT_N-1`, `f = i/(CUT_N-1)`, angle `s0 + sweep*f`, the outer edge at radius `a.r`;
   then back from `CUT_N-1` to 0 at radius `a.r - thick*cutWidth(f)`; `fill()`. The centre is `a.x, a.y`. The loop is already in `'lighter'` mode; leave the composite mode alone.
6. `3d/render3d.js`, "4. Slash arcs" in `drawFx3D`: for `a.hero` draw the same shape, every point through `toScreen(x, y, arcH)`. `toScreen` returns null for a point behind the
   camera: split the cut into unbroken runs of `i` where BOTH the outer and the inner point exist, and fill one closed path per run (skip runs of one). Then `continue`. Other arcs keep today's code.
7. `js/10b-figures.js`, `drawEnemy`: after `ctx.scale(grow, grow);`
```js
  const rock = recoilOf(e); // struck: the body is thrown back along the blow, squashed that way, and springs upright
  if (rock) { const c = Math.cos(e.recoilA), s = Math.sin(e.recoilA); ctx.translate(c*rock*sz*0.35, s*rock*sz*0.35); ctx.rotate(e.recoilA); ctx.scale(1 - 0.26*rock, 1 + 0.2*rock); ctx.rotate(c*rock*0.3 - e.recoilA); }
```
   (inside the existing `save`/`restore`; the shadow, floor mark and health bar do not move). `recordPic` passes a bare object with no recoil fields; `recoilOf` returns 0 for it.
8. `3d/render3d.js`, figures: in `forEnemy`, `fig.rotation.order = 'YXZ';` before it returns. In `enemy(fig, e, dt, now)`, right after the line that sets `fig.rotation.y`:
```js
    const rock = recoilOf(e); // struck: it leans away from the blow, squashes and springs upright (drawing only)
    if (rock) {
      const yaw = fig.rotation.y, dx = Math.cos(e.recoilA), dz = Math.sin(e.recoilA), c = Math.cos(yaw), s = Math.sin(yaw);
      fig.rotation.x = (dx * s + dz * c) * rock * 0.5; fig.rotation.z = -(dx * c - dz * s) * rock * 0.5;
      fig.scale.set(k * (1 + 0.12 * rock), k * (1 - 0.16 * rock), k * (1 + 0.12 * rock));
      fig.position.x += dx * rock * sz * 0.35; fig.position.z += dz * rock * sz * 0.35;
    } else { fig.rotation.x = 0; fig.rotation.z = 0; }
```
   `stride` below must still be given `e.x, e.y`, as now.

## Test: new file `tools/test_sword_feel.js`
Follow `tools/test_shake_setting.js` (same `createGame`, `vm.runInContext`, `fail`, `checked`; last line printed is `PASS <n>`). Check:
- `recoilOf({})` is 0; at the blow (`recoilT:RECOIL_T, recoilK:1`) it is 1, a boss 0.4; it is 0 once `recoilT <= 0`; its size never exceeds 1.
- In a started gate (see `tools/test_gate_flow.js` for how one is set up), one live enemy placed 60 px in front of the hunter, spawnT 0, huge hp: `useSkill(SKILL.slash)` pushes an arc with `hero` 1, `r` 90, `w` 18, `dur` 0.17;
  the third in a chain has `hero` 2, `r` 124, `w` 30, `dur` 0.26. The enemy has `recoilT` set; `e.x`, `e.y` are unchanged by the call. Recoil ends within 0.3 s of stepping. A shadow's hit (`{shadow:true}`) and an `{indirect:true}` hit set no recoil.
- `cutShape` at `t:0` already covers at least half the span; the outer edge never passes `a.r`; `thick` never exceeds half of `a.r` for the two middle layers' base; under `settings.flashes` low and off the white layer's alpha is lower than under full.
- Comfort: with `settings.shake = 'off'` and `settings.flashes = 'off'`, a finisher that hits leaves `camera.shake` 0 and `screenFlash.alpha` 0.
- No randomness: replace `Math.random` with one that counts, call `cutShape` and `recoilOf` 100 times, count stays 0.
- `createGame({ view3d:true })`: after a finisher that hits, some frames with `draw()` run with nothing in `errors`, in both `settings.view` `high` and `shoulder` (see `tools/test_shoulder_camera.js`).

## Done means
`sh tools/check_names.sh` clean; `node --check` on every changed file; `node tools/test_sword_feel.js` prints PASS; `node tools/test_shoulder_camera.js`, `node tools/test_shake_setting.js`,
`node tools/test_comfort_settings.js`, `node tools/test_rumble.js` and `node tools/test_gate_flow.js` still print PASS. Quote each last line. Run them one at a time. Do not commit.

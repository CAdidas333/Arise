# Brief: an optional over-the-shoulder camera in the 3D view (Kevin's idea K1a)

Written by Arise S12, 2026-12-25. One piece on its own: the punchier sword hits (K1b) are a later job and are not in this one.

Plain JavaScript, classic scripts sharing ONE global scope (no modules, no build step, no packages). A top-level name declared twice,
or a `const` declared twice inside one function, stops a whole script loading: `sh tools/check_names.sh` lists top-level clashes and
`node --check <file>` catches the rest. `3d/index.html` is generated from `index.html` by `tools/sync3d.py`; never edit it by hand.

## What the player gets
On the 3D page only, a second camera: close behind the hunter, a little to his right, near the floor, so a gate feels like a third-person
action game. The camera used today stays the default and must not change by a single unit. The player switches with **B**, with a
**CAMERA: HIGH / CAMERA: SHOULDER** button in the pause menu, with a row in the CONTROLS tab, or by pressing the right stick of a
controller (R3). The choice is saved. Switching is a smooth swoop of about 0.9 seconds.

A camera behind the hunter cannot show what is behind him, so it must turn, and it must warn:
- it turns by itself to keep the enemy he is fighting in the picture, and it swings round gently as he runs;
- the player can always turn it himself (right-drag, Z and C, the right stick, one finger on a touch screen), and then it leaves
  itself alone for 1.2 seconds;
- V swings it behind the hunter;
- an enemy out of sight that is about to strike shows a small red chevron round the middle of the screen, on the side it is on.

## Not in this job
No mouse capture (pointer lock), no lock-on button, no remapping, no new art, no change to the 2D page, and no change to any enemy,
damage, speed, cooldown, timing, wave or drop. No change to `docs/context/`. Do not run `tools/stamp.sh`.

## Files you own
`3d/render3d.js`, `js/02-audio.js` (the `settings` line only), `js/03-state.js`, `js/09-ui.js` (`tabControls` only), `js/10-actions.js`,
`index.html` (one button), `3d/index.html` (only through `python3 tools/sync3d.py`), `tools/lib/headless.js`, and the new
`tools/test_shoulder_camera.js`. If a test that pins an old string must change because this job changes that string, change that
assertion to the new rule and say so. Any other file: list the change you would want in your report and do not make it.

## Facts, checked on 2026-12-25
- The hunter stands 60 units tall (48 at scale 1.25). Walls are 70 high and 30 thick. A corridor is 220 wide. He never stands closer than
  20 units to a wall. Chambers are roughly 700 to 1,300 across.
- `view3D` (top of `3d/render3d.js`) holds the current camera: `yaw`, `pitch`, `dist`, `drag`. The camera stands at
  `(x + sin(yaw) * hd, 20 + sin(pitch) * dist, y + cos(yaw) * hd)` and looks at `(x, 20, y)`. So with `F = (-sin yaw, -cos yaw)` the
  camera looks along F, and `R = (cos yaw, -sin yaw)` is to its right. Raising `yaw` turns the view to the LEFT.
- `js/13-loop.js` turns the movement keys, joystick and pad stick by `viewYaw`, which `draw()` sets from `view3D.yaw` every frame. So
  "up" is always away from the camera. Keep that as it is.
- `player.target` is the enemy the hunter has squared up to (`lockTarget`, `js/07-skills-shadows.js`); it is null while the mouse aims.
  `moveDir` is the direction he is walking in the world; `player.moving` says whether he is.
- `inMap(x, y, margin)` says whether a point is over walkable floor. It works for rooms, corridors, a locked chamber and the open arenas.
- `camera.focus` is set during the boss intro (about the first 2.2 of 3.2 seconds), the boss's death and the ARISE question.
- `drawFx3D` drops a whole ring or arc when any one of its points is behind the camera (`toScreen` returns null).
- The real 3D view runs in node: load the scripts in page order, load `3d/vendor/three.min.js`, replace `THREE.WebGLRenderer` with a
  stand-in, then load `3d/render3d.js`. 600 frames of a gate drew with no errors that way.

## The camera, exactly
Put the maths in small top-level functions with no THREE and no DOM in them, so a node test can call them. Reuse `clamp`, `lerp`, `dist`
and `angDiff` (`js/01-data.js`). Suggested names (check none clashes): `SHOULDER`, `shoulderShape`, `shoulderRig`, `yawFacing`,
`followTurn`, `floorBehind`, `edgeWarnings`, `stepView`.

```js
// The shoulder camera depends on the shape of the screen: an upright phone is narrow, so there it stands further back and higher
const SHOULDER = { wide:{ fov:66, dist:230, pitch:0.30, side:0.16 }, tall:{ fov:74, dist:390, pitch:0.50, side:0.08 }, head:62 };
// aspect 1.2 and wider: wide. 0.6 and narrower: tall. A straight mix between.
// also returns zone: how far off the middle the enemy may be before the camera turns = 0.6 * half the horizontal field
function shoulderShape(aspect) { ... zone: 0.6 * Math.atan(Math.tan(fov * Math.PI / 360) * aspect) ... }

const yawFacing = (x, y) => Math.atan2(-x, -y); // the yaw that looks along (x, y)

// How fast the camera wants to turn, radians a second. s: { yaw, zone, target, aim, run }, each of the last three null or [dx, dy]
function followTurn(s) {
  const ease01 = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
  if (s.target) { // turn only while he is outside the middle zone; gently when he is close, so circling an enemy does not spin the view
    const off = angDiff(yawFacing(s.target[0], s.target[1]), s.yaw), over = Math.abs(off) - s.zone, d = Math.hypot(s.target[0], s.target[1]);
    return over > 0 ? Math.sign(off) * Math.min(over * 3.2, 2.4) * (0.25 + 0.75 * ease01((d - 40) / 120)) : 0;
  }
  if (s.aim) { // the mouse aims: turn towards the side he faces, never when the pointer is behind him (that would spin for ever)
    const off = angDiff(yawFacing(s.aim[0], s.aim[1]), s.yaw), a = Math.abs(off);
    return Math.sign(off) * 1.6 * ease01((a - 0.5) / 0.7) * (1 - ease01((a - 2.2) / 0.6));
  }
  if (s.run) return 1.3 * Math.sin(angDiff(yawFacing(s.run[0], s.run[1]), s.yaw)); // full when he runs sideways, none straight ahead or straight back
  return 0;
}

// Where the camera stands (ex, eh, ey) and the point it looks at (lx, lh, ly). side and dist in world units
function shoulderRig(px, py, yaw, pitch, dist, side) {
  const lx = px + Math.cos(yaw) * side, ly = py - Math.sin(yaw) * side, hd = dist * Math.cos(pitch);
  return { ex: lx + Math.sin(yaw) * hd, eh: SHOULDER.head + dist * Math.sin(pitch), ey: ly + Math.cos(yaw) * hd, lx, lh: SHOULDER.head, ly };
}
```

Each frame, in the order they happen (`ease(dt, r)` is `1 - Math.exp(-r * dt)`):
1. **Mix.** `view3D.mix` runs from 0 (high) to 1 (shoulder) in 0.9 s, straight, and is shaped by `t*t*(3-2*t)` where it is used. It heads for 1
   when `settings.view === 'shoulder'` and `camera.focus` is null, otherwise for 0. So a boss intro, a boss's death and the ARISE question
   are shown by the high camera, and the view drops back behind him afterwards.
2. **Smoothed hunter.** `gap` = distance from the smoothed point to the hunter; the smoothed point moves by `ease(dt, 12 + 0.16 * gap)` of the
   way. Over 600 units (a new arena) it jumps.
3. **Turning by itself** only when `mix > 0`, `dungeon.state === 'fight'`, not paused, and no manual turn in the last 1.2 s; after that its
   strength grows from 0 to 1 over 0.6 s. The speed itself is smoothed: `vel += (followTurn(...) * strength - vel) * ease(dt, 8)`,
   `yaw += vel * dt`. Which input: `target` if `player.target` is alive, else `aim` = `player.facing` if `mouseAiming()`, else `run` = `moveDir`
   if `player.moving`.
   While `camera.focus` is set and `settings.view` is shoulder: turn towards the focus at `clamp(off * 3, -2.4, 2.4)`, so a boss is straight
   ahead when the view drops back.
4. **Swing.** V, and switching to the shoulder camera, set a goal yaw behind the hunter (`yawFacing(facing)`) and move there with
   `ease(dt, 7)`; V also puts the player's own pitch and zoom back to normal. Switching to the high camera swings yaw back to 0. Any manual
   turn cancels a swing. In the high view V does exactly what it does today.
5. **Side squeeze.** The full side offset is `shape.side * dist * tan(fov/2) * aspect`. Shorten it in steps of 4 until the point beside the
   hunter is `inMap` with a margin of 8, and smooth the result with `ease(dt, 8)`.
6. **Never pull the camera in at a wall; cut the wall away instead.** `floorBehind` walks back from the hunter in steps of 10, then halves
   the last step 4 times, and returns how far behind him the floor ends (or the camera's full distance). If it ends before the camera, the
   camera's near plane moves out to cut everything between: with `d = hd - floorEnd + 8`, `near = d * cos(pitch) + eh * sin(pitch)`, never under 40
   and never over `dist - 22` (so he himself is never cut). Smooth it with `ease(dt, 10)`.
7. **Position.** With the eased mix `k`: camera position, look-at point, field of view (50 to `shape.fov`) and near plane (10 to the value
   above) are all `lerp(high, shoulder, k)`. At `k === 0` run exactly today's lines, and put fov 50 and near 10 back.
   The shake in the shoulder view is scaled by `dist / 500`, so a hit does not throw the picture further than it does today.
8. **Taller walls.** Behind the hunter a 70 wall reads as a garden fence, so walls grow to 170 with the mix: scale the wall boxes, the pilasters
   (their instanced mesh, about y = 0) and move the top strips, every frame the mix changes and after every rebuild. At `k === 0` they are at 70
   exactly as now. The low glowing border of the open arenas stays 30.
9. **See-through walls.** The high view keeps its rule. While `mix > 0.5`: a wall fades to 0.18 only if its inner face stands between the
   camera and the hunter (camera on its outer side, hunter on its inner side); every other wall is solid.

Manual turning in the shoulder view (the high view keeps today's handling and directions, except that the right stick now turns it too):
- right-drag: `yaw -= dx * 0.0045`, `pitch += dy * 0.003`; a right click without a drag still dodges. Z turns the view left and C right, 2.2 rad/s.
- the wheel and a two-finger pinch zoom between 0.6 and 1.6 of the normal distance; two fingers sideways turn it.
- one finger that began on the game view turns it after 8 pixels: `yaw -= dx * 0.006`, `pitch += dy * 0.004`. A tap still does what it does today.
- the player's own pitch is limited so the total stays between 0.08 and 0.9.
- right stick (both views): `pollPad` writes `padLook.x / .y` (declared beside `padMove`; axes 2 and 3 of a `standard` pad only, dead zone 0.2, zero with
  no pad). Shoulder: `yaw -= x * |x| * 2.8 * dt`, `pitch += y * 1.4 * dt`. High: `yaw -= x * |x| * 2.2 * dt`, `pitch += y * 1.0 * dt`, inside
  today's pitch limits. Button 11 sends the key `b`.

Entering a gate: start at mix 0 with the camera already turned towards the first door (`layout.doors[0]`; yaw 0 in an open arena), so the view swoops
down behind him. Leaving the dungeon puts everything back (yaw 0, mix 0, no swing, no speed, fov 50, near 10). Notice a new run by the `dungeon` object changing.

## The overlay (`drawFx3D`)
- Rings and arcs: a point that `toScreen` cannot place is skipped and the line starts again after it, instead of the whole ring being dropped. When every
  point is placed the result must be the same calls as today (rings closed, arcs open). Do this for the rings, the target mark, the elite and boss arcs
  and the slash arcs.
- While `mix > 0`, `pxPer` never returns more than twice its value at the hunter, so a spark beside the camera cannot fill the screen.
- Slash arcs are drawn at height `lerp(16, 34, k)`.
- `edgeArrow` works out its direction from projected points, which fails for a target behind a low camera. While `mix > 0.5` use the
  direction itself: with `u` the unit vector to the target, `a = Math.atan2(-(u . F), u . R)`.
- Chevrons: `edgeWarnings(w, h)` returns up to 4, nearest first, `{ x, y, a }`, for enemies that are alive, not bosses, `state === 'wind'`, within 560 of
  the hunter, and whose point at height 20 is off screen (null, or within 20 pixels of an edge). They sit on an ellipse about the middle of
  the screen, radii `0.36 * w` and `0.32 * h`, at the angle above. Drawn only while `mix > 0.5` and not in photo mode: a plain red (`#ff5544`)
  triangle about 16 pixels long pointing outwards, pulsing. Plain shape only: no star, rune, cross or circle-with-symbol (the project's art rule).

## Mouse aim
`mouseWorld3D`: when the pointer is above the horizon the ray never meets the floor and today it returns the hunter's own position. Return a point 1,500
units along the ray's heading instead.

## Settings, buttons, words
- `settings` gains `view:'high'` (last key). `loadGame`: anything but `'shoulder'` becomes `'high'`, beside the other checks.
- `cycleView()` beside `cycleLook()`, same shape: flips the value, `saveGame(); playSfx('ui'); applySettings();`, toast `CAMERA: SHOULDER` or `CAMERA: HIGH`.
- `onKey`: `b` calls it in a gate, not paused, only when `window.view3D` exists. Nothing on the 2D page may react to B.
- `index.html`: `<button class="continue-btn" id="pause-view" style="margin-top:12px;display:none">CAMERA: HIGH</button>` straight after
  `pause-photo`. `applySettings()` writes its text and shows it only when `window.view3D` exists. Its click calls `cycleView`.
- CONTROLS tab, only when `window.view3D` exists: a Settings row `Camera` in the same markup as `Hunter look` (`data-act="view"`, HIGH or SHOULDER, one
  line: `From above, as always.` or `Close behind the hunter. It turns with the fight.`); in Keyboard + Mouse, `Turn the camera` = `Z C or RIGHT-DRAG`,
  `Swing the camera behind you` = `V`, `Camera: high or shoulder` = `B`; in Controller, `Turn the camera` = `RIGHT STICK`, `Camera: high or shoulder` =
  `PRESS RIGHT STICK`; in Touch, `Turn the camera` = `ONE FINGER` when the setting is shoulder, else `TWO FINGERS`.
- The desktop hint line at the bottom of the 3D view gains `B CAMERA` after `V RESET`. The one-time phone toast says
  `DRAG: LOOK AROUND · PINCH: ZOOM` when the setting is shoulder.

## Hard rules
1. **The high view is frozen.** With `settings.view` high: camera position, direction, fov, near, wall sizes, wall fading and every existing camera input
   give exactly today's numbers. Compare with `===`, not with a tolerance. (The right stick and rings with a point behind the camera are the
   two intended additions.)
2. No `Math.random` added anywhere outside the existing shake: seeded runs of `tools/balance_bot.js` must print the same table as before.
3. Every new top-level name is unique (`sh tools/check_names.sh` prints `names ok`).
4. Nothing new is allocated per frame inside the per-particle, per-ring or per-wall loops.
5. Comments say why, in plain words, one line, like the code around them.

## Tests
`tools/lib/headless.js`: `createGame({ view3d:true })` loads the 3D page's scripts as described under Facts and also returns `fire(type, event)` (calls the
`window` listeners the scripts registered) and `tick(ms)` (moves `performance.now()`). `createGame()` with no argument must behave exactly as now.

New `tools/test_shoulder_camera.js` (last line `PASS <count>`, whole file under 60 seconds on a busy Mac; draw every third frame in long runs). It must check:
1. High view frozen: 400 frames of the E gate with the bot, position, `quaternion`, fov, near, wall scale and opacity against the old formulas with `===`; Z, C,
   V, right-drag, wheel and two fingers give today's numbers.
2. Framing, while the bot (`tools/balance_bot.js` exports `sim`; turn the bot's joystick back by `viewYaw` before each step, because it steers in world
   directions) plays the E and C gates: hunter's chest between 25 and 62 percent of the width and 42 and 88 percent of the height in at least 99 percent of fight frames;
   his target on screen in at least 92 percent of the frames it exists (1280 by 800) and at least 82 percent (375 by 812); turning by itself never faster than 2.45 rad/s.
3. Turning rules in an empty arena: holding right for 3 s turns the view right by 3.0 to 4.0 rad; holding down (towards the camera) for 3 s turns it less than 0.1; a target
   put 200 behind him is inside the middle zone within 1.8 s; a manual turn stops all self-turning for 1.2 s; V ends within 0.05 rad of behind him in 0.8 s.
4. He is never hidden: at least 200 seeded spots (backs to all four walls, corridors, doorways, cut corners, corners of a locked chamber) by 8 directions: between the near
   plane and 10 units in front of him, a ray from the camera to his chest meets no wall box more than 0.5 opaque after the fade has settled, and no pilaster.
5. The boss intro: mix goes to 0 with the focus and is back to 1 by one second after the fight starts, with the boss within 0.6 rad of straight ahead.
6. Switching: B, the pause button, `data-act="view"`, and pad button 11 each flip and save it; B does nothing in the 2D game (`createGame()`), in the hub or while paused; save
   round trip keeps `shoulder`; `'wild'`, `null`, `['shoulder']` and a missing key load as `high`; the CONTROLS row exists only with the 3D view.
7. `edgeWarnings`: one enemy winding up 200 behind him gives one chevron in the lower half; the same enemy in front gives none; six give four; a boss gives none.
8. Overlay: a ring of radius 460 round the hunter in the shoulder view still draws (count `lineTo` calls through a recording context, the way `tools/test_photo_mode.js` does);
   `mouseWorld3D` with the pointer above the horizon returns a point ahead of him.
9. No `console.error` and no `NaN` in the camera across the E gate from start to boss kill in the shoulder view.

Then break your own work once per rule 1, 3 (hold), 4 and 7 (undo the one line, run the test, see the named case fail, put it back) and quote the four failure lines in your report.

## Checks before you hand back (quote each last line)
`sh tools/check_names.sh` → `names ok`. `python3 tools/sync3d.py` → `3d/index.html rebuilt`. `sh tools/test_all.sh` → `ALL PASS (<n> test files)`.
`node tools/balance_bot.js --seeds 1 --gate e_gate` → the same table before and after your change. `git diff --stat` → only the files you own.

## Report
Commit SHAs, the counts above, the measured numbers from test 2, anything in this brief you found to be wrong or could not do, and anything you had to choose
yourself. Do not open a browser or Chrome: the orchestrator looks at real frames in a booked slot and sends back what it sees.

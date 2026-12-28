# Brief: the 3D view stops looking like a prototype (V19, the big look)

Chris, 2026-12-27: "drastically improve the game in some sort of capacity." This is the capacity: **the 3D page (`/3d/`) must look like a real dungeon.** Fights are good; the rooms are
flat dark slabs, one lamp follows the hunter, nothing casts a shadow. Look first at `docs/walkthroughs/arise/img/shoulder_gate_start_v1.jpg` and `docs/previews/sword_hits_before_after_v1.jpg`.
Somebody who saw it last week must say "wow, what happened?" within one second, in both 3D cameras. Small polish everywhere is a failure; a bold change to light and stone is the goal.

## What it must look like
Dark-fantasy dungeon in the Solo Leveling mood: near-black depth, pools of coloured torchlight, cyan and violet glow. Rich, not murky: the hunter, every enemy and the floor stay easy to read.

## Step 0: can you see?
Before writing any game code, get a headless browser working (see "See it with your own eyes") and make one BEFORE frame. Say in your first commit message whether you can see.

## Every look number in one table
Light colours and strengths, shadow softness, exposure, fog, bloom, stone tints, roughness, grade: one object per gate in one place, `LOOK3D` in `3d/look3d.js`, with a short comment on each field. The Mac will tune the look by editing numbers there, not by hunting through code.

## Build it in this order. Each stage is finished, tested, committed and pushed before the next begins
1. **Light and shadow.** Filmic tone mapping with correct colour spaces (the bundled three.js is r149, so its old names: `outputEncoding`, `texture.encoding`). Torches truly light the walls and floor
   round them, with a small flicker: a fixed pool of point lights handed to the nearest torches with a fade, so the light count never changes in play (a changing count recompiles every shader).
   The hunter, enemies, bosses, shadow soldiers and pilasters cast real soft shadows (one shadow-casting light, a tight box that follows the hunter, snapped to texels so shadows do not crawl).
2. **Stone.** Walls become cut stone: courses of blocks, bevels, chips, a plinth and a coping, from textures made on a canvas at load (colour, normal, roughness), a different material for each of the
   six gates (mossy cave rock, burial brick, bone-pale crypt, scorched basalt with glowing cracks, gilded dragon hall, cold marble temple). World-scaled UVs, so long walls do not stretch and the walls that
   grow in the shoulder camera do not smear. Give the painted floors depth with normal and roughness maps worked out from the floor image itself, so torchlight rakes across the slabs and wet or polished patches shine.
3. **Glow and air.** A bloom pass written by us in one small file (no new library): half size or less, few passes, only real light sources pass the threshold. Then depth: distance fog in the gate's colour, haze and drifting dust in the torchlight,
   a restrained colour grade per gate.
4. **Figures, only if 1 to 3 are finished and time is left.** A rim light that separates hunter, enemies and bosses from the dark, better cloth, bone, metal and skin response, a real edge on the blades.

## Graphics setting
CONTROLS gets a row `Graphics: AUTO / HIGH / LOW` (3D page only; follow how `Screen shake` is stored, checked on load and cycled: `js/03-state.js`, `js/09-ui.js`, `js/10-actions.js`). LOW is for phones, where every pixel costs: exactly today's
number of lights, no shadow map, no bloom, no normal or roughness maps, no more draw calls than today. It still gets the new stone colour textures and coloured torch pools, so it looks far better than today at today's price. AUTO starts at HIGH on a computer and LOW on a touch device, and steps down once, for the session, if frames average over 24 ms for 3 seconds of play. It never steps back up by itself.
If a needed GPU feature is missing, or the bloom chain fails, the page falls back to LOW without an error on screen.

## Hard limits
- **Feel nothing, see everything.** Nothing in a fight may change. `node tools/fight_trace.js <folder>` on commit `5b144a5` and on your final commit must print the same hashes. That plays the 2D page only, and the 3D camera steers movement (`viewYaw`), so add a `--3d` option
  that runs the same fights on `createGame({ view3d:true })` in both cameras with a steady clock, and show the same hashes there too, old against new. No new `Math.random` or `rand()` in anything that runs during play; textures use their own seeded generator.
- The 2D page does not change: no edits to `js/11-render-world.js`, `js/12-render-fx.js`, `js/10b-figures.js`, or any file in `js/` except the three named for the setting.
- Warnings on the floor, enemy health bars, the target ring, pickups and damage numbers must stand out at least as well as now. Bloom must never hide a warning. `Screen flashes` LOW and OFF must also calm the bloom.
- The camera does not change: `tools/test_shoulder_camera.js` compares the high camera with the old code number by number. Walls that fade or are cut away (`fadeWalls3D`, `hidePilaster`, `raiseWalls`, `floorBehind`) must keep working with their shadows and textures.
- Art rule, Chris's own: no star symbols, crosses, runes, occult or religious imagery anywhere, including cracks, stone joints, window shapes, light flares and floor inlays. Bloom has no streaks or star points.
- No npm in the repo, no bundler, no framework, no downloaded art or fonts. New code goes in new classic scripts under `3d/` (for example `3d/stone3d.js`, `3d/post3d.js`), loaded through `tools/sync3d.py`, which writes `3d/index.html`; never edit that file by hand.
  All scripts share one global scope: `sh tools/check_names.sh` lists clashes.
- `tools/lib/headless.js` swaps `THREE.WebGLRenderer` for a small stand-in. Extend the stand-in for whatever you call (render targets, shadow map fields, `getContext`), never add `if (testing)` to the game.
- Free what you build: `clearFloorAndWalls`, `disposeNode` and `pruneMap` dispose geometry, materials and textures when a gate is left. Ten gates in a row must not grow `renderer.info.memory`. Shared textures are made once.
- No branch but your own. **Do not touch `main` or `v18-world`, open no pull request, start no GitHub run.** Do not run `tools/stamp.sh`: it is run at the merge. (Run `python3 tools/sync3d.py` so the 3D page loads your new files.)

## See it with your own eyes
You must judge pictures, not code. `tools/shots/shoot.sh` and `tools/shots/setup.js` make a still frame of a real scene, but the script points at Chrome on a Mac: let `CHROME`, `GL` and `SECS` environment variables override the browser, the graphics flags and the time limit.
Install a headless Chromium outside the repo (for example Playwright's, in `/tmp`) and use software WebGL (`--use-angle=swiftshader --enable-unsafe-swiftshader`). It is slow; that is fine. Open every frame and look at it as a harsh art director would: is it murky, flat, tiled, noisy, washed out, plastic? Fix, shoot again. Spend most of your time in this loop.
If no browser can be installed, say so in the first lines of the report and work blind but safe: tone mapping and colour spaces change every colour on screen, so keep them behind numbers in `LOOK3D`, start close to today's brightness, and do stages 1 and 2 only. The Mac will judge the frames.
Scenes: `shot=start`, `fight`, `boss` with `swing=1`, `hall`, `wall`; `gate=0` to `5`; `view=high` and `view=shoulder`; 1280x800 and an upright phone at 500x1083. Take BEFORE frames from `5b144a5` first, with the same seeds.

## Done means
- `sh tools/test_all.sh` ends in ALL PASS, with new tests `tools/test_look3d.js` for: the Graphics setting (default, save, bad value, cycling, AUTO stepping down once), the light count staying constant while torches come and go, no growth after ten gates, a failed post chain falling back to LOW, and no `Math.random` during play.
- `fight_trace` hashes equal to `5b144a5` in all four gates, in 2D and with `--3d`.
- Draw calls, triangles and texture memory (`renderer.info`) for the `fight` scene, before, HIGH and LOW, in a table. HIGH's main pass is under twice today's draw calls.
- `docs/previews/v19/`: before and after pairs for all six gates in the shoulder camera, two in the high camera, a boss, a phone, and LOW; JPEG, each under 250 KB.
- `docs/briefs/v19-3d-look-report.md`, 80 lines or fewer: what changed, the numbers, what you tried and dropped, what you are not sure about, what was not checked (phone frame rate certainly was not).
- Everything pushed to your branch, with the last commit hash as the final line of your last message.

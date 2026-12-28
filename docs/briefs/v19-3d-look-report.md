# Report: the big 3D look (V19), 2026-12-27

Branch `cloud/v19-3d-look`, from `v18-world`. **Could I see? Yes.** Headless Chromium with software WebGL; every gate was judged from real frames. Pictures: `docs/previews/v19/`.
Stages 1 to 3 are done, and stage 4 in its main parts. They were built together and committed as one first pass, not as three separate commits as the brief asked.

## What changed on screen
- **Light.** Film curve and correct colour spaces. Eight real torch lights move to the torches nearest the hunter with a fade; the count never changes. One shadow light: figures, columns, props and rubble cast soft shadows. The walls the layout left bare now have columns and torches too (drawing only).
- **Stone.** Six wall stones made in code: mossy rock, brick, pale crypt blocks, basalt with glowing cracks, gold-banded blocks, veined marble. Plinths, copings, shaped columns. The texture is laid by world position, so long or raised walls never stretch. The floors get relief and wet patches worked out from their own pictures.
- **Boss hall.** It had a glowing fence and nothing else. It now has stone walls, columns, torches and shafts of light.
- **Glow and air.** Own bloom at a quarter and an eighth of the size, fog, dust, light shafts, a far skyline, a colour grade a gate. Doors and the exit are curtains of light.
- **Figures.** Rim light, steel and gold that mirror the hall, lit blade edges and shots.
- **Settings.** `Graphics: AUTO / HIGH / LOW` in CONTROLS, 3D page only. Every look number is in `LOOK3D`, `3d/look3d.js`.

## Numbers
`fight` scene, gate C, shoulder camera, 1280x800, the same fight in all three:

| | Before | HIGH | LOW |
|---|---|---|---|
| Draw calls, main pass | 107 | 106 | 104 |
| Draw calls, whole frame (shadows and glow too) | 107 | 183 | 104 |
| Triangles, main pass | 11,056 | 29,638 | 34,216 |
| Textures (`renderer.info`) | 2 | 17 | 3 |
| Texture memory, worked out, not measured | about 2 MB | about 115 MB, of which 90 are the shadow map and off-screen pictures | about 4 MB |

- In all six gates and both cameras (12 scenes) LOW's draw calls are at or under the old page's, and HIGH's main pass is within 2 of the old count.
- LOW draws about 2 to 3.5 times the old triangles: floors and walls are cut finer to hold the painted-in torchlight.
- Real renderer, 24 gates in a row: textures stop at 62 and shaders at 26 once all six gates were seen; shapes stay between 65 and 68. On HIGH the walls and floors of all six gates together hold about 140 MB.

## Proof that no fight changed
`node tools/fight_trace.js <folder>`, commit `5b144a5` against this branch: all 12 hashes are equal.

| Gate | 2D | 3D high | 3D shoulder |
|---|---|---|---|
| E | 3a5cdd361332 | 58431ee04367 | 3d95b3c0c919 |
| C | 2351a10ab47f | 663fb736099f | 60d6335d07cd |
| B | ed411a4139aa | 0302aeb5fc76 | 1429b1cd9a97 |
| S | 3386f4aeac08 | f04d6cfcf982 | 3c479f28221c |

In `--3d` three.js gets dice of its own: it names every shape with `Math.random`, so building more shapes moved the seeded dice and the first hashes differed. Dice thrown by the game's or the page's own code still count.
`GATE=0..3` and `VIEW=high|shoulder` run one fight each, side by side. The final code was traced, after the last edit.

Tests: 30 files pass, `tools/test_look3d.js` among them.

## Tried and dropped
- Lava in every joint of the Demon Realm walls: it looked like wallpaper and fought the warnings.
- Strongly green torches in the Goblin Cavern: the whole picture went neon.
- Fine-grained floor relief: noisy sparkle in gates A, B and C.
- Light shafts on LOW: they cover half the screen, and phones pay for every pixel.

## Not sure about
- The gates are strongly tinted. If C is too purple or E too green, lower `torchPower` and `bake`, or `grade.sat`.
- The skyline behind the walls is plain dark blocks. It gives depth but is the weakest part.
- Bosses and big enemies still look like smooth plastic beside the new stone. New bodies would be the next big step.
- Torch lights do not know about walls, so a little light can reach the floor behind one.
- `Post3D` draws at most 4.4 million pixels and enlarges the rest (`pixels`): a guess for 2x screens.
- The first entry to a gate makes its stone and shaders. The pause was not measured.

## Not checked
- Frame rate on any real graphics card or phone. AUTO's step down is tested only with a pretend clock.
- Safari, Firefox and a real touch device. Moving pictures: flicker, dust and shadow edges were judged from stills only.
- Demon Castle (endless) by eye; it uses the same six gate looks.

## At the merge
`tools/stamp.sh` was not run, as told. It must be: the new scripts carry the old stamp, and a browser that has the old `render3d.js` cached would keep it.
Frames on Linux: `CHROME=... GL='--use-angle=swiftshader --enable-unsafe-swiftshader --no-sandbox' sh tools/shots/shoot.sh ...`; `gfx=low`, `shot=exit`, `rift`, `tour`, `tele=1` and `count=1` are new. A frame takes about 5 seconds.

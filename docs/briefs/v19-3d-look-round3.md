# V19, round 3: a picky second pass on the 3D look

Round 2 (`cloud/v19-3d-look`, 0b9565e) is good and is not shipped yet. Chris raised the bar on 2026-12-27: work to the standard where someone who makes game environments for a living would be impressed, and treat "done" as a first draft.
A picky artist looked at round 2's pictures cold and found the faults below. Same hard limits as `v19-3d-look.md` and round 2, all of them. Leave alone whatever is not named here.

## How to work (this is the job, more than the list)
1. Make the frames first, as round 2 did, and look at them: six gates in both cameras, a boss hall, the Gilded Rift, the hub, a brute close up, the phone on LOW. Zoom in: crop and enlarge the parts named below before deciding anything.
2. Fix what looks worst, make the frame again, look again. Do not move on from an item on the strength of the code: only a picture closes it. If something still looks wrong after three tries, throw that piece out (cut the effect) and say so; a plain honest wall beats a clever broken one.
3. Motion, which nobody has checked yet: for at least gates E, B and A take bursts of five frames one sixtieth of a second apart, with the camera turning along a wall and with the hunter walking past a torch, and compare neighbours for flicker, shimmer on thin bright lines, shadow edges that crawl, and things that pop in or out.
4. When you think you are done, that is the first draft. Give the final frames to a fresh sub-agent with no knowledge of what you changed, as a picky environment artist plus a strict checker of the art rule below; then take one more full pass on what it finds.

## The art rule comes first (Chris's rule, strict)
No star symbols, crosses, runes, occult or religious imagery, including shapes that only read that way by accident or from afar. Fix these before anything else, and sweep every gate in both cameras for more:
1. **Torch brackets.** In the temple (gate S) a flame, the bracket's side arms and a thin stem below it read as a small bright cross. Reshape the bracket in every gate so that it cannot: a plain cup or bowl under the flame, no arms, no stem.
2. **Marks on walls that read as writing.** The crypt's wall cracks (gate C) are the same looping scribble on block after block; the Demon Realm's wall cracks (gate B) are the same branching shape four times along one wall. Cracks must be few, mostly straight hairlines that follow a block's edge or run corner to corner, never loops or branching figures, and no shape may be seen twice on one wall. If that cannot be had, remove them.
3. **Lines on the floor.** The thin room-outline lines on the floors now glow thick (purple in the crypt, black zigzags in the Goblin Cavern), ignore the stone under them and meet in points. Make them thin and faint again, lying in the stone. Look at gates C and E from straight above and make sure no figure reads as a star or a sign.
4. **The Dragon's Lair gold (already changed in c5ff42d and 0b9565e, never seen in a picture).** The gold course must show only at the foot of the walls, and on a column only at its foot and, at full height, in its head. Nothing gold may cross a column's shaft, in the Dragon's Lair or the Gilded Rift, in either camera. If the foot course is too dull to be worth having, brighten it there; do not move it back up.
5. **Bright edges that cross.** A hard cream line down an unlit column that crosses a pale ledge (crypt, left of the door); short joints that overhang a narrow column like stacked bars (gates S and C). Item 6 should remove both; check that it did.

## Then the look, worst first
6. **Columns look like strips of wallpaper.** They carry the wall's picture at another scale, so joints do not meet and stones are cut through the middle (worst in gate E, where it looks like a mapping fault). Give columns stone of their own that fits their width: whole blocks, joints that go round the corner, in every gate. Same for the rubble if it shares the fault.
7. **Wall tops.** The thin bright line along the top of every wall has gaps at columns and door jambs and reads as a debugging edge on a box open to a void. Make it one unbroken, quieter line, or a dark coping that fades into the fog; and close the black slots beside the doorway in gate E (gaps between pieces).
8. **Light shafts are pasted on.** They end at the wall top, have no pool of light on the floor, and are cold lavender in the red rooms. Each shaft takes its colour from its gate, lands in a soft pool on the floor, and fades at both ends; or it goes.
9. **Big enemies.** Their surfaces read as noise (wood grain, smoke swirls, scratches, rows of dashes on the shoulder domes), and the feet were left plain. Cut the pattern to about a third, make it read as hide or beaten metal at this size, and finish the feet the same way. The rim light outlines every part like a sticker: keep it on the outer silhouette on the lit side only. The hunter's hair has become a shiny ball with a hot dot: bring back the matt spiky mass.
10. **Figures do not stand on the floor.** A soft contact shadow under every figure, on HIGH and on LOW. No part of a shadow may sit inside the pool of the torch that would light it away.
11. **Demon Realm.** The lava cracks still run through the warnings in the warnings' own colours, and the room is red on red-black. Dim the cracks under and beside a warning and calm the red so the red brute, the warnings and the red door are three different things. Change floors, walls and light only, never a warning's own colour, shape or timing.
12. **Exposure.** The temple's side walls blow out to white and swallow their own flames; the far left of the Dragon's Lair and the back left of the Demon Realm are crushed to black. Walls keep their stonework at both ends.
13. **Doorways.** The barriers are flat cards with hard sides that overlap the jamb; the Goblin Cavern's is a heavy opaque slab. Soft at the sides as well as the top, inside the opening, no heavier than before.
14. **Floors that fight the fight.** The Dragon's Lair floor glitters all over and competes with hit sparks; the picture near the camera is soft and smeared. Calm the glints; keep the near floor crisp.
15. **LOW on a phone looks unfinished.** No shadow under figures, a flat white sliver for a flame, a jagged ledge, textured walls on a flat floor. Within LOW's cost (no shadow maps, no glow pass): the contact shadow of item 10, a flame with a holder and a faint pool on the floor, a clean ledge.
16. **Text over bright floors.** The key hints and the gate's name at the bottom nearly vanish on the lit floors. A soft dark edge on that text in the 3D page only (its style sheet or `3d/`), nothing under `js/`.

Work in this order: 1 to 5, then 6, 9, 7, 8, 10, 11, 12, 13, 14, 15, 16. Commit and push after each item or two. An item you cannot finish is named in the report, not left half done.

## Limits that decide whether this ships
- **Fights are untouched.** All 12 `tools/fight_trace.js` hashes (plain and `--3d`) equal those of commit `5b144a5` after your last edit. Nothing under `js/` changes.
- **`sh tools/test_all.sh` ALL PASS** (30 files).
- **Warnings.** Measure the contrast table again as round 2 did: on HIGH no cell lower than round 2's, on LOW no cell lower than the old page's.
- **Speed.** Longest single frame at a gate's start, a room lock and a new wave, per gate, as round 2 measured: none more than 10 percent above round 2's "Now" column. Draw calls in the gate C fight scene: say the number; not above 200 on HIGH or 110 on LOW.
- No new dependencies, no files loaded from the network, no build step. Do not run `tools/stamp.sh`.

## Done means
Pictures in `docs/previews/v19r3/`: each a side by side of round 2 (0b9565e) and now, for the six gates in the shoulder camera, two gates in the high camera, gates B and C with warnings, a boss hall, the Gilded Rift, a brute close up, the hub, the phone on LOW, and the crops that prove items 1 to 5.
`docs/briefs/v19-3d-look-round3-report.md`, 50 lines or fewer: each of the 16 items as done, not done, or cut and why; what the fresh critic said at the end and what you did about it; the three tables (hashes, warnings, speed); and, plainly, what is still weak and what you could not check.

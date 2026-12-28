# V19, round 2: fixes to the big 3D look

Round 1 (`cloud/v19-3d-look`, 5a5bc5b) is accepted as the direction: the Orc Fortress (gate D) and the Dragon's Lair (gate A) are the standard. Same hard limits as `v19-3d-look.md`.
Work from the pictures, one numbered item at a time, in this order. Leave alone whatever is not named here.

## From the pictures
1. **Remove the skyline.** The black rectangles behind the walls read as skyscrapers or missing textures in every gate. Delete them: the space above the walls is fog in the gate's colour, darkest at the top, and nothing else.
   Keep the light shafts, but none may start or end in a hard edge.
2. **Demon Realm (gate B): the lava must not fight the warnings.** Before, the floor cracks were dull red; now they are bright yellow-orange, the brightest thing on screen, and run straight through the orange warning lane. Bring them down to a deep ember red-orange with a thin hot core, clearly darker than a warning's fill and edge.
   The wall cracks hang like stickers and are cut off flat at the bottom: make them fewer, thinner, branching, fading out at both ends.
3. **Prove the warnings.** In all six gates, `tele=1` with a circle and a lane of each warning colour the game uses: measure the contrast of the warning's fill and edge against the floor beside it, before and after, and put the table in the report. After must be at least as high as before in every cell. Tune floors and glow, never the warnings.
4. **Colour belongs to the light, not to everything.** Goblin Cavern (E) is green from edge to edge: grey stone, green moss, pale warm torches. Undead Crypt (C) is purple all over: bone-pale stone, violet only where the torchlight falls. Cartenon Temple (S) may keep its cold blue but the marble should read as white. A player must be able to say what colour the stone is.
5. **Wet patches.** Keep them, but in C, D and B they come in hard-edged white blotches near the camera (see `phone_c_shoulder.jpg`, bottom left). Soften the edge and cap the highlight.
6. **Big bodies.** The brute, the elites and the bosses are smooth plastic next to the new stone. No new shapes: give their materials a surface (hide, plate, bark, bone, cloth) with the seeded generator you already have, darker toward the feet and in the joints, worn lighter on edges and shoulders. The hit flash, the wind-up blink and the enraged colour must read as clearly as now.
7. **The first entry to a gate.** Measure how long the page stops when a gate starts, when a room locks and when the next wave starts: the longest single frame, per gate, before and after. If any is over 150 ms longer than before, make the stone ahead of time (while the hub or the gate card is on screen) or in slices.

## From the code review
8. **A stall every time a room locks (do this right after item 1; it is the most serious fault).** `clearFloorAndWalls` (`3d/render3d.js` 271) disposes every wall, column, flame, halo, shaft and gate-curtain material before the new ones exist. In r149 a shader program is destroyed when its last user goes, so the next frame compiles and links them all again, at every room lock, clear and wave.
   Keep the programs alive: share materials for a gate's lifetime, or hold the old ones on a list and dispose them after the new frame is drawn. Test it: the identities in `renderer.info.programs` are the same before and after a room locks, clears and starts a wave.
9. **HIGH textures outlive HIGH.** After AUTO steps down, or the player picks LOW, `Stone3D.cache` keeps every 1024 set and the floor normal and roughness maps (`3d/stone3d.js` 101, 125, 151; `3d/light3d.js` 41). Free them once the LOW materials are in place. On HIGH keep at most two gates' sets.
10. **HIGH also builds the whole LOW set, only for rubble** (`3d/render3d.js` 614). Use the fine colour map there.
11. **The fallback test tests nothing** (`tools/test_look3d.js` 85): it never draws a frame after breaking the framebuffer check, and `checked` is already true (`3d/post3d.js` 55). Break it on a fresh page before the first dungeon frame, draw, and expect LOW. Do the same for a shader that does not compile (`post3d.js` 61).
12. **The hub pays for the old room.** After a gate, HIGH goes on rendering it, shadows and eight lights, behind an opaque picture (`3d/render3d.js` 1685). Hide the dungeon outside a dungeon.

## Done means
As in round 1: `sh tools/test_all.sh` ALL PASS, all 12 `fight_trace` hashes equal to `5b144a5`, frames looked at and retaken (`docs/previews/v19r2/`, before is the OLD game at `5b144a5`, after is now: six gates in the shoulder camera, gate B and C with warnings, one boss, one brute close up, the phone on LOW), and `docs/briefs/v19-3d-look-round2-report.md` in 50 lines or fewer, item by item: done, not done, or changed and why.

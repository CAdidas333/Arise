# Report: V19 round 2, fixes to the 3D look (2026-12-27)

Branch `cloud/v19-3d-look`. All 12 items were worked on: 11 done as asked, item 6 simpler than asked. Judged from real frames (software WebGL). Pictures: `docs/previews/v19r2/`, before is `5b144a5`.

1. **Skyline: done.** Above the walls is only fog in the gate's colour, darkest at the top. Light shafts fade at both ends, and a far one fades out before a nearer wall can cut it.
2. **Lava: done.** Floor cracks are deep red with a thin orange core. The burning wall joints are gone; a few thin branching cracks fade at both ends. The same pieces do repeat along a long wall.
3. **Warnings: done on HIGH, one cell short on LOW.** Table below. LOW needed a darker floor (`lowFloor`). There 191 of 192 cells are at or above the old page; gate A, `ffcc55`, lane fill is 2.51 against 2.53.
4. **Colour in the light: done.** E is grey stone, green moss, pale warm torches. C is bone-pale stone, violet only near torches (`reach`). S is white marble in a cold blue dark.
5. **Wet patches: done.** Softer edge, less polish, and a cap on the highlight (`shine`).
6. **Big bodies: done, simpler than asked.** Two surfaces, not five: folded hide with pores, and beaten metal. Darker at the feet and joints, paler where it faces up, not along edges. HIGH only. Told by size, so brutes, elites and bosses get it. It fades out during the hit flash and the wind-up blink, and is weaker on an enraged boss; all three were looked at.
7. **First entry: done.** Stone and shaders are made in small pieces while the hub is on screen, for the gate under the pointer, else the highest open one. Numbers below.
8. **Stall at every room lock: done.** Materials wait until the next picture is drawn, and the last user of a shader is kept. In the browser 11 programs were lost and remade at each lock, clear and wave; now 0. Projectiles, warnings and enemies use the same list.
9. **HIGH textures: done.** HIGH keeps two gates' stone and floor maps, LOW none. After 24 gates the card holds 36 textures (62 in round 1).
10. **Rubble: done.** It uses the fine colour map; HIGH no longer makes the coarse set.
11. **Fallback test: done.** A refused framebuffer and a broken shader, each on a fresh page before its first dungeon frame, must give LOW.
12. **Hub: done.** The last room, its shadows and lights are not drawn outside a dungeon.

## Warning contrast on HIGH, before → after
Each cell: circle fill, circle edge, lane fill, lane edge, against the floor beside it (WCAG ratio, 1.0 is invisible), read from the drawn picture. All 192 are higher than before; the least gain is 12%.

| Colour | E | D | C | B | A | S |
|---|---|---|---|---|---|---|
| ff5544 | 1.4 3.0 1.5 2.1 → 2.3 4.4 2.3 3.0 | 1.4 3.3 1.6 2.2 → 2.4 4.1 2.5 3.0 | 1.5 3.5 1.6 2.1 → 2.4 4.6 2.1 2.5 | 1.5 3.4 1.6 2.2 → 2.7 4.8 2.9 3.5 | 1.5 3.5 1.7 2.2 → 2.4 4.2 2.6 3.0 | 1.3 2.6 1.4 1.8 → 2.1 3.9 1.8 2.1 |
| bb66ff | 1.4 3.0 1.5 2.1 → 2.2 4.4 2.2 3.0 | 1.5 3.2 1.6 2.2 → 2.1 4.3 2.3 2.8 | 1.6 3.4 1.6 2.1 → 2.3 4.6 2.0 2.5 | 1.5 3.3 1.7 2.2 → 2.4 5.0 2.6 3.3 | 1.5 3.4 1.7 2.2 → 2.1 4.4 2.3 2.8 | 1.3 2.5 1.5 1.9 → 2.1 4.1 1.8 2.1 |
| ff3333 | 1.2 2.6 1.3 1.8 → 2.1 3.6 2.1 2.6 | 1.3 2.9 1.5 1.9 → 2.2 3.4 2.3 2.7 | 1.4 3.0 1.4 1.9 → 2.2 3.8 1.9 2.2 | 1.3 3.0 1.5 1.9 → 2.5 4.0 2.7 3.2 | 1.4 3.0 1.6 1.9 → 2.2 3.4 2.4 2.7 | 1.1 2.2 1.3 1.6 → 1.9 3.2 1.7 1.9 |
| ff7733 | 1.5 3.6 1.6 2.4 → 2.8 5.5 2.8 3.6 | 1.6 4.0 1.8 2.5 → 2.7 5.3 2.9 3.5 | 1.7 4.2 1.7 2.4 → 2.8 5.7 2.4 3.0 | 1.6 4.0 1.8 2.5 → 3.1 6.1 3.3 4.2 | 1.7 4.2 1.9 2.5 → 2.8 5.3 2.9 3.6 | 1.4 3.1 1.6 2.1 → 2.5 4.9 2.1 2.5 |
| cc77cc | 1.5 3.2 1.6 2.2 → 2.5 5.1 2.5 3.3 | 1.6 3.5 1.7 2.4 → 2.4 5.0 2.5 3.2 | 1.6 3.8 1.7 2.3 → 2.5 5.3 2.2 2.8 | 1.6 3.6 1.8 2.3 → 2.6 5.8 2.9 3.7 | 1.6 3.8 1.8 2.3 → 2.4 5.0 2.5 3.1 | 1.4 2.8 1.6 2.0 → 2.3 4.7 2.0 2.4 |
| ff6622 | 1.4 3.3 1.6 2.2 → 2.5 4.8 2.5 3.3 | 1.5 3.6 1.7 2.3 → 2.5 4.6 2.7 3.2 | 1.6 3.8 1.6 2.2 → 2.6 5.0 2.2 2.8 | 1.6 3.7 1.7 2.3 → 2.9 5.4 3.1 3.8 | 1.6 3.8 1.8 2.3 → 2.6 4.7 2.7 3.2 | 1.3 2.8 1.5 2.0 → 2.3 4.3 2.0 2.3 |
| ffaa33 | 1.9 5.0 2.0 3.1 → 3.8 7.5 3.8 5.0 | 1.9 5.5 2.1 3.2 → 3.7 7.4 3.8 4.8 | 2.0 5.8 2.0 3.1 → 3.9 7.7 3.3 4.1 | 2.0 5.6 2.1 3.1 → 4.2 8.5 4.5 5.7 | 2.0 5.8 2.2 3.2 → 3.8 7.5 3.9 4.8 | 1.7 4.2 1.9 2.7 → 3.5 6.8 2.8 3.4 |
| ffcc55 | 2.1 6.3 2.2 3.7 → 4.8 8.9 4.8 6.1 | 2.2 6.9 2.4 3.9 → 4.6 8.6 4.7 5.7 | 2.3 7.3 2.3 3.7 → 4.9 9.0 4.0 4.9 | 2.2 7.0 2.4 3.8 → 5.3 9.9 5.5 6.8 | 2.2 7.3 2.5 3.8 → 4.7 8.7 4.8 5.8 | 1.9 5.3 2.2 3.2 → 4.3 8.0 3.4 4.1 |

## Longest single frame, in ms, on software WebGL
Start of the gate / room locks / next wave. A real graphics card is much faster; compare the columns only.

| Gate | Before | Round 1 | Now |
|---|---|---|---|
| E | 850 / 385 / 409 | 3577 / 1555 / 1522 | 437 / 205 / 230 |
| D | 595 / 307 / 310 | 3015 / 1229 / 1252 | 410 / 199 / 194 |
| C | 613 / 352 / 313 | 3140 / 1421 / 1375 | 485 / 230 / 232 |
| B | 694 / 363 / 348 | 3556 / 1435 / 1411 | 527 / 329 / 302 |
| A | 631 / 393 / 383 | 3643 / 1743 / 1804 | 605 / 385 / 381 |
| S | 758 / 319 / 344 | not measured | 740 / 434 / 477 |

"Now" is with the hub's preparation finished: 5 to 11 s here at software speed. Entering sooner costs up to round 1's start pause. One hub frame reached 689 ms here (one large shader); not measured on a real card.

## Checks and doubts
- `sh tools/test_all.sh`: ALL PASS, 30 files. All 12 `fight_trace` hashes equal `5b144a5`, traced on the final code.
- `fight`, gate C: draw calls 107 before, HIGH 106 (183 with shadows and glow), LOW 104.
- Not checked: real graphics cards, phones, Safari, Firefox, anything in motion. `tools/stamp.sh` was not run, as told.

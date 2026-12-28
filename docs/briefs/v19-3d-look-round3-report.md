# Report: V19 round 3, a picky second pass (2026-12-27)
Every item was judged from real frames (software WebGL). Pictures: `docs/previews/v19r3/`, round 2 left, now right. 15 items done, item 3 cut; items 9 and 15 are the weakest.
1. **Torch brackets: done.** A plain round bowl under every flame. No arms, no stem.
2. **Wall marks: done by removing them.** One wall picture repeats, so any crack would be seen twice. The temple's veins are now broad, pale clouds.
3. **Floor lines: cut.** Redrawn thin and set into the stone, they still read as a fault in the picture. The room outlines, corridor lines and black zigzags are gone from the 3D page. The floor pictures keep their own cracks.
4. **Dragon's Lair gold: done.** Gold lies only at the foot of walls and columns, worn and jointed. Nothing crosses a shaft. The column heads have none.
5. **Crossing edges: done.** The cream line was the main light on a column's thin side; that light is now weak on walls and columns.
6. **Columns: done.** Own stone of whole blocks, joints level all the way round. Rubble uses it too. Columns no longer cast a shadow: it lay on the floor as a black bar.
7. **Wall tops: done.** The bright line is gone. From the floor, walls fade into the dark; from above there is a coping of dressed slabs. Piers close the slots beside doorways.
8. **Light shafts: done.** In the gate's colour, soft at both ends, landing in a pool. Only the chamber the hunter is in shows its shaft.
9. **Big enemies: done, but plain.** Quiet hide and beaten metal, feet too, rim light on the lit side only, matt spiky hair. The fresh critic still calls brutes smooth plastic.
10. **Contact shadows: done** on HIGH and LOW. Inside a torch's pool the main light's shadow is lit away.
11. **Demon Realm: done.** Embers go nearly out under and beside a warning; walls and light are less red. Warnings themselves are untouched.
12. **Exposure: done.** The brightest wall light is bent down; unlit walls get a little fill.
13. **Doorways: done.** Soft at the sides, top and foot, inside the opening, dimmer.
14. **Dragon's Lair floor: done.** Specks held back; fine grain near the camera.
15. **LOW: done, but its floor is still plain.** Contact shadow, coloured flame in a bowl, clean ledge. The pool of torchlight on the floor is faint.
16. **Text: done** in the 3D page's own style (`tools/sync3d.py`).
## The fresh critic (a sub-agent that saw only the frames)
Fixed after it: an accidental cross in the crypt's mortar (each course is now cut so upright joints stay clear of the course below), floor lines, glaring doors, flat gold strip, over-bright crypt walls, floor specks. The frames were not given to it a second time; I checked the fixes myself. Not changed: the yellow dragon's body and the brutes' shapes (not named in the brief), and moss smearing on a wall seen edge-on close up. **Motion:** bursts of five frames in gates E, B and A, turning and walking. No pops or crawling edges seen. Pixels that jump and jump back fell in all four bursts measured on both versions (9 to 14 percent before, 6 to 8 now).
## Fight hashes: all 12 equal to `5b144a5`, both sides run today
| Gate | 2D | 3D high | 3D shoulder |
|---|---|---|---|
| E | 3a5cdd361332 | 58431ee04367 | 3d95b3c0c919 |
| C | 2351a10ab47f | 663fb736099f | 60d6335d07cd |
| B | ed411a4139aa | 0302aeb5fc76 | 1429b1cd9a97 |
| S | 3386f4aeac08 | f04d6cfcf982 | 3c479f28221c |
## Warning contrast on HIGH, round 2 → now (circle fill, circle edge, lane fill, lane edge)
No cell of 192 is lower (margin 0.005; the closest are level). On LOW, no cell of 192 is lower than the old page's; the closest is 1% above.
| Colour | E | D | C | B | A | S |
|---|---|---|---|---|---|---|
| ff5544 | 2.3 4.4 2.3 3.0 → 2.4 4.6 2.4 3.1 | 2.4 4.1 2.5 3.0 → 2.4 4.2 2.5 3.1 | 2.4 4.6 2.1 2.5 → 2.4 4.7 2.2 2.7 | 2.7 4.8 2.9 3.5 → 2.7 4.8 3.0 3.8 | 2.5 4.2 2.6 3.0 → 2.5 4.3 2.7 3.2 | 2.1 3.9 1.8 2.1 → 2.1 3.9 1.8 2.1 |
| bb66ff | 2.2 4.5 2.2 3.0 → 2.2 4.6 2.3 3.1 | 2.1 4.3 2.3 2.8 → 2.2 4.4 2.3 2.9 | 2.3 4.6 2.0 2.5 → 2.3 4.8 2.1 2.7 | 2.4 5.0 2.6 3.3 → 2.4 5.1 2.7 3.5 | 2.1 4.4 2.3 2.8 → 2.2 4.6 2.4 3.0 | 2.1 4.0 1.8 2.1 → 2.1 4.1 1.8 2.2 |
| ff3333 | 2.1 3.7 2.1 2.6 → 2.1 3.8 2.2 2.7 | 2.2 3.4 2.3 2.7 → 2.2 3.5 2.3 2.8 | 2.2 3.8 1.9 2.2 → 2.2 3.9 2.0 2.4 | 2.5 4.0 2.7 3.2 → 2.5 4.0 2.8 3.4 | 2.3 3.5 2.4 2.7 → 2.4 3.6 2.5 2.9 | 1.9 3.2 1.6 1.9 → 1.9 3.3 1.7 1.9 |
| ff7733 | 2.8 5.5 2.8 3.6 → 2.8 5.8 2.9 3.8 | 2.7 5.3 2.9 3.5 → 2.8 5.4 2.9 3.7 | 2.8 5.7 2.4 3.0 → 2.8 5.8 2.6 3.2 | 3.1 6.1 3.3 4.2 → 3.1 6.2 3.5 4.5 | 2.8 5.4 3.0 3.6 → 2.9 5.6 3.1 3.8 | 2.5 4.9 2.1 2.5 → 2.5 4.9 2.1 2.5 |
| cc77cc | 2.5 5.2 2.5 3.3 → 2.5 5.4 2.5 3.5 | 2.4 5.0 2.5 3.2 → 2.4 5.1 2.5 3.3 | 2.5 5.3 2.2 2.8 → 2.5 5.5 2.3 3.0 | 2.6 5.8 2.9 3.7 → 2.6 5.8 3.0 4.0 | 2.4 5.1 2.5 3.2 → 2.5 5.3 2.7 3.4 | 2.2 4.6 2.0 2.4 → 2.3 4.7 2.0 2.4 |
| ff6622 | 2.5 4.9 2.5 3.3 → 2.5 5.1 2.6 3.4 | 2.5 4.6 2.7 3.2 → 2.6 4.7 2.7 3.3 | 2.6 5.0 2.2 2.7 → 2.6 5.2 2.4 2.9 | 2.9 5.3 3.1 3.8 → 2.9 5.4 3.2 4.1 | 2.6 4.7 2.7 3.3 → 2.7 4.9 2.9 3.5 | 2.2 4.3 1.9 2.3 → 2.3 4.4 2.0 2.3 |
| ffaa33 | 3.8 7.6 3.8 5.0 → 3.9 7.9 4.0 5.2 | 3.7 7.4 3.8 4.8 → 3.8 7.6 3.9 5.0 | 3.9 7.7 3.2 4.0 → 4.0 8.0 3.5 4.4 | 4.2 8.5 4.5 5.7 → 4.2 8.6 4.7 6.1 | 3.8 7.6 3.9 4.8 → 4.0 7.8 4.2 5.2 | 3.4 6.7 2.8 3.4 → 3.5 6.8 2.8 3.4 |
| ffcc55 | 4.8 8.9 4.8 6.0 → 5.0 9.3 5.0 6.3 | 4.6 8.6 4.7 5.7 → 4.7 8.8 4.8 5.9 | 4.9 9.0 4.0 4.8 → 5.0 9.3 4.3 5.3 | 5.2 9.9 5.5 6.8 → 5.3 10.0 5.8 7.4 | 4.8 8.8 4.8 5.8 → 4.9 9.2 5.2 6.3 | 4.3 7.9 3.4 4.1 → 4.3 8.0 3.4 4.1 |
## Longest single frame, ms: start / room locks / next wave
Software WebGL at 1280x800, both versions in turn; compare columns only (round 2's own table came from a smaller picture). One run a gate; E and D are the middle of three, because their first run showed +15% (E, start) and +11% (D, next wave). The same scene varies by up to 15% between runs. **One cell is over the 10% limit: gate D, next wave, +11%** (63 ms at software speed); its room lock is at the limit.
| Gate | Round 2 | Now | Change |
|---|---|---|---|
| E | 828 / 629 / 615 | 836 / 633 / 617 | +1% / +1% / +0% |
| D | 816 / 635 / 571 | 832 / 700 / 634 | +2% / +10% / +11% |
| C | 803 / 630 / 638 | 838 / 614 / 630 | +4% / -3% / -1% |
| B | 876 / 719 / 706 | 852 / 635 / 607 | -3% / -12% / -14% |
| A | 935 / 741 / 748 | 910 / 696 / 706 | -3% / -6% / -6% |
| S | 862 / 701 / 648 | 896 / 731 / 659 | +4% / +4% / +2% |
`fight`, gate C: 180 draw calls on HIGH in the whole frame (183 in round 2), 103 on LOW (104). `sh tools/test_all.sh`: ALL PASS, 30 files. `tools/test_look3d.js` was changed: a gate now has six fine textures, not three, so its counts doubled. **Not checked:** real graphics cards and phones, Safari, Firefox, longer motion than five frames. More texture memory on HIGH: about 2.4 MB a gate. `tools/stamp.sh` was not run, as told.

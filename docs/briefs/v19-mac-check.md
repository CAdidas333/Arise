# V19 on the Mac: what was run and what it showed (2026-12-28, 23:56 to 00:15)
Code: `cloud/v19-3d-look` at a38c08b (rounds 1 to 3, the review fixes). Live version for comparison: 5b144a5. MacBook (Apple M1), headless Chrome on the Mac's own graphics (ANGLE Metal), 1280x800, AC power.

## Passed
- `sh tools/test_all.sh`: exit 0, ALL PASS (30 test files).
- `tools/fight_trace.js` on a copy of 5b144a5 and on a38c08b: all 12 hashes identical (2D four gates; 3D high and shoulder, four gates each); no page errors.
- 38 frames (`docs/previews/v19mac/` holds 15): every HIGH frame read back as HIGH with no failed shader program, both LOW frames as LOW; no page error in any.
- Shader programs at a room clear, a new wave and a room lock on real graphics: lost 0, new 0.
- The hub's preparation settles (no job left running) at first and after a gate.
- Two bursts of five consecutive frames (Goblin Cavern turning, Demon Realm walking): no pair stands out (no pop); 2.3 and 1.2 percent of pixels jump and jump back.
- Looked at on real graphics: the Dragon's Lair in both cameras and close to a wall, the Gilded Rift, the crypt, the temple, the Demon Realm with warnings, two boss halls, an elite, LOW on a phone. Gold lies only at the wall foot; flames stand in plain bowls; no mark that reads as a cross or as writing in the frames looked at. Seven of the 38 Mac frames were not looked at one by one (g0, g1, g3, e_high, brute, low_desk, and the hub frame, which my test left blank).

## Real time, in ms (draw and wait for the graphics card)
| | Live 5b144a5 | New, HIGH | New, LOW |
|---|---|---|---|
| A frame in a fight, crypt | 2.43 (longest 4) | 8.05 (longest 11) | 3.47 (longest 6) |
| A frame in a fight, Dragon's Lair | 2.25 (longest 3) | 7.86 (longest 11) | 3.20 (longest 5) |
| Gate start, Goblin Cavern | 247 | 258 | not measured |
| Gate start, Demon Realm | 191 | 104 | not measured |
| Gate start, Dragon's Lair | 107 | 110 (438 when entered before the hub has prepared it) | 86 |
| Gate start, crypt | not measured | not measured | 87 |
| Room lock (Cavern / Demon / Lair) | 30 / 37 / 35 | 39 / 56 / 60 | - / - / 53 (crypt 44) |
| New wave (Cavern / Demon / Lair) | 26 / 39 / 31 | 39 / 48 / 56 | - / - / 48 (crypt 40) |
One run each. Every fight frame is far inside the 16.7 ms of a 60 Hz screen on this Mac.

## Not passed, by Houston's rule for shipping without waking anyone
"No longest frame at a gate, a room lock or a new wave worse than live": the single frame at a room lock and at a new wave is 9 to 25 ms longer than live on HIGH (13 to 18 on LOW), and a gate entered before the hub has prepared it starts 330 ms slower. So V19 was not shipped on 12-28 at 00:15.

## Not checked
A phone, Safari, Firefox, a person playing, motion longer than five frames, the hub's own look on real graphics.

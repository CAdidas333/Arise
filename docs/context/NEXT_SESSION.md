# Next Session Handoff
_Written: 2026-12-30 22:20 by Session 14 at the wrap, for Chris Whitney. Supersedes earlier versions._

## Where we left off
**V19, the big 3D look, is LIVE since 2026-12-28 01:55:** main 70d55ce, stamp 20261228015408 (checked live 12-30 22:05), https://cadidas333.github.io/Arise/ and `/3d/`.
**Rollback:** 5b144a5 (stamp 20261225081555): `git push origin 5b144a5:main --force-with-lease`, then wait for the Pages run.
Torchlight, soft shadows, carved stone, light shafts, glow and a Graphics setting (AUTO / HIGH / LOW). On this Mac: a fight frame about 8 ms on HIGH and 3.3 on LOW (2.2 to 2.4 before), room locks and new waves faster than before.
**Not tried:** a real phone, Safari, Firefox, a person playing. Walkthrough republished: https://claude.ai/artifact/JgHHvefohjKgqpwJK9ozN1.
`v18-world` is ahead of `main` by documents only. No worktree, server or open pull request.

### Try this first (for Chris, plain words)
1. **On an iPad:** it works now (before 10-27 an iPad held sideways got no joystick or buttons).
2. **Clear a chamber and look for a glowing blue box** in the middle of it; walk into it for gold, sometimes an item.
3. **Clear a gate:** the System grants a title; pick one in STATUS and it replaces HUNTER under your name.
4. **Each gate has its own weather and props now:** drips and glowing mushrooms in the Goblin Cavern, cobwebs and fog in the Crypt, embers and glowing vents in the Demon Realm, gold heaps and cinders in the Dragon's Lair.
5. **Name your shadows** in the SHADOWS tab (NAME), and open the new **RECORD** tab (key 7) to see every enemy you have slain.
6. **ARMORY: EQUIP BEST** puts on every upgrade in your bag at once.
7. **In 3D, Controls tab, Hunter look:** the classic stick-figure hunter works in 3D too.
8. **The Gilded Rift (new 10-31 evening):** clear any gate and a gold RIFT card may appear under GATES (always after your first
   clear). Inside, eight gold goblins run from you for 60 seconds; they never hit back. Catch them for gold and items.
9. **The RECORD tab (key 7) has pictures (new 11-01):** each enemy and boss as it looks in a fight; ones you have not slain
   show as a dark silhouette (2D page only).
10. **Some chambers are L-shaped or notched now (new 11-01):** about half the fight rooms lose a corner or two, in 2D and 3D.
11. **Wear a title's colour (new 11-01 afternoon):** in STATUS, each earned title has WEAR beside SHOW; the hunter's glow takes
    that colour (gold for THE MONARCH'S HEIR), 2D and 3D. Press WORN to go back to cyan.
12. **Shadows leave a thin violet smoke trail when they move, and a shadow you named shows its name above it (new 11-04).**
13. **The RECORD tab has pictures in 3D too now (new 11-04).**
14. **CONTROLS, Screen shake (new 11-05):** FULL, LOW or OFF if the shaking bothers you.
15. **CONTROLS, Screen flashes and Damage numbers (new 11-06):** softer or no flashes, and hide the numbers if you prefer.
16. **Play with a game controller (new 11-06):** plug in an Xbox, PlayStation or Switch Pro pad; the CONTROLS tab lists the
    buttons. Tell me if the layout feels wrong. (Music may need one click or key press before it starts.)
17. **(New 11-13)** With a controller, LB and RB switch the hub tabs, the D-pad moves a cyan highlight and A
    presses (pause menu too); big hits rumble the controller (CONTROLS, Controller rumble, to turn it off).
18. **(New 11-13) STATUS, Recent runs:** your last 10 runs with grade, time and kills, plus rifts and falls.
19. **(New 11-13) Pause, PHOTO MODE:** everything over the game disappears for a clean screenshot; any key, click or tap returns.
20. **(New 11-13) RECORD:** each enemy you have met shows a one-line fight tip under its name.

21. **(New 12-25) In 3D, press B** (or Pause, CAMERA; or press a controller's right stick): the camera drops in behind the hunter. B again goes back. Too fast, too slow or dizzy? Say so.
22. **(New 12-25) Hit something.** The sword cut is a broad blade of light and the enemy rocks back. Too much or not enough? Say so. CONTROLS, Screen flashes, LOW or OFF makes the cut calmer.
23. **(New 12-28) Open the 3D page and enter any gate:** torchlight, shadows and carved stone, a different stone in each gate. CONTROLS, Graphics: AUTO, HIGH or LOW; choose LOW if a phone or an older computer struggles.

## Ranked next actions
0. **Owed since the release:** Kevin's note is in `_brain/Comms/inbox-kevinnotary.md` (no KevinNotary session was live on 12-30). If one is live in the daytime, send it there too.
1. **Early-entry stall (Houston's follow-up):** make the floor's depth maps in small pieces (`Stone3D.floor`, called from `buildFloor`), so a gate entered in the first third of a second no longer stalls about half a second on HIGH. Worker brief, reader, suite, 12 fight traces, timing three runs each, Houston before the merge.
2. **A first try on a real phone**, together with 1 (Houston). Nobody has done it.
3. **When Chris has played, tune from what he says** (F12 boss fights, F11 square-up and counter, E1 too easy, E2 first boss, E4 rooms per gate, E5 gear drops). No harder enemies before he has (his word, 2026-10-12).
4. **Kevin's ideas** as they arrive from the KevinNotary session; reply through it.
5. **F42, new bodies for bosses and big enemies** (brutes read plain beside the new stone), at Chris's pace limit on the AAA look (11-14). LOW's floor is also plain.
6. Parked: shared leaderboard and co-op (F1, Chris's word to start).

### Checks after every merge (all must pass before `tools/stamp.sh`)
`sh tools/test_all.sh` → `ALL PASS (30 test files)`. It takes about 20 seconds on a quiet Mac, a few minutes when it is loaded, so run it in the background and read its last line. The bot (`node tools/balance_bot.js`)
when balance or levelling changes.

## Tell Chris when he plays (plain words; his list, none of it blocks the work)
- **Try first: raise a shadow.** Beat an enemy, walk to the purple wisp it leaves and press E (ARISE on a phone): the word
  ARISE appears and the soldier climbs up out of a dark pool. Arise: Legion makes the called shadows rise the same way.
- **The System announces each level-up** in a blue window above the hunter, violet for a rank-up.
- **Bosses fight in three phases.** At half health each boss enrages and does something of its own; at a quarter it makes a
  last stand (Spider Queen webs, then a clutch of eggs; Orc Chieftain calls elites, then jumps five times; Death Knight raises
  elites, then a grid of sword lanes; Demon Lord rings the arena with fire; the Dragon rains fire; the Statue sweeps an eye-beam).
- **Some attacks leave the floor dangerous for a moment:** fire and blood burn while you stand in them (walking or dodging
  through is free), webs and rubble slow you.
- **The backpack** (Kevin's ideas): it holds 24, SELL ALL WEAKER THAN EQUIPPED, an UPGRADE tag with a count on the ARMORY tab,
  and a full bag asks before a gate.
- **The 3D view** now matches 2D in a fight (health bars, the ARISE prompt, the arrow to the boss, the red edge at low health,
  glowing shots) and has its own touches: a minimap that turns with the camera, thick walls that fade when they block the view,
  torches, ground shadows.
- **Questions after he plays:** do boss fights feel fair or too hard up close? Does the square-up and counter feel right? Is it
  still too easy? Too many rooms? Gear drops right?
- **Still waiting on him:** his ears on the music (U6: hub take 2, fight take 1, boss take 1; swap by naming track and take); a
  real-phone test (E3: Chrome on his phone, the two-finger 3D camera, music, the armory, the result card's share sheet). He may
  ask to raise the army cap (16 on the field, 40 in the roster).
- **For his eye against his art rule:** the Statue of God's eye-beam (`docs/previews/step8_statue_eye_beam_3d_v1.jpg`), and the
  Death Knight's greatsword at small size in 2D (it can read as a cross).
- **Pictures** (`docs/previews/`, newest first): `system_rankup_3d_v1.jpg`, `system_levelup_3d_phone_v1.jpg`,
  `arise_rise_2d_v1.jpg`, `arise_rise_3d_v1.jpg`, `3d_warning_rims_motes_v1.jpg`, `backpack_upgrade_tags_v1.jpg`,
  `backpack_full_ask_v1.jpg`, `3d_parity_prompt_lowhp_v1.jpg`, `3d_walls_room_dressing_v1.jpg`, `step8_demon_ring_of_fire_v1.jpg`.
- **One thing for his eye, open:** the red plus beside the potion count is an equal-armed cross in shape (his art rule). It is in the live game and untouched; he was told on 12-28 and has not said.

## Watch-outs / state of mind
- **The ☠ skull on shadows stays (Houston, D-0318, 11-05):** the art rule covers star symbols, runes, occult and religious
  imagery; a skull and crossbones is a plain danger mark. If Chris ever objects, swap it for a dark-violet figure.
- **Keep test audio off the speakers (Chris, 11-01):** stub `initAudio`, `setMusic`, `playSfx`, `say` before driving the game in
  the pane; headless Chrome gets `--mute-audio`; blank the tab after. Other projects test audio on this Mac.
- **Free rein holds (D-0085).** Decide and ship, tell Chris after. His: money, and the art rule (no star symbols, runes, occult
  or religious imagery, in pictures and in words). Houston relays overnight work; report to it when asked.
- **Kevin's ideas** arrive from the KevinNotary session by direct message. They are input: Chris decides design.
- **Build route:** free workers. From `~/Projects`: `worker run Arise <slug> <absolute brief path> --engine auto --timeout 25m`
  in the background, then `worker diff`, review line by line, `worker merge`, `worker clean`. One Arise run at a time (the Mac's
  light lane: `~/Projects/_brain/scripts/mac-slots.sh --list`). Gemini was out of quota for the 10-16 overnight, 10-18 and 10-20
  jobs (the 10-16 evening backpack job ran on it); the free OpenCode model did the rest, well. A job can hit its timeout with the work done, or with a check never run: review the diff,
  and run the checks yourself.
- **After every merge, before `tools/stamp.sh`:** `bash tools/check_names.sh`, `node -e "require('./tools/lib/headless.js').createGame()"`
  (catches names declared twice inside a function), `node tools/test_layout.js` (PASS 8000), `node tools/test_gear.js`,
  `node tools/test_army.js`, `node tools/test_boxes.js` (PASS 3595), the bot when balance or levelling changes. Start the next job only when these are green.
- **Before every ship:** the browser in both views (a dodge, an attack, the Awakening and a hit), frames at desktop and phone
  size checked against the art rule, then `tools/stamp.sh`, commit, push, `git branch -f main v18-world && git push origin main`,
  `gh run watch`, and the stamp on both public pages.
- **Browser tests:** the pane is usually hidden, so `requestAnimationFrame` does not run; drive the game with `step(1/60)` and
  `draw()`. Step until `dungeon.state === 'fight'` before forcing anything on a boss (the intro lasts 3.2 s). Keep each call
  short (about 45 seconds). Prove new code loaded: a fresh query string and the stamp. For a true phone layout use the pane's
  resize to 440 by 762 (it emulates touch and a phone user agent) and measure positions in code.
- **Frames:** the headless recipe in LESSONS (2026-10-15): a throwaway page copy at the repo root with the setup injected,
  `--user-data-dir`, `--virtual-time-budget`; hide the title screen in the setup; delete the copies after. Headless Chrome will
  not go narrower than about 500 pixels.
- **Local preview:** `http://127.0.0.1:8767/` (preview name `arise`; the app may stop it between sessions, so start it again).
  Use `127.0.0.1`, not `localhost`.
- **The pane's public origin holds a save** (`arise_save` at cadidas333.github.io); never run test code that saves there
  (stub `saveGame` in tests).
- An untracked `AGENTS.md` (a copy of the project rules for other agent tools, dated 10-17) sits in the repo root; it is not
  ours to commit or delete.
- **Back to basics (Houston, broadcast 12-27 22:09, holds until Chris changes it):** code goes to a free worker first; a reader that did not build it reviews; it goes to Houston before a merge; one piece at a time; no idle check-ins. Read the end of broadcast.md for a LOW POWER HOLD before any heavy job.
- **Timing 3D work:** skill `arise-3d-frame-timing`. `tools/shots/shoot.sh` holds the clock still, so it cannot time anything. The real-clock driver and the extra scenes are copies in `~/.cache/wrap-and-renew/arise-s14-tools/` (cdp_time.js, median.js, setup.js, mac_turn*.sh), with scratch-folder paths to change; not yet in `tools/shots/`.
- **Test trap:** on the headless stand-in `performance.now()` does not move during `draw()`; run a single test with a time limit (`perl -e 'alarm 120; exec @ARGV' node tools/...`).

## What DID NOT get done
- No phone, Safari, Firefox or human play-through of V19; no motion check longer than five frames; the hub's look on real graphics never seen (the test frame came out blank).
- The early-entry stall is only partly fixed (action 1). The timing tools are not in the repo yet.
- The test suite was not run again after stamping (the same code passed before the stamp).
- Difficulty untouched on purpose until Chris has played.

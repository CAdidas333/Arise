# Next Session Handoff
_Written: 2026-12-27 20:50 (Sunday) by Session 13 at the wrap, for Chris Whitney. Supersedes earlier versions._

## Where we left off
**V19, THE BIG 3D LOOK, IS LIVE since 2026-12-28 01:55 (Session 14): main 70d55ce, stamp 20261228015408, at https://cadidas333.github.io/Arise/ and /3d/. Rollback: 5b144a5 (stamp 20261225081555): `git push origin 5b144a5:main --force-with-lease`, then wait for the Pages run.** On Chris's typed "fix first then ship" (00:25) and Houston's go (01:5x). The blocks under this one tell how it got there; where they say "not shipped" they are older than this.
- Checked live at 02:00 in the app's browser pane: both pages serve the stamp; the pane's saved hunter loaded; a gate started and a fight ran on HIGH and on LOW at phone size with no page error; the save was not written. The walkthrough is republished with a V19 section and five Mac frames (artifact version 1798441189-8eee; source commits 0ffe3aa, 3403cdb).
- `v18-world` is ahead of `main` by documents only. The scratch worktree and its `v19-ship` branch can go (`git worktree remove`, then delete the branch); `cloud/v19-3d-look` on origin is merged.
- **Follow-ups, none tonight (Houston):** (1) make the floor's depth maps in small pieces (`Stone3D.floor`, called from `buildFloor`), so a gate entered in the first third of a second no longer stalls half a second on HIGH; do it together with (2) a first try on a real phone, which nobody has done (also Safari, Firefox, a person playing). (3) F42, new bodies for the big enemies, at Chris's pace. (4) Put the real-clock timing tools into `tools/shots/` (the skill `arise-3d-frame-timing` says how to time; the tools themselves are only in the scratch folder).
- **Not done this session:** SESSION_LOG, ACTIVE_PROJECTS, OPEN_THREADS (F41 is done; the follow-ups above need rows), MASTER_CONTEXT's File Structure check, the Dashboard, and telling KevinNotary for Kevin (daytime). Run the context-updater first thing.
- Add to "Try this first" for Chris: **(New 12-28) Open the 3D page and enter any gate:** torchlight, shadows and carved stone. CONTROLS, Graphics: AUTO, HIGH or LOW; choose LOW if a phone or an older computer struggles.

**State at 23:30 on 12-27 (Session 14; this block is newer than the text under it):** V19 has had a third round and is at `a38c08b` on `cloud/v19-3d-look` (scratch worktree branch `v19-ship`; not merged, not live).
- Chris typed at 21:18: "If you're happy with it, push it live." At 21:45 he sent a way of working as the bar: look at the frames, a fresh picky critic, fix the worst, look again, then say what is still weak. Houston (S91, has the con, broadcast 22:09) still gives the go before any merge: send it the commit, the test counts, the fight hashes against 5b144a5, the frame rate on HIGH and LOW, the reviewers' findings and what was done, which of the critic's 19 faults are left, and what was not tested.
- Done this session: the Dragon's Lair gold course moved to the wall foot (it crossed the columns); round 2 reviewed (no fight change) and its six findings fixed; a cold critic found 19 look faults and art-rule risks; round 3 in the cloud (brief `docs/briefs/v19-3d-look-round3.md`, report `...-round3-report.md`, pictures `docs/previews/v19r3/`, all on the branch): 15 of 16 items done, the floor outline lines cut; a free worker reviewed round 3 (`docs/reviews/v19-round3-review.md`: 1 should fix, 2 nits) and a free worker fixed the three.
- **Mac checks done 12-28, 23:56 to 00:15, on a38c08b (write-up `docs/briefs/v19-mac-check.md` and 15 frames in `docs/previews/v19mac/` on the branch, tip 587f3ca):** suite ALL PASS (30 files); all 12 fight hashes identical to 5b144a5; 38 frames with no page error and no failed shader; shader programs lost at a lock, clear or wave: 0; the hub's preparation settles. Real frame in a fight on the M1: live 2.4 ms, HIGH 8.0 ms, LOW 3.4 ms.
- **NOT shipped.** Houston's rule for shipping in the night had six conditions; one fails as written: the single frame at a room lock and at a new wave is 9 to 25 ms longer than live (live 30 to 37 and 26 to 39 ms; HIGH 39 to 60 and 39 to 56; LOW 13 to 18 over), and a gate entered before the hub has prepared it starts in 438 ms against 107. Houston has the numbers (00:17) and rules, or Chris does. If the ruling is "ship": merge `cloud/v19-3d-look` into `v18-world`, suite again, `tools/stamp.sh`, ship pattern, live check, rollback written down (main is 5b144a5 now), walkthrough. If "fix first": the cost is in rebuilding the walls with their painted-in light at every lock and wave (`clearFloorAndWalls` and the wall builders in `3d/render3d.js`); a brief for the free worker, then both Mac turns again. No more cloud rounds without Houston's word.
- **Houston's ruling, 12-28 at 00:20: V19 waits for one small fix.** Monday, through the free worker, one brief, no cloud round: (1) room lock and new wave: spread the work over several frames, or do it while the player walks in, so the longest frame on HIGH is no worse than live's plus 5 ms; (2) a gate entered before the hub has prepared it: hold the portal's own opening animation until it is ready, 1 second at most, instead of one 438 ms freeze. Then a reader that did not build it, the suite, the 12 fight hashes, and the timing runs three times each for live, HIGH and LOW, taking the middle value. If those hold, ship on Chris's word without asking Houston again, and send Houston the numbers. Fights must stay identical, so (2) may touch only what is drawn, never the game's clock or state.
- **The fix is built and measured (12-28, 01:50; Chris typed "fix first then ship" at about 00:25): `cloud/v19-3d-look` at b8774d1.** Suite ALL PASS (30 files), all 12 fight hashes identical to 5b144a5, a second reader: no findings. Middle of three runs on the Mac: room lock live 22 to 30 ms, HIGH 10 to 11, LOW 5; new wave live 26 to 28, HIGH 10 to 12; fight frame live 2.2 to 2.4, HIGH 8.0 to 8.1, LOW 3.3. Houston's condition (1) holds. Condition (2) holds in part: the 3D page prepares a cold gate in pieces now (longest frame 132 ms, was 438), but the floor's depth maps are still made in one go inside the game's gate start (`buildFloor` calls `Stone3D.floor`), so a gate entered in a just-opened browser stalls about 0.5 s against 0.3 s on live. **Not shipped; Houston was asked at 01:52 to rule: ship now, or the floor in pieces first** (a worker pass on `3d/stone3d.js`, the reader, both test turns and the three-run timing again). All numbers: `docs/briefs/v19-mac-check.md` on the branch.
- **Owed to Chris in the morning, two lines in this window:** how it looks, that it is ready but for a short hitch when a room locks, and that he can try it first if he wants to.
- Tools made this session, in the scratch folder only (lost at a reboot): a real-clock timing driver over Chrome's debugging port (`tools/shots/shoot.sh` holds the clock still, so its `shot=long` reads 0 ms on a Mac), and `fps=1`, `hubcheck=1`, `bi=N` additions to `tools/shots/setup.js`. Worth adding to `tools/shots/` with the next change.
- Still weak by round 3's own report: brutes read as smooth plastic, LOW's floor is plain, motion was checked only in five-frame bursts. Already in the live game, for Chris's eye: the red plus beside the potion count is an equal-armed cross in shape.
- Then: merge into `v18-world`, suite again, `tools/stamp.sh`, Houston's go, ship, walkthrough, tell KevinNotary in the daytime. Last cloud round for now (Houston); V19's next step after the ship is F42 under Chris's pace limit.

**Built, not merged, not live: V19, the big 3D look,** on branch `cloud/v19-3d-look`. Chris asked for it on 12-27 at 19:15 ("push this into a cloud session and drastically improve the game in some sort of
capacity"), saw three round-one before and after pictures, and typed at 20:40: **"Looks good. Wrap and renew, then continue."** So carry it to live without asking him again. Houston's go on a card is still needed.
- Round 1 (5a5bc5b, brief `docs/briefs/v19-3d-look.md`, report `v19-3d-look-report.md` on the branch): torchlight, shadows, six stones, stone boss halls, glow, fog, `Graphics: AUTO / HIGH / LOW`.
- Round 2 (brief `docs/briefs/v19-3d-look-round2.md`, 12 fixes; routine `trig_01Wh9gps4QPA5XFREDtuNM3J`, told to stop by 20:57): all 12 pushed by 20:40 (63b686a). At 20:44 its pictures (`docs/previews/v19r2/`) and its
  report (`docs/briefs/v19-3d-look-round2-report.md`) were still to come.

**Live, unchanged,** at https://cadidas333.github.io/Arise/ and `/3d/`: stamp 20261225081555, main 5b144a5 (rollback 8e85c7b): the shoulder camera (F37) and stronger sword hits (F39), Kevin's two ideas.
`v18-world` is ahead of `main` by docs and tools only. No worktree, no server, no open pull request.
Walkthrough: https://claude.ai/artifact/JgHHvefohjKgqpwJK9ozN1 (private to Chris; source `docs/walkthroughs/arise/`; republish it with every ship, slug
8f276789-0628-4665-a87f-58127647eef6, from copies in the scratch folder because Google Drive hard-links files in ~/Projects).

**Rules in force:** Opus 5.6 at Extra, Ultracode off, no workflows, at most 2 sub-agents. The MacBook was overloaded on 12-27 (Houston 19:33: no tests, builds, workers or browsers): **ask Houston for a slot before any test run or
Chrome**, and run the suite and Chrome one after the other, never together (Houston, D-0598). Nothing to `main` without Houston's go: card with `decide.py add --from arise --to houston`. One GitHub run at the ship, no others (minutes are short until January 1).
Chris's pace limit on the AAA look (11-14) stands for whatever comes after V19; V19 was his own exception.

**The ship pattern that works:** brief, build (sub-agent in its own worktree, or a cloud run), read every line, `sh tools/test_all.sh`, frames with `tools/shots/`, fix what the frames show, `tools/stamp.sh`,
card Houston with the frames, then `git branch -f main v18-world && git push origin main`, `gh run watch`, the stamp on both public pages, the walkthrough, a LIVE line in the night log, docs.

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

## Ranked next actions
0. **Finish V19 and ship it**, in this order:
   a. **Round 2 in.** Wait for its report on the branch. Nothing by 21:10: `RemoteTrigger` `list_runs`, then `get_run_log`. A finished run cannot be messaged; more work is a new one-time run on the same branch with a numbered brief
      (body shape: `/schedule` skill; `env_01URWNcYcvZ1WjNyVgsEXqqf`, `claude-opus-5-6`, `clear_mcp_connections: true`; say which branch to start from, the clone starts on `main`; give a stop time in UTC).
   b. **Judge every picture** in `docs/previews/v19r2/` against the 12 items. Then show Chris two or three pairs: he has only seen round one.
      **Art rule, must fix:** in the Dragon's Lair (gate A) the lit gold band runs straight through each column, and from afar that reads as a cross. Stop the band short of the columns or lower it to the plinth. Look for the same in the other gates.
   c. **Code review** of `5a5bc5b..origin/cloud/v19-3d-look` by a sub-agent, read only, against the round 2 brief: above all item 8 (no shader program lost when a room locks) and item 7 (stone made in pieces on the hub).
   d. **On the Mac, in a slot from Houston,** on unpacked copies in the scratch folder: `sh tools/test_all.sh` on the branch; the BRANCH's `tools/fight_trace.js` on a copy of `5b144a5` and on the new code, plain and with `--3d`
      (old copies have no such tool, and hashes from the older tool in Session 13 do not compare); then about 20 frames with the Mac's own graphics, since the cloud's software picture can differ in colour.
   e. **Real speed, the biggest unknown.** Never measured: average and longest frame on HIGH and LOW in a fight, at a gate's first entry and when a room locks. Time `draw()` followed by a one-pixel `gl.readPixels`, which waits for the graphics card;
      `tools/shots/` runs on pretend time and cannot tell. If HIGH is slow on this Mac, lower `LOOK3D` or the step-down limit before shipping. Phones start on LOW; nobody has tried one.
   f. **Merge and ship:** merge the branch into `v18-world` (it edits the `3d/` line of MASTER_CONTEXT's File Structure), suite again, `tools/stamp.sh` (a must: the new scripts carry the old stamp), the card with before and after pictures,
      then the ship pattern above. Add V19 to "Try this first", and tell KevinNotary for Kevin, in the daytime.
1. **When Chris has played, tune from what he says** (F12 boss fights, F11 square-up and counter, E1 too easy, E2 first boss,
   E4 rooms per gate, E5 gear drops). Do not make enemies hit harder before he has (his word, 2026-10-12). Levers when he asks:
   `shadowDmg`, boss health, enemy damage.
2. **Kevin's ideas** as they arrive from the KevinNotary session (it messages the newest "Arise S<n>" session): weigh them, build
   what Chris approves or free rein covers, reply through that session.
3. **More variety without difficulty, our call under free rein** (Houston: use the runway; weekly resets Sunday 21:00): the listed
   pieces are done (F26 to F39); pick the next from OPEN_THREADS or Kevin's ideas. Route: the free worker first; during a burn
   cloud runs are welcome: `RemoteTrigger` one-time routine on `env_01URWNcYcvZ1WjNyVgsEXqqf`,
   `clear_mcp_connections: true`, a prompt that branches from `v18-world`, implements one brief and opens a non-draft PR into
   `v18-world`; wait with `gh pr list --head <branch>` (filter `.[]`, not `.[0]`, or an empty list prints "null"); review the diff;
   `gh pr merge`. Small review fixes go to a Sonnet sub-agent in a worktree. Then test both views, stamp, ship.
4. Parked: shared leaderboard and co-op (F1, Chris's word to start).

### Checks after every merge (all must pass before `tools/stamp.sh`)
`sh tools/test_all.sh` → `ALL PASS (29 test files)` (30 on the V19 branch). It takes about 20 seconds on a quiet Mac, a few minutes when it is loaded, so run it in the background and read its last line. The bot (`node tools/balance_bot.js`)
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

## What DID NOT get done
- V19: no test, frame or speed check on the Mac, no phone, no Safari; the pictures so far are stills from software graphics. No status report (Houston asked for no browsers on the overloaded Mac).
- Kevin was told about the camera and the sword hits on 12-25 at noon; no answer had come when KevinNotary S5 last looked. It passes on whatever he says.
- No human play-through, no real-phone test, no listening to the music: all still Chris's (F12, E1 to E5, E3, U6).
- Difficulty untouched on purpose (still too easy by the bot) until Chris has played.
- The U13 3D extras left out on purpose (plain vignette, darkened corridors, the classic hunter look in 3D).

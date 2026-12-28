# v19-lockfix-review (587f3ca..cf2d340)

No findings.

1. Nothing in a fight may change: checked and fine (no writes to `js/` state, no `Math.random`, `stepCamera3D` runs and updates `viewYaw` before the wait `return`; skipped post-`return` steps are room/light/entity mesh updates, `present3D`, and `Stone3D.warn`, none of which `js/` reads).
2. Same picture: checked and fine (`buildDoors3D` matches the removed code in meshes, positions, sizes, materials, colours, and `renderOrder`; `raiseWalls`/`fadeWalls3D`/`sortWalls3D`/`Light3D.settle` and the rest of `rebuildLayout3D` do not depend on `doorMeshes` or `lock`/`cleared`/`wave`/`maxWaves`).
3. Shader programs and leaks: checked and fine (`clearDoors3D` removes meshes, disposes geometries/instanced buffers, and retires materials via `retire3D`; `clearFloorAndWalls` calls `clearDoors3D` and resets `hallRects3D`; `shaderRun3D.return()` runs `finally` to retire `made`, and `shaderRun3D` / `shadersWarm3D` stay consistent).
4. The wait cannot hang or flash: checked and fine (`waitKey3D` and `waitStart3D` cap waiting at 1000 ms; graphics-level changes set `retireAll3D` to bypass the wait; `Gfx.broken` exits the wait; boss arena `L3 === null` and leaving the dungeon reset/exit cleanly).
5. The hub loop: checked and fine (`draw()` checks `warmed3D.has(k)` before calling `warm3D`, so an already-prepared gate does not cancel the other gate's `warm3DJob`; after one or two open gates finish, the loop exits with no work).
6. Plain bugs: checked and fine (no uninitialized variables, brace mismatches, or typos found; `node --check 3d/render3d.js` and `node --check tools/test_look3d.js` pass).

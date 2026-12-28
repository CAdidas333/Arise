# V19 Round 3 Review (`9d39ad0..6051266`)

## Findings

1. **should fix** — `3d/render3d.js:551` (`stepShafts3D`): `shafts3D.rooms.forEach((r, i) => ...)` allocates a new closure on every frame on HIGH when `shaftMat3D` is active (`stepLight3D` calls `stepShafts3D(dt)` at `3d/render3d.js:1737`). In long sessions this adds steady per-frame GC pressure. **Fix:** replace `.forEach` with an indexed `for (let i = 0; i < shafts3D.rooms.length; i++)` loop.

2. **nit** — `3d/stone3d.js:245` (`patch`, `'wall'`): `map_fragment` calls `fwidth(t)` on `MeshLambertMaterial` on LOW as well as `MeshStandardMaterial` on HIGH. If a browser falls back to WebGL 1 without `OES_standard_derivatives` enabled on `MeshLambertMaterial`, the wall shader will fail to compile. **Fix:** set `mat.extensions = { derivatives: true }` in `patch` when `wall` is true (or guard with `#ifdef GL_OES_standard_derivatives` / WebGL2).

3. **nit** — `3d/render3d.js:311` (`warmShaders3D`): `Air3D.shafts([[0, 0, 1, 1]], look.shaft).material` constructs a temporary `InstancedMesh` with `shaftGeo.clone()` and a new `aOn` `InstancedBufferAttribute`, extracts only `.material`, and discards the mesh without disposing its cloned geometry or instance buffer. Each HIGH warm-up leaks one small geometry and `InstancedMesh` buffer. **Fix:** expose `shaftMat` from `Air3D` and call it directly, or dispose the temporary `InstancedMesh` and its `.geometry`.

## Nine-point checklist

1. **Nothing in a fight changes:** Checked and fine (`git diff --stat 9d39ad0 6051266` touches no `js/` files; only `3d/`, `tools/`, `docs/` changed; no `Math.random`, `rand()`, or game-state writes in `3d/`).
2. **Shader programs not lost:** Checked and fine (`clearFloorAndWalls` retires materials via `retire3D`; `Stone3D.patch` keys `written` by `kind + vertexLen + fragmentLen` and sets `customProgramCacheKey = () => 'stone' + kind`; `Fig.edged` keeps `'edged'`).
3. **Work per frame:** See Finding 1 (`stepShafts3D` closure); `sortWalls3D` (`3d/render3d.js:385-392`) and `Stone3D.warn` (`3d/stone3d.js:198-204`) allocate nothing; `Light3D.bakeGeometry` (`3d/light3d.js:94-96`) tests exact AABB-to-spot distance `<= R` so no wall is left dark or torch double-counted.
4. **Leaks:** See Finding 3 (`warmShaders3D` temporary shaft mesh); `Stone3D.trim` (`3d/stone3d.js:108-113`) disposes all 6 textures per trimmed gate and keeps at most 2 gates on HIGH and 0 on LOW; piers, copings, `contactTex3D`, and `shafts3D` are freed or singletons.
5. **LOW stays cheap:** Checked and fine (no shadow maps, glow pass, fine textures, or extra passes on LOW; `groundShadows3D` is 1 instanced draw call; `bkt` torch bowls are now drawn on LOW adding 1 instanced draw call).
6. **Fallback to LOW:** Checked and fine (`Post3D.render` checks framebuffer completeness and `p.diagnostics.runnable === false`; `present3D` and `warmShaders3D` still set `Gfx.broken = 'glow'` and fall back to LOW).
7. **Tests and `sync3d.py`:** Checked and fine (`tools/test_look3d.js:132-133` updates expected texture counts from 3 to 6 per gate without weakening the `<= 2` gates or LOW disposal checks; `tools/sync3d.py:32` matches `3d/index.html:540`).
8. **House art rule:** Checked and fine (brackets are plain round bowls, `courses` avoids aligned mortar crosses, branching wall cracks and floor ribbon lines were removed, `a_gate` gilt stays at `vStone.y < 6.8`).
9. **Plain bugs:** See Finding 2 (`fwidth` on WebGL 1 LOW); no null on first frame, divide by zero, or off-by-one in `groundShadows3D` (`gsi >= 160` guard at `3d/render3d.js:1880`) found.
